const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { DataSource, EntitySchema } = require('typeorm');
const { TournamentAlpha1801200000000 } = require('../dist/apps/api/src/database/migrations/1801200000000-TournamentAlpha');
const { TournamentService } = require('../dist/apps/api/src/modules/tournament/tournament.service');
const { TOURNAMENT_COLORS } = require('../dist/apps/api/src/modules/tournament/tournament-bracket');
const { DEFAULT_COURTESY, DEFAULT_TOURNAMENT_GAMBITS } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const items = Object.values(require('../../../items.json')).flat();
const data = { getItems: () => items, getItemById: id => items.find(item => item?.id === id), getStatusEffects: () => [], getSkillsForWeapon: () => [] };
assert.ok(process.env.TEST_PG_SOCKET && process.env.TEST_PG_PORT, 'Supply an isolated PostgreSQL socket and port');
const schema = 'tournament_test_' + randomUUID().replace(/-/g, '');
const { TournamentGambitPage } = require('../dist/apps/api/src/database/entities/tournament-gambit-page.entity');
const pages = new EntitySchema({ name: 'TournamentGambitPage', target: TournamentGambitPage, tableName: 'tournament_gambit_pages',
  columns: { characterId: { type: 'uuid', primary: true }, lines: { type: 'jsonb' } } });
const database = new DataSource({ type: 'postgres', host: process.env.TEST_PG_SOCKET,
  port: Number(process.env.TEST_PG_PORT), username: 'postgres', database: 'postgres', entities: [pages], extra: { options: '-c search_path=' + schema } });
const ids = [randomUUID(), randomUUID()];

