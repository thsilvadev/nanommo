// Plan 3, task 2: up to two conditions per gambit line, joined by AND.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const s = require('../../../packages/shared/dist');
const { GambitService } = require('../dist/apps/api/src/modules/gambit/gambit.service');
const { TournamentGambitService } = require('../dist/apps/api/src/modules/gambit/tournament-gambit.service');

const root = path.join(__dirname, '../../..');
const read = (file) => require(path.join(root, file));
const catalog = read('gambit_catalog.json');
const allItems = Object.values(read('items.json')).filter(Array.isArray).flat();
const items = Object.fromEntries(allItems.map((i) => [i.id, i]));
const trees = read('skill_trees.json');

const c = (id, params = {}) => ({ id, params });
const attack = { id: 'attack' };
const useSkill = (skillId) => ({ id: 'use_skill', params: { skillId } });
const useItem = (itemId, target) => ({ id: 'use_item', params: { itemId, target } });

const stats = { level: 1, hp: 100, sp: 50, maxHp: 100, maxSp: 50, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 5, dex: 50, attackSpeed: 800, moveSpeed: 0 };
const skillDefs = {
  bolt: { id: 'bolt', target: 'foe', ranged: true, spCost: 0, cooldownTicks: 4, baseCastTicks: 0 },
  light: { id: 'light', target: 'any', ranged: true, spCost: 0, cooldownTicks: 4, baseCastTicks: 0 },
  slowbolt: { id: 'slowbolt', target: 'foe', ranged: true, spCost: 0, cooldownTicks: 0, baseCastTicks: 20 },
};
const definitions = { items, skills: skillDefs };
const unit = (id, team, row, column, extra = {}) => ({ id, kind: team === 'a' ? 'character' : 'monster', team, position: { row, column }, snapshot: { ...stats, ...(extra.snapshot ?? {}) }, gambits: { lines: extra.lines ?? [] }, inventory: extra.inventory ?? {}, ...(extra.partyLeaderId ? { partyLeaderId: extra.partyLeaderId } : {}) });
const state = (a) => ({ ...a.snapshot, id: a.id, name: a.id, kind: a.kind, team: a.team, position: a.position, inventory: a.inventory, skills: { bolt: 1, light: 1, slowbolt: 1, rage: 1 }, skillDefs, cooldowns: {}, statusEffects: a.snapshot.statusEffects ?? [], pendingCast: null });
/** Who a one-line page picks right now, or null. */
function pick(line, others, { self = {}, gauge, random = () => 0 } = {}) {
  const me = unit('me', 'a', 5, 2, { lines: [{ priority: 1, ...line }], inventory: { mega_elixir: 5 }, snapshot: self });
  const states = [state(me), ...others.map(state)];
  const g = gauge ?? (line.action.id === 'attack' ? 'attack' : 'cast');
  const choice = s.selectGroupGambit(me, states[0], states, g, definitions, random);
  return choice ? choice.target.id : null;
}
const freeze = (n = 1) => ({ statusEffects: Array.from({ length: n }, () => ({ type: 'freeze', expiresAtTick: 1000 })) });
const foe = (id, snapshot = {}, column = 6, row = 5) => unit(id, 'b', row, column, { snapshot });
const ally = (id, snapshot = {}) => unit(id, 'a', 6, 1, { snapshot });
const low = c('foe_hp', { comparator: 'lt', unit: 'percent', value: 30 });
const frozen = c('foe_has_status', { status: 'freeze' });

