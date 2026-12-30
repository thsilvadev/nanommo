// Blocked players. Needs a throwaway PostgreSQL: helpers/disposable-db.js.
const assert = require('node:assert/strict');
const { currentDb, insert, player } = require('./helpers/disposable-db');
const { socialOn, code } = require('./helpers/social');
const { SocialGraph1802000000000 } = require('../dist/apps/api/src/database/migrations/1802000000000-SocialGraph');

(async () => {
  const db = await currentDb('social_blocks');
  try {
    const { social, redis, sent } = socialOn(db);
    const ana = await player(db, 'Ana'), bia = await player(db, 'Bia'), shout = await player(db, 'BIA');
    const names = rows => rows.map(row => row.name);

    assert.deepEqual(names(await social.block(ana.id, 'Bia')), ['Bia'], 'the name written exactly wins over the same name in capitals');
    assert.deepEqual(names(await social.block(ana.id, ' ana ').catch(error => { assert.equal(code(error), 'CANNOT_BLOCK_SELF'); return []; })), []);
    await assert.rejects(social.block(ana.id, 'Nobody'), error => code(error) === 'CHARACTER_NOT_FOUND');
    assert.deepEqual(names(await social.block(ana.id, 'Bia')), ['Bia'], 'blocking twice is fine');
    assert.equal(await social.hasBlocked(ana.id, bia.id), true);
    assert.equal(await social.hasBlocked(bia.id, ana.id), false);
    assert.deepEqual(await social.blockersOf(bia.id), [ana.id]);
    assert.deepEqual([...await social.blockedBy(ana.id)], [bia.id]);
    assert.deepEqual([...await social.blockedPairs([ana.id, bia.id, shout.id])].sort(), [`${ana.id}|${bia.id}`, `${bia.id}|${ana.id}`].sort());

    // Who was blocked reads that the other is busy; who blocked is told the truth.
    await assert.rejects(social.assertCanReach(bia.id, ana.id), error => code(error) === 'TARGET_BUSY');
    await assert.rejects(social.assertCanReach(ana.id, bia.id), error => code(error) === 'UNBLOCK_FIRST');

    assert.deepEqual(await social.unblock(ana.id, bia.id), []);
    await social.assertCanReach(bia.id, ana.id);

    // Strangers: the one who is blocked, or "unfriended", gets no event that would give it away.
    const reached = who => sent().filter(row => row.characterIds.includes(who.id)).length;
    const before = reached(bia);
    await social.block(ana.id, 'Bia'); await social.unblock(ana.id, bia.id); await social.removeFriend(ana.id, bia.id);
    await insert(db, 'friendships', { requesterId: bia.id, addresseeId: ana.id, status: 'pending', expiresAt: new Date(Date.now() + 60000) });
    await social.block(ana.id, 'Bia'); await social.unblock(ana.id, bia.id);
    assert.equal(reached(bia), before);
    assert.equal((await db.query('SELECT 1 FROM friendships')).length, 0);

    // Blocking ends the friendship, and a party invitation still on the screen.
    await insert(db, 'friendships', { requesterId: bia.id, addresseeId: ana.id, status: 'accepted' });
    const invite = await insert(db, 'party_invites', { inviterId: bia.id, candidateId: ana.id, mode: 'manual', status: 'offered', expiresAt: new Date(Date.now() + 60000) });
    await redis.set(`popup:${ana.id}`, invite.id, 'EX', 60);
    await social.block(ana.id, 'Bia');
    assert.equal((await db.query('SELECT 1 FROM friendships')).length, 0);
    assert.equal((await db.query('SELECT status FROM party_invites'))[0].status, 'cancelled');
    assert.equal(await redis.get(`popup:${ana.id}`), null, 'the screen is free again');
    assert.ok(sent('social:changed').at(-1).characterIds.includes(bia.id), 'a friend who is gone from the list must leave hers too');

    // 200 at most.
    await db.query(`WITH u AS (INSERT INTO users (email, provider) SELECT 'n' || n || '@x.test', 'local' FROM generate_series(1, 199) n RETURNING id)
      INSERT INTO characters ("userId", name, "hpCurrent", "spCurrent", "lastSeenAt") SELECT id, 'N' || row_number() OVER (), 1, 1, now() FROM u`);
    await db.query(`INSERT INTO character_blocks ("blockerId", "blockedId") SELECT $1, id FROM characters WHERE name ~ '^N[0-9]+$'`, [ana.id]);
    await assert.rejects(social.block(ana.id, 'BIA'), error => code(error) === 'BLOCK_LIST_FULL');
    assert.equal((await social.block(ana.id, 'Bia')).length, 200, 'who is already there is no new name');

    // Deleting a character takes its rows along.
    await db.query('DELETE FROM characters WHERE id = $1', [bia.id]);
    assert.equal((await social.blocks(ana.id)).length, 199);
    await assert.rejects(new SocialGraph1802000000000().down(), /forward-only/);
    console.log('social-blocks: OK');
  } finally { await db.destroy(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
