// Direct-execution Node test: `node apps/api/test/staff-skills.test.js` (after building shared).
// Ice Bolt, Blink, Fire Wall, Frost Heart, and Fire Ball melting three Freeze.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo } = shared;

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const staff = Object.fromEntries(trees.trees.staff.map((skill) => [skill.id, skill]));
const violentShot = trees.trees.bow.find((skill) => skill.id === 'violent_shot');
const catalogSkills = Object.fromEntries(trees.monsterSkills.map((skill) => [skill.id, skill]));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((monster) => [monster.id, monster]));

// ---- fixtures ---------------------------------------------------------------------
/** A skill of the tree at a rank; `now` drops the cast time. */
const at = (skill, rank = 1, o = {}) => ({ ...shared.resolveRankScaledSkill(skill, rank), masteryRank: rank, ...o });
const now = { baseCastTicks: 0 };
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 20, matk: 100, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 0, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const walks = (speed = 100) => ({ moveSpeed: speed, moveSpeedBase: speed, canMove: true });
const page = (...lines) => ({ lines: lines.map(([condition, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [typeof condition === 'string' ? { id: condition } : condition], action })) });
const use = (skillId, skillRank) => ({ id: 'use_skill', params: { skillId, ...(skillRank ? { skillRank } : {}) } });
const drink = (itemId) => ({ id: 'use_item', params: { itemId, target: 'self' } });
const ATTACK = { id: 'attack' };
const NONE = { lines: [] };
const always = (skillId) => page(['always', use(skillId)]);
const mage = (row, column, o = {}, gambits = NONE, id = 'c', inventory = {}) => ({ id, kind: 'character', team: 'a', position: { row, column }, snapshot: stats(o), gambits, inventory });
const rival = (row, column, o = {}, gambits = NONE, id = 'r') => ({ ...mage(row, column, o, gambits, id), team: 'b' });
const attacks = [{ condition: { type: 'always' }, action: { type: 'attack' } }];
const monster = (row, column, o = {}, gambits = NONE, id = 'm', definitionId = 'mon_slime') => ({
  id, definitionId, kind: 'monster', team: 'b', position: { row, column }, gambits, inventory: {}, attackIntervalTicks: 2, snapshot: stats(o),
});
const items = { potion: { id: 'potion', type: 'consumable', alchemyCategory: 'potions', cooldownInSeconds: 1, effect: { type: 'heal_hp', amount: 50 } } };
const input = (actors, { seed = 's', maxTicks = 40, extraSkills = {}, statusDefs = statuses, ...rest } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: { ...catalogSkills, ...extraSkills }, statuses: statusDefs }, actors, ...rest,
});
const fight = (actors, options) => checked(simulateBattleV2(input(actors, options)));
/** Every event of every fight here: nobody outside the grid, no two living units on one cell. */
function checked(result) {
  for (const e of result.events) {
    const cells = Object.values(e.actorStates).filter((s) => s.hp > 0).map((s) => s.position);
    for (const p of cells) assert.ok(p.row >= 0 && p.row < 10 && p.column >= 0 && p.column < 10, `tick ${e.tick}: outside the grid`);
    assert.equal(new Set(cells.map((p) => `${p.row}:${p.column}`)).size, cells.length, `tick ${e.tick}: two units on one cell`);
  }
  return result;
}
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId, actorId = null) => of(result, 'use_skill', actorId).filter((e) => e.payload.skillId === skillId);
const burns = (result, unit = null) => of(result, 'splash').filter((e) => e.payload.skillId === 'fire_wall' && (!unit || e.targetIds[0] === unit));
const moves = (result, reason, unit = null) => of(result, 'move').filter((e) => e.payload.reason === reason && (!unit || e.targetIds[0] === unit));
const ended = (result, statusId) => of(result, 'status_expire').filter((e) => e.payload.statusId === statusId);
const applied = (result, statusId) => of(result, 'status_apply').filter((e) => e.payload.statusId === statusId);
const running = (type, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...o });
const freeze = (n) => Array.from({ length: n }, () => running('freeze'));
const frozen = (ticks = 1000) => running('frost_heart', { expiresAtTick: ticks, sourceSkillId: 'frost_heart' });
const cell = (row, column) => ({ row, column });
const distance = (a, b) => Math.max(Math.abs(a.row - b.row), Math.abs(a.column - b.column));
const near = (value, base, message) => assert.ok(value >= Math.floor(base * 0.85) && value <= Math.ceil(base * 1.15), `${message}: ${value} around ${base}`);
/** Average direct damage over some seeds (the variance is symmetrical). */
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const wall = (rank = 1, o = {}) => at(staff.fire_wall, rank, { ...now, ...o });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- catalogue --------------------------------------------------------------------
test('catalogue: numbers, flags, texts and icons', () => {
  const pick = (skill, ...keys) => keys.map((key) => skill[key]);
  assert.deepEqual(pick(staff.ice_bolt, 'element', 'baseCastTicks', 'cooldownTicks', 'spCostPerRank'), ['water', 8, 2, 10]);
  assert.deepEqual([1, 2].map((r) => at(staff.blink, r).cooldownTicks), [60, 40]);
  assert.deepEqual([at(staff.blink, 2).spCost, staff.blink.baseCastTicks], [30, 0]);
  assert.deepEqual([1, 2, 3, 4].map((r) => at(staff.fire_wall, r).spCost), [40, 50, 60, 70]);
  assert.deepEqual(pick(staff.fire_wall, 'baseCastTicks', 'cooldownTicks', 'element'), [6, 80, 'fire']);
  assert.deepEqual([1, 2, 3, 4, 5].map((r) => at(staff.frost_heart, r).spCost), [20, 25, 30, 35, 40]);
  assert.deepEqual(pick(staff.frost_heart, 'baseCastTicks', 'cooldownTicks'), [0, 120]);
  const heart = statuses.frost_heart;
  assert.deepEqual([heart.immuneToDamage, heart.untouchableByPush, heart.blocksActions, heart.untargetable], [true, true, 'all', undefined]);
  assert.ok(heart.description && heart.locales['pt-BR'].description);
  assert.ok(fs.existsSync(path.join(root, 'apps/frontend/assets/ui/status/frost_heart.svg')), 'icon');
  const conditions = JSON.parse(JSON.stringify(read('gambit_catalog.json').conditions)).flatMap((group) => [group, ...(group.conditions ?? [])]);
  const values = (id) => conditions.find((c) => c.id === id).params[0].values;
  for (const id of ['ally_has_status', 'ally_missing_status', 'foe_has_status', 'foe_missing_status']) assert.ok(values(id).includes('frost_heart'), id);
  // Inside the ice nothing is chosen: a line about oneself could never fire.
  assert.ok(!values('self_has_status').includes('frost_heart'));
  for (const file of ['skill_trees.json', 'status_effects.json', 'gambit_catalog.json']) assert.deepEqual(read(file), read(`apps/frontend/public/data/${file}`), `${file} mirror`);
});

