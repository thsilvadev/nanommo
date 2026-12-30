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