// --- a line with one condition plays exactly as before ---------------------------
function oneConditionBattle(seed) {
  const lines = [
    { priority: 1, conditions: [c('ally_has_status', { status: 'ko' })], action: useItem('super_tonic_sapupema_tea', 'ally') },
    { priority: 2, conditions: [c('ally_hp', { comparator: 'lt', unit: 'percent', value: 50 })], action: useItem('mega_elixir', 'ally') },
    { priority: 3, conditions: [c('foe_lowest_hp')], action: useSkill('bolt') },
    { priority: 4, conditions: [c('self_hp', { comparator: 'gt', unit: 'value', value: 0 })], action: attack },
  ];
  const hero = (id, row) => unit(id, 'a', row, 2, { lines, inventory: { mega_elixir: 3, super_tonic_sapupema_tea: 2 }, partyLeaderId: 'a1', snapshot: { atk: 12, hp: 120, maxHp: 120, skills: { bolt: 1 }, skillDefs } });
  const mob = (id, row) => unit(id, 'b', row, 7, { lines: [{ priority: 1, conditions: [c('foe_nearest')], action: attack }], snapshot: { atk: 70, hp: 400, maxHp: 400, moveSpeed: 70 } });
  const actors = [hero('a1', 4), hero('a2', 5), hero('a3', 6), mob('m1', 4), mob('m2', 5), mob('m3', 6), mob('m4', 3)];
  return s.simulateBattleV2({ version: 2, tickDurationMs: 500, seed: `one-${seed}`, definitions, actors, maxTicks: 120 });
}
const digest = crypto.createHash('sha256');
let revived = 0;
for (let seed = 0; seed < 50; seed++) {
  const result = oneConditionBattle(seed);
  revived += result.events.filter((e) => e.action === 'revive').length;
  digest.update(JSON.stringify(result.events));
}
assert.ok(revived > 0, 'the battles exercise the random KO pick');
const actual = digest.digest('hex');
if (process.argv.includes('--digest')) { console.log(actual); process.exit(0); }
assert.equal(actual, // Taken again on 2026-12-26: a tie between allies now goes to the furthest, not the nearest (SPEC 8.3).
  'c805e883d44b8205b40a948fe911d76e0f7969dc4cf399eacf7bbd640cb5274b', 'one-condition lines: same events for 50 seeds as before this change');

// --- both conditions hold for the same foe -----------------------------------
const both = { conditions: [frozen, low], action: attack };
assert.equal(pick(both, [foe('frozen', freeze()), foe('weak', { hp: 10 }, 7)]), null, 'one frozen, one weak: nobody');
assert.equal(pick(both, [foe('frozen', freeze()), foe('weak', { hp: 10 }, 7), foe('both', { ...freeze(), hp: 10 }, 9)]), 'both');
assert.equal(pick({ conditions: [frozen, low], action: useItem('mega_elixir', 'self') }, [foe('frozen', freeze()), foe('weak', { hp: 10 }, 7)]), null, 'same foe also when the action is on self');
skillDefs.rage = { id: 'rage', target: 'self', spCost: 0, cooldownTicks: 4, baseCastTicks: 0 };
const richAlly = { conditions: [c('ally_sp', { comparator: 'gt', unit: 'value', value: 500 })], action: useSkill('rage') };
assert.equal(pick(richAlly, [ally('rich', { sp: 550, maxSp: 600 }), foe('x')]), 'me', 'an ally is the reason, the caster gets it');
assert.equal(pick(richAlly, [ally('poor'), foe('x')]), null);
assert.equal(pick({ conditions: [frozen], action: useSkill('rage') }, [foe('x', freeze())]), 'me');
assert.equal(pick({ conditions: [frozen], action: useSkill('rage') }, [foe('x')]), null);
assert.equal(pick({ conditions: [c('ally_hp', low.params), c('ally_has_status', { status: 'freeze' })], action: useSkill('light') },
  [ally('hurt', { hp: 10 }), ally('cold', freeze()), foe('x')]), null, 'same for allies');
assert.equal(pick({ conditions: [c('ally_hp', low.params), c('ally_has_status', { status: 'freeze' })], action: useSkill('light') },
  [ally('hurt', { hp: 10 }), ally('cold', freeze()), ally('two', { ...freeze(), hp: 10 }), foe('x')]), 'two');

// --- self + foe, ally + foe ---------------------------------------------------
const selfFoe = { conditions: [c('self_hp', low.params), low], action: attack };
assert.equal(pick(selfFoe, [foe('weak', { hp: 10 })]), null);
assert.equal(pick(selfFoe, [foe('weak', { hp: 10 })], { self: { hp: 10 } }), 'weak');
const allyFoe = { conditions: [c('ally_hp', low.params), low], action: useSkill('light') };
assert.equal(pick(allyFoe, [ally('hurt', { hp: 10 }), foe('fine')]), null);
assert.equal(pick(allyFoe, [ally('ok'), foe('weak', { hp: 10 })]), null);
assert.equal(pick(allyFoe, [ally('hurt', { hp: 10 }), foe('weak', { hp: 10 })]), 'hurt', 'the first non-self condition names the target of an "any" skill');
assert.equal(pick({ ...allyFoe, conditions: [...allyFoe.conditions].reverse() }, [ally('hurt', { hp: 10 }), foe('weak', { hp: 10 })]), 'weak');
assert.equal(pick({ conditions: [c('self_hp', { comparator: 'gt', unit: 'value', value: 0 }), low], action: useSkill('light') }, [foe('fine'), foe('weak', { hp: 10 }, 7)]), 'weak');

