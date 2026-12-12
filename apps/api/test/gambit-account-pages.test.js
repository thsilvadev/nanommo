const assert=require('node:assert/strict');
const {GambitService}=require('../dist/apps/api/src/modules/gambit/gambit.service');
const svc=Object.create(GambitService.prototype);let extra=1;
svc.characterRepo={findOne:async()=>({id:'char'}),manager:{query:async()=>[{inventory_extra_slots:0,warehouse_extra_slots:0,gambit_extra_pages:extra}]}};
svc.gambitPageRepo={find:async()=>[{slotIndex:0},{slotIndex:1},{slotIndex:2}],findOne:async()=>null,create:r=>r,save:async r=>r};svc.assertValidGambitPage=async()=>{};svc.canonicalizeLines=lines=>lines;
(async()=>{assert.equal((await svc.createGambitPage('char',{slotIndex:3,lines:[]})).slotIndex,3);assert.equal((await svc.createGambitPage('char',{lines:[]})).slotIndex,3);await assert.rejects(()=>svc.createGambitPage('char',{slotIndex:4,lines:[]}));extra=0;await assert.rejects(()=>svc.createGambitPage('char',{slotIndex:3,lines:[]}));console.log('gambit-account-pages: passed')})().catch(e=>{console.error(e);process.exitCode=1});
