// Direct-execution Node test: `node apps/api/test/root-and-ranks.test.js` (after building shared and api).
// Root, and what mini-bosses and bosses are immune to. No monster of the catalogue has a rank yet.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, simulateBattleV2Solo, resolveRankScaledSkill, isImmune, durationFactor, damageFactor, fleeChance } = shared;
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { IdleJournalService } = require('../dist/apps/api/src/modules/chat/chat-history.service');
const { PartyWorkerService } = require('../dist/apps/api/src/modules/party/party-worker.service');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const skill = Object.fromEntries([...Object.values(trees.trees).flat(), ...trees.monsterSkills].map((s) => [s.id, s]));
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((s) => [s.id, s]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((m) => [m.id, m]));

// ---- fixtures ---------------------------------------------------------------------
const ranked = (id, rank = 1, o = {}) => ({ ...resolveRankScaledSkill(skill[id], rank), masteryRank: rank, ...o });
const made = (id, effect, o = {}) => ({ id, kind: 'active', target: 'foe', ranged: true, maxRange: 9, baseCastTicks: 0, spCost: 0, cooldownTicks: 100, damageType: 'physical', masteryRank: 1, effect, ...o });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  level: 10, hp: 10000, maxHp: 10000, sp: 1000, maxSp: 1000, atk: 100, matk: 100, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 200, moveSpeedBase: 200, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 400, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const line = (action, condition = { id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }) => ({ conditions: [condition], action });
const page = (...lines) => ({ lines: lines.map((l, i) => ({ id: `l${i}`, priority: i + 1, ...l })) });
const always = { id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const attack = line({ id: 'attack' });
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 4 } : {}), ...extra });
const hero = unit('character', 'a'), monster = unit('monster', 'b');
const on = (type, expiresAtTick = 1000, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick, ...o });
const rooted = (o = {}, until = 1000) => ({ ...o, statusEffects: [on('root', until), ...(o.statusEffects ?? [])] });
const input = (actors, { seed = 's', maxTicks = 40, skills = {} } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills, statuses }, actors,
});
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId) => of(result, 'use_skill').filter((e) => e.payload.skillId === skillId);
const immunities = (result) => of(result, 'immune').map((e) => [e.targetIds[0], e.payload.effect]);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- Root ---------------------------------------------------------------------------
test('rooted: no step towards a foe, none away from it, until it ends', () => {
  const approaching = fight([hero('h', 5, 1, rooted({}, 20), page(attack)), monster('m', 5, 8)]);
  const steps = of(approaching, 'move', 'h');
  assert.ok(steps.length > 0 && steps[0].tick >= 20, `first step at ${steps[0]?.tick}`);
  assert.equal(steps.filter((e) => e.tick === 20 || e.tick === 21).length <= 1, true, 'no banked dash');
  assert.equal(of(fight([hero('h', 5, 1, {}, page(attack)), monster('m', 5, 8)]), 'move', 'h')[0].tick < 5, true, 'walks without it');
  // Shadow Step goes off, and its owner stands where it was.
  const hidden = fight([hero('h', 5, 4, rooted(own(ranked('shadow_step'))), page(line(use('shadow_step'), always))), monster('m', 5, 6)]);
  assert.equal(uses(hidden, 'shadow_step').length > 0, true);
  assert.deepEqual(of(hidden, 'move', 'h'), []);
  // A monster too.
  assert.deepEqual(of(fight([hero('h', 5, 1), monster('m', 5, 8, rooted(), page(attack))]), 'move'), []);
});

