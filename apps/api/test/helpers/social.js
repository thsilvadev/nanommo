// The real social services over a disposable database and the in-memory Redis.
const { createFakeRedis } = require('./fake-redis');
const src = '../../dist/apps/api/src/modules';
const { SocialService } = require(`${src}/social/social.service`);
const { PopupLockService } = require(`${src}/social/popup-lock.service`);
const { DirectMessenger } = require(`${src}/social/direct-messenger`);
const { OnlinePresenceService } = require(`${src}/presence/online-presence.service`);

const code = error => error?.getResponse?.()?.code ?? error?.message;

function socialOn(db, now) {
  const redis = createFakeRedis(now);
  const online = new OnlinePresenceService(redis);
  const popups = new PopupLockService(redis);
  const messenger = new DirectMessenger(redis);
  const data = { getItemById: id => ({ weaponType: id === 'equip_bow_t2' ? 'bow' : undefined }) };
  const social = new SocialService(db, popups, messenger, online, data);
  /** What reached the players: [event, names of who got it, payload]. */
  const sent = event => redis.published.filter(row => row.channel === 'gateway:direct' && (!event || row.payload.event === event)).map(row => row.payload);
  return { redis, online, popups, messenger, social, sent };
}
module.exports = { socialOn, code };

/** The chat over the same database and Redis. */
function chatOn(db, now) {
  const base = socialOn(db, now);
  const { ChatService } = require(`${src}/chat/chat.service`);
  const { PrivateChatService } = require(`${src}/chat/private-chat.service`);
  const { GlobalChatHistoryService, TransientChatHistoryService } = require(`${src}/chat/chat-history.service`);
  const entities = require('../../dist/apps/api/src/database/entities');
  const privateChat = new PrivateChatService(db, base.redis, base.social, base.messenger, base.online);
  const chat = new ChatService(db.getRepository(entities.ChatReport), db.getRepository(entities.Character), {},
    new GlobalChatHistoryService(db, db.getRepository(entities.GlobalChatMessage)), new TransientChatHistoryService(base.redis), base.redis, base.social, privateChat, db);
  return { ...base, chat };
}
module.exports.chatOn = chatOn;