// ---- Ice Bolt ---------------------------------------------------------------------
test('Ice Bolt: 0.6 x MATK + 15 x rank of Water, one Freeze per hit, up to three', () => {
  for (const rank of [1, 3, 5]) {
    const hits = Array.from({ length: 40 }, (_, i) => {
      const result = fight([mage(5, 2, own(at(staff.ice_bolt, rank)), always('ice_bolt')), monster(5, 8)], { seed: `i${i}`, maxTicks: 9 });
      const [hit] = uses(result, 'ice_bolt');
      assert.deepEqual([hit.tick, hit.payload.spSpent, hit.payload.cooldown.durationTicks], [8, 10 * rank, 3]);
      assert.equal(applied(result, 'freeze').length, 1, 'one Freeze per hit');
      return hit.payload.damage;
    });
    const base = 60 + 15 * rank;
    hits.forEach((value) => near(value, base, `rank ${rank}`));
    assert.ok(Math.abs(mean(hits) - base) < base * 0.05, `rank ${rank}: mean ${mean(hits)}`);
  }
  const onFire = fight([mage(5, 2, own(at(staff.ice_bolt, 5)), always('ice_bolt')), monster(5, 8, { element: 'fire' })], { maxTicks: 9 });
  const plain = fight([mage(5, 2, own(at(staff.ice_bolt, 5)), always('ice_bolt')), monster(5, 8)], { maxTicks: 9 });
  assert.ok(uses(onFire, 'ice_bolt')[0].payload.damage > uses(plain, 'ice_bolt')[0].payload.damage * 1.3, 'Water against Fire');
  const quick = fight([mage(5, 2, own(at(staff.ice_bolt, 1, { baseCastTicks: 0, cooldownTicks: 0 })), always('ice_bolt')), monster(5, 8)], { maxTicks: 8 });
  assert.equal(Math.max(...quick.events.map((e) => e.actorStates.m.statusEffects.filter((s) => s.type === 'freeze').length)), 3);
});

// ---- Fire Ball melts --------------------------------------------------------------
test('a mage alone gathers 3 Freeze, which last 15 s each; a fast enough one (200 of Cast Time Reduction) melts them with its next Fire Ball', () => {
  const bolt = at(staff.ice_bolt, 5), ball = at(staff.fire_ball, 5, { effect: { ...staff.fire_ball.effect, burnChance: 0 } });
  const lines = page([{ id: 'foe_has_status', params: { status: 'freeze', stacks: 3 } }, use('fire_ball')], ['always', use('ice_bolt')]);
  // 11 ticks from one Ice Bolt to the next with no CTR: the third lands with the other two still there.
  const slowest = fight([mage(5, 2, own(bolt), always('ice_bolt')), monster(5, 8)], { maxTicks: 31 });
  assert.deepEqual([uses(slowest, 'ice_bolt').map((e) => e.tick), slowest.actorsAfter.m.statusEffects.filter((s) => s.type === 'freeze').length], [[8, 19, 30], 3]);
  const quick = { castTimeReduction: 200 };
  for (const seed of ['a', 'b', 'c']) {
    const result = fight([mage(5, 2, { ...own(bolt, ball), ...quick }, lines), monster(5, 8)], { seed, maxTicks: 60 });
    const [melt] = uses(result, 'fire_ball');
    const frozenAt = applied(result, 'freeze').filter((e) => e.tick < melt.tick).map((e) => e.tick);
    assert.equal(frozenAt.length, 3); assert.ok(melt.tick - frozenAt[0] < 30, `${frozenAt} then ${melt.tick}`);
    // The same roll of the same tick, by a Fire Ball that melts nothing.
    const plain = fight([mage(5, 2, { ...own(bolt, { ...ball, effect: { ...ball.effect, consumeStatus: undefined } }), ...quick }, lines), monster(5, 8)], { seed, maxTicks: 60 });
    assert.equal(uses(plain, 'fire_ball')[0].tick, melt.tick);
    assert.ok(Math.abs(melt.payload.damage / uses(plain, 'fire_ball')[0].payload.damage - 1.3) < 0.01);
    assert.equal(ended(result, 'freeze')[0].tick, melt.tick);
    assert.ok(!melt.actorStates.m.statusEffects.some((s) => s.type === 'freeze'));
  }
  // Untouched, one stack stands for 30 ticks. The monsters' Ice Bolt keeps the 10 of the catalogue.
  const single = fight([mage(5, 2, own(at(staff.ice_bolt, 1, { ...now, cooldownTicks: 1000 })), always('ice_bolt')), monster(5, 8)], { maxTicks: 40 });
  assert.deepEqual([applied(single, 'freeze')[0].tick, ended(single, 'freeze')[0].tick], [0, 30]);
  assert.deepEqual([catalogSkills.monster_skill_ice_bolt.effect.statusDurationTicks, statuses.freeze.statusDurationTicks], [undefined, 10]);
});
test('Fire Ball on 3 Freeze: +30% and the Freeze is gone; on 2, nothing special', () => {
  const ball = (o = {}) => own(at(staff.fire_ball, 5, { ...now, effect: { ...staff.fire_ball.effect, burnChance: 0, ...o } }));
  const shot = (stacks, seed = 's', o = {}, status = []) => fight([mage(5, 2, ball(o), always('fire_ball')), monster(5, 8, { statusEffects: [...freeze(stacks), ...status] })], { seed, maxTicks: 1 });
  const damage = (result) => uses(result, 'fire_ball')[0].payload.damage;
  const left = (result) => result.actorsAfter.m.statusEffects.map((s) => s.type);
  for (const seed of ['a', 'b', 'c', 'd']) {
    const plain = damage(shot(0, seed));
    assert.equal(damage(shot(2, seed)), plain);
    assert.ok(Math.abs(damage(shot(3, seed)) / plain - 1.3) < 0.01, `${damage(shot(3, seed))} / ${plain}`);
  }
  assert.deepEqual(left(shot(2)), ['freeze', 'freeze']);
  assert.deepEqual(left(shot(3, 's', {}, [running('slow')])), ['slow'], 'only the Freeze is spent');
  assert.equal(ended(shot(3), 'freeze').length, 1, 'said once');
  assert.equal(ended(shot(2), 'freeze').length, 0);
  // A battle frozen before this carries the old effect.
  const old = { consumeStatus: undefined, consumeStacks: undefined, consumeMultiplier: undefined };
  assert.equal(damage(shot(3, 'a', old)), damage(shot(0, 'a')));
  assert.equal(left(shot(3, 'a', old)).length, 3);
});