// --- a selector picks among those who pass the filter ---------------------------
const lowestCold = { conditions: [c('foe_lowest_hp'), frozen], action: attack };
assert.equal(pick(lowestCold, [foe('lowest', { hp: 5 }), foe('cold', { ...freeze(), hp: 50 }, 7), foe('colder', { ...freeze(), hp: 20 }, 9)]), 'colder');
assert.equal(pick({ conditions: [frozen, c('foe_nearest')], action: attack }, [foe('near'), foe('farCold', freeze(), 9), foe('midCold', freeze(), 7)]), 'midCold');
assert.equal(pick({ conditions: [c('ally_lowest_def'), low], action: attack }, [ally('a1'), foe('near', { hp: 10, def: 50 }, 3), foe('far', { hp: 10, def: 0 }, 8)]), 'near', 'a selector of another side does not reorder the targets');
assert.equal(pick({ conditions: [c('ally_has_status', { status: 'ko' }), c('ally_lowest_def')], action: useSkill('light') },
  [ally('dead1', { hp: 0, def: 9 }), ally('dead2', { hp: 0, def: 1 })]), null, 'a heal skill never takes the dead');

// --- stacks --------------------------------------------------------------------
const three = { conditions: [c('foe_has_status', { status: 'freeze', stacks: 3 })], action: attack };
assert.equal(pick(three, [foe('two', freeze(2))]), null);
assert.equal(pick(three, [foe('two', freeze(2)), foe('three', freeze(3), 7)]), 'three');
assert.equal(pick({ conditions: [frozen], action: attack }, [foe('one', freeze())]), 'one', 'stacks default 1');

// --- new conditions -------------------------------------------------------------
const casting = { conditions: [c('foe_casting')], action: attack };
const me = unit('me', 'a', 5, 2, { lines: [{ priority: 1, ...casting }] });
const caster = { ...state(foe('caster', {}, 7)), pendingCast: { action: useSkill('slowbolt'), targetId: 'me', resolvesAtTick: 9, startedAtTick: 0 } };
const quiet = state(foe('quiet'));
assert.equal(s.selectGroupGambit(me, state(me), [state(me), quiet], 'attack', definitions, () => 0), null);
assert.equal(s.selectGroupGambit(me, state(me), [state(me), quiet, caster], 'attack', definitions, () => 0).target.id, 'caster');

const stuck = { conditions: [c('self_cannot_attack')], action: useItem('mega_elixir', 'self') };
{
  // An attack line that applies to nobody (no foe is frozen) is "cannot attack"; a foe merely out of reach is not.
  const page = (lines) => { const actor = unit('me', 'a', 5, 2, { lines, inventory: { mega_elixir: 5 } }); const states = [state(actor), state(foe('far', {}, 9))]; return s.selectGroupGambit(actor, states[0], states, 'cast', definitions, () => 0); };
  assert.equal(page([{ priority: 1, ...stuck }, { priority: 2, conditions: [frozen], action: attack }])?.target.id, 'me');
  assert.equal(page([{ priority: 1, ...stuck }, { priority: 2, conditions: [c('foe_nearest')], action: attack }]), null);
}

const surrounded = (value) => ({ conditions: [c('self_surrounded', { value })], action: useItem('mega_elixir', 'self') });
const near = [foe('n1', {}, 3), foe('n2', {}, 1, 4)];
assert.equal(pick(surrounded(2), [near[0], foe('far', {}, 9)]), null);
assert.equal(pick(surrounded(2), [near[0], foe('dead', { hp: 0 }, 2, 6)]), null, 'the dead do not surround');
assert.equal(pick(surrounded(2), [near[0], ally('friend'), foe('far', {}, 9)]), null, 'allies do not surround');
assert.equal(pick(surrounded(2), near), 'me');
assert.equal(pick(surrounded(3), near), null);

// --- PRNG: the random KO pick still draws once ----------------------------------
{
  let draws = 0;
  const line = { conditions: [c('ally_has_status', { status: 'ko' }), low], action: { id: 'use_item', params: { itemId: 'super_tonic_sapupema_tea', target: 'ally' } } };
  const actor = unit('me', 'a', 5, 2, { lines: [{ priority: 1, ...line }], inventory: { super_tonic_sapupema_tea: 1 } });
  const states = [state(actor), state(ally('d1', { hp: 0 })), state(ally('d2', { hp: 0 })), state(foe('weak', { hp: 10 }))];
  assert.equal(s.selectGroupGambit(actor, states[0], states, 'cast', definitions, () => { draws++; return 0.99; }).target.id, 'd2');
  assert.equal(draws, 1);
}

