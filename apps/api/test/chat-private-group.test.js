// Private messages, the party's channel and what a block hides. Needs a throwaway PostgreSQL: helpers/disposable-db.js.
const assert = require('node:assert/strict');
const { currentDb, insert, player } = require('./helpers/disposable-db');
const { chatOn, code } = require('./helpers/social');
const { NanommoGateway } = require('../dist/apps/api/src/modules/gateway/nanommo.gateway');

const refused = (promise, expected) => assert.rejects(promise, error => { assert.equal(code(error), expected); return true; });

(async () => {
  const db = await currentDb('chat_private');
  try {
    let clock = Date.now();
    const { chat, social, redis, online, sent } = chatOn(db, () => clock);
    const [ana, bia, caio, duda] = await Promise.all(['Ana', 'Bia', 'Caio', 'Duda'].map(name => player(db, name)));
    await Promise.all([ana, bia, caio].map(who => online.setOnline(who.id)));
    const say = (who, channel, message, extra) => { clock += 6000; return chat.sendChatMessage(who.id, channel, message, extra); };
    const history = async (who, channel) => (await chat.getChatHistory(channel, 40, who.id)).map(row => row.message);
    const lines = () => sent('chat:message');

    // ---- Private ----
    const line = await say(ana, 'whisper', ' oi ', { target: 'bia' });
    assert.deepEqual([line.channel, line.username, line.targetName, line.targetCharacterId, line.message], ['whisper', 'Ana', 'Bia', bia.id, 'oi']);
    assert.deepEqual(lines(), [{ characterIds: [ana.id, bia.id], event: 'chat:message', payload: line }], 'both sides and nobody else');
    assert.deepEqual([await history(ana, 'whisper'), await history(bia, 'whisper'), await history(caio, 'whisper')], [['oi'], ['oi'], []]);
    await refused(say(ana, 'whisper', 'oi', { target: 'Duda' }), 'TARGET_OFFLINE');
    assert.deepEqual([await history(duda, 'whisper'), await history(ana, 'whisper')], [[], ['oi']], 'nothing is kept for later');
    await refused(say(ana, 'whisper', 'oi', { target: 'ana' }), 'CANNOT_WHISPER_SELF');
    await refused(say(ana, 'whisper', 'oi', { target: 'Nobody' }), 'CHARACTER_NOT_FOUND');
    await refused(say(ana, 'whisper', 'oi', {}), 'CHARACTER_NOT_FOUND');
    await refused(say(ana, 'whisper', 'fdp', { target: 'Bia' }), 'PROHIBITED_CHAT_MESSAGE');
    await refused(say(ana, 'whisper', 'x'.repeat(201), { target: 'Bia' }), 'Message cannot exceed 200 characters');
    await refused(say(ana, 'whisper', '  ', { target: 'Bia' }), 'Message cannot be empty');

    // ---- Party ----
    await refused(say(ana, 'party', 'oi'), 'NOT_IN_PARTY');
    assert.deepEqual(await history(ana, 'party'), []);
    const party = await insert(db, 'parties', { kind: 'auto', leaderCharacterId: ana.id, mapId: 'map_town' });
    const join = (who, orderIndex, joinedAt = new Date(Date.now() - 1000)) => insert(db, 'party_members', { partyId: party.id, characterId: who.id, orderIndex, joinedAt });
    await join(ana, 0); await join(bia, 1);
    await say(ana, 'party', 'vamos?');
    assert.deepEqual(new Set(lines().at(-1).characterIds), new Set([ana.id, bia.id]));
    assert.deepEqual([await history(bia, 'party'), await history(caio, 'party')], [['vamos?'], []]);
    await join(caio, 2, new Date(Date.now() + 1000));
    assert.deepEqual(await history(caio, 'party'), [], 'who joins later does not read what was said before');
    await db.query('DELETE FROM party_members WHERE "characterId" = $1', [bia.id]);
    assert.deepEqual(await history(bia, 'party'), [], 'who left does not read it any more');
    await db.query(`UPDATE party_members SET "joinedAt" = now() - interval '1 minute' WHERE "characterId" = $1`, [caio.id]);

    // ---- How often ----
    clock += 6000;
    const now = (who, channel, extra) => chat.sendChatMessage(who.id, channel, 'rápido', extra);
    await now(ana, 'global'); await now(ana, 'party'); await now(ana, 'whisper', { target: 'Bia' });
    await refused(now(ana, 'party'), 'CHAT_TOO_FAST');
    await refused(now(ana, 'whisper', { target: 'Bia' }), 'CHAT_TOO_FAST');
    clock += 1001;
    await now(ana, 'party'); await now(ana, 'whisper', { target: 'Bia' });
    await refused(now(ana, 'global'), 'You can send one message every five seconds');

    // ---- Blocked: Caio no longer hears Ana, anywhere ----
    await say(ana, 'whisper', 'antes', { target: 'Caio' });
    assert.ok((await history(caio, 'global')).includes('rápido'));
    await social.block(caio.id, 'Ana');
    await refused(say(ana, 'whisper', 'ei', { target: 'Caio' }), 'TARGET_OFFLINE');
    await refused(say(caio, 'whisper', 'ei', { target: 'Ana' }), 'UNBLOCK_FIRST');
    await say(ana, 'party', 'segredo');
    assert.deepEqual(lines().at(-1).characterIds, [ana.id]);
    await say(ana, 'global', 'bom dia');
    const published = redis.published.filter(row => row.channel === 'gateway:chat:global').at(-1).payload;
    assert.deepEqual(published.exceptCharacterIds, [caio.id]);
    for (const channel of ['global', 'party', 'whisper']) assert.deepEqual(await history(caio, channel), [], `${channel} history`);
    assert.ok((await history(bia, 'global')).includes('bom dia'));
    await say(caio, 'global', 'olá');
    assert.ok((await history(ana, 'global')).includes('olá'), 'Ana is not told: she still reads Caio');

    // ---- The gateway ----
    const emitted = [];
    const room = target => ({ target, except(rooms) { return { ...room(target), not: rooms, emit(event, row) { emitted.push([target, rooms, event, row]); } }; }, emit(event, row) { emitted.push([target, [], event, row]); } });
    let deliver;
    const gateway = Object.create(NanommoGateway.prototype);
    Object.assign(gateway, { logger: { log() {}, warn(text) { throw new Error(text); } }, server: { to: room }, redis: { duplicate: () => ({ on: (_event, listener) => { deliver = listener; }, subscribe: (...channels) => assert.ok(channels.includes('gateway:direct')) }) } });
    gateway.afterInit({ use() {}, to: room });
    deliver('gateway:chat:global', JSON.stringify(published));
    deliver('gateway:chat:global', JSON.stringify({ ...published, exceptCharacterIds: [] }));
    deliver('gateway:direct', JSON.stringify(lines()[0]));
    assert.deepEqual(emitted.map(([target, not, event]) => [target, not, event]), [
      ['chat:global', [`char:${caio.id}`], 'chat:message'], ['chat:global', [], 'chat:message'], [[`char:${ana.id}`, `char:${bia.id}`], [], 'chat:message']]);
    assert.equal('exceptCharacterIds' in emitted[0][3], false, 'nobody learns who blocked whom');
    assert.deepEqual(emitted[2][3], line);
    console.log('chat-private-group: OK');
  } finally { await db.destroy(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