// ---- Blink ------------------------------------------------------------------------
const blink = (rank = 1) => own(at(staff.blink, rank));
test('Blink: the free cell whose nearest foe is farthest, ties by row then column', () => {
  const one = fight([mage(5, 4, blink(), always('blink')), monster(5, 5)], { maxTicks: 1 });
  assert.deepEqual(one.actorsAfter.c.position, cell(0, 0), '(0..9, 0) are all 5 away: the first row wins');
  const [use1] = uses(one, 'blink');
  assert.deepEqual([use1.payload.spSpent, use1.payload.cooldown.durationTicks], [30, 61]);
  assert.deepEqual(of(one, 'move').map((e) => [e.payload.reason, e.payload.from, e.payload.to]), [['blink', cell(5, 4), cell(0, 0)]]);
  assert.equal(uses(fight([mage(5, 4, blink(2), always('blink')), monster(5, 5)], { maxTicks: 1 }), 'blink')[0].payload.cooldown.durationTicks, 41);
  // Against several foes, checked by brute force.
  for (const foes of [[[2, 2], [7, 7]], [[0, 0], [9, 9], [0, 9]], [[5, 5], [5, 6], [4, 1]], [[9, 0]]]) {
    const actors = [mage(4, 4, blink(), always('blink')), ...foes.map(([row, column], i) => monster(row, column, {}, NONE, `m${i}`)), mage(0, 5, {}, NONE, 'ally')];
    const taken = new Set(actors.map((a) => `${a.position.row}:${a.position.column}`));
    let best = null, far = -1;
    for (let row = 0; row < 10; row++) for (let column = 0; column < 10; column++) {
      const d = Math.min(...foes.map(([r, c]) => distance(cell(row, column), cell(r, c))));
      if (!taken.has(`${row}:${column}`) && d > far) { best = cell(row, column); far = d; }
    }
    assert.deepEqual(fight(actors, { maxTicks: 1 }).actorsAfter.c.position, best, JSON.stringify(foes));
  }
});

test('Blink in a corner: out of a full ring; already the farthest, the line is skipped and nothing is spent', () => {
  const ring = [[0, 1], [1, 0], [1, 1]].map(([row, column], i) => monster(row, column, {}, NONE, `m${i}`));
  const out = fight([mage(0, 0, blink(), always('blink')), ...ring], { maxTicks: 1 });
  assert.deepEqual(out.actorsAfter.c.position, cell(0, 9));
  const far = fight([mage(9, 9, blink(), page(['always', use('blink')], ['always', ATTACK])), monster(0, 0)], { maxTicks: 3 });
  assert.equal(uses(far, 'blink').length, 0);
  assert.deepEqual([far.actorsAfter.c.sp, far.actorsAfter.c.position], [1000, cell(9, 9)]);
  const packed = [];
  for (let i = 0; i < 9; i++) packed.push(mage(9, i, {}, NONE, `a${i}`), monster(0, i, {}, NONE, `m${i}`));
  assert.ok(fight([mage(0, 9, blink(), always('blink')), ...packed], { maxTicks: 1 }).actorsAfter.c.position.row > 0, 'a full field is no crash');
  // It cannot see an invisible foe, so it does not run from one.
  const unseen = fight([mage(5, 4, blink(), always('blink')), rival(5, 5, { statusEffects: [running('invisible')] })], { maxTicks: 2 });
  assert.equal(uses(unseen, 'blink').length, 0);
});

test('Blink while Silk Snare recharges: out of reach and not dragged back until it is ready again', () => {
  const snare = catalogSkills.monster_skill_silk_snare;
  const sure = { ...snare, reaction: { ...snare.reaction, chance: 1 } };
  const spider = (cooldowns) => monster(5, 5, { passiveSkills: [snare.id], skillDefs: { [snare.id]: sure }, cooldowns }, NONE, 'm', 'mon_giantspider');
  const zap = at(staff.ice_bolt, 1, { baseCastTicks: 0, cooldownTicks: 0 });
  const lines = page(['foe_in_range', use('blink')], ['always', use('ice_bolt')]); lines.lines[0].conditions[0].params = { value: 0 };
  const result = fight([mage(5, 4, own(at(staff.blink, 1), zap), lines), spider({ 'skill:monster_skill_silk_snare': 15 })], { extraSkills: { [snare.id]: sure }, maxTicks: 18 });
  assert.equal(uses(result, 'blink')[0].tick, 0);
  const [pull] = moves(result, 'pull');
  assert.equal(pull.tick, 14, 'the first hit after its recharge');
  assert.equal(distance(pull.payload.to, cell(5, 5)), 1);
});

