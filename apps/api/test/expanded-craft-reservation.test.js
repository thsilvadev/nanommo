const assert=require('node:assert/strict');
const {TownService}=require('../dist/apps/api/src/modules/town/town.service');
const svc=Object.create(TownService.prototype);svc.craftOrigin=()=>null;
const rows=[{itemId:'input',slotIndex:0,quantity:2},...Array.from({length:49},(_,i)=>({itemId:'filler',slotIndex:i+1,quantity:1}))];
const recipe={ingredients:[{itemId:'input',quantity:1}]},output={id:'output',stackable:false};
assert.equal(svc.maxReservableOutputQuantity(rows,output,recipe,50),0);
assert.equal(svc.maxReservableOutputQuantity(rows,output,recipe,55),2);
console.log('expanded-craft-reservation: passed');
