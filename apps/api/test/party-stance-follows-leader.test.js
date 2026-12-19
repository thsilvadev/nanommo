// A party fights in its leader's stance; every member must show and keep that stance. Joining a party
// (manual or AutoParty) or a new leader left members on their own stance: the leader hunted while a
// member's panel said Gathering (2026-12-18, prod). Run after `pnpm --filter @nanommo/api build`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');

(async () => {
  const saved = [];
  let changed = 0;
  const service = Object.create(PartyService.prototype);
  Object.assign(service, { changed: async () => { changed += 1; } });
  const characters = [
    { id: 'lead', lastGrindStance: 'hunting' },
    { id: 'm1', lastGrindStance: 'gathering' },
    { id: 'm2', lastGrindStance: 'hunting' },
  ];
  const ctx = { party: { id: 'p', leaderCharacterId: 'lead' }, members: characters.map((c) => ({ characterId: c.id })), characters,
    manager: { getRepository: () => ({ save: async (c) => { saved.push(c.id); return c; } }) } };
  await service.syncMemberStances(ctx);
  assert.deepEqual(characters.map((c) => c.lastGrindStance), ['hunting', 'hunting', 'hunting'], 'members take the leader stance');
  assert.deepEqual(saved, ['m1'], 'only the member that differed is written');
  assert.equal(changed, 1, 'members are told (party:updated carries their new Character)');

  saved.length = 0; changed = 0;
  await service.syncMemberStances(ctx);
  assert.deepEqual(saved, []); assert.equal(changed, 0, 'nothing to do: no write, no event');

  const source = fs.readFileSync(path.join(__dirname, '../src/modules/party/party.service.ts'), 'utf8');
  const tick = source.slice(source.indexOf('async tickParty('));
  assert(tick.indexOf('syncMemberStances(ctx)') > 0 && tick.indexOf('syncMemberStances(ctx)') < tick.indexOf('this.shared.drain(ctx)'),
    'the party boundary reconciles stances before the next encounter');
  console.log('party-stance-follows-leader: every member follows the leader stance at the party boundary');
})().catch((e) => { console.error(e); process.exitCode = 1; });
