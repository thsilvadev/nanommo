// The players on each map of the world map. Needs a throwaway PostgreSQL: helpers/disposable-db.js.
const assert = require('node:assert/strict');
const { currentDb, insert, player } = require('./helpers/disposable-db');
const { socialOn } = require('./helpers/social');
const { WorldPlayersService, MAX_WORLD_FACES } = require('../dist/apps/api/src/modules/presence/world-players.service');

(async () => {
  const db = await currentDb('world_players');
  try {
    let now = 1_800_000_000_000;
    const { social, online, redis } = socialOn(db, () => now);
    const world = new WorldPlayersService(db, online, redis);
    const make = (name, map, values = {}) => player(db, name, { level: 5, currentMapId: map, ...values });
    const known = JSON.stringify(['map_town', 'map_ipora_beach_1', 'map_empty']);
    const me = await make('Me', 'map_town', { discoveredMapIds: known });
    const ana = await make('Ana', 'map_town', { level: 30 }), bia = await make('Bia', 'map_town', { level: 40 });
    const caio = await make('Caio', 'map_ipora_beach_1'), duda = await make('Duda', 'map_ipora_beach_1');
    await make('Eva', 'map_town'); await make('Leaving', 'map_town', { pendingMapTransition: { mapId: 'x' } });
    await make('Hidden', 'map_secret');
    const party = await insert(db, 'parties', { kind: 'manual', leaderCharacterId: caio.id, mapId: 'map_ipora_beach_1' });
    for (const [orderIndex, who] of [caio, duda].entries()) await insert(db, 'party_members', { partyId: party.id, characterId: who.id, orderIndex });
    for (const who of [me, ana, bia, caio]) await online.setOnline(who.id);
    const brief = view => Object.fromEntries(view.maps.map(m => [m.mapId, [m.total, m.offline, m.online.map(p => p.name)]]));

    const queries = []; const query = db.query.bind(db);
    db.query = (sql, params) => { if (/FROM characters c/.test(sql)) queries.push(params[0]); return query(sql, params); };
    const view = await world.view(me.id);
    assert.deepEqual(brief(view), { map_town: [3, 1, ['Bia', 'Ana']], map_ipora_beach_1: [2, 1, ['Caio']] }, 'not me, no unexplored map, nothing for an empty one');
    const [first] = view.maps.find(m => m.mapId === 'map_ipora_beach_1').online;
    assert.deepEqual(Object.keys(first).sort(), ['characterId', 'level', 'look', 'name', 'partyId']);
    assert.equal(first.partyId, party.id);
    assert.ok(first.look === null || Object.keys(first.look).sort().join() === 'appearance,dominantHand,heightCm,sex');

    // Who I blocked is neither shown nor counted, for me alone.
    await social.block(me.id, 'Bia'); await social.block(me.id, 'Duda');
    assert.deepEqual(brief(await world.view(me.id)), { map_town: [2, 1, ['Ana']], map_ipora_beach_1: [1, 0, ['Caio']] });
    await db.query('UPDATE characters SET "discoveredMapIds" = $2 WHERE id = $1', [ana.id, known]);
    assert.deepEqual(brief(await world.view(ana.id)).map_town, [3, 1, ['Bia', 'Me']]);

    // Who blocked me is offline to me, as when I write to them.
    const mine = brief(await world.view(duda.id)).map_town;
    await social.block(ana.id, 'Duda');
    assert.deepEqual(brief(await world.view(duda.id)).map_town, [mine[0], mine[1] + 1, mine[2].filter(name => name !== 'Ana')]);

    // Forty people looking at once, then during ten seconds: each map is read once.
    queries.length = 0; now += 11_000;
    await Promise.all(Array.from({ length: 40 }, () => world.view(me.id)));
    now += 9_000; await world.view(ana.id);
    assert.deepEqual(queries.flat().sort(), ['map_empty', 'map_ipora_beach_1', 'map_town']);

    // A crowd: fifty faces at most, the real total.
    await query(`WITH u AS (INSERT INTO users (email, provider) SELECT 'n' || n || '@x.test', 'local' FROM generate_series(1, 300) n RETURNING id)
      INSERT INTO characters ("userId", name, level, "currentMapId", "hpCurrent", "spCurrent", "lastSeenAt") SELECT id, 'N' || row_number() OVER (), 60, 'map_ipora_beach_1', 1, 1, now() FROM u`);
    for (const row of await query(`SELECT id FROM characters WHERE name ~ '^N[0-9]+$' LIMIT 80`)) await online.setOnline(row.id);
    now += 11_000;
    const crowd = (await world.view(me.id)).maps.find(m => m.mapId === 'map_ipora_beach_1');
    assert.deepEqual([crowd.online.length, crowd.total, crowd.offline], [MAX_WORLD_FACES, 301, 220]);
    console.log('world-players: OK');
  } finally { await db.destroy(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
