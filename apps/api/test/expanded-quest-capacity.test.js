const assert=require('node:assert/strict');const {QuestService}=require('../dist/apps/api/src/modules/quests/quest.service');
const svc=Object.create(QuestService.prototype);svc.data={getItemById:()=>({id:'reward',stackable:false})};
const rows=Array.from({length:50},()=>({itemId:'filler',quantity:1}));const rewards=[{itemId:'reward',quantity:1,instanceData:null}];
assert.equal(svc.canFitRewards(rows,rewards,50),false);assert.equal(svc.canFitRewards(rows,rewards,55),true);
console.log('expanded-quest-capacity: passed');