// ---- Fire Wall --------------------------------------------------------------------
const casts = (rank = 1, o = {}) => ({ ...own(wall(rank, { cooldownTicks: 1000 })), ...o });
test('Fire Wall: three cells on the side facing the target, for 16/18/20/22 ticks', () => {
  const cellsFor = (row, column, targetRow, targetColumn) => of(fight([mage(row, column, casts(), always('fire_wall')), monster(targetRow, targetColumn)], { maxTicks: 1 }), 'ground_start')[0].payload.cells;
  assert.deepEqual(cellsFor(5, 4, 5, 8), [cell(4, 5), cell(5, 5), cell(6, 5)]);
  assert.deepEqual(cellsFor(5, 4, 4, 0), [cell(4, 3), cell(5, 3), cell(6, 3)]);
  assert.deepEqual(cellsFor(5, 4, 9, 6), [cell(6, 3), cell(6, 4), cell(6, 5)]);
  assert.deepEqual(cellsFor(5, 4, 1, 3), [cell(4, 3), cell(4, 4), cell(4, 5)]);
  assert.deepEqual(cellsFor(5, 4, 6, 5), [cell(4, 5), cell(5, 5), cell(6, 5)], 'on the diagonal it still covers the foe');
  assert.deepEqual(cellsFor(0, 4, 0, 8), [cell(0, 5), cell(1, 5)], 'cells outside the grid are left out');
  [16, 18, 20, 22].forEach((ticks, i) => {
    const result = fight([mage(5, 0, casts(i + 1), always('fire_wall')), monster(5, 9)], { maxTicks: 30 });
    const [start] = of(result, 'ground_start'), [end] = of(result, 'ground_end');
    assert.deepEqual([start.tick, start.payload.expiresAtTick, end.tick, start.actorId], [0, ticks, ticks, 'c']);
    assert.equal(end.payload.groundId, start.payload.groundId);
    assert.equal(uses(result, 'fire_wall')[0].payload.spSpent, 40 + 10 * i);
  });
  const slow = fight([mage(5, 0, own(at(staff.fire_wall)), always('fire_wall')), monster(5, 9)], { maxTicks: 100 });
  assert.deepEqual(uses(slow, 'fire_wall').map((e) => e.tick), [6, 93], 'cast 6, then 80 of cooldown');
});

test('a foe already beside the caster burns and goes back 2 cells; 0.2 x MATK + 10 x rank', () => {
  for (const rank of [1, 4]) {
    const result = fight([mage(5, 4, casts(rank, { matk: 500 }), always('fire_wall')), monster(4, 5, {}, NONE, 'm1'), monster(5, 5, {}, NONE, 'm2'), monster(5, 6, {}, NONE, 'behind')], { maxTicks: 12 });
    assert.equal(burns(result).length, 2, 'the one behind the wall is not touched');
    burns(result).forEach((e) => { near(e.payload.damage, 100 + 10 * rank, `rank ${rank}`); assert.deepEqual([e.actorId, e.payload.damageType], ['c', 'magical']); });
    assert.deepEqual(result.actorsAfter.m1.position, cell(4, 7));
    assert.deepEqual(result.actorsAfter.m2.position, cell(5, 5), 'a unit right behind stops it');
    assert.deepEqual(moves(result, 'knockback').map((e) => [e.targetIds[0], e.payload.from, e.payload.to, e.payload.sourceSkillId]), [['m1', cell(4, 5), cell(4, 7), 'fire_wall']]);
    assert.equal(uses(result, 'fire_wall').length, 1, 'one use for the mastery, however many burn');
  }
  const edge = fight([mage(5, 7, casts(), always('fire_wall')), monster(5, 8)], { maxTicks: 1 });
  assert.deepEqual(edge.actorsAfter.m.position, cell(5, 9), 'the edge stops it');
  const wet = fight([mage(5, 4, casts(1, { matk: 500 }), always('fire_wall')), monster(5, 5, { element: 'water' })], { maxTicks: 1 });
  near(burns(wet)[0].payload.damage, 110 * 0.75, 'fire against water');
  // Back to the edge: it burns once and stays, until it steps into the fire again or the fire is out.
  const stuck = fight([mage(5, 8, casts(4), always('fire_wall')), monster(5, 9, walks(100), attacks)], { maxTicks: 30 });
  assert.deepEqual([burns(stuck).length, moves(stuck, 'knockback').length, stuck.actorsAfter.m.position], [1, 0, cell(5, 9)]);
});

test('a foe walking into it burns and goes back, again and again; it does not walk around', () => {
  const result = fight([mage(5, 4, { ...casts(4), hp: 100000 }, always('fire_wall')), monster(5, 8, walks(100), attacks)], { maxTicks: 40 });
  const expires = of(result, 'ground_start')[0].payload.expiresAtTick;
  const touched = burns(result, 'm');
  assert.ok(touched.length >= 2 && touched.length <= 4, `${touched.length} touches in 11 s`);
  assert.equal(moves(result, 'knockback', 'm').length, touched.length);
  for (const e of moves(result, 'knockback', 'm')) assert.deepEqual([e.payload.from, e.payload.to], [cell(5, 6), cell(5, 8)]);
  const inside = result.events.filter((e) => e.tick < expires).map((e) => e.actorStates.m.position);
  assert.ok(inside.every((p) => p.row === 5 && p.column > 5), 'always the straight way, never through the wall');
  assert.equal(of(result, 'attack', 'm').filter((e) => e.tick < expires).length, 0);
  assert.ok(of(result, 'attack', 'm').length > 0, 'and it arrives once the fire is out');
  // Slowed, it touches it fewer times.
  const slowed = fight([mage(5, 4, casts(4), always('fire_wall')), monster(5, 8, { ...walks(100), statusEffects: [running('heavy_slow')] }, attacks)], { maxTicks: 40 });
  assert.ok(burns(slowed, 'm').length < touched.length);
});

test('allies pass; ranged foes are not affected at range', () => {
  const lines = page(['always', use('fire_wall')]);
  const ally = mage(5, 2, walks(200), page(['always', ATTACK]), 'd');
  const archer = monster(5, 9, { basicAttackRange: 6, basicAttackDamageType: 'ranged', combatStyle: 'ranged' }, attacks);
  const result = fight([mage(4, 3, casts(4), lines), ally, archer], { maxTicks: 20 });
  assert.equal(burns(result).length, 0);
  assert.ok(result.actorsAfter.d.position.column > 4, 'the ally crossed it');
  assert.ok(result.events.some((e) => e.tick < 22 && e.actorStates.d.position.column === 4), 'standing in the fire on the way');
  assert.ok(of(result, 'attack', 'm').length > 5);
});

