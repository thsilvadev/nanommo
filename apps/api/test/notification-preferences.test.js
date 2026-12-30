const assert = require('node:assert/strict');
const webpush = require('web-push');
process.env.VAPID_PUBLIC_KEY = 'x'; process.env.VAPID_PRIVATE_KEY = 'x'; process.env.VAPID_SUBJECT = 'mailto:a@b.test';
webpush.setVapidDetails = () => {};
const sent = []; webpush.sendNotification = async (subscription, payload) => { sent.push({ endpoint: subscription.endpoint, ...JSON.parse(payload) }); };
const { NotificationsService, GAME_PUSH_KINDS } = require('../dist/apps/api/src/modules/notifications/notifications.service');

const people = [
  { id: 'ana', notificationState: { acknowledged: ['npc:x'], pendingPush: null } },
  { id: 'bia', notificationState: { acknowledged: [], pendingPush: null } },
];
const subs = people.map(({ id }) => ({ id: 's-' + id, characterId: id, endpoint: 'https://push/' + id, locale: 'pt-BR' }));
const chars = { findOne: async ({ where }) => structuredClone(people.find(p => p.id === where.id) ?? null), save: async row => { Object.assign(people.find(p => p.id === row.id), row); }, find: async () => structuredClone(people), exist: async () => true };
const rows = { find: async ({ where }) => where?.characterId ? subs.filter(s => s.characterId === where.characterId) : where?.id ? [] : subs, delete: async () => {} };
const service = new NotificationsService({ transaction: fn => fn({ getRepository: () => chars }) }, chars, rows);
const event = kind => ({ kind, title: { 'pt-BR': 'T', 'en-US': 'T' }, body: { 'pt-BR': 'B', 'en-US': 'B' }, target: 'play' });
const soon = () => ({ id: 'n', expiresAt: Date.now() + 60_000 });

(async () => {
  assert.deepEqual((await service.getState('ana')).muted, [], 'everything starts on');
  await assert.rejects(service.setMuted('ana', ['nonsense']), /Unknown notification type/);
  await assert.rejects(service.setMuted('ana', 'party_invite'), /Unknown notification type/);
  await service.publish('ana', event('level_up'));
  assert.equal(sent.length, 1);
  assert.equal(people[0].notificationState.pendingPush.event.kind, 'level_up');

  assert.deepEqual(await service.setMuted('ana', ['level_up', 'party_invite', 'level_up']), { muted: ['party_invite', 'level_up'] });
  assert.equal(people[0].notificationState.pendingPush, null, 'a waiting notice of a kind switched off goes too');
  await service.acknowledge('ana', ['npc:y']);
  assert.deepEqual((await service.getState('ana')).muted, ['party_invite', 'level_up'], 'other writes keep the choice');

  sent.length = 0;
  await service.publish('ana', event('level_up'));
  await service.notify('ana', event('party_invite'), soon());
  assert.equal(sent.length, 0);
  assert.equal(people[0].notificationState.pendingPush, null);
  await service.notify('ana', event('friend_request'), soon());
  await service.notify('bia', event('party_invite'), soon());
  assert.deepEqual(sent.map(row => row.characterId), ['ana', 'bia']);
  assert.ok(sent.every(row => row.receiptRequired === false && row.expiresAt > Date.now()));
  await service.notify('bia', event('party_invite'), { id: 'late', expiresAt: Date.now() - 1 });
  assert.equal(sent.length, 2, 'an invitation that ended is never shown');

  sent.length = 0;
  await service.setMuted('ana', ['town_event']);
  await service.broadcast(event('town_event'), soon());
  assert.deepEqual(sent.map(row => row.characterId), ['bia']);
  assert.ok(GAME_PUSH_KINDS.includes('tournament'));
  console.log('notification preferences: ok');
})().catch(error => { console.error(error); process.exit(1); });
