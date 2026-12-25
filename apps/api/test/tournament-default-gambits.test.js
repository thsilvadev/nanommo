// Default tournament Gambit pages use each weapon's skills (bots and players who never configured a page),
// and the preparation lasts 100 s.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/tournament-default-gambits.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { BOT_WEAPONS, rollTournamentMastery, defaultTournamentGambits, fighterDefaultGambits, tournamentActor, DEFAULT_TOURNAMENT_GAMBITS } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const trees = require(path.join(root, 'skill_trees.json'));
const itemsJson = require(path.join(root, 'items.json'));
const items = (Array.isArray(itemsJson) ? itemsJson : Object.values(itemsJson)).flat();
const statuses = require(path.join(root, 'status_effects.json')).statusEffects;
const data = {
  getItems: () => itemsJson, getItemById: id => items.find(item => item?.id === id),
  getSkillsForWeapon: weapon => trees.trees[weapon] ?? [], getStatusEffects: () => statuses,
};

const lines = (category, ranks) => defaultTournamentGambits(category, ranks)
  .map(line => [line.conditions[0].id, line.action.id, line.action.params?.skillId ?? line.action.params?.itemId ?? null]);
const potions = [['self_hp', 'use_item', 'pot_hp_large'], ['self_sp', 'use_item', 'pot_sp_large']];
const attack = ['foe_nearest', 'attack', null];

assert.deepEqual(lines('dagger', { double_strike: 5, blinkstrike: 5 }), [...potions, ['foe_furthest', 'use_skill', 'blinkstrike'], attack]);
assert.deepEqual(lines('staff', { fire_ball: 5, fire_blast: 5 }), [...potions, ['foe_nearest', 'use_skill', 'fire_blast'], ['foe_nearest', 'use_skill', 'fire_ball'], attack]);
assert.deepEqual(lines('staff', { fire_ball: 3 }), [...potions, ['foe_nearest', 'use_skill', 'fire_ball'], attack]);
assert.deepEqual(lines('rod', { light_of_heaven: 5, wisp_flow: 5 }), [...potions, ['ally_hp', 'use_skill', 'light_of_heaven'], ['foe_nearest', 'use_skill', 'wisp_flow'], attack]);
assert.deepEqual(defaultTournamentGambits('rod', { light_of_heaven: 5 })[2].conditions[0].params, { comparator: 'lt', unit: 'percent', value: 50 });
for (const [category, skill] of [['sword', 'power_strike'], ['greatsword', 'heavy_swing'], ['bow', 'violent_shot']]) {
  assert.deepEqual(lines(category, { [skill]: 5 }), [...potions, ['foe_nearest', 'use_skill', skill], attack]);
}
assert.deepEqual(lines(undefined, {}), [...potions, attack]);
assert.deepEqual(lines('dagger', { double_strike: 5 }), [...potions, attack]);
for (const page of [defaultTournamentGambits('staff', { fire_ball: 5, fire_blast: 5 }), defaultTournamentGambits(undefined, {})]) {
  assert.deepEqual(page.map(line => line.priority), page.map((_, index) => index + 1));
  assert.ok(page.every(line => line.enabled === true));
}
assert.deepEqual(DEFAULT_TOURNAMENT_GAMBITS, defaultTournamentGambits(undefined, {}));

// Main-hand weapon decides; unarmed falls back to potions + attack.
const staffGear = [{ id: 'w', slot: 'mainHand', itemId: 'equip_staff_t1' }];
const staffItem = data.getItemById('equip_staff_t1');
assert.equal(staffItem?.weaponType, 'staff', 'fixture equip_staff_t1 must be a staff');
const staffMastery = [{ category: 'staff', level: 10, ranks: { fire_ball: 5, fire_blast: 5 } }, { category: 'dagger', level: 10, ranks: { double_strike: 5, blinkstrike: 5 } }];
assert.deepEqual(fighterDefaultGambits(data, staffGear, staffMastery).map(line => line.action.params?.skillId ?? line.action.params?.itemId ?? line.action.id),
  ['pot_hp_large', 'pot_sp_large', 'fire_blast', 'fire_ball', 'attack']);