test('rooted: Blink Strike is skipped and fizzles when the roots come during its cast; Blink still works', () => {
  const strike = own(ranked('blinkstrike'));
  assert.ok(uses(fight([hero('h', 5, 1, strike, page(line(use('blinkstrike')))), monster('m', 5, 8)]), 'blinkstrike').length > 0);
  for (const column of [2, 8]) assert.equal(uses(fight([hero('h', 5, 1, rooted(strike), page(line(use('blinkstrike')), attack)), monster('m', 5, column)]), 'blinkstrike').length, 0);
  const slow = own(ranked('blinkstrike', 1, { baseCastTicks: 6 }));
  const caught = fight([hero('h', 5, 1, { ...slow, castTimeReduction: 0 }, page(line(use('blinkstrike')))), monster('m', 5, 8, own(made('vines', { type: 'apply_status', status: 'root', durationTicks: 1000 })), page(line(use('vines'))))]);
  assert.equal(of(caught, 'cast_start', 'h').length, 1);
  assert.deepEqual([of(caught, 'cast_fizzle', 'h').length, uses(caught, 'blinkstrike').length, caught.actorsAfter.h.sp], [1, 0, 1000]);
  const away = fight([hero('h', 5, 4, rooted(own(ranked('blink'))), page(line(use('blink'), always))), monster('m', 5, 5)]);
  assert.equal(of(away, 'move', 'h')[0].payload.reason, 'blink');
  assert.ok(away.actorsAfter.h.statusEffects.some((s) => s.type === 'root'), 'and the roots go with it');
});

test('rooted: attacks whoever is in reach, casts, drinks; a running cast goes on', () => {
  const beside = fight([hero('h', 5, 4, rooted(), page(attack)), monster('m', 5, 5)]);
  assert.ok(of(beside, 'attack', 'h').length > 3);
  const archer = fight([hero('h', 5, 1, rooted({ basicAttackDamageType: 'ranged', basicAttackRange: 6, combatStyle: 'ranged' }), page(attack)), monster('m', 5, 7)]);
  assert.ok(of(archer, 'attack', 'h').length > 3);
  const mage = fight([hero('h', 5, 1, rooted(own(ranked('fire_ball'))), page(line(use('fire_ball')))), monster('m', 5, 6)]);
  assert.ok(uses(mage, 'fire_ball').length > 0);
  const [potion] = Object.values(items).filter((item) => item.effect?.type === 'heal_hp');
  const thirsty = fight([hero('h', 5, 1, rooted({ hp: 10 }), page(line({ id: 'use_item', params: { itemId: potion.id, target: 'self' } }, always)), { inventory: { [potion.id]: 1 } }), monster('m', 5, 8)]);
  assert.equal(of(thirsty, 'use_item', 'h').length, 1);
  const cast = own(made('long', { type: 'physical_damage', atkMultiplier: 1 }, { baseCastTicks: 8 }));
  const vines = own(made('vines', { type: 'apply_status', status: 'root', durationTicks: 20 }));
  const caught = fight([hero('h', 5, 3, cast, page(line(use('long')))), monster('m', 5, 6, vines, page(line(use('vines'))))]);
  assert.equal(of(caught, 'status_apply').filter((e) => e.payload.statusId === 'root').length, 1);
  assert.deepEqual([of(caught, 'cast_interrupted').length, uses(caught, 'long').length], [0, 1]);
});

test('rooted: others still move it, and the roots stay', () => {
  const push = own(made('push', { type: 'physical_push', damagePerRank: 1, pushToRowEnd: true }));
  const pushed = fight([hero('h', 5, 3, push, page(line(use('push')))), monster('m', 5, 5, rooted())], { maxTicks: 4 });
  assert.deepEqual(pushed.actorsAfter.m.position, { row: 5, column: 9 });
  assert.ok(pushed.actorsAfter.m.statusEffects.some((s) => s.type === 'root'));
  const spider = { ...skill.monster_skill_silk_snare, reaction: { ...skill.monster_skill_silk_snare.reaction, chance: 1 } };
  const shot = own(made('shot', { type: 'physical_damage', atkMultiplier: 0.1 }));
  const pulled = fight([hero('h', 5, 1, rooted(shot), page(line(use('shot')))), monster('m', 5, 7, { ...own(spider), passiveSkills: [spider.id] })], { maxTicks: 4 });
  assert.equal(of(pulled, 'move')[0].payload.reason, 'pull');
});

