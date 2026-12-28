// Direct-execution Node test: `node apps/api/test/essence-catalog.test.js` (after building shared and api).
// The 29 monster essences: what each one is, where it drops, that the drop moves no other roll, and its line in the world chat.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { resolveRewards, buildStealTable, validateEssences } = require(path.join(root, 'packages/shared/dist'));
const { DataService } = require('../dist/apps/api/src/modules/data/data.service');
const { ChatService } = require('../dist/apps/api/src/modules/chat/chat.service');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { PartyWorkerService } = require('../dist/apps/api/src/modules/party/party-worker.service');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const items = read('items.json'), monsters = read('monsters.json').monsters, maps = read('maps.json').maps, skillTrees = read('skill_trees.json');
const globalItemDrops = read('global_item_drops.json').drops;
const essences = items.essences ?? [];
const allItems = Object.values(items).filter(Array.isArray).flat();
const byId = Object.fromEntries(allItems.map((item) => [item.id, item]));
const CHANCE = 0.0005;
const tests = [];
const test = (title, fn) => tests.push([title, fn]);

// Spec section 4 (docs/superpowers/specs/2026-12-23-essencias-design.md), row by row.
const skill = (id, level) => ({ skill: { id, level } });
const TABLE = {
  mutantbee: ['weapon', 'Mutant Bee', skill('essence_sting', 1)],
  direwolf: ['weapon', 'Dire Wolf', skill('essence_enraged_strike', 1)],
  mudflatcrocodile: ['weapon', 'Mudflat Crocodile', { stats: { atk: 20, attackSpeed: -10 } }],
  giantmosquito: ['weapon', 'Giant Carapanã', skill('essence_lifesteal', 1)],
  unicorn: ['weapon', 'Unicorn', skill('essence_channel', 1)],
  flamingtreant: ['weapon', 'Flaming Treant', skill('essence_flaming_pound', 1)],
  sacredforestguardian: ['weapon', 'Sacred Forest Guardian', skill('essence_opening_spear', 2)],
  gravelhorn: ['shield', 'Gravelhorn', { damageTaken: { melee: 0.92, ranged: 0.92, magic: 1.05 } }],
  saltfangcrab: ['shield', 'Saltfang Crab', { stats: { def: 6 }, damageTaken: { fire: 0.8 } }],
  venomviper: ['shield', 'Venom Viper', skill('essence_greater_poison', 1)],
  ruinsguardian: ['shield', 'Ruins Guardian', skill('essence_ground_slam', 1)],
  brokensentinel: ['shield', 'Broken Sentinel', skill('essence_physical_reflection', 1)],
  arcanewisp: ['rune', 'Arcane Wisp', skill('essence_magic_reflection', 3)],
  wraith: ['rune', 'Wailing Wraith', skill('ice_bolt', 1)],
  slime: ['head', 'Slime', { damageTaken: { magic: 0.92, melee: 1.05 } }],
  needlebackstalker: ['head', 'Needleback Stalker', skill('essence_spines', 1)],
  rootboundbrute: ['head', 'Rootbound Brute', skill('essence_rage', 1)],
  kwaiouaranger: ['head', 'Kwaiouá Ranger', { flags: ['rangePlusOne'] }],
  moonleafarcanist: ['head', 'Moonleaf Arcanist', skill('essence_moonhush', 3)],
  thornsprout: ['body', 'Thornsprout', { stats: { moveSpeed: -8 }, flags: ['rooted'] }],
  sandscorpion: ['body', 'Sand Scorpion', { stats: { def: 6 } }],
  ridgebreaker: ['body', 'Ridgebreaker', { damageTaken: { melee: 0.94 } }],
  giantspider: ['body', 'Giant Spider', skill('essence_silk_snare', 1)],
  aramaianwarden: ['body', 'Aramaian Warden', { stats: { def: 10 }, flags: ['revealAdjacent'] }],
  boneknight: ['body', 'Bone Knight', skill('essence_regenerate', 2)],
  fieldbat: ['shoes', 'Field Bat', { stats: { moveSpeed: 6 } }],
  mudcrawler: ['shoes', 'Mudcrawler', { flags: ['halfSlow'] }],
  bandit: ['shoes', 'Bandit', skill('essence_pickpocket', 1)],
  giantmantis: ['shoes', 'Giant Mantis', { stats: { evasion: 8 } }],
};
// Spec section 5: name, active or passive, highest level.
const SKILLS = {
  essence_sting: ['Sting', 'active', 3], essence_enraged_strike: ['Enraged Strike', 'active', 3], essence_ground_slam: ['Ground Slam', 'active', 3],
  essence_moonhush: ['Moonhush', 'active', 5], essence_magic_reflection: ['Magic Reflection', 'active', 5], essence_regenerate: ['Regenerate', 'active', 5],
  essence_pickpocket: ['Pickpocket', 'active', 5], essence_lifesteal: ['Lifesteal', 'passive', 3], essence_channel: ['Channel', 'passive', 3],
  essence_flaming_pound: ['Flaming Pound', 'passive', 3], essence_opening_spear: ['Opening Spear', 'passive', 3], essence_greater_poison: ['Greater Poison', 'passive', 3],
  essence_physical_reflection: ['Physical Reflection', 'passive', 3], essence_spines: ['Spines', 'passive', 3], essence_rage: ['Rage', 'passive', 3],
  essence_silk_snare: ['Silk Snare', 'passive', 3],
};

