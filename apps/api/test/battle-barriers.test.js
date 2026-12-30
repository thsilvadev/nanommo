// Barriers (movementRulesVersion 3). Half: a body. It is crossed in one go, only with no way around, and never stood on.
// Full: a foe's wall. Nobody gets past it on foot, thrown or pulled.
// Run: pnpm --filter @nanommo/shared build && node apps/api/test/battle-barriers.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((s) => [s.id, s]));
const catalogSkills = Object.fromEntries(trees.monsterSkills.map((s) => [s.id, s]));
const at = (tree, id, rank = 1, o = {}) => ({ ...shared.resolveRankScaledSkill(trees.trees[tree].find((s) => s.id === id), rank), masteryRank: rank, baseCastTicks: 0, ...o });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({ hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 20, matk: 100, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 0, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skillDefs: {}, masteryEquipment: [], equippedWeaponTypes: [], ...o });
const walks = (speed = 200) => ({ moveSpeed: speed, moveSpeedBase: speed, canMove: true });
const line = (action, condition = { id: 'always' }, priority = 1) => ({ id: `l${priority}`, priority, conditions: [condition], action });
const cast = (skillId, condition) => [line({ id: 'use_skill', params: { skillId } }, condition)];
const attack = [line({ id: 'attack' })];
const unit = (id, team, row, column, o = {}, gambits = []) => ({ id, kind: team === 'a' ? 'character' : 'monster', team, name: id, position: { row, column }, gambits, inventory: {}, attackIntervalTicks: 2, snapshot: stats(o) });
let fallen = 0; // ten to a team at most, so they take turns
const body = (id, row, column) => unit(id, fallen++ % 2 ? 'a' : 'b', row, column, { hp: 0 });
const cell = (row, column) => ({ row, column }); const key = (p) => `${p.row}:${p.column}`;
const of = (result, action, id) => result.events.filter((e) => e.action === action && (!id || e.actorId === id));
const moves = (result, reason, id) => of(result, 'move').filter((e) => e.payload.reason === reason && (!id || e.actorId === id || e.targetIds[0] === id));
const hurt = (result, id) => result.events.some((e) => e.targetIds[0] === id && Number(e.payload.damage) > 0);
const wall = (rank = 4, o = {}) => at('staff', 'fire_wall', rank, { cooldownTicks: 1000, ...o });
/** Each unit has its own cell after every event, bodies included. */
function checked(result) {
  let last = {};
  for (const e of result.events) {
    if (e.action === 'move') { last = e; continue; } // a shoved body moves in the event right after
    const cells = Object.values(e.actorStates).filter((s) => s.position).map((s) => key(s.position));
    assert.equal(new Set(cells).size, cells.length, `tick ${e.tick} ${e.action}: two on one cell ${cells} after ${JSON.stringify(last.payload)}`);
  }
  return result;
}
const fight = (actors, o = {}) => checked(shared.simulateBattleV2({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 3, itemRulesVersion: 1, skillRulesVersion: 1,
  seed: 's', tickDurationMs: 500, maxTicks: 60, definitions: { items: {}, skills: catalogSkills, statuses }, ...o, actors: actors.map((a) => a.snapshot.hp > 0 ? a : { ...a, snapshot: { ...a.snapshot, body: true } }) }));
const tests = []; const test = (name, fn) => tests.push([name, fn]);