test('a rooted Bandit always fails to escape, and the event says why', () => {
  const bandit = monsters.mon_bandit;
  for (let i = 0; i < 60; i++) {
    const result = fight([hero('h', 5, 1, { moveSpeed: 1, moveSpeedBase: 1, canMove: false }), monster('m', 5, 8, rooted({ hp: 500 }), bandit.gambit)], { seed: `b${i}` });
    assert.equal(result.escapedActorIds, undefined);
    assert.deepEqual(of(result, 'flee_fail').map((e) => e.payload), [{ type: 'flee', chancePercent: 0, cause: 'root' }]);
  }
  const free = fight([hero('h', 5, 1, { canMove: false }), monster('m', 5, 8, rooted({ hp: 500 }, 4), bandit.gambit)]);
  const [tried] = [...of(free, 'flee_fail'), ...of(free, 'flee_success')];
  assert.ok(tried.payload.chancePercent > 0, 'roots that let go in time change nothing');
  assert.equal(tried.payload.cause, undefined);
  // The other way round: nobody rooted catches anyone.
  const chased = fight([hero('h', 5, 1, rooted()), monster('m', 5, 8, { hp: 500 }, bandit.gambit)]);
  assert.equal([...of(chased, 'flee_fail'), ...of(chased, 'flee_success')][0].payload.chancePercent, shared.calculateFleeChancePercent(200, 0, 5));
});

test('the flee chance of someone rooted is 0, and only theirs', () => {
  assert.equal(fleeChance({ moveSpeed: 250, luk: 99, rooted: true }, 1), 0);
  assert.equal(fleeChance({ moveSpeed: 120, luk: 7 }, 90), shared.calculateFleeChancePercent(120, 90, 7));
  const actors = [{ id: 'a', team: 'a', hp: 1, moveSpeed: 250, rooted: true }, { id: 'b', team: 'a', hp: 1, moveSpeed: 250 }, { id: 'm', team: 'b', hp: 1, moveSpeed: 1, targetId: 'b' }];
  for (let attempt = 0; attempt < 50; attempt++) assert.equal(shared.evaluateGroupFlee({ seed: 's', attempt, leaderId: 'b', actors }).success, false, 'one member held is the whole party held');
});

test('Root crosses to the next fight like every timed status, and takes nothing from the speed on the map', () => {
  const after = shared.persistStatusEffectsAtCheckpoint([on('root', 20, { sourceSkillId: 'x' })], 9, 1000, 500);
  assert.equal(after.length, 1);
  assert.equal(shared.calculateWorldMoveSpeed({ level: 10 }, [], [], after, 1000), shared.calculateWorldMoveSpeed({ level: 10 }, [], [], [], 1000));
  assert.equal(shared.statusEffectsForBattle(after, 3000, 500)[0].type, 'root');
  assert.deepEqual(shared.statusEffectsForBattle(after, Date.parse(after[0].expiresAt), 500), []);
  const applied = fight([hero('h', 5, 3, own(made('vines', { type: 'apply_status', status: 'root', durationTicks: 30 })), page(line(use('vines')))), monster('m', 5, 6)]);
  const status = of(applied, 'status_apply')[0].actorStates.m.statusEffects.find((s) => s.type === 'root');
  assert.equal(shared.calculateWorldMoveSpeed({ level: 10 }, [], [], [{ ...status, expiresAtTick: undefined, expiresAt: 99999999 }], 0), 60, 'as the engine writes it');
});

// ---- ranks ----------------------------------------------------------------------------
test('one table: what each rank is immune to, and what only half reaches', () => {
  const mini = ['time_rune', 'capture_soul', 'steal', 'pickpocket', 'push', 'pull'], boss = [...mini, 'stun', 'root', 'silence', 'disarm', 'provoked'];
  for (const effect of [...boss, 'slow', 'freeze', 'blind', 'burn', 'bleed', 'poison']) {
    assert.equal(isImmune({ rank: 'miniboss' }, effect), mini.includes(effect), `miniboss ${effect}`);
    assert.equal(isImmune({ rank: 'boss' }, effect), boss.includes(effect), `boss ${effect}`);
    assert.equal(isImmune({}, effect), false);
    assert.equal(durationFactor({ rank: 'boss' }, effect), ['slow', 'freeze', 'blind'].includes(effect) ? 0.5 : 1);
    assert.equal(durationFactor({ rank: 'miniboss' }, effect), 1); assert.equal(durationFactor({}, effect), 1);
  }
  assert.deepEqual([damageFactor({ rank: 'boss' }, 'execute'), damageFactor({ rank: 'miniboss' }, 'execute'), damageFactor({}, 'execute'), damageFactor({ rank: 'boss' }, 'power_strike')], [0.5, 1, 1, 1]);
});