// ---- catalogue --------------------------------------------------------------------
test('29 essences, with the slots, values and levels of the spec', () => {
  assert.equal(essences.length, 29);
  assert.deepEqual(essences.map((e) => e.id).sort(), Object.keys(TABLE).map((key) => `essence_${key}`).sort());
  for (const [key, [slot, monsterName, effect]] of Object.entries(TABLE)) {
    const item = byId[`essence_${key}`];
    assert.equal(item.type, 'essence', key);
    const { color, ...rest } = item.essence;
    assert.deepEqual(rest, { monsterId: `mon_${key}`, slot, ...effect }, key);
    assert.equal(item.name, `${monsterName} Essence`, key);
    assert.equal(monsters.find((m) => m.id === `mon_${key}`).name, monsterName);
  }
  const slots = {};
  for (const item of essences) slots[item.essence.slot] = (slots[item.essence.slot] ?? 0) + 1;
  assert.deepEqual(slots, { weapon: 7, shield: 5, rune: 2, head: 5, body: 6, shoes: 4 });
  assert.equal(essences.filter((item) => item.essence.skill).length, 17);
  assert.equal(essences.filter((item) => item.essence.stats || item.essence.damageTaken || item.essence.flags).length, 12);
});

test('one per monster of a map or raid, none for the three that appear nowhere', () => {
  const present = new Set(maps.flatMap((map) => (map.monsters ?? []).flatMap((row) => [row.monsterId, ...(row.raid?.candidates ?? []).map((c) => c.monsterId)])));
  assert.deepEqual(essences.map((e) => e.essence.monsterId).sort(), [...present].sort());
  for (const id of ['mon_duneraider', 'mon_mirageStalker', 'mon_cindergolem']) {
    assert.ok(monsters.some((m) => m.id === id));
    assert.ok(!present.has(id));
    assert.ok(!monsters.find((m) => m.id === id).drops.some((d) => d.itemId.startsWith('essence_')));
  }
});

test('stackable, epic, 1000 gold at the vendor, sellable on the Market; texts in both languages', () => {
  for (const item of essences) {
    assert.deepEqual([item.stackable, item.maxStack, item.rarity, item.sellPriceToVendor], [true, 20, 'epic', 1000], item.id);
    // An NPC pays 40% of the Market's reference price.
    assert.equal(Math.floor(item.marketBasePrice * 0.4), 1000, item.id);
    assert.notEqual(item.questOnly, true);
    for (const language of ['en-US', 'pt-BR']) {
      assert.equal(item.locales[language].name, item.name, `${item.id}: the name stays in English`);
      assert.ok(item.locales[language].description.length > 20, item.id);
      assert.ok(!item.locales[language].description.includes('\u2014'), item.id);
    }
    assert.equal(item.locales['en-US'].description, item.description);
    assert.notEqual(item.locales['pt-BR'].description, item.description);
    const { skill: granted } = item.essence;
    if (granted) for (const language of ['en-US', 'pt-BR']) {
      const text = item.locales[language].description, definition = [...(skillTrees.essenceSkills ?? []), ...Object.values(skillTrees.trees).flat()].find((s) => s.id === granted.id);
      assert.ok(text.includes(definition.name) && text.includes(`${granted.level}`) && text.includes(`${definition.maxRank}`), `${item.id}: ${text}`);
    }
  }
});

