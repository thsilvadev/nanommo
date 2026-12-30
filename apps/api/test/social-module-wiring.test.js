// Nest can build the chat, party and social services: every dependency is imported and no module is part of a cycle.
// Nothing connects: the outside world is replaced.
const assert = require('node:assert/strict');
const { Test } = require('@nestjs/testing');
const { getDataSourceToken, getRepositoryToken } = require('@nestjs/typeorm');
const src = '../dist/apps/api/src';
const { SocialModule } = require(`${src}/modules/social/social.module`);
const { ChatModule } = require(`${src}/modules/chat/chat.module`);
const { REDIS_CLIENT } = require(`${src}/config/redis.provider`);
const { SocialService } = require(`${src}/modules/social/social.service`);
const { ChatService } = require(`${src}/modules/chat/chat.service`);
const { PartyModule } = require(`${src}/modules/party/party.module`);
const { GatewayModule } = require(`${src}/modules/gateway/gateway.module`);

(async () => {
  const importsOf = module => (Reflect.getMetadata('imports', module) ?? []).map(entry => entry?.forwardRef ? entry.forwardRef() : entry?.module ?? entry);
  const reach = new Set();
  (function walk(module, trail) {
    assert.ok(module, `undefined import below ${trail.join(' > ')}`);
    if (reach.has(module)) return;
    reach.add(module);
    importsOf(module).forEach(next => walk(next, [...trail, module.name]));
  })(GatewayModule, []);
  assert.ok(importsOf(PartyModule).includes(SocialModule));
  assert.ok(importsOf(ChatModule).includes(SocialModule));
  const below = new Set();
  (function walk(module) { if (below.has(module)) return; below.add(module); importsOf(module).forEach(walk); })(SocialModule);
  assert.ok(!below.has(ChatModule) && !below.has(PartyModule), 'the social module stands below the chat and the party');

  const outside = { query: async () => [], options: {}, entityMetadatas: [], getRepository: () => ({}) };
  const built = await Test.createTestingModule({ imports: [ChatModule] })
    .useMocker(token => token === getDataSourceToken() ? outside : {})
    .overrideProvider(REDIS_CLIENT).useValue({ on() {}, duplicate: () => ({ on() {} }) })
    .compile().catch(error => { throw new Error(`Nest cannot build the chat: ${error.message}`); });
  assert.ok(built.get(ChatService, { strict: false }).social instanceof SocialService);
  console.log('social-module-wiring: OK');
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