const blow = (applyStatus, ticks = 9, o = {}) => made('blow', { type: 'physical_damage', atkMultiplier: 1, applyStatus, statusChance: 1, statusDurationTicks: ticks }, o);
const struck = (def, rank, foe = {}, options = {}) => fight([hero('h', 5, 3, own(def), page(line(use(def.id)))), monster('m', 5, 6, foe, NONE, rank ? { rank } : {})], { maxTicks: 3, ...options });
test('a boss shrugs off Stun, Root, Silence and Disarm: the damage lands and it shows Immune', () => {
  for (const status of ['stun', 'root', 'silence', 'disarm']) {
    const boss = struck(blow(status), 'boss');
    assert.deepEqual(boss.actorsAfter.m.statusEffects, [], status);
    assert.ok(uses(boss, 'blow')[0].payload.damage > 0);
    assert.deepEqual(immunities(boss), [['m', status]]);
    for (const rank of ['miniboss', undefined]) {
      const other = struck(blow(status), rank);
      assert.deepEqual([other.actorsAfter.m.statusEffects.map((s) => s.type), immunities(other)], [[status], []], `${rank} ${status}`);
    }
  }
  const casting = struck(blow('stun'), 'boss', own(made('long', { type: 'physical_damage', atkMultiplier: 1 }, { baseCastTicks: 20 })));
  assert.equal(of(casting, 'cast_interrupted').length, 0);
});

test('on a boss Slow, Freeze and Blind last half, rounded up; Burn and Poison last the same', () => {
  for (const [status, ticks, wanted] of [['slow', 9, 5], ['freeze', 10, 5], ['blind', 1, 1], ['poison', 9, 9]]) {
    const until = (rank) => { const [e] = of(struck(blow(status, ticks), rank), 'status_apply'); return e.actorStates.m.statusEffects[0].expiresAtTick - e.tick; };
    assert.deepEqual([until('boss'), until('miniboss'), until()], [wanted, ticks, ticks], status);
  }
  const natural = of(struck(made('blow', { type: 'physical_damage', atkMultiplier: 1, applyStatus: 'slow', statusChance: 1 }), 'boss'), 'status_apply')[0];
  assert.equal(natural.actorStates.m.statusEffects[0].expiresAtTick - natural.tick, 20, 'the duration of the catalogue too');
});

test('ground that keeps a status on whoever stands there says nothing to a boss that shrugs it off, tick after tick', () => {
  const storm = made('storm', { type: 'channel', matkMultiplier: 1, durationTicks: 8, intervalTicks: 2, areaRadius: 1, areaCenter: 'target', groundStatus: 'root' }, { damageType: 'magical' });
  const stood = (rank) => fight([hero('h', 5, 3, own(storm), page(line(use('storm')))), monster('m', 5, 6, {}, NONE, rank ? { rank } : {})], { maxTicks: 6 });
  assert.ok(stood().actorsAfter.m.statusEffects.some((s) => s.type === 'root'));
  const boss = stood('boss');
  assert.deepEqual([boss.actorsAfter.m.statusEffects, immunities(boss)], [[], []]);
  assert.ok(of(boss, 'splash').some((e) => e.payload.damage > 0));
});

test('nobody pushes or pulls a mini-boss or a boss', () => {
  for (const rank of ['miniboss', 'boss']) {
    const shot = struck(made('blow', { type: 'physical_push', damagePerRank: 10, pushToRowEnd: true, targetDebuffOnSuccessfulPush: 'violent_shot_slow' }), rank);
    assert.deepEqual([shot.actorsAfter.m.position, shot.actorsAfter.m.statusEffects, of(shot, 'move')], [{ row: 5, column: 6 }, [], []], rank);
    assert.ok(uses(shot, 'blow')[0].payload.damage > 0);
    assert.deepEqual(immunities(shot), [['m', 'push']]);
    const burnt = fight([hero('h', 5, 3, own(ranked('fire_wall', 1, { baseCastTicks: 0 })), page(line(use('fire_wall')))), monster('m', 5, 4, {}, NONE, { rank })], { maxTicks: 3 });
    assert.deepEqual([of(burnt, 'splash').length, of(burnt, 'move').length, immunities(burnt)], [1, 0, [['m', 'push']]]);
    const snare = { ...skill.monster_skill_silk_snare, reaction: { ...skill.monster_skill_silk_snare.reaction, chance: 1 } };
    const hooked = fight([hero('h', 5, 2, { ...own(snare), passiveSkills: [snare.id] }), monster('m', 5, 7, own(made('shot', { type: 'physical_damage', atkMultiplier: 0.1 }, { cooldownTicks: 3 })), page(line(use('shot'))), { rank })], { maxTicks: 15 });
    assert.deepEqual([of(hooked, 'move'), immunities(hooked)], [[], [['m', 'pull']]], 'once per cooldown, not at every blow');
  }
});