test('it interrupts the cast of whoever it pushes, and an escape being prepared', () => {
  const bolt = { id: 'bolt', target: 'foe', spCost: 10, cooldownTicks: 20, baseCastTicks: 12, ranged: true, maxRange: 9, damageType: 'magical', effect: { type: 'magic_damage' } };
  const caster = [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'bolt' } }];
  const mine = page([{ id: 'foe_casting' }, use('fire_wall')]);
  const result = fight([mage(5, 4, casts(), mine), monster(5, 5, own(bolt), caster)], { extraSkills: { bolt }, maxTicks: 10 });
  assert.deepEqual(of(result, 'cast_interrupted', 'm').map((e) => e.payload), [{ type: 'cast_interrupted', skillId: 'bolt', cause: 'displaced' }]);
  assert.equal(uses(result, 'bolt').length, 0);
  // Nowhere to go: burned, not moved, and the cast goes on.
  const stuck = fight([mage(5, 8, casts(), mine), monster(5, 9, own(bolt), caster)], { extraSkills: { bolt }, maxTicks: 14 });
  assert.deepEqual([burns(stuck).length, moves(stuck, 'knockback').length, uses(stuck, 'bolt').length], [1, 0, 1]);
  const runs = [{ condition: { type: 'always' }, action: { type: 'flee', prepareTicks: 6 } }];
  const flees = fight([mage(5, 4, own(at(staff.fire_wall, 1, { baseCastTicks: 2 })), always('fire_wall')), monster(5, 5, walks(400), runs)], { maxTicks: 12 });
  assert.deepEqual(of(flees, 'flee_cancel', 'm').map((e) => [e.tick, e.payload.cause]), [[2, 'displaced']]);
  assert.equal(flees.escapedActorIds, undefined);
});

test('Silk Snare drags its attacker across the fire: only its foes burn', () => {
  const snare = catalogSkills.monster_skill_silk_snare;
  const sure = { ...snare, reaction: { ...snare.reaction, chance: 1 } };
  const lines = page(['always', use('fire_wall')], ['always', use('ice_bolt')]);
  const actors = [mage(5, 2, own(wall(4, { cooldownTicks: 1000 }), at(staff.ice_bolt, 1, { ...now, cooldownTicks: 1000 })), lines),
    monster(5, 6, { passiveSkills: [snare.id], skillDefs: { [snare.id]: sure } }, NONE, 'm', 'mon_giantspider')];
  const result = fight(actors, { extraSkills: { [snare.id]: sure }, maxTicks: 10 });
  assert.equal(moves(result, 'pull', 'c').length, 1);
  assert.equal(burns(result).length, 0);
  // Dragged into the enemy's fire it does burn, and is thrown on the way that wall faces.
  const slowed = { id: 'foe_has_status', params: { status: 'slow' } };
  const spider = monster(5, 5, { statusEffects: [running('slow')], passiveSkills: [snare.id], skillDefs: { [snare.id]: sure } }, NONE, 'm', 'mon_giantspider');
  const foeWall = fight([mage(5, 2, own(at(staff.ice_bolt, 1, { baseCastTicks: 2, cooldownTicks: 1000 })), page([slowed, use('ice_bolt')])), rival(4, 5, casts(4), always('fire_wall')), spider], { extraSkills: { [snare.id]: sure }, maxTicks: 3 });
  assert.deepEqual(of(foeWall, 'move').map((e) => [e.payload.reason, e.payload.to]), [['pull', cell(5, 4)], ['knockback', cell(5, 2)]]);
  assert.equal(burns(foeWall, 'c').length, 1);
});

test('two mages: pushed by one wall into the other it burns in both, once each per tick, and the fight goes on', () => {
  // Walls facing each other two cells apart: the foe is thrown from one into the other and back.
  const second = mage(5, 8, casts(4), always('fire_wall'), 'd');
  const actors = [mage(5, 4, casts(4), always('fire_wall')), second, monster(5, 6, walks(100), attacks)];
  const result = fight(actors, { maxTicks: 40 });
  const perTick = {}; for (const e of burns(result, 'm')) { const key = `${e.tick}:${e.actorId}`; perTick[key] = (perTick[key] ?? 0) + 1; }
  assert.ok(Object.keys(perTick).some((key) => key.endsWith(':c')) && Object.keys(perTick).some((key) => key.endsWith(':d')));
  assert.ok(Object.values(perTick).every((n) => n === 1), JSON.stringify(perTick));
  assert.equal(result.termination, 'limit');
  assert.deepEqual(replayBattleV2(input(actors, { maxTicks: 40 }), 12).events, result.events.filter((e) => e.tick <= 12), 'a replay stops with the same events');
  // Both walls on the same cells: a touch is a touch of both, once each.
  const same = fight([mage(5, 4, casts(4), always('fire_wall')), mage(4, 4, casts(4), always('fire_wall'), 'd'), monster(5, 9, walks(100), attacks)], { maxTicks: 22 });
  const touches = {}; for (const e of burns(same, 'm')) (touches[e.tick] ??= []).push(e.actorId);
  assert.ok(Object.keys(touches).length > 0);
  for (const [tick, by] of Object.entries(touches)) assert.deepEqual(by.sort(), ['c', 'd'], `tick ${tick}`);
});

test('a push from another skill can throw a foe into the wall', () => {
  const shot = at(violentShot, 1, now);
  const pushed = fight([mage(5, 6, casts(4), always('fire_wall')), mage(5, 0, own(shot), page([{ id: 'foe_has_status', params: { status: 'slow' } }, use('violent_shot')]), 'archer'),
    monster(5, 2, { statusEffects: [running('slow')] })], { maxTicks: 3 });
  // Wall at column 5, facing column 2: the arrow throws the foe right to it.
  assert.deepEqual(moves(pushed, 'push', 'm').map((e) => e.payload.to), [cell(5, 5)]);
  assert.equal(burns(pushed, 'm').length, 1);
  assert.deepEqual(moves(pushed, 'knockback', 'm').map((e) => e.payload.to), [cell(5, 3)]);
});

