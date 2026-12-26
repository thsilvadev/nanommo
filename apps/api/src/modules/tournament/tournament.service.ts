import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { BattleInputV2, defaultAppearance, normalizeLegacyGambitLines, placeBattleActors, slowShare, validateHandLoadout, unmetEquipmentRequirement } from '@nanommo/shared';
import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { DataSource, EntityManager } from 'typeorm';
import { Character, EquippedItem, InventoryItem, WeaponProficiency } from '../../database/entities';
import { TournamentGambitPage } from '../../database/entities/tournament-gambit-page.entity';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { IdleJournalService } from '../chat/chat-history.service';
import { NotificationsService } from '../notifications/notifications.service';
import { DataService } from '../data/data.service';
import { nextTournamentMatch, TOURNAMENT_COLORS, TournamentTeam } from './tournament-bracket';
import { drawTournament } from './tournament-draw';
import { botGear, courtesyDiet, courtesyInventory, storedCourtesy, defaultCourtesyDiet, gearInfluence, grindTournamentMastery, tournamentFoods, DEFAULT_COURTESY, fighterDefaultGambits, lockGambitLines, withoutLineIds, rollTournamentMastery, tournamentActor, TournamentFighter, TournamentGear } from './tournament-loadout';
import { runTournamentBattle } from './tournament-runner';
import { TournamentDiagnostics } from './tournament-diagnostics';
import { stripGambitLineIds, tournamentOwn } from '../battle/gambit-line-privacy';
import { publishedThrough, TOURNAMENT_LIVE_CHANNEL, TournamentLiveFeed } from './tournament-live';
import { groupBettors, HOUSE_BET_ST, settlePool, TournamentSettlement, TournamentSide } from './tournament-settlement';

/** `key` names one title run (the tournament it was won in); its defences keep the key. */
type Champions = { fighters: TournamentFighter[]; streak: number; key?: string };
type SetupGear = { id: string; slot: string; itemId?: string; instanceData?: unknown };
type SavedSetup = { gear: SetupGear[]; courtesy: string[]; diet: string[] };
interface Cup {
  id: string; seed: string; phase: string; deadline: Date; roster: TournamentFighter[];
  defending?: Champions; champion?: Champions; prize: string;
}
/** The title run a champion team belongs to; legacy champions (before keys) fall back to their fighter ids. */
export function titleKey(champions: Champions): string {
  return champions.key ?? 'legacy:' + champions.fighters.map(fighter => fighter.id).sort().join(',');
}
const BOT_NAMES = ['Johnson', 'Morgan', 'Carter', 'Reed', 'Parker', 'Hayes', 'Taylor', 'Bennett', 'Ward'];
const ACTIVE = "SELECT * FROM tournaments WHERE phase <> 'completed'";
/** How long the preparation (Build setup and Gambit lock-in) lasts. */
const TOURNAMENT_PREPARATION_MS = 100_000;
/** Bots lock their build this long after the preparation opens. */
const BOT_LOCK_AFTER_MS = 5_000;
/** How long a settled match shows its result and wager ledger before the next one opens. */
export const TOURNAMENT_RESULT_MS = 15_000;
/** How long betting stays open before a match is simulated. */
export const TOURNAMENT_BETTING_MS = 55_000;
/** The champions screen: as long as champions.mp3 (18.6 s), then the next preparation opens. */
export const TOURNAMENT_CELEBRATION_MS = 18_700;
const LATEST_MATCH = 'SELECT * FROM tournament_matches WHERE tournament_id=$1 ORDER BY ordinal DESC LIMIT 1';