test('Steal, Pickpocket and Necromastery leave a rank alone: the line is skipped', () => {
  const loot = { stealTable: [{ itemId: 'mat_meat', weight: 1 }] };
  const steal = made('steal', { type: 'steal', chanceByRank: [1], maxChance: 1 });
  for (const rank of ['miniboss', 'boss', undefined]) {
    const robbed = fight([hero('h', 5, 5, own(steal), page(line(use('steal')))), monster('m', 5, 6, {}, NONE, { ...loot, ...(rank ? { rank } : {}) })]);
    assert.equal(uses(robbed, 'steal').length, rank ? 0 : 1); assert.equal(of(robbed, 'steal').length, rank ? 0 : 1);
    const picked = fight([hero('h', 5, 5, own(made('pick', { type: 'pickpocket', chance: 1 })), page(line(use('pick')))), monster('m', 5, 6, {}, NONE, { inventory: { hp_potion: 1 }, ...(rank ? { rank } : {}) })]);
    assert.equal(uses(picked, 'pick').length > 0, !rank);
    const soul = fight([hero('h', 5, 5, own(ranked('necromastery')), page(line(use('necromastery'), { id: 'foe_has_status', params: { status: 'ko' } }), attack)), monster('m', 5, 6, { hp: 5 }, NONE, { definitionId: 'mon_slime', ...(rank ? { rank } : {}) })]);
    assert.equal(uses(soul, 'necromastery').length, rank ? 0 : 1);
  }
});

test('a skill that is only a status the boss is immune to is skipped, and the next line acts', () => {
  const page2 = page(line(use('hush')), line(use('blow')));
  const go = (rank) => fight([hero('h', 5, 3, own(made('hush', { type: 'apply_status', status: 'silence', durationTicks: 10 }), made('blow', { type: 'physical_damage', atkMultiplier: 1 })), page2), monster('m', 5, 6, {}, NONE, rank ? { rank } : {})], { maxTicks: 1 });
  assert.deepEqual([uses(go('boss'), 'hush').length, uses(go('boss'), 'blow').length], [0, 1]);
  assert.deepEqual([uses(go('miniboss'), 'hush').length, uses(go(), 'hush').length], [1, 1]);
});

test('Execute does half its damage to a boss, armour or not', () => {
  const execute = made('execute', { type: 'physical_damage', atkMultiplier: 8 });
  for (const def of [0, 80]) {
    const dealt = (rank) => uses(struck(execute, rank, { def }), 'execute')[0].payload.damage;
    assert.ok(Math.abs(dealt('boss') - dealt() / 2) <= 1, `${dealt('boss')} of ${dealt()}`);
    assert.equal(dealt('miniboss'), dealt());
  }
});