test('nothing else in the game is called Essence, and the Wraith part is the Wraith Shroud', () => {
  for (const item of allItems) if (item.type !== 'essence') for (const name of [item.name, ...Object.values(item.locales ?? {}).map((l) => l.name ?? '')]) assert.ok(!/ess[eê]nc/i.test(name), `${item.id}: ${name}`);
  assert.equal(byId.part_wraith_common.name, 'Wraith Shroud');
  assert.ok(!/essenc/i.test(byId.part_wraith_common.description));
  for (const file of ['DROP_TABLE.md', 'docs/item-catalog.md', 'apps/frontend/assets/ui/items/manifest.json', 'apps/frontend/assets/ui/items/preview.html',
    'apps/frontend/assets/ui/items/svg/monster_parts/part_wraith_common.svg', 'apps/frontend/assets/ui/items/svg-noframe/monster_parts/part_wraith_common.svg']) assert.ok(!fs.readFileSync(path.join(root, file), 'utf8').includes('Wraith Essence'), file);
});

test('every granted level is below the highest level of its skill', () => {
  const listed = Object.fromEntries((skillTrees.essenceSkills ?? []).map((s) => [s.id, [s.name, s.kind, s.maxRank]]));
  assert.deepEqual(listed, SKILLS);
  const max = { ...Object.fromEntries(Object.entries(SKILLS).map(([id, row]) => [id, row[2]])), ice_bolt: skillTrees.trees.staff.find((s) => s.id === 'ice_bolt').maxRank };
  for (const item of essences) if (item.essence.skill) assert.ok(item.essence.skill.level >= 1 && item.essence.skill.level < max[item.essence.skill.id], item.id);
});

test('icons: a looping picture of at most 80 KB, a still one that stands in for it and a framed one', () => {
  for (const item of essences) {
    const animated = fs.readFileSync(path.join(root, `apps/frontend/assets/ui/items/svg-noframe/essences/${item.id}_alpha.png`));
    assert.ok(animated.includes('acTL') && animated.length <= 80 * 1024, `${item.id}: ${animated.length} bytes`);
    for (const set of ['svg', 'svg-noframe']) assert.ok(fs.readFileSync(path.join(root, `apps/frontend/assets/ui/items/${set}/essences/${item.id}.svg`), 'utf8').includes(`<title>${item.name}</title>`), `${set} ${item.id}`);
  }
});

test('light: every essence has its own colour, bright enough to shine and in the hue of its icon', async () => {
  const { ESSENCES } = await import(require('node:url').pathToFileURL(path.join(root, 'tools/item-illustrations/essences/config.mjs')).href);
  const hsv = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), span = max - Math.min(r, g, b);
    return { h: !span ? 0 : 60 * (max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4), s: max ? span / max : 0, v: max };
  };
  assert.equal(new Set(essences.map((item) => item.essence.color)).size, essences.length, 'no two alike');
  for (const item of essences) {
    const light = hsv(item.essence.color), icon = hsv(ESSENCES[item.id.slice('essence_'.length)].drop[1]);
    assert.ok(light.v >= 0.65, `${item.id}: too dark to shine`);
    const apart = Math.abs(light.h - icon.h);
    assert.ok(Math.min(apart, 360 - apart) <= 20, `${item.id}: ${item.essence.color} is not the colour of its icon`);
  }
  const broken = structuredClone(items);
  for (const wrong of [undefined, 'red', '#FFF']) {
    broken.essences[0].essence.color = wrong;
    assert.match(validateEssences(broken, monsters, skillTrees).join(), /needs a color/, `${wrong}`);
  }
});