test('a push from another skill stops at the first wall in its way, which the foe then meets', () => {
  const shot = at(violentShot, 1, { baseCastTicks: 1 });
  // From column 2 towards 9, with nobody in the way; the arrow leaves once the wall is up.
  const shove = (team) => fight([{ ...mage(4, 6, casts(4), always('fire_wall')), team }, mage(5, 0, own(shot), page([{ id: 'foe_has_status', params: { status: 'slow' } }, use('violent_shot')]), 'archer'),
    monster(5, 2, { statusEffects: [running('slow')] })], { maxTicks: 3 });
  const pushed = shove('a');
  assert.deepEqual(of(pushed, 'ground_start')[0].payload.cells.filter((c) => c.row === 5), [cell(5, 5)]);
  assert.deepEqual(moves(pushed, 'push', 'm').map((e) => e.payload.to), [cell(5, 5)]);
  assert.equal(burns(pushed, 'm').length, 1);
  assert.deepEqual(moves(pushed, 'knockback', 'm').map((e) => e.payload.to), [cell(5, 3)]);
  // Its own side's wall does not stop it.
  assert.deepEqual(moves(shove('b'), 'push', 'm').map((e) => e.payload.to), [cell(5, 9)]);
});

test('a storm over a wall: the foe walking in takes both, on its feet and thrown back', () => {
  const storm = own(at(staff.blizzard, 4, now));
  const result = fight([mage(5, 4, casts(4), always('fire_wall')), mage(0, 4, storm, always('blizzard'), 'd'), monster(5, 6, walks(100), attacks)], { maxTicks: 14 });
  const areas = of(result, 'ground_start').map((e) => new Set(e.payload.cells.map((c) => `${c.row}:${c.column}`)));
  assert.ok(areas.length === 2 && [...areas[0]].some((c) => areas[1].has(c)), 'they share cells');
  assert.ok(burns(result, 'm').length > 0 && moves(result, 'knockback', 'm').length > 0);
  assert.ok(of(result, 'splash', 'd').length > 0 && applied(result, 'blizzard').length > 0);
});

test('whoever is revived on an enemy wall meets it', () => {
  const tea = { tea: { id: 'tea', type: 'consumable', effect: { type: 'revive_ally', hpPercent: 50, spPercent: 0 } } };
  // The fallen lies at (5, 5), where the wall goes up; its friend revives it from far away.
  const healer = { ...rival(0, 9, {}, page([{ id: 'ally_has_status', params: { status: 'ko' } }, { id: 'use_item', params: { itemId: 'tea', target: 'ally' } }]), 'healer'), inventory: { tea: 1 } };
  const result = simulateBattleV2({ ...input([mage(5, 6, casts(4), always('fire_wall')), rival(5, 5, { hp: 0, maxHp: 1000 }, NONE, 'fallen'), healer, monster(5, 2, {}, NONE, 'bait')], { maxTicks: 6 }), definitions: { ...input([]).definitions, items: tea } });
  const back = of(result, 'revive')[0], fire = of(result, 'ground_start')[0];
  assert.ok(back && fire && back.tick >= fire.tick && back.tick <= 6, 'revived while the wall stands');
  assert.deepEqual(burns(result, 'fallen').map((e) => e.tick), [back.tick]);
  assert.equal(of(result, 'use_item')[0].payload.healAmount, 500, 'the item healed what it heals');
  assert.equal(moves(result, 'knockback', 'fallen').length, 1);
});

test('the caster falls: the wall burns out its time; it can win the fight', () => {
  const last = fight([mage(5, 4, { ...casts(4), hp: 1 }, always('fire_wall')), mage(9, 0, {}, NONE, 'd'), monster(5, 9, { basicAttackRange: 9, basicAttackDamageType: 'ranged', combatStyle: 'ranged' }, attacks),
    monster(5, 7, walks(100), attacks, 'm2')], { maxTicks: 30 });
  const fallen = of(last, 'ko', 'c')[0].tick;
  assert.equal(of(last, 'ground_end')[0].tick, 22);
  assert.ok(fallen < 6);
  // Whoever walks through it afterwards still burns.
  const later = fight([mage(5, 4, { ...casts(4), statusEffects: [running('poison', { damagePerTick: 1e6, damageIntervalTicks: 2, nextDamageAtTick: 2, damageType: 'pure' })] }, always('fire_wall')),
    mage(5, 3, {}, NONE, 'd'), monster(5, 8, walks(100), attacks)], { maxTicks: 30 });
  assert.equal(of(later, 'ko', 'c')[0].tick, 2);
  assert.ok(burns(later, 'm').some((e) => e.tick > 2 && e.actorId === 'c'));
  const kill = fight([mage(5, 4, casts(4), always('fire_wall')), monster(5, 7, { ...walks(100), hp: 5 }, attacks)], { maxTicks: 30 });
  assert.equal(kill.termination, 'victory');
  assert.equal(of(kill, 'ko', 'm').length, 1);
  assert.equal(moves(kill, 'knockback').length, 0, 'a body is not pushed');
});

test('an invisible foe that walks into it is burned and revealed', () => {
  const result = fight([mage(5, 4, casts(4), page([{ id: 'foe_has_status', params: { status: 'slow' } }, use('fire_wall')])), monster(5, 9, { statusEffects: [running('slow')] }), rival(3, 5, { ...walks(200), statusEffects: [running('invisible')] }, NONE, 'r')], { maxTicks: 1 });
  assert.equal(burns(result, 'r').length, 0, 'beside the wall is not in it');
  const inside = fight([mage(5, 4, casts(4), page([{ id: 'foe_has_status', params: { status: 'slow' } }, use('fire_wall')])), monster(5, 9, { statusEffects: [running('slow')] }), rival(4, 5, { statusEffects: [running('invisible')] }, NONE, 'r')], { maxTicks: 1 });
  assert.equal(burns(inside, 'r').length, 1);
  assert.equal(ended(inside, 'invisible')[0].payload.revealed, true);
});