test('the rank of the catalogue reaches solo fights, raid companions and parties; none has one yet', async () => {
  assert.deepEqual(Object.values(monsters).filter((m) => m.rank !== undefined).map((m) => m.id), []);
  const slime = { ...monsters.mon_slime, hp: 1 }, boss = { ...slime, id: 'mon_b', rank: 'boss' }, mini = { ...slime, id: 'mon_c', rank: 'miniboss' };
  const solo = simulateBattleV2Solo({ ...stats(), characterId: 'c' }, boss, page(attack), 's', { statusEffectDefs: statuses, raidMonsterDefinition: mini });
  assert.deepEqual(solo.v2Input.actors.filter((a) => a.kind === 'monster').map((a) => a.rank), ['boss', 'miniboss']);
  let saved = null;
  const service = Object.create(SharedBattleService.prototype), byId = { mon_b: { ...boss, weight: 1 }, mon_c: mini };
  Object.assign(service, {
    battle: { buildCharacterSnapshot: async () => ({ ...stats(), equippedWeaponTypes: [] }) },
    data: { getItems: () => ({}), getMonsterSkills: () => [], getStatusEffects: () => statusList, getMonstersInMap: () => [byId.mon_b], getMapById: () => ({ monsters: [{ monsterId: 'mon_b', raid: { candidates: [{ monsterId: 'mon_c', chance: 1 }] } }] }),
      getMonsterById: (id) => byId[id], getGlobalItemDrops: () => ({ drops: [] }), getItemById: () => null },
    inventoryMap: async () => ({}), advanceCounters: async () => {}, event: async () => {},
  });
  const repo = { findOneBy: async (where) => ('epoch' in where || 'mapId' in where ? { mapKillCount: 0, epoch: 0 } : null), findBy: async () => [], save: async (x) => x, create: (x) => x };
  const ctx = { now: 0, party: { id: 'p', leaderCharacterId: 'c', mapId: 'map' }, members: [{ characterId: 'c', orderIndex: 0 }], characters: [{ id: 'c', name: 'C', hpCurrent: 10000, spCurrent: 10, lastGrindStance: 'hunting' }],
    manager: { getRepository: () => repo, query: async (sql, args) => { if (sql.startsWith('INSERT INTO shared_battles')) saved = JSON.parse(args.find((a) => typeof a === 'string' && a.startsWith('{"version":2'))); return []; } } };
  // The raid roll is by chance: any seed that brings the companion.
  for (let i = 0; i < 400 && (saved?.actors.length ?? 0) < 3; i++) await service.start(ctx, { dueAt: new Date(0), seed: `r${i}` }).catch((error) => { if (!saved) throw error; });
  assert.deepEqual(saved.actors.filter((a) => a.kind === 'monster').map((a) => a.rank).sort(), ['boss', 'miniboss']);
});

// ---- a player who tries to flee ---------------------------------------------------------
const journal = () => { const said = []; const service = new IdleJournalService({ claimJournalKey: async () => true, appendJournal: async (id, row) => said.push([id, row.message]) }); return { said, service }; };

test('solo: rooted, the flee has 0% and the System feed says why; without roots it says nothing', async () => {
  async function tries(statusEffects) {
    const fightInput = input([hero('character', 5, 4, { statusEffects, canMove: false }), monster('monster', 5, 5, { moveSpeed: 1, moveSpeedBase: 1 }, page(attack))]);
    const now = Date.now(), { said, service: idleJournal } = journal();
    const character = { id: 'c', level: 1, currentMapId: 'field', status: 'grinding', travelIntent: { kind: 'saved-town-teleport', fleeRequested: true, generation: 1 } };
    const battle = { id: 'b', characterId: 'c', monsterId: 'mon_slime', startAt: new Date(now - 2000), endAt: new Date(now + 60000), resolved: false, tickDurationMs: 500, seedUsed: 's',
      startingSnapshot: { snapshot: stats(), inventory: {}, worldMoveSpd: 250 }, log: { header: { engineVersion: 2, v2Input: fightInput }, events: [] } };
    const repo = { findOne: async () => battle, save: async (x) => x, find: async () => [], delete: async () => {} };
    const characters = { findOne: async () => character, save: async (x) => x };
    repo.manager = { transaction: async (work) => work({ getRepository: (e) => (e.name === 'Character' ? characters : e.name === 'InventoryItem' ? { find: async () => [] } : repo) }) };
    const service = Object.create(BattleService.prototype), quiet = () => {};
    Object.assign(service, { characterRepo: characters, battleQueueRepo: repo, getBattleQueue: async () => [battle], getBattleById: async () => battle, buildAuthoritativeBattleSnapshot: async () => ({}), withCharacterQueueLock: async (_id, work) => work(),
      dataService: { getItems: () => ({}), getMonsterSkills: () => [], getStatusEffects: () => statusList, getMonsterById: () => ({ id: 'mon_slime', moveSpd: 1 }) },
      inventoryService: {}, equipmentService: { applyPendingEquipmentChanges: async () => false }, logger: { log: quiet, debug: quiet, warn: quiet }, bullQueue: { getJob: async () => null, add: async () => {} }, idleJournal });
    const outcome = await service.attemptFlee('c', 1, 'b');
    return { outcome, chance: character.travelIntent.fleeLastChancePercent, said };
  }
  const held = await tries([on('root')]);
  assert.deepEqual(held, { outcome: 'failed', chance: 0, said: [['c', 'You are held by roots: there is no way to flee until they let go.']] });
  // The control: nobody held. It gets away (the fight is cancelled), or fails by the roll, and the feed says nothing of roots.
  for (const [free, why] of [[await tries([]), 'no roots'], [await tries([on('root', 2)]), 'roots that are gone by now hold nobody']]) {
    assert.ok(free.outcome === 'cancelled' || (free.outcome === 'failed' && free.chance > 0), `${why}: ${free.outcome} ${free.chance}`);
    assert.deepEqual(free.said.filter(([, text]) => /roots/.test(text)), [], why);
  }
});

