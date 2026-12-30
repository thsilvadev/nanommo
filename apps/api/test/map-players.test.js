// The players around me. Needs a throwaway PostgreSQL: helpers/disposable-db.js.
const assert = require('node:assert/strict');
const { currentDb, insert, player } = require('./helpers/disposable-db');
const { socialOn } = require('./helpers/social');
const { MapPlayersService, MAX_MAP_PLAYERS, MAX_MAP_LOOKS } = require('../dist/apps/api/src/modules/presence/map-players.service');

(async () => {
  const db = await currentDb('map_players');
  try {
    const { social, online } = socialOn(db);
    const around = new MapPlayersService(db, online, { getItemById: id => ({ weaponType: id === 'equip_bow_t2' ? 'bow' : undefined }) });
    const make = (name, level, values = {}) => player(db, name, { level, ...values });
    const me = await make('Me', 10), ana = await make('Ana', 5), bia = await make('Bia', 30), caio = await make('Caio', 20), duda = await make('Duda', 8), away = await make('Away', 40);
    await make('Leaving', 50, { pendingMapTransition: { mapId: 'map_ipora_beach_1' } });
    await make('Elsewhere', 50, { currentMapId: 'map_ipora_beach_1' });
    await insert(db, 'equipped_items', { characterId: ana.id, slot: 'mainHand', itemId: 'equip_bow_t2' });
    await insert(db, 'equipped_items', { characterId: ana.id, slot: 'body', itemId: 'equip_other' });
    const party = await insert(db, 'parties', { kind: 'manual', leaderCharacterId: ana.id, mapId: 'map_town' });
    for (const [orderIndex, who] of [ana, bia, away].entries()) await insert(db, 'party_members', { partyId: party.id, characterId: who.id, orderIndex });
    for (const who of [me, ana, bia, caio, duda]) await online.setOnline(who.id);
    const names = async who => (await around.around(who.id)).players.map(row => row.name);

    const view = await around.around(me.id);
    assert.equal(view.mapId, 'map_town');
    assert.deepEqual(view.players.map(row => row.name), ['Bia', 'Ana', 'Caio', 'Duda', 'Away'], 'online first, a party side by side, then by level');
    assert.deepEqual(view.players[1], { characterId: ana.id, name: 'Ana', level: 5, weaponType: 'bow', online: true, partyId: party.id, partyLeaderId: ana.id, partySize: 3 });
    assert.deepEqual([view.players[2].partyId, view.players[2].partySize, view.players[2].weaponType, view.players[4].online], [null, 0, null, false]);

    // The arena's passers ask for the bodies too.
    await db.query(`UPDATE characters SET appearance = '{"v":1,"hair":2}', sex = 'female', "heightCm" = 170, "statusEffects" = '[]' WHERE id = $1`, [ana.id]);
    await db.query('UPDATE characters SET appearance = NULL WHERE id = $1', [away.id]);
    const looks = (await around.around(me.id, true)).players;
    assert.deepEqual(looks.map(row => row.name), view.players.map(row => row.name));
    assert.deepEqual(looks[1].look, { sex: 'female', heightCm: 170, appearance: { v: 1, hair: 2 }, dominantHand: 'right', equipment: { mainHand: 'equip_bow_t2', body: 'equip_other' }, refinement: null, essence: null, souls: 0 });
    assert.equal(looks[4].look, null, 'no appearance yet');
    assert.ok(!('look' in view.players[1]), 'only when asked for');

    await social.block(me.id, 'Bia');
    assert.deepEqual(await names(me), ['Caio', 'Duda', 'Ana', 'Away'], 'not who I blocked');
    assert.equal((await around.around(bia.id)).players.find(row => row.name === 'Me').online, false, 'and to her I am offline, as when she writes to me');

    await db.query(`UPDATE characters SET "pendingMapTransition" = '{"mapId":"x"}' WHERE id = $1`, [me.id]);
    assert.deepEqual(await around.around(me.id), { mapId: null, players: [] }, 'between two maps');
    await db.query('UPDATE characters SET "pendingMapTransition" = NULL WHERE id = $1', [me.id]);

    // More than fits: the ones online never fall off the list.
    await db.query(`WITH u AS (INSERT INTO users (email, provider) SELECT 'n' || n || '@x.test', 'local' FROM generate_series(1, 150) n RETURNING id)
      INSERT INTO characters ("userId", name, level, "currentMapId", "hpCurrent", "spCurrent", "lastSeenAt") SELECT id, 'N' || row_number() OVER (), 60, 'map_town', 1, 1, now() FROM u`);
    const crowd = await names(me);
    assert.equal(crowd.length, MAX_MAP_PLAYERS);
    assert.deepEqual(crowd.slice(0, 3), ['Caio', 'Duda', 'Ana']);
    assert.equal((await around.around(me.id, true)).players.length, MAX_MAP_LOOKS);
    console.log('map-players: OK');
  } finally { await db.destroy(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