// ---- drops ------------------------------------------------------------------------
test('each monster drops its own essence once, last in the list, at 0.05%', () => {
  for (const monster of monsters) {
    const rows = monster.drops.filter((d) => byId[d.itemId]?.type === 'essence');
    const own = essences.find((e) => e.essence.monsterId === monster.id);
    assert.deepEqual(rows, own ? [{ itemId: own.id, chance: CHANCE }] : [], monster.id);
    if (own) assert.equal(monster.drops.at(-1).itemId, own.id, 'each entry rolls by its place in the list');
  }
  assert.ok(!globalItemDrops.some((d) => byId[d.itemId]?.type === 'essence'));
});

const isEssence = (drop) => byId[drop.itemId]?.type === 'essence';
const without = (monster) => ({ ...monster, drops: monster.drops.filter((d) => byId[d.itemId]?.type !== 'essence') });
const certain = (monster) => ({ ...monster, drops: monster.drops.map((d) => (byId[d.itemId]?.type === 'essence' ? { ...d, chance: 1 } : d)) });
const { essences: _new, ...oldItems } = items;

test('a battle seed keeps every drop it had, in the same order', () => {
  for (const monster of monsters) for (let i = 0; i < 400; i++) {
    const roll = (m, catalogue) => resolveRewards({ monster: m, mapId: 'map_green_grounds_0', outcome: 'win', items: catalogue, killIndex: i % 40, seed: `seed${i}`, characterLevel: 1, globalItemDrops });
    const before = roll(without(monster), oldItems), after = roll(certain(monster), items);
    assert.deepEqual(after.drops.slice(0, before.drops.length), before.drops, `${monster.id} ${i}: the essence comes after all the others`);
    assert.equal(after.drops.filter(isEssence).length, after.drops.length - before.drops.length);
    assert.equal(after.xpGain, before.xpGain);
  }
});

test('the measured chance is 0.05% a kill', () => {
  const slime = monsters.find((m) => m.id === 'mon_slime'), kills = 200000;
  let found = 0;
  for (let i = 0; i < kills; i++) found += resolveRewards({ monster: slime, mapId: 'map_green_grounds_0', outcome: 'win', items, killIndex: i % 50, seed: `s${i}`, characterLevel: 1, globalItemDrops: [] }).drops.filter(isEssence).length;
  assert.ok(found > 65 && found < 140, `${found} in ${kills}, 100 expected`);
});

test('Steal never takes an essence, in no monster', () => {
  for (const monster of monsters) assert.ok(!buildStealTable(monster, byId).some((entry) => byId[entry.itemId].type === 'essence'), monster.id);
  const wolf = certain(monsters.find((m) => m.id === 'mon_direwolf'));
  assert.ok(buildStealTable(wolf, byId).length > 0);
  assert.ok(!buildStealTable(wolf, byId).some((entry) => entry.itemId === 'essence_direwolf'));
});

// ---- startup ----------------------------------------------------------------------
function dataService(change = () => {}) {
  const cwd = process.cwd();
  process.chdir(path.join(root, 'apps/api'));
  try {
    const service = new DataService();
    service.logger = { log() {}, error() {}, warn() {}, debug() {} };
    service.onModuleInit();
    change(service);
    return service;
  } finally { process.chdir(cwd); }
}

