// Asking the leader for a place in the party. Needs a throwaway PostgreSQL: helpers/disposable-db.js.
const assert = require('node:assert/strict');
const { currentDb, player } = require('./helpers/disposable-db');
const { socialOn, code } = require('./helpers/social');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');

const refused = (promise, expected) => assert.rejects(promise, error => { assert.equal(code(error), expected); return true; });

(async () => {
  const db = await currentDb('party_join_request');
  try {
    const { social, popups, redis, online } = socialOn(db);
    const party = new PartyService(db, {}, { getMapById: () => ({ type: 'grind' }) }, { drain: async () => {} }, popups, social);
    party.get = async () => ({});
    const people = {};
    for (const name of ['Lia', 'Max', 'Nina', 'Otto', 'Pia', 'Rui', 'Sol', 'Tom']) people[name] = await player(db, name, { currentMapId: 'map_ipora_beach_1' });
    const id = name => people[name].id;
    for (const name of Object.keys(people)) await online.setOnline(id(name));
    let n = 0;
    const ask = (who, member) => party.requestJoin(id(who), id(member), `r${++n}`);
    const invite = (who, whom) => party.invite(id(who), id(whom), undefined, `r${++n}`);
    const row = async (candidate) => (await db.query('SELECT * FROM party_invites WHERE "candidateId" = $1 ORDER BY "createdAt" DESC LIMIT 1', [id(candidate)]))[0];
    const members = async () => (await db.query('SELECT c.name FROM party_members m JOIN characters c ON c.id = m."characterId" ORDER BY m."orderIndex"')).map(r => r.name);
    const events = async (who, event) => (await db.query('SELECT payload FROM party_outbox WHERE "characterId" = $1 AND event = $2 ORDER BY "createdAt", id', [id(who), event])).map(r => r.payload);
    const told = async who => (await events(who, 'party:inviteDeclined')).map(p => `${p.mode}:${p.candidateName}:${p.reason}`);
    const screen = who => redis.get(`popup:${id(who)}`);

    // The plain invitation, on a hunting map.
    await invite('Lia', 'Max');
    await party.accept(id('Max'), (await row('Max')).id);
    assert.deepEqual(await members(), ['Lia', 'Max']);
    assert.equal((await db.query('SELECT kind FROM parties'))[0].kind, 'manual');

    // Asking any member reaches the leader; only the leader answers.
    await ask('Nina', 'Max');
    let request = await row('Nina');
    assert.deepEqual([request.mode, request.status, request.inviterId], ['request', 'offered', id('Lia')]);
    const [seen] = (await events('Lia', 'party:invite')).slice(-1);
    assert.deepEqual([seen.mode, seen.candidateName], ['request', 'Nina']);
    assert.equal(await screen('Lia'), request.id);
    assert.equal(await screen('Nina'), null);
    await assert.rejects(party.accept(id('Nina'), request.id), /not found/i, 'whoever asks cannot answer');
    await assert.rejects(party.accept(id('Max'), request.id), /not found/i);
    await refused(ask('Otto', 'Lia'), 'TARGET_BUSY');
    await party.accept(id('Lia'), request.id);
    assert.deepEqual(await members(), ['Lia', 'Max', 'Nina']);
    assert.equal(await screen('Lia'), null);

    // No, no answer, and giving up.
    await ask('Otto', 'Lia');
    await party.cancelInvite(id('Lia'), (await row('Otto')).id);
    assert.deepEqual([await told('Otto'), await screen('Lia')], [['request:Lia:declined'], null]);
    await ask('Otto', 'Lia');
    await db.query(`UPDATE party_invites SET "expiresAt" = now() - interval '1 second' WHERE id = $1`, [(await row('Otto')).id]);
    await redis.del(`popup:${id('Lia')}`);
    await party.tryAccepted();
    assert.deepEqual((await told('Otto')).at(-1), 'request:Lia:expired');
    await ask('Otto', 'Lia');
    await party.cancelInvite(id('Otto'), (await row('Otto')).id);
    assert.deepEqual([(await told('Otto')).length, (await told('Lia')).length, await screen('Lia')], [2, 0, null], 'giving up tells nobody they were refused');

    // Rules.
    await refused(ask('Max', 'Lia'), 'ALREADY_IN_PARTY');
    await refused(ask('Otto', 'Pia'), 'PARTY_CHANGED');
    await db.query(`UPDATE characters SET "currentMapId" = 'map_town' WHERE id = $1`, [id('Otto')]);
    await refused(ask('Otto', 'Lia'), 'PARTY_SAME_MAP_REQUIRED');
    await db.query(`UPDATE characters SET "currentMapId" = 'map_ipora_beach_1' WHERE id = $1`, [id('Otto')]);
    await online.setOffline(id('Lia'));
    await refused(ask('Otto', 'Lia'), 'PARTY_LEADER_OFFLINE');
    await online.setOnline(id('Lia'));
    await social.block(id('Lia'), 'Otto');
    await refused(ask('Otto', 'Nina'), 'TARGET_BUSY');
    await social.unblock(id('Lia'), id('Otto'));
    assert.equal(await screen('Lia'), null, 'a refused request holds nobody');

    // The leader hands the party over, or leaves the map, with the question open.
    await ask('Otto', 'Lia');
    await party.transferLeader(id('Lia'), id('Max'));
    request = await row('Otto');
    await refused(party.accept(id('Lia'), request.id), 'INVITE_EXPIRED');
    await party.tryAccepted();
    assert.deepEqual([(await row('Otto')).status, (await told('Otto')).at(-1), await screen('Lia')], ['cancelled', 'request:Lia:cancelled', null]);
    await party.transferLeader(id('Max'), id('Lia'));
    await ask('Otto', 'Lia');
    await db.query(`UPDATE characters SET "currentMapId" = 'map_town' WHERE id = $1`, [id('Lia')]);
    await party.tryAccepted();
    assert.equal((await row('Otto')).status, 'cancelled');
    await db.query(`UPDATE characters SET "currentMapId" = 'map_ipora_beach_1' WHERE id = $1`, [id('Lia')]);

    // Whoever asked found another party first: never moved into this one.
    await ask('Otto', 'Lia');
    const stale = (await row('Otto')).id;
    await invite('Pia', 'Otto');
    await party.accept(id('Otto'), (await db.query('SELECT id FROM party_invites WHERE "inviterId" = $1', [id('Pia')]))[0].id);
    await party.accept(id('Lia'), stale).catch(() => {});
    await party.tryAccepted();
    assert.deepEqual((await db.query('SELECT "partyId" FROM party_members GROUP BY 1 ORDER BY count(*) DESC')).length, 2);
    assert.equal((await db.query('SELECT status FROM party_invites WHERE id = $1', [stale]))[0].status, 'cancelled');

    // Five at most, also when the last place goes while the question is open.
    await ask('Rui', 'Lia'); await party.accept(id('Lia'), (await row('Rui')).id);
    await ask('Sol', 'Lia'); const waiting = (await row('Sol')).id;
    await invite('Lia', 'Tom'); await party.accept(id('Tom'), (await row('Tom')).id);
    await refused(party.accept(id('Lia'), waiting), 'PARTY_FULL');
    assert.deepEqual([(await row('Sol')).status, (await told('Sol')).at(-1), await screen('Lia')], ['cancelled', 'request:Lia:cancelled', null], 'no question left without an answer');
    await refused(ask('Sol', 'Lia'), 'PARTY_FULL');

    // Accepted during a battle, and the party broke up at its end: nobody is moved, and nobody else has to wait for it.
    await db.query('DELETE FROM parties');
    await invite('Lia', 'Max'); await party.accept(id('Max'), (await row('Max')).id);
    await ask('Nina', 'Lia');
    const busy = party.isBusy; party.isBusy = async () => true;
    await party.accept(id('Lia'), (await row('Nina')).id);
    assert.equal((await row('Nina')).status, 'accepted');
    party.isBusy = busy;
    await party.leave(id('Max'));
    await party.tryAccepted();
    assert.deepEqual([(await row('Nina')).status, (await told('Nina')).at(-1), await members()], ['cancelled', 'request:Lia:cancelled', []]);

    // One acceptance that fails does not hold the others.
    party.isBusy = async () => true;
    await invite('Lia', 'Max'); await party.accept(id('Max'), (await row('Max')).id);
    await invite('Rui', 'Tom'); await party.accept(id('Tom'), (await row('Tom')).id);
    party.isBusy = async (ctx, ids) => { if (ids.includes(id('Lia'))) throw new Error('broken row'); return false; };
    const logged = []; party.logger = { error: text => logged.push(text) };
    await party.tryAccepted();
    party.isBusy = busy;
    assert.deepEqual([await members(), logged.length], [['Rui', 'Tom'], 1]);
    console.log('party-join-request: OK');
  } finally { await db.destroy(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