// ---- Frost Heart ------------------------------------------------------------------
const heart = (rank = 1, o = {}) => ({ ...own(at(staff.frost_heart, rank)), ...o });
test('Frost Heart: 8/12/16/20/24 ticks; no attack, skill, potion or step meanwhile', () => {
  [8, 12, 16, 20, 24].forEach((ticks, i) => {
    const strike = { id: 'strike', target: 'foe', spCost: 0, cooldownTicks: 0, baseCastTicks: 0, ranged: true, maxRange: 9, damageType: 'physical', effect: { type: 'physical_damage' } };
    const lines = page(['foe_targeting_self', use('frost_heart')], ['always', drink('potion')], ['always', use('strike')], ['always', ATTACK]);
    const result = fight([mage(5, 4, { ...own(at(staff.frost_heart, i + 1), strike), ...walks(200), hp: 500 }, lines, 'c', { potion: 99 }), monster(5, 7, walks(50), attacks)], { maxTicks: 60 });
    const [cast] = uses(result, 'frost_heart'), [end] = ended(result, 'frost_heart');
    assert.equal(end.tick - cast.tick, ticks);
    assert.deepEqual([cast.payload.spSpent, cast.payload.cooldown.durationTicks], [20 + 5 * i, 121], 'the recharge counts from the cast');
    const during = result.events.filter((e) => e.actorId === 'c' && e.tick > cast.tick && e.tick < end.tick);
    assert.deepEqual(during.map((e) => e.action), [], 'nothing at all');
    assert.ok(result.events.some((e) => e.actorId === 'c' && e.tick >= end.tick && ['use_skill', 'use_item', 'attack'].includes(e.action)), 'back in the fight');
  });
});

test('Frost Heart: no damage from blows, area, reflection, bombs or damage over time; what is aimed at it is spent', () => {
  const venom = running('poison', { damagePerTick: 40, damageIntervalTicks: 5, nextDamageAtTick: 5, damageType: 'magic', expiresAtTick: 26 });
  const burn = running('burn', { damagePerTick: 40, damageIntervalTicks: 5, nextDamageAtTick: 5, expiresAtTick: 26 });
  const slam = { id: 'slam', target: 'foe', spCost: 10, cooldownTicks: 6, baseCastTicks: 2, damageType: 'physical', effect: { dmgMult: 1, areaRadius: 1 } };
  const mixed = [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'slam' } }, ...attacks];
  const inside = { hp: 700, statusEffects: [frozen(20), { ...venom }, { ...burn }, running('magic_barrier', { absorbRemaining: 50 })], cooldowns: { 'skill:blink': 12 } };
  const result = fight([mage(5, 4, inside, NONE), mage(4, 4, {}, NONE, 'd'), monster(5, 5, own(slam), mixed)], { extraSkills: { slam }, maxTicks: 40 });
  const during = result.events.filter((e) => e.tick < 20);
  assert.ok(during.every((e) => e.actorStates.c.hp === 700), 'HP never drops');
  const aimed = during.filter((e) => ['attack', 'use_skill', 'splash'].includes(e.action) && e.targetIds[0] === 'c');
  assert.ok(aimed.length > 3 && aimed.every((e) => e.payload.damage === 0 && e.payload.immune === true && e.payload.hit === true));
  assert.ok(result.actorsAfter.m.sp < 1000, 'the foe paid for its skills');
  assert.equal(during.filter((e) => e.action === 'status_tick').length, 0, 'no line about damage that did not happen');
  assert.equal(during.at(-1).actorStates.c.statusEffects.find((s) => s.type === 'magic_barrier').absorbRemaining, 50, 'the barrier is not spent either');
  assert.deepEqual(['poison', 'burn'].map((id) => ended(result, id)[0].tick), [26, 26], 'their time kept running');
  assert.deepEqual(of(result, 'status_tick').map((e) => e.tick), [20, 20, 25, 25], 'the next hits fall on the same rhythm');
  assert.equal(result.actorsAfter.c.cooldowns['skill:blink'], 0);
  assert.ok(result.actorsAfter.c.hp < 700, 'and afterwards it hurts again');
  assert.ok(during.filter((e) => e.targetIds[0] === 'd' && e.payload.damage > 0).length > 0, 'the partner beside it is not protected');
});

test('Frost Heart: push and pull do nothing, a wall neither burns nor moves it, and a slow keeps its time', () => {
  const shot = at(violentShot, 5, now);
  const pushed = fight([mage(5, 4, { statusEffects: [frozen(), running('heavy_slow', { expiresAtTick: 15 })] }), rival(5, 3, own(shot, wall(4)), page(['always', use('violent_shot')], ['always', use('fire_wall')]))], { maxTicks: 20 });
  assert.equal(uses(pushed, 'violent_shot').length, 1);
  assert.equal(uses(pushed, 'fire_wall').length, 1);
  assert.equal(of(pushed, 'move').length, 0);
  assert.equal(applied(pushed, 'violent_shot_slow').length, 0, 'that slow comes with the push');
  assert.equal(pushed.actorsAfter.c.hp, 100000);
  assert.equal(ended(pushed, 'heavy_slow')[0].tick, 15);
  const snare = catalogSkills.monster_skill_silk_snare;
  const sure = { ...snare, reaction: { ...snare.reaction, chance: 1 } };
  // Its bolt lands on the tick it freezes: the spider cannot drag a block of ice.
  const lines = page(['always', use('ice_bolt')]);
  const pulled = (status) => fight([mage(5, 0, { ...own(at(staff.ice_bolt, 1, now)), statusEffects: status }, lines), monster(5, 6, { passiveSkills: [snare.id], skillDefs: { [snare.id]: sure } }, NONE, 'm', 'mon_giantspider')], { extraSkills: { [snare.id]: sure }, maxTicks: 1, statusDefs: { ...statuses, frost_heart: { ...statuses.frost_heart, blocksActions: [] } } });
  assert.equal(moves(pulled([]), 'pull').length, 1);
  assert.equal(moves(pulled([frozen()]), 'pull').length, 0);
  assert.equal(pulled([frozen()]).actorsAfter.m.cooldowns['skill:monster_skill_silk_snare'] ?? 0, 0, 'and its recharge is kept');
});