@Injectable()
export class TournamentService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(TournamentService.name);
  private timer?: NodeJS.Timeout;
  private advancing = false;
  private delivering = false;
  private streaming = false;
  private readonly live = new TournamentLiveFeed((sql, params) => this.db.query(sql, params),
    message => this.redis.publish(TOURNAMENT_LIVE_CHANNEL, JSON.stringify(message)));
  constructor(@InjectDataSource() private readonly db: DataSource,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly data: DataService, private readonly journal: IdleJournalService,
    private readonly notifications: NotificationsService) {}

  onModuleInit() {
    if (process.env.TOURNAMENT_ALPHA_ENABLED === 'true') {
      this.timer = setInterval(() => void this.tick(), 1000);
    }
  }

  onModuleDestroy() { clearInterval(this.timer); }

  private async tick() {
    if (this.advancing) return;
    this.advancing = true;
    try {
      const job = await this.db.transaction(manager => this.advance(manager));
      if (!this.streaming) {
        this.streaming = true;
        void this.live.step().catch(error => this.log.error(String(error))).finally(() => { this.streaming = false; });
      }
      if (!this.delivering) {
        this.delivering = true;
        void this.deliverNotices().catch(error => this.log.error(String(error))).finally(() => { this.delivering = false; });
      }
      if (!job) return;
      try {
        const result = await runTournamentBattle(job.input);
        await this.db.query(`UPDATE tournament_matches SET phase='playing', result=$2, winner=$3,
          started_at=clock_timestamp(), deadline=clock_timestamp()+$4*interval '1 millisecond'
          WHERE id=$1 AND phase='simulating' AND attempts=$5`,
        [job.id, JSON.stringify(result), result.outcome === 'win' ? 'a' : 'b', result.durationTicks * 500, job.attempts]);
      } catch (error) {
        this.log.error(String(error));
      }
    } catch (error) {
      this.log.error(String(error));
    } finally { this.advancing = false; }
  }

  private async notice(manager: EntityManager, key: string, characterId: string, pt: string, en: string, expires: Date) {
    await manager.query('INSERT INTO tournament_notices(id,character_id,pt,en,expires_at) SELECT $1,id,$3,$4,$5 FROM characters WHERE id=$2 FOR KEY SHARE ON CONFLICT DO NOTHING',
      [key, characterId, pt, en, expires]);
  }

  private async deliverNotices() {
    const rows = await this.db.query(`WITH due AS (
        SELECT id FROM tournament_notices WHERE expires_at>clock_timestamp()
        AND (claimed_at IS NULL OR claimed_at<clock_timestamp()-interval '1 minute') LIMIT 40 FOR UPDATE SKIP LOCKED
      ), claimed AS (
        UPDATE tournament_notices AS n SET claimed_at=clock_timestamp() FROM due WHERE n.id=due.id RETURNING n.*
      ) SELECT * FROM claimed`);
    await Promise.allSettled(rows.map(async row => {
      await this.journal.record(row.character_id, row.pt, row.id, 'tournament');
      await this.notifications.publish(row.character_id, {
        kind: 'tournament', target: 'tournament', title: { 'pt-BR': 'Torneio', 'en-US': 'Tournament' },
        body: { 'pt-BR': row.pt, 'en-US': row.en }, expiresAt: row.expires_at.getTime(),
      });
      await this.db.query('DELETE FROM tournament_notices WHERE id=$1', [row.id]);
    }));
    await this.db.query('DELETE FROM tournament_notices WHERE expires_at<=clock_timestamp()');
  }

  private async start(manager: EntityManager, now: Date) {
    const prior: Cup | undefined = (await manager.query("SELECT * FROM tournaments WHERE phase='completed' ORDER BY deadline DESC LIMIT 1"))[0];
    const online = new Set(await this.redis.smembers('players:online'));
    const chars = await manager.getRepository(Character).find({ select: ['id', 'name', 'level', 'appearance', 'sex', 'heightCm', 'dominantHand', 'selectedEmblem'] });
    const characters = new Map(chars.map(character => [character.id, character]));
    const seed = randomUUID();
    const bots = Array.from({ length: 45 }, (_, index) => ({ id: `bot-${index}` }));
    const draw = drawTournament(chars.map(character => ({ id: character.id, online: online.has(character.id) })),
      bots, prior?.champion?.fighters.map(fighter => fighter.id) ?? [], seed);
    const playerIds = draw.filter(entry => entry.kind === 'player').map(entry => entry.id);
    const setups = new Map<string, SavedSetup>((await manager.query(
      'SELECT character_id, gear, courtesy, diet FROM tournament_setups WHERE character_id = ANY($1::uuid[])', [playerIds],
    )).map(row => [row.character_id, row]));
    const roster: TournamentFighter[] = [];
    for (const [index, drawEntry] of draw.entries()) {
      const character = characters.get(drawEntry.id);
      const botIndex = Number(drawEntry.id.split('-')[1]);
      // A saved Build setup is the starting point; gear the character no longer owns simply drops out.
      const setup = character ? setups.get(character.id) : undefined;
      const gear = setup ? this.resolveGear(await this.gearOptions(manager, character!.id), setup.gear) :
        character ? await this.equipped(manager, character.id) : botGear(botIndex);
      const page = character && await this.gambitPage(manager, character.id);
      // Players fight with their Grind Mastery; bots have no grind and keep the seeded roll (level 10 in their weapon).
      const botCategory = this.data.getItemById(gear[0]?.itemId)?.weaponType ?? 'dagger';
      const mastery = character ? grindTournamentMastery(this.data, await this.proficiencies(manager, character.id)) :
        [rollTournamentMastery(this.data, botCategory, 10, `${seed}:${drawEntry.id}:${botCategory}`)];
      roster.push({ ...drawEntry, team: TOURNAMENT_COLORS[Math.floor(index / 5)], level: character?.level ?? 99,
        name: character?.name ?? `BOT ${BOT_NAMES[botIndex % BOT_NAMES.length]} ${botIndex + 1}`,
        gear, showcaseGear: gear.map(({ slot, itemId }) => ({ slot, itemId })), courtesy: storedCourtesy(this.data, setup?.courtesy ?? DEFAULT_COURTESY), diet: setup?.diet ?? defaultCourtesyDiet(this.data), configured: setup ? true : undefined, gambits: lockGambitLines(page?.lines, () => fighterDefaultGambits(this.data, gear, mastery)),
        onlineAtDraw: character ? online.has(character.id) : false, locked: false, mastery,
        selectedEmblem: character?.selectedEmblem ?? null,
        look: character?.appearance ? { appearance: character.appearance, sex: character.sex, heightCm: character.heightCm, dominantHand: character.dominantHand } :
          { appearance: defaultAppearance(), sex: 'male', heightCm: 175, dominantHand: 'right' },
      });
    }
    const preparationEnd = new Date(now.getTime() + TOURNAMENT_PREPARATION_MS);
    for (const fighter of roster.filter(fighter => fighter.kind === 'player')) {
      await this.notice(manager, `tournament:${seed}:draw:${fighter.id}`, fighter.id,
        'Você foi sorteado para o torneio!', 'You were selected for the tournament!', preparationEnd);
    }
    await manager.query(`INSERT INTO tournaments (id,seed,phase,deadline,roster,defending,prize)
      VALUES ($1::uuid,$1::uuid::text,'preparation',$2,$3,$4,$5)`,
      [seed, preparationEnd, JSON.stringify(roster), prior?.champion ? JSON.stringify(prior.champion) : null, prior?.prize ?? '0']);
  }

  /** The saved tournament page, with retired conditions translated. Read only: never saved from here. */
  private async gambitPage(manager: EntityManager, characterId: string) {
    const page = await manager.getRepository(TournamentGambitPage).findOneBy({ characterId });
    if (page) page.lines = normalizeLegacyGambitLines(page.lines);
    return page;
  }

  private async proficiencies(manager: EntityManager, characterId: string) {
    return manager.getRepository(WeaponProficiency).find({ select: ['weaponType', 'level', 'skillRanks'], where: { characterId } });
  }

  private async equipped(manager: EntityManager, characterId: string): Promise<TournamentGear[]> {
    return (await manager.getRepository(EquippedItem).findBy({ characterId }))
      .map(({ id, slot, itemId, instanceData }) => ({ id, slot, itemId, instanceData }));
  }

  private async openMatch(manager: EntityManager, cup: Cup, ordinal: number, teams: [TournamentTeam, TournamentTeam], now: Date) {
    const actors = teams.flatMap((team, index) => {
      const fighters = team === 'idle-lords' ? cup.defending!.fighters : cup.roster.filter(fighter => fighter.team === team);
      // Stored actors can predate the comparator format (a champion carries its own from cup to cup).
      return fighters.map((fighter, orderIndex) => ({ ...fighter.actor!, gambits: normalizeLegacyGambitLines(fighter.actor!.gambits as any[]), team: index === 0 ? 'a' as const : 'b' as const, orderIndex }));
    });
    const itemIds = new Set(actors.flatMap(actor => Object.keys(actor.inventory)));
    const input: BattleInputV2 = {
      version: 2, tournamentRulesVersion: 2, balanceRulesVersion: 1, elementalRulesVersion: 1,
      movementRulesVersion: 2, itemRulesVersion: 1, skillRulesVersion: 1, seed: `${cup.seed}:${ordinal}`,
      tickDurationMs: 500, maxTicks: 2400, actors: placeBattleActors(actors), definitions: {
        items: Object.fromEntries([...itemIds].map(id => [id, this.data.getItemById(id)])),
        statuses: Object.fromEntries(this.data.getStatusEffects().map(status => [status.id, status])),
      },
    };
    const rake = Number(process.env.TOURNAMENT_RAKE_BPS ?? 200);
    if (!Number.isInteger(rake) || rake < 0 || rake > 10000) throw new Error('Invalid TOURNAMENT_RAKE_BPS');
    const id = randomUUID();
    const deadline = new Date(now.getTime() + TOURNAMENT_BETTING_MS);
    const colors = { yellow: 'amarelo', green: 'verde', white: 'branco', black: 'preto', purple: 'roxo', brown: 'marrom', blue: 'azul', red: 'vermelho' };
    for (const team of teams) {
      const fighters = team === 'idle-lords' ? cup.defending!.fighters : cup.roster.filter(fighter => fighter.team === team);
      const defendingName = team === 'idle-lords' ? `Idle Lords (${cup.defending!.streak}x)` : null;
      for (const fighter of fighters.filter(fighter => fighter.kind === 'player')) {
        await this.notice(manager, `tournament:${id}:match:${fighter.id}`, fighter.id,
          `Você lutará no torneio em 55 segundos pelo time ${team === 'idle-lords' ? defendingName : colors[team]}!`,
          `You'll fight in the tournament in 55 seconds for team ${defendingName ?? team}!`, deadline);
      }
    }
    await manager.query(`INSERT INTO tournament_matches (id,tournament_id,ordinal,team_a,team_b,phase,deadline,input,rake_bps)
      VALUES ($1,$2,$3,$4,$5,'betting',$6,$7,$8)`,
      [id, cup.id, ordinal, ...teams, deadline, JSON.stringify(input), rake]);
  }

  private async advance(manager: EntityManager): Promise<{ id: string; input: BattleInputV2; attempts: number } | undefined> {
    if (!(await manager.query('SELECT pg_try_advisory_xact_lock(730109912) AS locked'))[0].locked) return;
    const now: Date = (await manager.query('SELECT clock_timestamp() AS now'))[0].now;
    const cup: Cup | undefined = (await manager.query(ACTIVE + ' FOR UPDATE'))[0];
    if (!cup) { await this.start(manager, now); return; }
    if (cup.phase === 'celebration') {
      if (now >= cup.deadline) await manager.query("UPDATE tournaments SET phase='completed' WHERE id=$1", [cup.id]);
      return;
    }
    if (cup.phase === 'preparation') {
      let changed = false;
      if (cup.deadline.getTime() - now.getTime() <= TOURNAMENT_PREPARATION_MS - BOT_LOCK_AFTER_MS) {
        for (const bot of cup.roster.filter(fighter => fighter.kind === 'bot' && !fighter.locked)) { bot.locked = true; changed = true; }
      }
      if (now < cup.deadline && cup.roster.some(fighter => !fighter.locked)) {
        if (changed) await manager.query('UPDATE tournaments SET roster=$2 WHERE id=$1', [cup.id, JSON.stringify(cup.roster)]);
        return;
      }
      for (const fighter of cup.roster) {
        if (!fighter.locked && fighter.kind === 'player') {
          const page = await this.gambitPage(manager, fighter.id);
          // The build freezes now: the Grind Mastery of this moment, like the gear.
          fighter.mastery = grindTournamentMastery(this.data, await this.proficiencies(manager, fighter.id));
          if (!fighter.configured) {
            fighter.gear = await this.equipped(manager, fighter.id);
            const updatedDuringPreparation = page && JSON.stringify(withoutLineIds(page.lines)) !== JSON.stringify(withoutLineIds(normalizeLegacyGambitLines(fighter.gambits)));
            if ((fighter.onlineAtDraw || updatedDuringPreparation) && page) {
              fighter.gambits = lockGambitLines(page.lines, () => []);
            } else {
              fighter.gambits = lockGambitLines(null, () => fighterDefaultGambits(this.data, fighter.gear, fighter.mastery));
              fighter.courtesy = DEFAULT_COURTESY;
            }
          } else {
            fighter.gear = this.resolveGear(await this.gearOptions(manager, fighter.id), fighter.gear);
            fighter.gambits = lockGambitLines(page?.lines, () => fighter.gambits);
          }
        }
        fighter.actor = tournamentActor(this.data, fighter, `${cup.seed}:attr:${fighter.id}`);
      }
      await manager.query("UPDATE tournaments SET phase='match',roster=$2 WHERE id=$1", [cup.id, JSON.stringify(cup.roster)]);
      await this.openMatch(manager, cup, 0, nextTournamentMatch([], !!cup.defending)!, now);
      return;
    }
    const match = (await manager.query(LATEST_MATCH + ' FOR UPDATE', [cup.id]))[0];
    if (!match || now < match.deadline) return;
    if (match.phase === 'betting' || match.phase === 'simulating') {
      if (match.attempts >= 3) {
        await this.settle(manager, cup, match, true);
        const next = new Date(now.getTime() + TOURNAMENT_CELEBRATION_MS);
        await manager.query("UPDATE tournaments SET phase='celebration',champion=defending,deadline=$2 WHERE id=$1", [cup.id, next]);
        return;
      }
      const attempts = match.attempts + 1;
      await manager.query("UPDATE tournament_matches SET phase='simulating',attempts=$2,deadline=$3 WHERE id=$1",
        [match.id, attempts, new Date(now.getTime() + 50_000)]);
      return { id: match.id, input: match.input, attempts };
    }
    if (match.phase === 'playing') {
      await this.settle(manager, cup, match, false);
      return;
    }
    const rows = await manager.query('SELECT team_a,team_b,winner FROM tournament_matches WHERE tournament_id=$1 ORDER BY ordinal', [cup.id]);
    const winners = rows.map(row => row.winner === 'a' ? row.team_a : row.team_b) as TournamentTeam[];
    const teams = nextTournamentMatch(winners, !!cup.defending);
    if (teams) { await this.openMatch(manager, cup, winners.length, teams, now); return; }
    const winner = winners[winners.length - 1];
    const defended = winner === 'idle-lords';
    const champion: Champions = defended ? { ...cup.defending!, key: titleKey(cup.defending!), streak: cup.defending!.streak + 1 } :
      { fighters: cup.roster.filter(fighter => fighter.team === winner), streak: 1, key: cup.id };
    await manager.query(`INSERT INTO tournament_titles(tournament_id, team_key, kind, at, player_ids, fighters)
      VALUES ($1,$2,$3,clock_timestamp(),$4::uuid[],$5) ON CONFLICT (tournament_id) DO NOTHING`,
      [cup.id, champion.key, defended ? 'defense' : 'title', champion.fighters.filter(fighter => fighter.kind === 'player').map(fighter => fighter.id),
        JSON.stringify(champion.fighters.map(({ id, name, kind }) => ({ id, name, kind })))]);
    const eligible = (await manager.query('SELECT id FROM characters WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [champion.fighters.filter(fighter => fighter.kind === 'player').map(fighter => fighter.id)])).map(row => row.id);
    const prize = BigInt(cup.prize);
    for (const [index, id] of eligible.entries()) {
      const shares = BigInt(eligible.length);
      await manager.query('UPDATE users SET soul_tokens=soul_tokens+$2::int WHERE id=(SELECT "userId" FROM characters WHERE id=$1)',
        [id, (prize / shares + (BigInt(index) < prize % shares ? 1n : 0n)).toString()]);
    }
    await manager.query("UPDATE tournaments SET phase='celebration',deadline=$2,champion=$3,prize=$4 WHERE id=$1",
      [cup.id, new Date(now.getTime() + TOURNAMENT_CELEBRATION_MS), JSON.stringify(champion), eligible.length ? '0' : cup.prize]);
  }

  private async settle(manager: EntityManager, cup: Cup, match: any, cancelled: boolean) {
    const wagers = await manager.query('SELECT * FROM tournament_wagers WHERE match_id=$1 ORDER BY character_id', [match.id]);
    const settlement: TournamentSettlement = cancelled ? { rake: 0, payouts: wagers.map(wager => ({ betId: wager.id, amount: wager.amount })), houseSides: [], houseLoss: 0, houseGain: 0 } :
      settlePool(wagers.map(wager => ({ id: wager.id, team: wager.side, amount: wager.amount })), match.winner, match.rake_bps);
    const payouts = new Map(settlement.payouts.map(payout => [payout.betId, payout.amount]));
    let unclaimed = 0;
    for (const wager of wagers) {
      const amount = payouts.get(wager.id) ?? 0;
      await manager.query('UPDATE tournament_wagers SET payout=$2 WHERE id=$1', [wager.id, amount]);
      if (amount && wager.character_id) {
        await manager.query('UPDATE users SET soul_tokens=soul_tokens+$2::int WHERE id=(SELECT "userId" FROM characters WHERE id=$1)', [wager.character_id, amount]);
      } else if (amount) unclaimed += amount;
    }
    await manager.query('UPDATE tournaments SET prize=prize+$2 WHERE id=$1', [cup.id, settlement.rake + unclaimed]);
    // The house has no wallet: what it pays is created, what it wins is destroyed; both are recorded on the match.
    await manager.query(`UPDATE tournament_matches SET phase=$2,settled_at=clock_timestamp(),house_sides=$3,house_loss=$4,house_gain=$5,
      deadline=clock_timestamp()+$6*interval '1 millisecond' WHERE id=$1`,
      [match.id, cancelled ? 'cancelled' : 'result', settlement.houseSides.join(''), settlement.houseLoss, settlement.houseGain, TOURNAMENT_RESULT_MS]);
  }

  async bet(characterId: string, matchId: string, side: TournamentSide, amount: number) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(matchId ?? '') || !['a', 'b'].includes(side) ||
        !Number.isInteger(amount) || amount < 1 || amount > 2147483647) throw new BadRequestException('Invalid wager');
    return this.db.transaction(async manager => {
      const match = (await manager.query('SELECT * FROM tournament_matches WHERE id=$1 FOR UPDATE', [matchId]))[0];
      const now = (await manager.query('SELECT clock_timestamp() AS now'))[0].now;
      if (!match || match.phase !== 'betting' || now >= match.deadline) throw new ConflictException('Betting is closed');
      const existing = (await manager.query('SELECT side, amount FROM tournament_wagers WHERE match_id=$1 AND character_id=$2', [matchId, characterId]))[0];
      if (existing) {
        if (existing.side === side && existing.amount === amount) return existing;
        throw new ConflictException('A wager has already been placed');
      }
      const debit = await manager.query(`WITH debit AS (
        UPDATE users SET soul_tokens=soul_tokens-$2
        WHERE id=(SELECT "userId" FROM characters WHERE id=$1) AND soul_tokens >= $2 RETURNING id
      ) SELECT id FROM debit`, [characterId, amount]);
      if (!debit.length) throw new BadRequestException('Insufficient Soul Tokens');
      await manager.query('INSERT INTO tournament_wagers(id,match_id,character_id,side,amount) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), matchId, characterId, side, amount]);
      return { amount, side };
    });
  }

  private async gearOptions(manager: EntityManager, id: string) {
    const inventory = await manager.getRepository(InventoryItem).findBy([{ characterId: id, location: 'inventory' }, { characterId: id, location: 'warehouse' }]);
    const equipped = await this.equipped(manager, id);
    return [...equipped.map(item => ({ ...item, location: 'equipped' })), ...inventory
      .filter(item => this.data.getItemById(item.itemId)?.type === 'equipment')
      .map(({ id, itemId, instanceData, location }) => ({ id, itemId, instanceData, location, slot: this.data.getItemById(itemId).slot }))];
  }

  /** Legacy route: the preparation screen now lives in Build setup; same rules, same single source. */
  async prepare(characterId: string, body: { tournamentId?: string; gear?: SetupGear[]; courtesy?: string[]; diet?: string[]; lock?: boolean }) {
    const result = await this.saveSetup(characterId, body);
    return { locked: result.locked, alert: result.alert };
  }

  /** A saved gear choice, resolved against what the character owns now: by row id, else by the same item and rolls. */
  private resolveGear(options: Array<TournamentGear & { location?: string }>, saved: SetupGear[]): TournamentGear[] {
    const used = new Set<string>(), slots = new Set<string>();
    const fingerprint = (value: unknown) => JSON.stringify(value ?? null);
    return (saved ?? []).flatMap(selection => {
      if (!selection || slots.has(selection.slot)) return [];
      const source = options.find(option => option.id === selection.id && !used.has(option.id)) ??
        (selection.itemId ? options.find(option => !used.has(option.id) && option.itemId === selection.itemId &&
          fingerprint(option.instanceData) === fingerprint(selection.instanceData)) : undefined);
      if (!source) return [];
      used.add(source.id); slots.add(selection.slot);
      return [{ id: source.id, slot: selection.slot, itemId: source.itemId, instanceData: source.instanceData }];
    });
  }

  /**
   * Strict check of a gear selection the player is saving now. Level and STR apply to a piece being chosen: one that is
   * worn, or already part of the build (`chosen`), stays even if the requirement rose since.
   */
  private validateGear(options: Array<TournamentGear & { location?: string }>, selections: SetupGear[], who: { level: number; str: number },
    chosen: Set<string> = new Set()): TournamentGear[] {
    if (!Array.isArray(selections) || selections.length > 12) throw new BadRequestException('Invalid equipment selection');
    const slots = new Set<string>(), ids = new Set<string>();
    const gear = selections.map(selection => {
      const source = options.find(option => option.id === selection?.id);
      const item = source && this.data.getItemById(source.itemId);
      const slot = selection?.slot;
      const compatible = item && (item.slot === slot || (slot === 'offHand' && item.secondaryHand === true) ||
        (item.slot === 'accessory' && ['accessoryLeft', 'accessoryRight'].includes(slot)));
      if (!source || !compatible || ids.has(source.id) || slots.has(slot) ||
        (source.location !== 'equipped' && !chosen.has(source.id) && unmetEquipmentRequirement(item, who))) throw new BadRequestException('Invalid equipment selection');
      ids.add(source.id); slots.add(slot);
      return { id: source.id, slot, itemId: source.itemId, instanceData: source.instanceData };
    });
    const handItem = (slot: string) => {
      const equipped = gear.find(item => item.slot === slot);
      return equipped ? this.data.getItemById(equipped.itemId) : undefined;
    };
    const handErrors = validateHandLoadout(handItem('mainHand'), handItem('offHand'));
    if (handErrors.length) throw new BadRequestException(handErrors);
    return gear;
  }

  /** Whether a Gambit references a consumable or skill this build will not have. */
  private gambitAlert(gambits: any[], gear: TournamentGear[], courtesy: string[], mastery: TournamentFighter['mastery']) {
    const inventory = courtesyInventory(this.data, courtesy);
    const weapons = gear.filter(item => ['mainHand', 'offHand'].includes(item.slot))
      .map(item => this.data.getItemById(item.itemId)?.weaponType).filter(Boolean);
    return (gambits ?? []).some(line => {
      const action = line?.action;
      if (line?.enabled === false) return false;
      if ((action?.id ?? action?.type) === 'use_item') return !inventory[action?.params?.itemId ?? action?.itemId];
      if ((action?.id ?? action?.type) !== 'use_skill') return false;
      const id = action.params?.skillId ?? action.skillId;
      const required = action.params?.skillRank ?? action.skillRank ?? 1;
      return !mastery.some(row => weapons.includes(row.category) && (row.ranks[id] ?? 0) >= required);
    });
  }

  private async savedSetup(manager: EntityManager, characterId: string): Promise<SavedSetup | undefined> {
    return (await manager.query('SELECT gear, courtesy, diet FROM tournament_setups WHERE character_id=$1', [characterId]))[0];
  }

  /** Build setup: the saved tournament build, the current preparation window and whether this character can lock. */
  async getSetup(characterId: string) {
    return this.db.transaction('REPEATABLE READ', async manager => {
      const saved = await this.savedSetup(manager, characterId);
      const options = await this.gearOptions(manager, characterId);
      const cup: Cup | undefined = (await manager.query(ACTIVE))[0];
      const now: Date = (await manager.query('SELECT clock_timestamp() AS now'))[0].now;
      const fighter = cup?.phase === 'preparation' && now < cup.deadline ? cup.roster.find(entry => entry.id === characterId) : undefined;
      const page = await this.gambitPage(manager, characterId);
      const gear = fighter ? fighter.gear : saved ? this.resolveGear(options, saved.gear) : await this.equipped(manager, characterId);
      const courtesy = storedCourtesy(this.data, fighter ? fighter.courtesy : saved?.courtesy ?? DEFAULT_COURTESY);
      const diet = fighter?.diet ?? saved?.diet ?? defaultCourtesyDiet(this.data);
      return {
        now, saved: !!saved, gear, courtesy, diet, options,
        foods: tournamentFoods(this.data).map(item => item.id),
        gambits: fighter?.locked ? fighter.gambits : page?.lines ?? fighterDefaultGambits(this.data, gear, fighter?.mastery ?? []),
        preparation: fighter ? { tournamentId: cup!.id, deadline: cup!.deadline, locked: fighter.locked, mastery: fighter.mastery,
          alert: this.gambitAlert(page?.lines ?? fighter.gambits, gear, courtesy, fighter.mastery) } : null,
      };
    });
  }

  /**
   * Save the Build setup. One source: while this character is in an open preparation and not locked, the same save
   * updates its tournament build. Lock only inside that window.
   */
  async saveSetup(characterId: string, body: { gear?: SetupGear[]; courtesy?: string[]; diet?: string[]; lock?: boolean }) {
    return this.db.transaction(async manager => {
      const cup: Cup | undefined = (await manager.query(ACTIVE + ' FOR UPDATE'))[0];
      const now = (await manager.query('SELECT clock_timestamp() AS now'))[0].now;
      const fighter = cup?.phase === 'preparation' && now < cup.deadline ? cup.roster.find(entry => entry.id === characterId) : undefined;
      if (body?.lock === true && !fighter) throw new ConflictException('Only during tournament preparation');
      const character = (await manager.query('SELECT level, str FROM characters WHERE id=$1', [characterId]))[0];
      const saved = await this.savedSetup(manager, characterId);
      const options = await this.gearOptions(manager, characterId);
      const who = { level: fighter?.level ?? Number(character?.level ?? 1), str: Number(character?.str ?? 5) };
      // The screen sends the whole build back on every change, so what was already in it is not a new choice.
      const chosen = new Set([...(fighter?.gear ?? []), ...this.resolveGear(options, saved?.gear ?? [])].map(item => item.id));
      const gear = body?.gear ? this.validateGear(options, body.gear, who, chosen) :
        saved ? this.resolveGear(options, saved.gear) : await this.equipped(manager, characterId);
      const courtesy = body?.courtesy ?? storedCourtesy(this.data, saved?.courtesy ?? DEFAULT_COURTESY);
      if (!Array.isArray(courtesy) || courtesy.length > 4 || courtesy.some(id => typeof id !== 'string')) throw new BadRequestException('Invalid preparation');
      courtesyInventory(this.data, courtesy);
      const diet = body?.diet ?? saved?.diet ?? defaultCourtesyDiet(this.data);
      courtesyDiet(this.data, diet);
      await manager.query(`INSERT INTO tournament_setups(character_id, gear, courtesy, diet, updated_at) VALUES ($1,$2,$3,$4,clock_timestamp())
        ON CONFLICT (character_id) DO UPDATE SET gear=EXCLUDED.gear, courtesy=EXCLUDED.courtesy, diet=EXCLUDED.diet, updated_at=EXCLUDED.updated_at`,
        [characterId, JSON.stringify(gear.map(({ id, slot, itemId, instanceData }) => ({ id, slot, itemId, instanceData }))), JSON.stringify(courtesy), JSON.stringify(diet)]);
      if (!fighter || fighter.locked) return { saved: true, locked: fighter?.locked ?? false, alert: false };
      const page = await this.gambitPage(manager, characterId);
      fighter.gear = gear;
      fighter.courtesy = courtesy;
      fighter.diet = diet;
      fighter.mastery = grindTournamentMastery(this.data, await this.proficiencies(manager, characterId));
      fighter.gambits = lockGambitLines(page?.lines, () => fighterDefaultGambits(this.data, gear, fighter.mastery));
      const alert = this.gambitAlert(fighter.gambits, gear, courtesy, fighter.mastery);
      if (body?.lock === true && alert) throw new BadRequestException('Gambit uses a skill or consumable unavailable to this build');
      fighter.locked = body?.lock === true;
      fighter.configured = true;
      await manager.query('UPDATE tournaments SET roster=$2 WHERE id=$1', [cup!.id, JSON.stringify(cup!.roster)]);
      return { saved: true, locked: fighter.locked, alert };
    });
  }

  /** Hall of Fame: champion teams by consecutive defences, and players by the defences of the teams they were in. */
  async rankings() {
    return this.db.transaction('REPEATABLE READ', async manager => {
      const season = "date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";
      const teams = (since: string | null) => manager.query(`
        SELECT t.team_key AS key, t.fighters, t.at AS "wonAt",
          count(d.tournament_id) FILTER (WHERE ${since ? `d.at >= ${since}` : 'true'})::int AS defenses
        FROM tournament_titles t LEFT JOIN tournament_titles d ON d.team_key=t.team_key AND d.kind='defense'
        WHERE t.kind='title' ${since ? `AND (t.at >= ${since} OR EXISTS (SELECT 1 FROM tournament_titles x
          WHERE x.team_key=t.team_key AND x.kind='defense' AND x.at >= ${since}))` : ''}
        GROUP BY t.team_key, t.fighters, t.at ORDER BY defenses DESC, t.at ASC LIMIT 8`);
      const players = (since: string | null) => manager.query(`
        SELECT p.id, c.name, count(*) FILTER (WHERE r.kind='defense')::int AS defenses,
          count(*) FILTER (WHERE r.kind='title')::int AS titles, min(r.at) AS "firstAt"
        FROM tournament_titles r CROSS JOIN LATERAL unnest(r.player_ids) AS p(id) JOIN characters c ON c.id=p.id
        ${since ? `WHERE r.at >= ${since}` : ''}
        GROUP BY p.id, c.name ORDER BY defenses DESC, titles DESC, "firstAt" ASC LIMIT 8`);
      return {
        teams: { season: await teams(season), allTime: await teams(null) },
        players: { season: await players(season), allTime: await players(null) },
      };
    });
  }

  async view(characterId: string, afterTick = -1, afterMatchId?: string, timing?: TournamentDiagnostics) {
    if (process.env.TOURNAMENT_ALPHA_ENABLED !== 'true') return { enabled: false };
    const transactionStart = timing?.now();
    return this.db.transaction('REPEATABLE READ', async manager => {
      if (timing && transactionStart !== undefined) {
        timing.markTransactionWait(timing.now() - transactionStart);
        timing.trackQueries(manager);
      }
      const cup: Cup | undefined = (await manager.query(ACTIVE))[0];
      if (!cup) return { enabled: true };
      const viewer = cup.roster.find(fighter => fighter.id === characterId);
      const viewerRole = viewer ? 'entrant' : cup.defending?.fighters.some(fighter => fighter.id === characterId) ? 'defender' : 'spectator';
      const duringPrep = cup.phase === 'preparation';
      const publicFighter = (fighter: TournamentFighter, prep: boolean) => {
        const highest = Math.max(0, ...fighter.mastery.map(row => row.level));
        const ally = prep && viewer?.team === fighter.team;
        // During preparation allies follow each other's saved builds live; opponents only after it closes.
        const visibleBuild = !prep || ally;
        return { id: fighter.id, name: fighter.name, team: fighter.team, kind: fighter.kind, look: fighter.look,
          main: fighter.mastery.filter(row => row.level === highest && highest > 0).map(row => row.category),
          ...(prep ? { locked: fighter.locked } : {}),
          ...(prep && !visibleBuild && fighter.showcaseGear ? { showcaseGear: fighter.showcaseGear } : {}),
          ...(visibleBuild ? { gear: fighter.gear, gearInfluence: gearInfluence(fighter.gear), attributes: fighter.attributes, mastery: fighter.mastery,
            // A champion's carried-over actor may still hold the Antidote: show what it really brings.
            courtesy: fighter.actor?.inventory.antidote ? fighter.courtesy : storedCourtesy(this.data, fighter.courtesy),
            diet: fighter.diet ?? defaultCourtesyDiet(this.data) } : {}),
        };
      };
      const now: Date = (await manager.query('SELECT clock_timestamp() AS now'))[0].now;
      const bracket = await manager.query(`SELECT ordinal, team_a AS "sideA", team_b AS "sideB",
        CASE WHEN settled_at IS NOT NULL THEN winner END AS winner FROM tournament_matches WHERE tournament_id=$1 ORDER BY ordinal`, [cup.id]);
      const match = (await manager.query(LATEST_MATCH, [cup.id]))[0];
      let publicMatch;
      if (match) {
        const bets = await manager.query('SELECT side,sum(amount)::text AS amount FROM tournament_wagers WHERE match_id=$1 GROUP BY side', [match.id]);
        // The house stake sits on every side without a player bet (fixed at the close once settled).
        const houseSides: TournamentSide[] = match.settled_at ? [...(match.house_sides ?? '')] as TournamentSide[] :
          match.phase === 'cancelled' ? [] : (['a', 'b'] as TournamentSide[]).filter(side => !bets.some(row => row.side === side));
        for (const side of houseSides) bets.push({ side, amount: String(HOUSE_BET_ST), house: true });
        const ledger = match.settled_at && match.phase === 'result' ? [
          ...(await manager.query(`SELECT c.name, w.side, w.amount, w.payout::int AS payout FROM tournament_wagers w
            LEFT JOIN characters c ON c.id=w.character_id WHERE w.match_id=$1 ORDER BY w.payout - w.amount DESC, w.id`, [match.id]))
            .map(row => ({ name: row.name ?? null, side: row.side, amount: row.amount, payout: row.payout })),
          ...houseSides.map(side => ({ name: null, house: true, side, amount: HOUSE_BET_ST,
            payout: HOUSE_BET_ST + match.house_gain - match.house_loss })),
        ] : undefined;
        const bettors = match.phase === 'cancelled' ? undefined : groupBettors(await manager.query(`SELECT c.name, w.side, w.amount FROM tournament_wagers w
          LEFT JOIN characters c ON c.id=w.character_id WHERE w.match_id=$1`, [match.id]), houseSides, HOUSE_BET_ST);
        const wager = (await manager.query('SELECT side,amount,payout FROM tournament_wagers WHERE match_id=$1 AND character_id=$2', [match.id, characterId]))[0];
        const tickDurationMs = match.input.tickDurationMs;
        const replay = match.result && match.started_at && (match.phase === 'playing' ||
          (match.phase === 'result' && (afterMatchId ? match.id === afterMatchId : afterTick >= 0)));
        const duration = replay ? match.result.durationTicks : 0;
        const elapsed = replay
          ? match.phase === 'result' ? duration : Math.min(duration, Math.floor((now.getTime() - match.started_at.getTime()) / tickDurationMs))
          : -1;
        // A playing match is revealed a little ahead of its clock (tournament-live.ts), like the socket stream.
        const published = replay && match.phase === 'playing' ? publishedThrough(elapsed, duration) : elapsed;
        const emblems = new Map<string, string | null>();
        if (replay) {
          const fighters = [...cup.roster, ...(cup.defending?.fighters ?? [])];
          const ids = new Set(match.input.actors.map((actor: { id: string }) => actor.id));
          const legacyIds = fighters.filter(fighter => ids.has(fighter.id) && fighter.kind === 'player' && fighter.selectedEmblem === undefined)
            .map(fighter => fighter.id);
          for (const fighter of fighters) if (ids.has(fighter.id)) emblems.set(fighter.id, fighter.selectedEmblem ?? null);
          if (legacyIds.length) {
            const rows = await manager.query('SELECT id, selected_emblem AS "selectedEmblem" FROM characters WHERE id=ANY($1::uuid[])', [legacyIds]);
            for (const row of rows) emblems.set(row.id, row.selectedEmblem);
          }
        }
        const cursor = !afterMatchId || afterMatchId === match.id ? afterTick : -1;
        const windowEvents = replay ? match.result.events.filter(event => event.tick > cursor && event.tick <= published) : [];
        // Tournament actor ids are the fighters' (character) ids: the viewer's own decisions are theirs alone.
        const own = replay ? tournamentOwn(match.input.actors, [...cup.roster, ...(cup.defending?.fighters ?? [])], characterId, windowEvents) : undefined;
        publicMatch = { id: match.id, sideA: match.team_a, sideB: match.team_b, phase: match.phase, deadline: match.deadline,
          bets, bettors, ledger, wager, rakeBps: match.rake_bps, winner: match.settled_at ? match.winner : undefined,
          startedAt: match.started_at, tickDurationMs,
          endsAt: replay ? new Date(match.started_at.getTime() + duration * tickDurationMs) : undefined,
          actors: replay ? match.input.actors.map(({ id, team, position, name, snapshot }) =>
            ({
              id, team, position, name, selectedEmblem: emblems.get(id), hp: snapshot.hp, sp: snapshot.sp, maxHp: snapshot.maxHp, maxSp: snapshot.maxSp,
              moveSpeed: snapshot.moveSpeed, ...(slowShare(snapshot.essence) < 1 ? { slowShare: slowShare(snapshot.essence) } : {}), equippedWeaponTypes: snapshot.equippedWeaponTypes,
              basicAttackDamageType: snapshot.basicAttackDamageType,
              passives: Object.keys(snapshot.skillDefs ?? {}),
            })) : undefined,
          events: stripGambitLineIds(windowEvents, null), ...(own ? { own } : {}),
          tick: replay ? published : undefined,
        };
      }
      const wallet = (await manager.query('SELECT u.soul_tokens,c."stateVersion" FROM characters c JOIN users u ON u.id=c."userId" WHERE c.id=$1', [characterId]))[0];
      return { enabled: true, viewerRole, id: cup.id, phase: cup.phase, deadline: cup.deadline, now, balance: wallet?.soul_tokens, balanceVersion: wallet?.stateVersion,
        roster: cup.roster.map(fighter => publicFighter(fighter, duringPrep)),
        defendingStreak: cup.defending?.streak,
        defending: cup.defending?.fighters.map(fighter => publicFighter(fighter, false)),
        champion: cup.champion && { streak: cup.champion.streak, fighters: cup.champion.fighters.map(fighter => publicFighter(fighter, false)) },
        match: publicMatch, bracket, preparation: duringPrep && viewer ? {
          ...viewer, options: await this.gearOptions(manager, characterId),
          gambits: viewer.locked ? viewer.gambits : (await this.gambitPage(manager, characterId))?.lines ?? viewer.gambits,
        } : undefined,
      };
    });
  }
}
