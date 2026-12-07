const assert = require('node:assert/strict');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');
const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service');
const { Character, BattleQueueEntry } = require('../dist/apps/api/src/database/entities');

(async () => {
  const notified = [];
  const party = Object.create(PartyService.prototype);
  party.db = { transaction: async (op) => op({ query: async (sql, args) => {
    if (sql.startsWith('SELECT DISTINCT')) {
      assert.deepEqual(args, [['a', 'b', 'solo']]);
      return [{ characterId: 'a' }, { characterId: 'b' }, { characterId: 'c' }];
    }
    if (sql.startsWith('INSERT INTO party_outbox')) {
      notified.push({ characterId: args[1], event: args[2], payload: JSON.parse(args[3]) });
      return [];
    }
    throw Error(sql);
  } }) };
  await party.notifyResourcesChanged(['a', 'b', 'solo']);
  assert.deepEqual(notified, ['a', 'b', 'c'].map((characterId) => ({ characterId, event: 'party:updated', payload: { refresh: true, reason: 'resources' } })), 'all teammates reload resources (tagged so clients skip the state read)');
  party.db.transaction = async () => { throw Error('empty regeneration must not query parties'); };
  await party.notifyResourcesChanged([]);
  // A sheet read can consume the final regeneration tick before the recovery pulse.
  // It must enqueue teammates' refresh in the same transaction as the new resources.
  const readNotices = [];
  const character = { id:'a', currentMapId:'map_town', status:'town', level:1,
    str:5,agi:5,dex:5,vit:5,int:5,luk:5,hpCurrent:1,spCurrent:1,
    regenAnchorAt:new Date(Date.now()-20_000), resourceRegenAt:new Date(Date.now()-20_000),
    diet:[],dietLevels:{},activeFoodBuff:null };
  const repo = { findOne:async()=>character, save:async(c)=>c };
  const chain = {where(){return this;},andWhere(){return this;},orderBy(){return this;},getOne:async()=>null,getMany:async()=>[]};
  const manager = { query:async()=>[],getRepository:(entity)=>entity===Character?repo:entity===BattleQueueEntry?{createQueryBuilder:()=>chain}:null };
  const rootRepo = {...repo,manager:{transaction:async(op)=>op(manager)}};
  const characterService = new CharacterService(rootRepo,{}, {},{find:async()=>[]},{},
    {getMapById:()=>({type:'town'})},
    {withCharacterQueueLock:async(_id,op)=>op(),partyCoordinator:()=>({notifyResourcesChanged:async(ids,tx)=>{assert.equal(tx,manager);readNotices.push(ids);}})});
  characterService.getCharacterByUserId=async()=>character;
  characterService.toDto=async(c)=>c;
  await characterService.getCharacterDtoByUserId('user-a');
  assert.deepEqual(readNotices,[['a']],'read-triggered regeneration must notify teammates');
  await characterService.applyOffBattleRegeneration('a');
  assert.equal(readNotices.length,1,'an already settled interval emits no duplicate refresh');
  console.log('party-resource-notifications: regeneration refreshes teammates');
})().catch((error) => { console.error(error); process.exitCode = 1; });
