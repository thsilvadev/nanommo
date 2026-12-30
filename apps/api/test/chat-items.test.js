// Items shown in a chat line. Needs a throwaway PostgreSQL: helpers/disposable-db.js.
const assert = require('node:assert/strict');
const { currentDb, insert, player } = require('./helpers/disposable-db');
const { chatOn, code } = require('./helpers/social');

(async () => {
  const db = await currentDb('chat_items');
  try {
    let clock = Date.now();
    const { chat, online } = chatOn(db, () => clock);
    const [ana, bia] = await Promise.all(['Ana', 'Bia'].map(name => player(db, name)));
    await online.setOnline(bia.id);
    const refined = { refinementLevel: 10, essences: ['essence_slime'], stats: { atk: 31 } };
    const bow = await insert(db, 'equipped_items', { characterId: ana.id, slot: 'mainHand', itemId: 'equip_bow_t2', instanceData: refined });
    const herbs = await insert(db, 'inventory_items', { characterId: ana.id, location: 'inventory', slotIndex: 0, itemId: 'mat_herbs', quantity: 7 });
    const hers = await insert(db, 'inventory_items', { characterId: bia.id, location: 'inventory', slotIndex: 0, itemId: 'mat_herbs' });
    const say = (channel, message, items, target) => { clock += 6000; return chat.sendChatMessage(ana.id, channel, message, { items, target }); };
    const refused = (promise, expected) => assert.rejects(promise, error => { assert.equal(code(error), expected); return true; });

    const line = await say('global', 'vendo [[1]] e [[0]]', [bow.id, herbs.id]);
    const shown = [{ itemId: 'equip_bow_t2', instanceData: refined }, { itemId: 'mat_herbs', instanceData: null }];
    assert.equal(line.message, 'vendo [[1]] e [[0]]');
    assert.deepEqual(line.items, shown);
    assert.deepEqual((await say('whisper', '[[0]]', [bow.id], 'Bia')).items, [shown[0]]);

    await refused(say('global', '[[0]]', [hers.id]), 'CHAT_ITEM_GONE');
    await refused(say('global', '[[0]]', ['00000000-0000-4000-8000-000000000000']), 'CHAT_ITEM_GONE');
    await refused(say('global', '[[0]]', ["'; DROP TABLE"]), 'CHAT_ITEM_GONE');
    await refused(say('global', '[[0]]', 'x'), 'CHAT_ITEM_GONE');
    await refused(say('global', '[[0]] [[1]]', [bow.id]), 'CHAT_ITEM_GONE');
    await refused(say('global', '[[3]]', [bow.id]), 'CHAT_ITEM_GONE');
    await refused(say('global', 'nada', [bow.id]), 'CHAT_ITEM_GONE');
    await refused(say('global', '[[0]][[1]][[2]][[3]]', [bow.id, bow.id, bow.id, bow.id]), 'TOO_MANY_CHAT_ITEMS');

    // Refined again, then sold: the line stays as it was.
    await db.query(`UPDATE equipped_items SET "instanceData" = '{"refinementLevel": 12}' WHERE id = $1`, [bow.id]);
    await db.query('DELETE FROM equipped_items WHERE id = $1', [bow.id]);
    const [kept] = await chat.getChatHistory('global', 40, bia.id);
    assert.deepEqual(kept.items, shown);
    assert.deepEqual((await chat.getChatHistory('whisper', 40, bia.id))[0].items, [shown[0]]);
    await say('global', 'sem item');
    assert.equal('items' in (await chat.getChatHistory('global', 40, bia.id)).at(-1), false);
    console.log('chat-items: OK');
  } finally { await db.destroy(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