test('a body is crossed in one move to the free cell behind it, at the price of two steps', () => {
  // A row of bodies from edge to edge: no way around.
  const row = Array.from({ length: 10 }, (_, r) => body(`b${r}`, r, 4));
  const result = fight([unit('w', 'b', 5, 2, walks(100), attack), unit('t', 'a', 5, 9), ...row]);
  const steps = moves(result, 'approach', 'w');
  assert.ok(!steps.some((e) => e.payload.to.column === 4), 'nobody stops on it');
  const over = steps.find((e) => e.payload.from.column === 3 && e.payload.to.column === 5);
  assert.ok(over, JSON.stringify(steps.map((e) => e.payload.to)));
  const next = steps[steps.indexOf(over) + 1], before = steps[steps.indexOf(over) - 1];
  assert.equal(next.tick - over.tick, 2 * (over.tick - before.tick), 'the second cell is paid after');
  assert.ok(hurt(result, 't'));
  assert.equal(moves(result, 'shove').length, 0);
});
test('two bodies in a row are crossed at once; with a way around none is', () => {
  const thick = [[0, 1], [1, 0], [0, 2], [1, 1], [2, 0]].map(([r, c]) => body(`b${r}${c}`, r, c));
  assert.deepEqual(moves(fight([unit('w', 'b', 0, 0, walks(), attack), unit('t', 'a', 0, 9), ...thick]), 'approach', 'w')[0].payload.to, cell(0, 3));
  const open = fight([unit('w', 'b', 5, 2, walks(), attack), unit('t', 'a', 5, 9), body('x', 5, 4)]);
  assert.ok(moves(open, 'approach', 'w').every((e) => Math.abs(e.payload.to.row - e.payload.from.row) + Math.abs(e.payload.to.column - e.payload.from.column) === 1));
});
test('a corner sealed by bodies: with no free cell to stand on, it trades places with one of them', () => {
  const result = fight([unit('w', 'b', 5, 9, walks(), attack), unit('t', 'a', 9, 9), body('x', 8, 9), body('y', 8, 8), body('z', 9, 8)]);
  assert.ok(hurt(result, 't'), 'the corner is reached');
  const [shoved] = moves(result, 'shove');
  assert.equal(moves(result, 'shove').length, 1);
  assert.deepEqual([shoved.targetIds[0], shoved.payload.from, shoved.payload.to], ['x', cell(8, 9), cell(7, 9)]);
});
test('Fire Wall: walked into it burns and throws back; nobody crosses it', () => {
  const result = fight([unit('c', 'a', 5, 4, own(wall()), cast('fire_wall')), unit('m', 'b', 5, 8, walks(), attack)], { maxTicks: 22 });
  assert.ok(moves(result, 'knockback', 'm').length > 1);
  assert.ok(result.events.every((e) => e.actorStates.m.position.column > 5));
});
test('Fire Wall: a throw stops against it, burns, and goes back the way it came, whichever side that is', () => {
  const shot = at('bow', 'violent_shot'); const slow = { statusEffects: [{ type: 'slow', appliedAtTick: 0, expiresAtTick: 1000 }] };
  const shove = (casterColumn, target) => fight([unit('c', 'a', 5, casterColumn, own(wall()), cast('fire_wall')), unit('bait', 'b', 5, casterColumn < 5 ? 9 : 0),
    unit('archer', 'a', 5, 0 + (casterColumn < 5 ? 0 : 1), own({ ...shot, baseCastTicks: 2 }), cast('violent_shot', { id: 'foe_has_status', params: { status: 'slow' } })), unit('m', 'b', ...target, slow)], { maxTicks: 6 });
  // The wall is at column 7, raised from 8 against the bait at 0: the foe comes from the front.
  const front = shove(8, [5, 4]);
  assert.deepEqual(moves(front, 'push', 'm').map((e) => e.payload.to), [cell(5, 6)]);
  assert.deepEqual(moves(front, 'knockback', 'm').map((e) => e.payload.to), [cell(5, 4)]);
  // The wall is at column 5, raised from 4 against the bait at 9: thrown from behind it, it stays behind it.
  const back = shove(4, [4, 1]);
  assert.ok(moves(back, 'push', 'm').length === 1 && back.events.every((e) => e.actorStates.m.position.column < 5), JSON.stringify(moves(back, 'push', 'm').map((e) => e.payload)));
  assert.equal(of(back, 'splash').filter((e) => e.targetIds[0] === 'm').length, 1, 'and burns');
});
test('Fire Wall: a pull does not bring anyone through it', () => {
  const snare = { ...catalogSkills.monster_skill_silk_snare, reaction: { ...catalogSkills.monster_skill_silk_snare.reaction, chance: 1, cooldownTicks: 0 } };
  const spider = { ...unit('spider', 'b', 5, 7, { ...own(snare, wall()), passiveSkills: [snare.id] }, cast('fire_wall')) };
  const result = fight([spider, unit('archer', 'a', 5, 1, { basicAttackDamageType: 'ranged', basicAttackRange: 9, combatStyle: 'ranged' }, attack)], { definitions: { items: {}, skills: { ...catalogSkills, [snare.id]: snare }, statuses }, maxTicks: 12 });
  assert.deepEqual(of(result, 'ground_start')[0].payload.cells[1], cell(5, 6));
  // The first shot comes before the wall is up.
  const later = result.events.slice(result.events.findIndex((e) => e.action === 'use_skill'));
  assert.deepEqual(moves({ events: later }, 'pull', 'archer')[0]?.payload.to, cell(5, 5));
  assert.ok(later.every((e) => e.action === 'use_skill' || e.action === 'splash' || e.actorStates.archer.position.column < 6));
});
test('a wall that does nothing to whoever touches it (a future Magic Wall) is walked around, and stops throws', () => {
  const plain = { ...wall(), id: 'magic_wall', element: undefined, effect: { type: 'ground_wall', durationTicksByRank: [40, 40, 40, 40] } };
  const result = fight([unit('c', 'a', 5, 4, own(plain), cast('magic_wall')), unit('m', 'b', 5, 9, walks(), attack)]);
  const cells = new Set(of(result, 'ground_start')[0].payload.cells.map(key));
  assert.equal(cells.size, 3);
  assert.ok(hurt(result, 'c'), 'it gets there by the side');
  assert.ok(moves(result, 'approach', 'm').every((e) => !cells.has(key(e.payload.to))));
  assert.equal(of(result, 'splash').length + moves(result, 'knockback').length, 0);
  // In a corridor closed by it, nobody gets past.
  const closed = fight([unit('c', 'a', 9, 0, own(plain), cast('magic_wall')), unit('ally', 'a', 7, 0), unit('m', 'b', 9, 9, walks(), [line({ id: 'attack' }, { id: 'foe_lowest_hp' })]), unit('mate', 'a', 7, 1), unit('mate2', 'a', 8, 1)], { maxTicks: 30 });
  assert.ok(closed.events.every((e) => !(e.actorStates.m.position.column === 0)));
});
test('battles stored with the older rules replay as they were', () => {
  const shot = at('bow', 'violent_shot', 1, { baseCastTicks: 2 });
  const old = shared.simulateBattleV2({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 2, itemRulesVersion: 1, skillRulesVersion: 1, seed: 's', tickDurationMs: 500, maxTicks: 6, definitions: { items: {}, skills: catalogSkills, statuses },
    actors: [unit('c', 'a', 5, 8, own(wall()), cast('fire_wall')), unit('archer', 'a', 5, 0, own(shot), cast('violent_shot')), unit('m', 'b', 5, 2)] });
  assert.ok(moves(old, 'push', 'm').every((e) => e.payload.to.column === 7));
});
test('random fights: one to a cell, and no foe walks, is thrown or is pulled onto a standing wall', () => {
  const random = new shared.Mulberry32('barriers'); const pick = (n) => Math.floor(random.next() * n);
  let crossed = 0, shoved = 0;
  for (let i = 0; i < 400; i++) {
    const taken = new Set(); const spot = (size = 10) => { for (;;) { const p = [pick(size), pick(size)]; if (!taken.has(key(cell(...p)))) { taken.add(key(cell(...p))); return p; } } };
    const actors = [
      ...Array.from({ length: 2 }, (_, n) => unit(`a${n}`, 'a', ...spot(6), { ...walks(50 + pick(200)), ...own(wall(1 + pick(4), { cooldownTicks: 20 })), hp: 400, atk: 60 }, [...cast('fire_wall'), line({ id: 'attack' }, { id: 'always' }, 2)])),
      unit('archer', 'a', ...spot(), { ...own(at('bow', 'violent_shot', 2, { cooldownTicks: 6 })), hp: 400 }, cast('violent_shot')),
      ...Array.from({ length: 4 }, (_, n) => unit(`m${n}`, 'b', ...spot(), { ...walks(50 + pick(200)), hp: 300, atk: 60 }, attack)),
      ...Array.from({ length: 12 }, (_, n) => body(`x${n}`, ...spot(6))),
    ];
    const result = fight(actors, { seed: `r${i}`, maxTicks: 400 });
    const walls = new Map();
    for (const e of result.events) {
      if (e.action === 'ground_start') walls.set(e.payload.groundId, new Set(e.payload.cells.map(key)));
      if (e.action === 'ground_end') walls.delete(e.payload.groundId);
      if (e.action !== 'move') continue;
      if (e.payload.reason === 'shove') { shoved++; continue; }
      const who = e.payload.reason === 'approach' ? e.actorId : e.targetIds[0];
      if (Math.max(Math.abs(e.payload.to.row - e.payload.from.row), Math.abs(e.payload.to.column - e.payload.from.column)) > 1 && e.payload.reason === 'approach') crossed++;
      if (who.startsWith('m')) for (const cells of walls.values()) assert.ok(!cells.has(key(e.payload.to)), `fight ${i}, tick ${e.tick}: ${who} is put on a wall by ${e.payload.reason}`);
    }
  }
  assert.ok(crossed > 20 && shoved > 0, `${crossed} crossings, ${shoved} shoves`);
});

let failed = 0;
for (const [name, fn] of tests) try { fn(); console.log(`ok   ${name}`); } catch (error) { failed++; console.log(`FAIL ${name}\n     ${String(error.message).slice(0, 500)}`); }
console.log(failed ? `battle-barriers: ${failed} failed` : 'battle-barriers: ok'); process.exitCode = failed ? 1 : 0;