// --- validation: solo, party and tournament -------------------------------------
const data = { getGambitCatalog: () => catalog, getItemById: (id) => items[id], getSkillTrees: () => trees, getStatusEffects: () => read('status_effects.json').statusEffects };
const good = (conditions, action = attack) => ({ priority: 1, enabled: true, conditions, action });
const dry = c('self_hp', { comparator: 'lt', unit: 'percent', value: 50 });
const TOO_MANY = 'A line takes at most 2 conditions.';
(async () => {
  process.env.GAMBIT_TWO_CONDITIONS_ENABLED = 'true';
  let saved;
  const repo = { find: async () => [], findOne: async () => null, create: (x) => x, save: async (x) => (saved = x) };
  const characters = { findOne: async () => ({ id: 'hero' }), manager: { query: async () => [{ inventory_extra_slots: 0, warehouse_extra_slots: 0, gambit_extra_pages: 0 }], getRepository: () => ({ findOneBy: async () => null, findOne: async () => null, findBy: async () => [] }) } };
  const solo = new GambitService(repo, characters, data, {});
  const messages = async (line) => (await solo.validateGambitLine(line)).errors.map((e) => e.message);

  for (const conditions of [[dry], [frozen, low], [dry, frozen], [c('ally_hp', low.params), low]]) assert.deepEqual(await messages(good(conditions)), []);
  assert.deepEqual(await messages(good([dry, frozen, low])), [TOO_MANY]);
  assert.ok((await messages(good([]))).length > 0, 'no condition is refused');
  assert.ok((await messages(good([dry, c('nope')]))).some((m) => m.includes('nope')), 'the second condition is validated too');
  assert.deepEqual(await messages(good([c('foe_nearest'), c('foe_lowest_hp')])), ['A line takes only one lowest, highest, nearest or furthest condition.']);
  assert.deepEqual(await messages(good([c('foe_nearest'), frozen])), []);
  assert.deepEqual(await messages(good([c('foe_has_status', { status: 'freeze', stacks: 3 }), c('foe_casting')])), []);
  for (const stacks of [0, 1.5, 'x']) assert.ok((await messages(good([c('foe_has_status', { status: 'freeze', stacks })]))).length, `stacks ${stacks}`);
  for (const value of [1, 2.5]) assert.ok((await messages(good([c('self_surrounded', { value })]))).length, `surrounded ${value}`);
  assert.deepEqual(await messages(good([c('self_surrounded', { value: 2 })], useSkill('fire_ball'))), ['Skill target foe is incompatible with condition target self']);
  assert.deepEqual(await messages(good([c('self_surrounded', { value: 2 }), c('foe_nearest')], useSkill('fire_ball'))), []);
  // A self skill takes any reason, like Use item (Self), and lands on the caster.
  for (const reason of [c('ally_sp', { comparator: 'gt', unit: 'value', value: 500 }), low, frozen, dry]) assert.deepEqual(await messages(good([reason], useSkill('blood_rage'))), []);
  assert.deepEqual(await messages(good([c('self_cannot_attack'), c('foe_casting')], useSkill('fire_ball'))), []);
  assert.deepEqual(await messages(good([c('self_cannot_attack')])), ['An attack line cannot use Self: cannot attack.']);
  // A selector of the other side than the action's target does nothing: refused with two conditions.
  const OFF_SIDE = 'A lowest, highest, nearest or furthest condition must be about who the action targets.';
  const allyLow = c('ally_lowest_hp');
  assert.deepEqual(await messages(good([allyLow, low])), [OFF_SIDE]);
  assert.deepEqual(await messages(good([c('foe_nearest'), dry], useItem('mega_elixir', 'self'))), [OFF_SIDE]);
  assert.deepEqual(await messages(good([allyLow, low], useItem('mega_elixir', 'ally'))), []);
  assert.deepEqual(await messages(good([c('foe_nearest'), dry], useSkill('fire_ball'))), []);
  assert.deepEqual(await messages(good([c('foe_nearest')], useItem('mega_elixir', 'self'))), [], 'saved one-condition lines still save');
  // Lines that could never fire.
  const freezeAt = (stacks, status = 'freeze') => good([c('foe_has_status', { status, stacks })]);
  assert.deepEqual(await messages(freezeAt(3)), []);
  for (const line of [freezeAt(4), freezeAt(2, 'stun')]) assert.deepEqual(await messages(line), ['This status does not stack that high.']);
  assert.deepEqual(await messages(good([c('self_surrounded', { value: 8 }), c('foe_nearest')])), []);
  assert.deepEqual(await messages(good([c('self_surrounded', { value: 9 }), c('foe_nearest')])), ['Adjacent foes go from 2 to 8.']);
  // Retired condition ids are translated in the second slot too.
  assert.deepEqual(s.normalizeLegacyGambitLines([good([dry, c('foe_hp_band', { band: 'CRITICAL' })])])[0].conditions,
    [dry, c('foe_hp', { comparator: 'lt', unit: 'percent', value: 10 })]);
  // KO: only Fairy in a Bottle, and no second condition, whichever comes first.
  const ko = c('self_has_status', { status: 'ko' });
  const fairy = useItem('fairy_in_a_bottle', 'self');
  assert.deepEqual(await messages(good([ko], fairy)), []);
  for (const conditions of [[ko, dry], [dry, ko]]) assert.ok((await messages(good(conditions, fairy))).includes('Self: Status = KO takes no second condition.'));
  assert.ok((await messages(good([dry, ko], attack))).includes('Self: Status = KO can only use Fairy in a Bottle'));
  // Items: any of the two conditions can name the side the item goes to.
  assert.deepEqual(await messages(good([dry, low], useItem('mega_elixir', 'foe'))), []);
  assert.deepEqual(await messages(good([c('ally_has_status', { status: 'ko' }), low], useItem('super_tonic_sapupema_tea', 'ally'))), []);
  assert.deepEqual(await messages(good([low, c('ally_has_status', { status: 'ko' })], useItem('super_tonic_sapupema_tea', 'ally'))), []);
  assert.ok((await messages(good([dry, low], useItem('mega_elixir', 'ally')))).length);

  // Both conditions survive the save on every path (party saves use assert + canonicalize).
  const two = [good([frozen, low])];
  await solo.createGambitPage('hero', { slotIndex: 0, lines: two });
  assert.equal(saved.lines[0].conditions.length, 2);
  await assert.rejects(() => solo.createGambitPage('hero', { slotIndex: 0, lines: [good([dry, frozen, low])] }), (e) => e.response.message.join().includes(TOO_MANY));
  assert.equal(solo.canonicalizeLines(two)[0].conditions.length, 2);
  const tournament = new TournamentGambitService({ findOneBy: async () => ({ characterId: 'hero', lines: [] }), save: async (p) => p, query: async () => [] }, solo);
  assert.equal((await tournament.update('hero', two)).lines[0].conditions.length, 2);
  await assert.rejects(() => tournament.update('hero', [good([])]));

  // Off (the default): one condition on every path. A line that was already saved with two still fights and still saves.
  const { GambitController } = require('../dist/apps/api/src/modules/gambit/gambit.controller');
  const options = () => new GambitController(solo, {}, tournament).getGambitOptions();
  assert.deepEqual(options(), { twoConditions: true });
  const ONE = 'A line takes 1 condition.';
  const refusedAsTwo = (e) => e.response.message.join().includes(ONE);
  for (const value of [undefined, '', 'false', '1']) {
    if (value === undefined) delete process.env.GAMBIT_TWO_CONDITIONS_ENABLED; else process.env.GAMBIT_TWO_CONDITIONS_ENABLED = value;
    assert.deepEqual(options(), { twoConditions: false });
    await assert.rejects(() => solo.createGambitPage('hero', { slotIndex: 0, lines: two }), refusedAsTwo);
    await assert.rejects(() => tournament.update('hero', two), refusedAsTwo);
  }
  await solo.createGambitPage('hero', { slotIndex: 0, lines: [good([frozen])] });
  // As jsonb gives it back: other key order.
  const kept = [{ conditions: [{ params: { status: 'freeze' }, id: 'foe_has_status' }, { params: { value: low.params.value, unit: low.params.unit, comparator: low.params.comparator }, id: 'foe_hp' }], action: attack, priority: 3 }];
  await solo.assertValidGambitPage(two, 'hero', undefined, 'character', kept);
  await assert.rejects(() => solo.assertValidGambitPage([good([frozen, dry])], 'hero', undefined, 'character', kept), refusedAsTwo);
  const keptTournament = new TournamentGambitService({ findOneBy: async () => ({ characterId: 'hero', lines: kept.map((l) => ({ ...l, id: 'l1' })) }), save: async (p) => p, query: async () => [] }, solo);
  assert.equal((await keptTournament.update('hero', two)).lines[0].conditions.length, 2);
  assert.equal(pick(both, [foe('both', { ...freeze(), hp: 10 }, 9)]), 'both', 'the engine always reads both');
  console.log('gambit two conditions passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
