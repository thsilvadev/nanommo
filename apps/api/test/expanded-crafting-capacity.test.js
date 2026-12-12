const assert=require('node:assert/strict');
const {projectedGrant}=require('../dist/apps/api/src/modules/inventory/crafting-reservation');
const rows=Array.from({length:50},(_,slotIndex)=>({slotIndex,itemId:'filler',quantity:1}));
const item={id:'ore',stackable:false};
assert.equal(projectedGrant(rows,item,1,null,50),null);
const result=projectedGrant(rows,item,1,null,55);
assert.ok(result,'expanded inventory can reserve additional slot');
assert.equal(result.at(-1).slotIndex,50);
console.log('expanded-crafting-capacity: passed');