test('the API finds essences by id and refuses to start with a broken one', () => {
  assert.equal(dataService().getItemById('essence_slime').name, 'Slime Essence');
  const broken = {
    'unknown monster': (e) => { e.essence.monsterId = 'mon_nobody'; },
    'unknown slot': (e) => { e.essence.slot = 'cape'; },
    'unknown skill': (e) => { e.essence.skill = { id: 'essence_nothing', level: 1 }; },
    'level 0': (e) => { e.essence.skill = { id: 'essence_sting', level: 0 }; },
    'level above the highest': (e) => { e.essence.skill = { id: 'essence_sting', level: 4 }; },
    'level that is not whole': (e) => { e.essence.skill = { id: 'essence_sting', level: 1.5 }; },
    'unknown stat': (e) => { e.essence.stats = { luck: 5 }; },
    'stat that is no number': (e) => { e.essence.stats = { atk: 'many' }; },
    'unknown damage kind': (e) => { e.essence.damageTaken = { water: 0.9 }; },
    'negative damage': (e) => { e.essence.damageTaken = { melee: -0.1 }; },
    'unknown flag': (e) => { e.essence.flags = ['flying']; },
    'no effect': (e) => { delete e.essence.stats; delete e.essence.damageTaken; delete e.essence.flags; delete e.essence.skill; },
    'no block': (e) => { delete e.essence; },
    'id without the prefix': (e) => { e.id = 'slime'; },
    'not stackable': (e) => { e.stackable = false; },
  };
  for (const [why, change] of Object.entries(broken)) assert.throws(() => dataService((s) => change(s.items.essences[0])).validateCatalogues(), /essence/i, why);
  assert.throws(() => dataService((s) => { s.items.essences[1].essence.monsterId = s.items.essences[0].essence.monsterId; }).validateCatalogues(), /essence/i, 'two for one monster');
  assert.throws(() => dataService((s) => { s.items.essences.push(s.items.essences[0]); }).validateCatalogues(), /essence/i, 'the same twice');
  assert.throws(() => dataService((s) => { delete s.items.essences; }).validateCatalogues(), /essences/i, 'no list');
  assert.throws(() => dataService((s) => { s.skillTrees.essenceSkills[0].maxRank = 0; }).validateCatalogues(), /essence/i, 'skill without levels');
  assert.deepEqual(validateEssences(items, monsters, skillTrees), []);
});

// ---- chat -------------------------------------------------------------------------
function chat(messages = []) {
  const service = Object.create(ChatService.prototype), lists = {}, published = [], seen = new Set();
  const redis = {
    set: async (key) => { if (seen.has(key)) return null; seen.add(key); return 'OK'; },
    multi: () => { const m = { lpush: (key, row) => { (lists[key] ??= []).unshift(row); return m; }, ltrim: (key, a, b) => { lists[key] = lists[key].slice(a, b + 1); return m; }, exec: async () => [] }; return m; },
    publish: async (channel, row) => published.push([channel, JSON.parse(row)]), lrange: async (key, a, b) => (lists[key] ?? []).slice(a, b + 1),
  };
  Object.assign(service, { redis, dataService: { getItemById: (id) => byId[id] }, globalHistory: { list: async (limit) => messages.slice(-limit) }, logger: { error: (m) => { throw new Error(m); } } });
  return { service, published };
}

test('world chat: one line per find, kept in the history, never a message of the player', async () => {
  const past = { id: 'm1', senderCharacterId: 'x', senderNameSnapshot: 'Ana', message: 'hi', sentAt: new Date(Date.now() - 60000) };
  const { service, published } = chat([past]);
  await service.announceEssenceFind('Hero', 'essence_slime', 'b:c:0');
  await service.announceEssenceFind('Hero', 'essence_slime', 'b:c:0');
  assert.equal(published.length, 1);
  const [channel, row] = published[0];
  assert.equal(channel, 'gateway:chat:global');
  assert.deepEqual([row.channel, row.type, row.key, row.params, row.message], ['global', 'essence_find', 'essence.found', { name: 'Hero', itemId: 'essence_slime' }, 'Hero found Slime Essence!']);
  assert.equal(row.senderCharacterId, undefined, 'no speech bubble over the finder');
  await service.announceEssenceFind('Hero', 'essence_slime', 'b2:c:0');
  const history = await service.getChatHistory('global', 40);
  assert.deepEqual(history.map((r) => r.message), ['hi', 'Hero found Slime Essence!', 'Hero found Slime Essence!'], 'oldest first');
  assert.equal((await service.getChatHistory('global', 1)).length, 1);
});