test('party: one member held by roots holds the party, whoever the foes are after, and the leader reads who', async () => {
  async function tries(heldId, attempt = 0) {
    const events = [];
    const service = Object.create(SharedBattleService.prototype);
    Object.assign(service, { resolve: async () => true, event: async (_m, id, event, payload) => events.push({ characterId: id, event, payload }) });
    const actors = ['a', 'b'].map((id) => ({ id, name: id.toUpperCase(), team: 'a', snapshot: { moveSpeed: 250, luk: 5 } }));
    const row = { id: 'sb', seed: `s${attempt}`, snapshot: { definitions: { statuses }, actors: [...actors, { id: 'm', team: 'b', snapshot: { moveSpeed: 1 } }] } };
    const state = { actorsAfter: { a: { hp: 9, statusEffects: heldId === 'a' ? [on('root')] : [] }, b: { hp: 9, statusEffects: heldId === 'b' ? [on('root')] : [] }, m: { hp: 9, targetId: 'a', statusEffects: [] } } };
    const escaped = await service.attemptFlee({ now: 1, characters: [], manager: { getRepository: () => ({ save: async (x) => x }) } }, row, state, { id: 'a', fleeAttemptIndex: attempt }, async () => {});
    return { escaped, events };
  }
  for (let i = 0; i < 100; i++) for (const id of ['a', 'b']) assert.equal((await tries(id, i)).escaped, false);
  assert.equal((await Promise.all(Array.from({ length: 100 }, (_, i) => tries(null, i)))).filter((t) => t.escaped).length > 90, true);
  // The worker writes the line, from the outbox event.
  for (const [id, wanted] of [['a', 'You are held by roots: there is no way to flee until they let go.'], ['b', 'B is held by roots: the party cannot flee until they let go.']]) {
    const [event] = (await tries(id)).events, { said, service: idleJournal } = journal(), published = [];
    const battle = Object.assign(Object.create(BattleService.prototype), { idleJournal });
    const worker = Object.create(PartyWorkerService.prototype);
    Object.assign(worker, { running: false, gate: { isLocallyReady: () => true, assertReadyForProcessing: async () => {} }, emptyQueueBackoff: new Map(), logger: { warn() {}, error() {} }, battle, party: { tryAccepted: async () => {}, matchmake: async () => {} }, townRoster: { syncCharacter: async () => {} },
      characters: { getCharacterDtoById: async () => ({ stateVersion: 1 }) }, inventory: { getInventory: async () => [] }, redis: { publish: async (_c, payload) => published.push(JSON.parse(payload)) },
      db: { query: async (sql) => (sql.includes('party_outbox WHERE') ? [{ id: 'e', ...event }] : []) } });
    await worker.pulse();
    assert.deepEqual(said, [['a', wanted]]);
    assert.equal(published[0].status, 'failed');
  }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) { try { await fn(); console.log(`ok   ${name}`); } catch (error) { failed++; console.log(`FAIL ${name}\n     ${String(error.stack ?? error).split('\n').slice(0, 14).join('\n     ')}`); } }
  console.log(`${tests.length - failed}/${tests.length}`);
  if (failed) process.exitCode = 1;
})();