async function main() {
  process.env.TOURNAMENT_ALPHA_ENABLED = 'true';
  await database.initialize();
  try {
    await database.query('CREATE SCHEMA ' + schema);
    await database.query('CREATE TABLE users (id uuid PRIMARY KEY, soul_tokens int NOT NULL DEFAULT 1000)');
    await database.query('CREATE TABLE characters (id uuid PRIMARY KEY, "userId" uuid REFERENCES users(id), "stateVersion" int NOT NULL DEFAULT 1, selected_emblem varchar(64), name text, level int NOT NULL DEFAULT 1)');
    await database.query('CREATE TABLE equipped_items (id uuid PRIMARY KEY, "characterId" uuid, slot text, "itemId" text, "instanceData" jsonb)');
    await database.query('INSERT INTO users(id) VALUES ($1),($2)', ids);
    await database.query('INSERT INTO characters(id,"userId") VALUES ($1,$1),($2,$2)', ids);
    await database.query("UPDATE characters SET selected_emblem='pre_alpha' WHERE id=$1", [ids[0]]);
    await database.transaction(manager => new TournamentAlpha1801200000000().up(manager));
    const { TournamentCourtesy1801400000000 } = require('../dist/apps/api/src/database/migrations/1801400000000-TournamentCourtesy');
    const chosen = [...DEFAULT_COURTESY, 'tonic_kombucha', 'super_tonic_sapupema_tea'];
    const legacyCup = randomUUID();
    await database.query("INSERT INTO tournaments(id,seed,phase,deadline,roster) VALUES($1,$1::uuid::text,'completed',now(),$2)",
      [legacyCup, JSON.stringify([{ id: ids[0], kind: 'player', configured: true, courtesy: chosen }])]);
    await database.transaction(manager => new TournamentCourtesy1801400000000().up(manager));
    assert.deepEqual((await database.query('SELECT courtesy FROM tournament_courtesy WHERE character_id=$1', [ids[0]]))[0].courtesy, chosen);
    const { TournamentRefinements1801500000000 } = require('../dist/apps/api/src/database/migrations/1801500000000-TournamentRefinements');
    // Backfill: a title, a cancelled defence (same streak) and a real defence.
    const team = [{ id: ids[0], name: 'P', kind: 'player' }, { id: 'bot-1', name: 'BOT', kind: 'bot' }];
    const history = [[1, '2026-11-01'], [1, '2026-11-02'], [2, '2026-11-03']];
    for (const [streak, at] of history) {
      await database.query("INSERT INTO tournaments(id,seed,phase,deadline,roster,champion) VALUES($1,$1::uuid::text,'completed',$2,'[]',$3)",
        [randomUUID(), at, JSON.stringify({ fighters: team, streak })]);
    }
    await database.transaction(manager => new TournamentRefinements1801500000000().up(manager));
    assert.deepEqual((await database.query('SELECT courtesy FROM tournament_setups WHERE character_id=$1', [ids[0]]))[0].courtesy, chosen);
    const titles = await database.query('SELECT kind, team_key, player_ids FROM tournament_titles ORDER BY at');
    assert.deepEqual(titles.map(row => row.kind), ['title', 'defense']);
    assert.deepEqual(titles[0].player_ids, [ids[0]]);
    assert.equal(titles[0].team_key, titles[1].team_key);
    await database.query('DELETE FROM tournament_titles');
    await database.query("DELETE FROM tournaments WHERE phase='completed'");
    await database.query('DELETE FROM tournaments WHERE id=$1', [legacyCup]);
    const service = new TournamentService(database, { smembers: async () => [] }, data, {}, {});
    await database.transaction(manager => service.start({
      query: manager.query.bind(manager),
      getRepository: () => ({ find: async () => [] }),
    }, new Date()));
    const [automatic] = await database.query('SELECT id,phase,roster FROM tournaments');
    assert.equal(automatic.phase, 'preparation');
    assert.equal(automatic.roster.length, 40);
    assert.ok(automatic.roster.every(fighter => fighter.kind === 'bot'));
    await database.query('DELETE FROM tournaments WHERE id=$1', [automatic.id]);
    await database.transaction(async manager => {
      const expires = new Date(Date.now() + 60_000);
      await service.notice(manager, 'existing', ids[0], 'PT', 'EN', expires);
      await service.notice(manager, 'missing', randomUUID(), 'PT', 'EN', expires);
      const [notices] = await manager.query('SELECT count(*)::int AS count FROM tournament_notices');
      assert.equal(notices.count, 1);
      await manager.query('DELETE FROM tournament_notices');
    });
    const roster = Array.from({ length: 40 }, (_, index) => ({
      id: `test-bot-${index}`, name: `BOT Test ${index}`, kind: 'bot', team: TOURNAMENT_COLORS[Math.floor(index / 5)],
      level: 99, mastery: [], gear: [], courtesy: DEFAULT_COURTESY, gambits: DEFAULT_TOURNAMENT_GAMBITS, locked: true,
    }));
    await database.query('CREATE TABLE tournament_gambit_pages ("characterId" uuid PRIMARY KEY, lines jsonb NOT NULL)');
    await database.query('INSERT INTO tournament_gambit_pages VALUES ($1,$2),($3,$2)', [ids[0], JSON.stringify(DEFAULT_TOURNAMENT_GAMBITS), ids[1]]);
    const prepId = randomUUID();
    const preparation = roster.map((fighter, index) => index < 2 ? { ...fighter, id: ids[index], kind: 'player', locked: false } : fighter);
    await database.query("INSERT INTO tournaments(id,seed,phase,deadline,roster) VALUES($1,$2,'preparation',now()+interval '5 minutes',$3)",
      [prepId, prepId, JSON.stringify(preparation)]);
    service.gearOptions = async () => [
      { id: 'sword-one', itemId: 'equip_sword_t1', location: 'warehouse' },
      { id: 'sword-two', itemId: 'equip_sword_t1', location: 'inventory' },
    ];
    await assert.rejects(() => service.prepare(ids[0], { tournamentId: prepId, courtesy: [], gear: [], lock: true }), /unavailable/i);
    await assert.rejects(() => service.prepare(ids[0], { tournamentId: prepId, gear: [
      { slot: 'mainHand', id: 'sword-one' }, { slot: 'offHand', id: 'sword-two' },
    ], lock: true }), /cannot pair|invalid equipment/i);
    await service.prepare(ids[0], { tournamentId: prepId, courtesy: DEFAULT_COURTESY, gear: [
      { slot: 'mainHand', id: 'sword-one' },
    ], lock: true });
    const secondPlayer = await service.view(ids[1]);
    assert.equal(secondPlayer.viewerRole, 'entrant');
    assert.equal(secondPlayer.preparation.id, ids[1]);
    assert.equal(secondPlayer.preparation.locked, false);
    assert.equal((await service.view(randomUUID())).viewerRole, 'spectator');
    const ally = secondPlayer.roster[0];
    assert.equal(ally.locked, true);
    assert.equal(ally.gear[0].itemId, 'equip_sword_t1');
    const spectator = (await service.view(randomUUID())).roster[0];
    assert.equal(spectator.locked, true, 'everyone sees the padlock');
    assert.equal(spectator.gear, undefined);
    const outsider = randomUUID();
    await assert.rejects(() => service.saveSetup(outsider, { lock: true }), /only during tournament preparation/i);
    await database.query('UPDATE tournaments SET defending=$2 WHERE id=$1',
      [prepId, JSON.stringify({ fighters: [{ ...preparation[0], id: outsider }], streak: 2 })]);
    const defender = await service.view(outsider);
    assert.equal(defender.viewerRole, 'defender');
    assert.equal(defender.preparation, undefined);
    await assert.rejects(() => service.saveSetup(outsider, { lock: true }), /only during tournament preparation/i);
    await service.prepare(ids[1], { tournamentId: prepId, courtesy: chosen, gear: [], lock: false });
    // Ally sees the unlocked teammate's saved build live.
    const live = (await service.view(ids[0])).roster.find(f => f.id === ids[1]);
    assert.deepEqual(live.courtesy, chosen);
    assert.equal(live.locked, false);
    // Saving after the lock only changes the saved setup (next tournament), never the locked build.
    const afterLock = await service.saveSetup(ids[0], { gear: [] });
    assert.equal(afterLock.locked, true);
    const [lockedCup] = await database.query('SELECT roster FROM tournaments WHERE id=$1', [prepId]);
    assert.equal(lockedCup.roster.find(f => f.id === ids[0]).gear.length, 1);
    const setupView = await service.getSetup(ids[1]);
    assert.equal(setupView.preparation.locked, false);
    assert.deepEqual(setupView.courtesy, chosen);
    assert.equal(setupView.diet.length, 3);
    await service.saveSetup(ids[0], { gear: [{ slot: 'mainHand', id: 'sword-one' }] });
    await database.query('DELETE FROM tournaments WHERE id=$1', [prepId]);
    await database.transaction(manager => service.start({
      query: manager.query.bind(manager),
      getRepository: () => ({
        find: async () => ids.map(id => ({ id, name: id, level: 1 })),
        findBy: async () => [], findOneBy: async () => null,
      }),
    }, new Date()));
    const [nextCup] = await database.query('SELECT id,roster FROM tournaments');
    assert.deepEqual(nextCup.roster.find(f => f.id === ids[1]).courtesy, chosen);
    assert.deepEqual(nextCup.roster.find(f => f.id === ids[0]).courtesy, DEFAULT_COURTESY);
    await database.query('DELETE FROM tournaments WHERE id=$1', [nextCup.id]);
    const addCup = async defending => {
      const id = randomUUID();
      const contenderIds = new Set((defending?.fighters ?? []).map(fighter => fighter.id));
      const entrants = roster.map((fighter, index) => contenderIds.has(fighter.id) ? { ...fighter, id: `reserve-bot-${index}` } : fighter);
      await database.query("INSERT INTO tournaments(id,seed,phase,deadline,roster,defending) VALUES($1,$2,'preparation',now(),$3,$4)",
        [id, id, JSON.stringify(entrants), defending && JSON.stringify(defending)]);
      await service.tick();
      return id;
    };
    const play = async (id, count, placeWagers = false) => {
      for (let ordinal = 0; ordinal < count; ordinal++) {
        const [opened] = await database.query('SELECT id,phase FROM tournament_matches WHERE tournament_id=$1 AND ordinal=$2', [id, ordinal]);
        assert.equal(opened.phase, 'betting');
        if (placeWagers && ordinal === 0) {
          await Promise.all([service.bet(ids[0], opened.id, 'a', 100), service.bet(ids[1], opened.id, 'b', 100)]);
          await service.bet(ids[0], opened.id, 'a', 100);
          assert.equal((await database.query('SELECT soul_tokens FROM users WHERE id=$1', [ids[0]]))[0].soul_tokens, 900);
        }
        if (placeWagers && ordinal === 1) {
          // A lone bettor: the house keeps its 20 on the other side.
          await service.bet(ids[1], opened.id, 'a', 20);
          const pools = (await service.view(ids[1])).match.bets;
          assert.deepEqual(pools.filter(row => row.house).map(row => row.side), ['b']);
        }
        if (!placeWagers) {
          const pools = (await service.view(ids[0])).match.bets;
          assert.deepEqual(pools.filter(row => row.house).map(row => row.side).sort(), ['a', 'b']);
        }
        const pre = await service.view(ids[0]);
        assert.equal(pre.match.winner, undefined);
        assert.deepEqual(pre.match.events, []);
        await database.query("UPDATE tournament_matches SET deadline=now()-interval '1 second' WHERE id=$1", [opened.id]);
        if (placeWagers && ordinal === 0) {
          await database.query("UPDATE tournament_matches SET phase='simulating',attempts=1 WHERE id=$1", [opened.id]);
        }
        const restarted = new TournamentService(database, { smembers: async () => [] }, data, {}, {});
        await restarted.tick();
        const [running] = await database.query('SELECT phase,winner FROM tournament_matches WHERE id=$1', [opened.id]);
        assert.equal(running.phase, 'playing');
        assert.ok(['a','b'].includes(running.winner));
        const early = (await service.view(ids[0], -1, opened.id)).match;
        assert.equal(early.actors.length, 10);
        if (placeWagers && ordinal === 0) {
          const [cup] = await database.query('SELECT roster FROM tournaments WHERE id=$1', [id]);
          const actor = cup.roster[0];
          const [stored] = await database.query('SELECT input FROM tournament_matches WHERE id=$1', [opened.id]);
          const legacyRoster = [{ ...actor, id: ids[0], kind: 'player' }, ...cup.roster.slice(1)];
          const legacyInput = { ...stored.input, actors: stored.input.actors.map(row => row.id === actor.id ? { ...row, id: ids[0] } : row) };
          try {
            await database.query('UPDATE tournaments SET roster=$2 WHERE id=$1', [id, JSON.stringify(legacyRoster)]);
            await database.query('UPDATE tournament_matches SET input=$2 WHERE id=$1', [opened.id, JSON.stringify(legacyInput)]);
            const legacy = (await service.view(ids[0], -1, opened.id)).match.actors.find(row => row.id === ids[0]);
            assert.equal(legacy.selectedEmblem, 'pre_alpha');
          } finally {
            await database.query('UPDATE tournament_matches SET input=$2 WHERE id=$1', [opened.id, JSON.stringify(stored.input)]);
            await database.query('UPDATE tournaments SET roster=$2 WHERE id=$1', [id, JSON.stringify(cup.roster)]);
          }
        }
        assert.ok(early.actors.every(actor => Number.isFinite(actor.moveSpeed)));
        assert.equal(early.tickDurationMs, 500);
        assert.ok(early.events.every(event => event.tick <= early.tick));
        const afterOldMatch = (await service.view(ids[0], 5000, randomUUID())).match;
        assert.ok(afterOldMatch.events.every(event => event.tick <= afterOldMatch.tick));
        assert.ok(afterOldMatch.events.length >= early.events.length);
        assert.equal((await service.view(ids[0])).match.winner, undefined);
        await assert.rejects(() => service.bet(ids[0], opened.id, 'a', 100), /closed/i);
        await database.query("UPDATE tournament_matches SET started_at=now()-interval '1 hour',deadline=now()-interval '1 second' WHERE id=$1", [opened.id]);
        await service.tick();
        const settled = (await service.view(ids[0])).match;
        assert.equal(settled.winner, running.winner);
        if (placeWagers && ordinal === 0) assert.equal(settled.ledger.length, 2);
        if (placeWagers && ordinal === 1) {
          const lone = settled.ledger.find(row => !row.house);
          assert.equal(lone.payout, running.winner === 'a' ? 40 : 0);
          assert.equal(settled.ledger.find(row => row.house).side, 'b');
        }
        assert.deepEqual(settled.events, []);
        // A spectator whose last poll was at tick 3 still receives the rest of the fight, down to the last blow.
        const { result } = (await database.query('SELECT result FROM tournament_matches WHERE id=$1', [opened.id]))[0];
        const rest = (await service.view(ids[0], 3)).match;
        assert.deepEqual(rest.events, result.events.filter(event => event.tick > 3));
        assert.ok(rest.events.length > 0 && rest.tick >= rest.events.at(-1).tick);
        const tail = (await service.view(ids[0], early.tick, opened.id)).match;
        assert.deepEqual(tail.events, result.events.filter(event => event.tick > early.tick));
        assert.deepEqual((await service.view(ids[0], 3, randomUUID())).match.events, []);
        await database.query("UPDATE tournament_matches SET deadline=now()-interval '1 second' WHERE id=$1", [opened.id]);
        await service.tick();
      }
      const [cup] = await database.query('SELECT phase,champion,prize FROM tournaments WHERE id=$1', [id]);
      assert.equal(cup.phase, 'celebration');
      assert.equal(cup.champion.fighters.length, 5);
      return cup;
    };
    const firstId = await addCup(null);
    const first = await play(firstId, 7, true);
    assert.equal(first.prize, '4');
    const [house] = await database.query('SELECT (sum(house_loss) - sum(house_gain))::int AS net FROM tournament_matches WHERE tournament_id=$1', [firstId]);
    assert.equal(Math.abs(house.net), 20);
    assert.equal((await database.query('SELECT sum(soul_tokens)::int AS total FROM users'))[0].total, 1996 + house.net);
    assert.deepEqual((await database.query('SELECT kind FROM tournament_titles WHERE tournament_id=$1', [firstId])).map(row => row.kind), ['title']);
    await database.query("UPDATE tournaments SET phase='completed' WHERE id=$1", [firstId]);
    const second = await play(await addCup(first.champion), 8);
    assert.ok([1, 2].includes(second.champion.streak));
    const ranks = await service.rankings();
    assert.ok(ranks.teams.allTime.length >= 1);
    if (second.champion.streak === 2) assert.equal(ranks.teams.allTime[0].defenses, 1);
    console.log('tournament PostgreSQL lifecycle passed (preparation, 15 worker matches, retry, wagering and title defense)');
  } finally {
    await database.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    await database.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