assert.equal(fighterDefaultGambits(data, [], []).length, 3);

// Bots buy only passives and skills their page uses; anything else is a gate, bought just enough to pass it.
for (const category of BOT_WEAPONS.map(id => data.getItemById(id).weaponType)) {
  const nodes = Object.fromEntries(trees.trees[category].map(node => [node.id, node]));
  for (let level = 1; level <= 20; level++) for (let seed = 0; seed < 100; seed++) {
    const { ranks } = rollTournamentMastery(data, category, level, `${category}:${level}:${seed}`);
    const used = new Set(defaultTournamentGambits(category, ranks).map(line => line.action.params?.skillId));
    const spent = Object.values(ranks).reduce((sum, rank) => sum + rank, 0);
    assert.ok(spent <= level && (level > 10 || spent === level), `${category} spends its ${level} points`);
    for (const [id, rank] of Object.entries(ranks)) {
      const gate = nodes[id].prerequisite;
      assert.ok(rank <= nodes[id].maxRank && (!gate || (ranks[gate.skillId] ?? 0) >= gate.rank), `${category} ${id} is legal`);
      assert.ok(nodes[id].kind === 'passive' || used.has(id), `${category} wastes ${rank} on ${id}`);
    }
  }
}
// The page uses only the end of this chain: the middle takes its 2 ranks, the dead end nothing.
const node = (id, kind, prerequisite = null) => ({ id, kind, maxRank: 5, prerequisite });
const chain = { getSkillsForWeapon: () => [node('gate', 'active'), node('blinkstrike', 'active', { skillId: 'gate', rank: 2 }), node('dead_end', 'active', { skillId: 'gate', rank: 1 }), node('talent', 'passive', { skillId: 'blinkstrike', rank: 1 })] };
for (let seed = 0; seed < 100; seed++) assert.deepEqual(rollTournamentMastery(chain, 'dagger', 20, 'chain' + seed).ranks, { gate: 2, blinkstrike: 5, talent: 5 });

// A staff bot with its default page actually casts in a tournament battle.
const fighter = (id, gear, mastery) => ({ id, name: id, kind: 'bot', team: 'x', level: 99, locked: true, courtesy: [], gear, mastery,
  gambits: fighterDefaultGambits(data, gear, mastery) });
const mage = tournamentActor(data, fighter('mage', staffGear, staffMastery), 'seed-mage');
const dummy = tournamentActor(data, fighter('dummy', [], []), 'seed-dummy');
const input = { version: 2, tournamentRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, tickDurationMs: 500, seed: 'default-gambits',
  definitions: { statuses: Object.fromEntries(statuses.map(s => [s.id, s])) },
  actors: shared.placeBattleActors([{ ...mage, team: 'a' }, { ...dummy, team: 'b', snapshot: { ...dummy.snapshot, hp: 99999, maxHp: 99999 } }]) };
const result = shared.simulateBattleV2({ ...input, maxTicks: 120 });
const casts = result.events.filter(event => event.actorId === 'mage' && event.action === 'use_skill').map(event => event.payload.skillId);
assert.ok(casts.some(id => id === 'fire_blast' || id === 'fire_ball'), `staff bot never cast: ${JSON.stringify(casts)}`);

// 100 s preparation, bots lock 5 s in.
const service = fs.readFileSync(path.join(root, 'apps/api/src/modules/tournament/tournament.service.ts'), 'utf8');
assert.match(service, /TOURNAMENT_PREPARATION_MS = 100_000/);
assert.doesNotMatch(service, /300_000|295_000|200_000/);
// Betting lasts 55 s; the champions screen lasts as long as champions.mp3 (~18.6 s).
assert.match(service, /TOURNAMENT_BETTING_MS = 55_000/);
assert.match(service, /TOURNAMENT_CELEBRATION_MS = 18_700/);
assert.doesNotMatch(service, /now\.getTime\(\) \+ (30_000|60_000)/);

console.log('tournament default gambits passed');