test('solo: said once, only for what reached the bag', async () => {
  const said = [], service = Object.create(BattleService.prototype);
  Object.assign(service, { dataService: { getItemById: (id) => byId[id] }, chat: { announceEssenceFind: async (...args) => said.push(args) }, logger: { warn() {}, log() {}, debug() {} } });
  const granted = [{ itemId: 'mat_glue', quantity: 1 }, { itemId: 'essence_slime', quantity: 1 }];
  await service.announceSoloEssences({ id: 'c', name: 'Hero' }, 'battle', granted);
  assert.deepEqual(said, [['Hero', 'essence_slime', 'battle:c:0']]);
  await service.announceSoloEssences({ id: 'c', name: 'Hero' }, 'battle', [granted[0]]);
  assert.equal(said.length, 1);
  Object.assign(service, { chat: { announceEssenceFind: async () => { throw new Error('redis is away'); } } });
  await service.announceSoloEssences({ id: 'c', name: 'Hero' }, 'battle', granted);
  const source = fs.readFileSync(path.join(root, 'apps/api/src/modules/battle/battle.service.ts'), 'utf8');
  assert.match(source, /publishDropNotices\(result\.character\.id[^\n]*\n[^\n]*announceSoloEssences\(result\.character, battleId, result\.dropNotificationState\.granted\)/, 'right after the committed settlement');
});

test('a full bag: the lost essence is notified by name, in both languages, and nobody announces it', async () => {
  const settle = async (canFit) => {
    const service = Object.create(BattleService.prototype), notices = [], said = [], added = [];
    Object.assign(service, {
      dataService: { getItemById: (id) => byId[id] }, logger: { warn() {}, log() {}, debug() {} }, chat: { announceEssenceFind: async (...args) => said.push(args) },
      inventoryService: { canFitInventoryDrop: async () => canFit, addItem: async (_c, itemId) => added.push(itemId) },
      notifications: { publish: async (characterId, notice) => notices.push([characterId, notice]) }, gatewayService: { publishItemsObtained: async () => {} },
    });
    const manager = { getRepository: () => ({ count: async () => 5 }), query: async () => [{ inventory_extra_slots: 0, warehouse_extra_slots: 0, gambit_extra_pages: 0 }] };
    const character = { id: 'c', name: 'Hero', knownItemIds: [] };
    const state = await service.grantBattleDropsBestEffort(character, { id: 'battle', drops: [{ itemId: 'mat_glue', quantity: 1 }, { itemId: 'essence_slime', quantity: 1 }] }, manager);
    await service.publishDropNotices('c', state);
    await service.announceSoloEssences(character, 'battle', state.granted);
    return { notices: notices.filter(([, notice]) => notice.kind === 'rare_drop_discarded'), said, added };
  };
  const full = await settle(false);
  assert.deepEqual([full.added, full.said], [[], []]);
  assert.deepEqual(full.notices, [['c', { kind: 'rare_drop_discarded', target: 'inventory', title: { 'pt-BR': 'Item descartado!', 'en-US': 'Item discarded!' },
    body: { 'pt-BR': 'Você dropou Slime Essence, mas o inventário estava cheio!', 'en-US': 'You dropped Slime Essence, but your inventory was full!' }, data: { itemId: 'essence_slime' } }]], 'one notice, and none for the common glue');
  const room = await settle(true);
  assert.deepEqual([room.added, room.notices, room.said.length], [['mat_glue', 'essence_slime'], [], 1]);
});

/** A won party fight of a and b against one Slime: every grant, and what the worker says afterwards. */
async function party(slime, { seed = 's', full = false, multipliers, catalogue = items } = {}) {
  const service = Object.create(SharedBattleService.prototype), grants = [], outbox = [], said = [];
  const players = ['a', 'b'].map((id) => ({ id, kind: 'character', team: 'a', inventory: {}, snapshot: { level: 1, maxHp: 100, maxSp: 50, masteryEquipment: [] } }));
  const after = Object.fromEntries(players.map((a) => [a.id, { hp: 100, sp: 50, inventory: {}, statusEffects: [], cooldowns: {}, foodBuffs: [] }]));
  const row = { id: 'battle', state: 'started', mapId: 'map_green_grounds_0', seed, revision: 1, startAt: new Date(0), endAt: new Date(1000),
    snapshot: { balanceRulesVersion: 1, ...(multipliers ? { dropMultipliers: multipliers } : {}), rewardSnapshot: { monsters: { mon_slime: slime }, items: catalogue, globalItemDrops }, actors: [...players, { id: 'monster:a:0', kind: 'monster', team: 'b', definitionId: 'mon_slime' }] },
    log: { outcome: 'win', durationTicks: 20, events: [], escapedActorIds: [], actorsAfter: after }, result: { roster: [{ characterId: 'a', killIndex: 3 }] } };
  const repo = { save: async (x) => x, findOneBy: async () => null };
  const manager = { getRepository: () => repo, query: async (sql, args) => { if (sql.startsWith('SELECT * FROM shared_battles')) return row.state === 'started' ? [row] : []; if (sql.startsWith('UPDATE shared_battles SET state=')) row.state = args[1]; return []; } };
  Object.assign(service, {
    data: { getMonsterById: () => slime, getItems: () => catalogue, getItemById: (id) => byId[id], getGlobalItemDrops: () => ({ drops: globalItemDrops }), getXpToNextLevel: () => 1000 },
    inventory: { canFitInventoryDrop: async () => !full, addItem: async (id, itemId, _n, _l, instanceData) => grants.push({ id, itemId, instanceData }) },
    quests: { recordBattleVictory: async () => {} }, battle: {}, event: async (_m, characterId, event, payload) => outbox.push({ id: `${outbox.length}`, characterId, event, payload }),
  });
  const ctx = { characters: players.map((a) => ({ id: a.id, name: `Name ${a.id}`, level: 1, xp: 0, unspentAttributePoints: 0, dietLevels: {}, knownItemIds: [] })), manager, now: 500 };
  await service.resolve(ctx, row, async () => {});
  assert.equal(await service.resolve(ctx, row, async () => {}), false, 'a redelivered job grants nothing');
  const worker = Object.create(PartyWorkerService.prototype);
  Object.assign(worker, {
    battle: { announceEssenceFind: async (...args) => said.push(args) }, logger: { warn(m) { throw new Error(m); } }, redis: { publish: async (_c, body) => assert.ok(!body.includes('"essences"'), 'the list is not sent to the client') },
    emptyQueueBackoff: new Map(), gate: { isLocallyReady: () => true, assertReadyForProcessing: async () => {} }, party: { tryAccepted: async () => {}, matchmake: async () => {} },
    db: { query: async (sql) => (sql.startsWith('SELECT * FROM party_outbox') ? outbox.filter((e) => e.event === 'battle:sharedUpdated') : []) },
    characters: { getCharacterDtoById: async () => null }, inventory: { getInventory: async () => [], recordSplitFailure: async () => {} }, townRoster: { syncCharacter: async () => {} },
  });
  await worker.pulse();
  return { grants, said };
}

test('party: the raffle of every other drop stays, the winner of the essence is announced once', async () => {
  const slime = monsters.find((m) => m.id === 'mon_slime');
  // Many drops at once, so that a shifted raffle would show.
  const generous = { ...slime, drops: slime.drops.map((d) => (byId[d.itemId]?.type === 'essence' ? { ...d, chance: 1 } : { ...d, chance: Math.max(0.4, d.chance) })) };
  const winners = new Set();
  for (let i = 0; i < 40; i++) for (const multipliers of [undefined, { a: 2, b: 1 }]) {
    const before = await party(without(generous), { seed: `p${i}`, multipliers, catalogue: oldItems }), now = await party(generous, { seed: `p${i}`, multipliers });
    const rest = now.grants.filter((g) => !isEssence(g)), won = now.grants.filter(isEssence);
    assert.deepEqual(rest, before.grants, `seed p${i}`);
    assert.equal(won.length, 1);
    winners.add(won[0].id);
    assert.deepEqual(now.said, [[`Name ${won[0].id}`, 'essence_slime', `battle:${won[0].id}:0`]]);
    assert.deepEqual(before.said, []);
  }
  assert.equal(winners.size, 2, 'raffled among the living');
  assert.deepEqual((await party(generous, { full: true })).said, [], 'a full bag gets nothing and says nothing');
});

(async () => {
  let failed = 0;
  for (const [title, fn] of tests) {
    try { await fn(); } catch (error) { failed++; console.error(`FAIL ${title}\n  ${String(error.message).split('\n').slice(0, 8).join('\n  ')}`); }
  }
  console.log(`essence-catalog: ${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
