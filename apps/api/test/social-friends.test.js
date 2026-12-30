// Friendship, and the one invitation at a time that it shares with the party. Needs a throwaway PostgreSQL: helpers/disposable-db.js.
const assert = require('node:assert/strict');
const { currentDb, insert, player } = require('./helpers/disposable-db');
const { socialOn, code } = require('./helpers/social');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');

const refused = (promise, expected) => assert.rejects(promise, error => { assert.equal(code(error), expected); return true; });

(async () => {
  const db = await currentDb('social_friends');
  try {
    let clock = Date.now();
    const { social, redis, online, sent } = socialOn(db, () => clock);
    const [ana, bia, caio, duda] = await Promise.all(['Ana', 'Bia', 'Caio', 'Duda'].map(name => player(db, name)));
    await insert(db, 'equipped_items', { characterId: ana.id, slot: 'mainHand', itemId: 'equip_bow_t2' });
    const friendsOf = async who => (await social.friends(who.id)).map(friend => friend.name);
    const last = event => sent(event).at(-1);

    // Asking.
    await refused(social.requestFriend(ana.id, 'Nobody'), 'CHARACTER_NOT_FOUND');
    await refused(social.requestFriend(ana.id, 'ANA'), 'CANNOT_FRIEND_SELF');
    await refused(social.requestFriend(ana.id, 'Bia'), 'TARGET_OFFLINE');
    assert.equal(sent('social:friendRequest').length, 0);
    await Promise.all([ana, bia, caio, duda].map(who => online.setOnline(who.id)));
    await social.requestFriend(ana.id, 'bia');
    let asked = last('social:friendRequest');
    assert.deepEqual([asked.characterIds, asked.payload.name], [[bia.id], 'Ana']);
    assert.ok(Math.abs(Date.parse(asked.payload.expiresAt) - Date.now() - 60000) < 5000);
    assert.equal((await social.overview(bia.id)).request.id, asked.payload.id, 'reloading the page keeps the request');
    assert.deepEqual(await friendsOf(ana), [], 'not a friend before the answer');

    // One at a time on Bia's screen.
    await refused(social.requestFriend(caio.id, 'Bia'), 'TARGET_BUSY');
    await refused(social.answerFriend(caio.id, asked.payload.id, true), 'REQUEST_EXPIRED');
    assert.equal(await redis.get(`popup:${bia.id}`), asked.payload.id, 'somebody else answering frees nothing');

    // Yes: friends on both sides, with what the window shows.
    const { friends } = await social.answerFriend(bia.id, asked.payload.id, true);
    assert.deepEqual(friends, [{ characterId: ana.id, name: 'Ana', level: ana.level, weaponType: 'bow', online: true, mapId: 'map_town' }]);
    assert.deepEqual(await friendsOf(ana), ['Bia']);
    assert.deepEqual(sent('social:changed').at(-2), { characterIds: [ana.id], event: 'social:changed', payload: { answer: 'accepted', name: 'Bia' } });
    await refused(social.requestFriend(bia.id, 'Ana'), 'ALREADY_FRIENDS');

    // No: the row goes, the screen is free, and one may ask again.
    await social.requestFriend(caio.id, 'Bia');
    await social.answerFriend(bia.id, last('social:friendRequest').payload.id, false);
    assert.deepEqual(await friendsOf(caio), []);
    await social.requestFriend(caio.id, 'Bia');

    // Unanswered: after a minute it is gone and another may ask.
    const stale = last('social:friendRequest').payload.id;
    await db.query(`UPDATE friendships SET "expiresAt" = now() - interval '1 second' WHERE id = $1`, [stale]);
    clock += 61_000;
    assert.equal((await social.overview(bia.id)).request, null);
    await refused(social.answerFriend(bia.id, stale, true), 'REQUEST_EXPIRED');
    await social.requestFriend(duda.id, 'Bia');
    await social.requestFriend(bia.id, 'Duda');
    assert.deepEqual([await friendsOf(duda), await friendsOf(bia)], [['Bia'], ['Ana', 'Duda']], 'both asked: friends at once');
    assert.equal(await redis.get(`popup:${bia.id}`), null);

    // Both click in the same instant.
    await social.removeFriend(bia.id, duda.id);
    assert.deepEqual(await friendsOf(duda), []);
    await Promise.all([social.requestFriend(duda.id, 'Bia'), social.requestFriend(bia.id, 'Duda')]);
    assert.deepEqual([await friendsOf(duda), await friendsOf(bia)], [['Bia'], ['Ana', 'Duda']]);

    // Blocked: only "busy".
    await social.block(ana.id, 'Caio');
    await refused(social.requestFriend(caio.id, 'Ana'), 'TARGET_BUSY');
    await refused(social.requestFriend(ana.id, 'Caio'), 'UNBLOCK_FIRST');
    assert.equal(await redis.get(`popup:${ana.id}`), null, 'and nobody holds her screen');

    // 100 at most, on either side.
    await db.query(`WITH u AS (INSERT INTO users (email, provider) SELECT 'n' || n || '@x.test', 'local' FROM generate_series(1, 98) n RETURNING id)
      INSERT INTO characters ("userId", name, "hpCurrent", "spCurrent", "lastSeenAt") SELECT id, 'N' || row_number() OVER (), 1, 1, now() FROM u`);
    await db.query(`INSERT INTO friendships (id, "requesterId", "addresseeId", status, "expiresAt") SELECT gen_random_uuid(), $1, id, 'accepted', now() FROM characters WHERE name ~ '^N[0-9]+$'`, [bia.id]);
    assert.equal((await friendsOf(bia)).length, 100);
    await refused(social.requestFriend(bia.id, 'Caio'), 'FRIEND_LIST_FULL');
    await refused(social.requestFriend(caio.id, 'Bia'), 'FRIEND_LIST_FULL');

    // ---- The party shares the screen ----
    const { popups } = { popups: social.popups };
    const party = new PartyService(db, {}, { getMapById: () => ({ type: 'grind' }) }, { drain: async () => {} }, popups, social);
    party.get = async () => ({}); party.tryAccepted = async () => {};
    const invite = (who, name) => party.invite(who.id, undefined, name, `${who.id}:${Math.random()}`);
    const offers = async () => (await db.query(`SELECT id, "inviterId", "candidateId" FROM party_invites WHERE status = 'offered'`));

    const both = await Promise.allSettled([invite(caio, 'Duda'), social.requestFriend(ana.id, 'Duda')]);
    assert.deepEqual(both.map(result => result.status).sort(), ['fulfilled', 'rejected'], 'one popup');
    assert.equal(code(both.find(result => result.status === 'rejected').reason), 'TARGET_BUSY');
    clock += 61_000;
    await db.query(`DELETE FROM friendships WHERE status = 'pending'`); await db.query('DELETE FROM party_invites');

    // Declining, accepting and withdrawing all free it.
    for (const answer of [id => party.cancelInvite(duda.id, id), id => party.accept(duda.id, id), id => party.cancelInvite(caio.id, id)]) {
      await invite(caio, 'Duda');
      await refused(invite(ana, 'Duda'), 'TARGET_BUSY');
      const [offer] = await offers();
      await answer(offer.id);
      assert.equal(await redis.get(`popup:${duda.id}`), null);
      await db.query('DELETE FROM party_invites');
    }

    // An invite refused by a rule leaves the screen free; so does a failure after the claim.
    await db.query(`UPDATE characters SET "currentMapId" = 'map_ipora_beach_1' WHERE id = $1`, [caio.id]);
    await refused(invite(caio, 'Duda'), 'PARTY_SAME_MAP_REQUIRED');
    assert.equal(await redis.get(`popup:${duda.id}`), null);
    await db.query(`UPDATE characters SET "currentMapId" = 'map_town' WHERE id = $1`, [caio.id]);
    const event = party.event; party.event = async () => { throw new Error('boom'); };
    await assert.rejects(invite(caio, 'Duda'), /boom/);
    assert.equal(await redis.get(`popup:${duda.id}`), null);
    party.event = event;

    await refused(invite(caio, 'Ana'), 'TARGET_BUSY');
    await refused(invite(ana, 'Caio'), 'UNBLOCK_FIRST');

    // Blocked while the accepted invitation waits for the battle to end: it no longer joins them.
    await db.query('DELETE FROM party_invites'); await db.query('DELETE FROM character_blocks');
    const joins = new PartyService(db, {}, { getMapById: () => ({ type: 'town' }) }, { drain: async () => {} }, popups, social);
    const accepted = mode => insert(db, 'party_invites', { inviterId: ana.id, candidateId: caio.id, mode, status: 'accepted', clientRequestId: `${Math.random()}`, expiresAt: new Date(Date.now() + 60000) });
    await accepted('manual');
    await social.block(caio.id, 'Ana');
    assert.equal((await db.query('SELECT status FROM party_invites'))[0].status, 'cancelled');
    await accepted('manual'); await accepted('auto'); // as if made in the same instant as the block
    await joins.tryAccepted();
    assert.equal((await db.query('SELECT 1 FROM party_members')).length, 0);
    assert.equal((await db.query(`SELECT 1 FROM party_invites WHERE status <> 'cancelled'`)).length, 0);
    await db.query('DELETE FROM character_blocks'); await db.query('INSERT INTO character_blocks ("blockerId", "blockedId") VALUES ($1, $2)', [ana.id, caio.id]);

    // AutoParty: no popup, and never two who blocked each other.
    await db.query('DELETE FROM party_invites');
    await db.query(`UPDATE characters SET "autoPartyEnabled" = true, "currentMapId" = 'map_ipora_beach_1', status = 'grinding', "mapEnteredAt" = now() WHERE id = ANY($1::uuid[])`, [[ana.id, bia.id, caio.id, duda.id]]);
    for (const [index, who] of [ana, caio, bia, duda].entries()) await db.query(`UPDATE characters SET "mapEnteredAt" = '2026-12-01T00:00:00Z'::timestamptz + make_interval(secs => $2) WHERE id = $1`, [who.id, index]);
    await redis.set(`popup:${bia.id}`, 'something else', 'EX', 60);
    await party.matchmake();
    const auto = await db.query(`SELECT "inviterId", "candidateId" FROM party_invites WHERE mode = 'auto'`);
    assert.deepEqual(auto.map(row => row.inviterId), [ana.id, ana.id]);
    assert.deepEqual(auto.map(row => row.candidateId).sort(), [bia.id, duda.id].sort(), 'Caio waits: Ana blocked him');

    // When the longest waiting player can pair with nobody, the others still find each other.
    await db.query('DELETE FROM party_invites');
    await db.query('INSERT INTO character_blocks ("blockerId", "blockedId") VALUES ($1, $2), ($1, $3)', [ana.id, bia.id, duda.id]);
    await party.matchmake();
    assert.deepEqual(new Set((await db.query('SELECT "inviterId" FROM party_invites')).map(row => row.inviterId)), new Set([caio.id]));
    console.log('social-friends: OK');
  } finally { await db.destroy(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