test('everyone frozen: the foes keep hitting the ice, no stalemate and no defeat', () => {
  const gone = [frozen(20)];
  const result = fight([mage(5, 4, { hp: 30, statusEffects: gone }), mage(6, 4, { hp: 30, statusEffects: gone }, NONE, 'd'), monster(5, 5, {}, attacks)], { maxTicks: 18 });
  assert.equal(result.termination, 'limit');
  assert.ok(of(result, 'attack', 'm').length > 4);
  const both = fight([mage(5, 4, { statusEffects: gone }, page(['always', ATTACK])), rival(5, 5, { statusEffects: gone }, page(['always', ATTACK]))], { maxTicks: 40 });
  assert.equal(both.termination, 'limit');
  assert.ok(of(both, 'attack').length > 0 && of(both, 'attack').every((e) => e.tick >= 20));
  // One invisible, one frozen.
  const mix = fight([mage(5, 4, { statusEffects: gone }), mage(5, 3, { statusEffects: [running('invisible')] }, NONE, 'd'), monster(5, 5, {}, attacks)], { maxTicks: 18 });
  assert.equal(mix.termination, 'limit');
});

test('Frost Heart in a tournament: lightning and bombs do not hurt it, a bomb does not push it', () => {
  const duel = (version) => simulateBattleV2(input([mage(5, 4, { statusEffects: [frozen(1e6)] }), rival(5, 5, { statusEffects: [frozen(1e6)] })], { tournamentRulesVersion: version, maxTicks: 700 }));
  for (const [version, action] of [[1, 'tournament_lightning'], [2, 'tournament_bomb_explode']]) {
    const result = duel(version);
    assert.ok(of(result, action).length > 0, action);
    assert.ok(of(result, action).every((e) => e.payload.damage === 0 && e.payload.immune === true));
    assert.equal(of(result, 'move').length, 0);
    assert.deepEqual([result.actorsAfter.c.hp, result.actorsAfter.r.hp], [100000, 100000]);
  }
});

test('a tournament bomb throws a fighter up to the first hostile wall, which it then meets', () => {
  // Each side has a mage that raises its wall whenever it can and a fighter that stands around; bombs do the rest.
  const lasting = { ...wall(4, { cooldownTicks: 1 }), effect: { ...wall(4).effect, matkMultiplier: 0, flatPerRank: 0 } };
  const caster = { ...own(lasting), sp: 1e6, maxSp: 1e6 };
  let stopped = 0, own_ = 0;
  for (let seed = 0; seed < 24; seed++) {
    const fighters = [mage(4, 2, caster, always('fire_wall')), mage(6, 4, {}, NONE, 'c2'), rival(5, 7, caster, always('fire_wall')), rival(3, 5, {}, NONE, 'r2')];
    const result = simulateBattleV2(input(fighters, { seed: `bomb-wall:${seed}`, tournamentRulesVersion: 2, maxTicks: 640 }));
    const team = { c: 'a', c2: 'a', r: 'b', r2: 'b' }, walls = new Map();
    result.events.forEach((e, i) => {
      if (e.action === 'ground_start') walls.set(e.payload.groundId, { team: team[e.actorId], keys: new Set(e.payload.cells.map((c) => `${c.row}:${c.column}`)) });
      if (e.action === 'ground_end') walls.delete(e.payload.groundId);
      if (e.action !== 'move' || e.payload.reason !== 'push') return;
      const { from, to } = e.payload, hits = (c, side) => [...walls].filter(([, w]) => (w.team !== team[e.actorId]) === side && w.keys.has(`${c.row}:${c.column}`)).map(([id]) => id);
      const between = { row: (from.row + to.row) / 2, column: (from.column + to.column) / 2 };
      if (distance(from, to) === 2) { assert.deepEqual(hits(between, true), [], `seed ${seed} tick ${e.tick}: thrown over a wall`); own_ += hits(between, false).length; }
      const met = hits(to, true); if (!met.length) return;
      stopped++;
      const burned = result.events.slice(i + 1).filter((b) => b.tick === e.tick && b.action === 'splash' && b.targetIds[0] === e.actorId).map((b) => b.payload.groundId);
      for (const id of met) assert.equal(burned.filter((b) => b === id).length, 1, `seed ${seed} tick ${e.tick}: meets it once`);
    });
  }
  assert.ok(stopped > 5 && own_ > 0, `walls that stopped a throw: ${stopped}; own walls crossed: ${own_}`);
});

// ---- solo log, frozen battles -----------------------------------------------------
test('the solo log carries the wall, and mastery counts one action', () => {
  const definition = { ...monsters.mon_direwolf, hp: 1e6, gambit: attacks };
  const snapshot = { ...stats({ ...casts(4), masteryEquipment: [{ slot: 'mainHand', category: 'staff', twoHanded: true }] }), level: 30, characterId: 'hero' };
  const solo = simulateBattleV2Solo(snapshot, definition, always('fire_wall'), 'solo', { monsterSkillDefs: catalogSkills, statusEffectDefs: statuses, itemDefinitions: items, stopAfterTick: 30 });
  const start = solo.log.events.find((e) => e.action === 'ground_start');
  assert.deepEqual([start.skillId, start.cells.length > 1, start.expiresAtTick - start.tick], ['fire_wall', true, 22]);
  assert.ok(solo.log.events.some((e) => e.action === 'ground_end' && e.groundId === start.groundId));
  const policy = { oneHandedAction: 1, twoHandedAction: 2, shieldHit: 0, runeHit: 0 };
  assert.equal(shared.calculateMasteryXpAwards(solo.log, policy).staff, 2);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); } catch (error) { failed++; console.error(`FAIL ${name}\n  ${error.stack.split('\n').slice(0, 12).join('\n  ')}`); }
}
if (failed) { console.error(`staff-skills: ${failed} of ${tests.length} failed`); process.exit(1); }
console.log(`staff-skills: OK (${tests.length})`);
