import { CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor, NotFoundException } from '@nestjs/common';
// Resolve Nest's declared Observable peer in this pnpm workspace.
const { from, lastValueFrom } = require(require.resolve('rxjs', { paths: [require.resolve('@nestjs/common')] }));
import { randomUUID } from 'crypto';
import { CharacterService } from '../character/character.service';
import { InventoryService } from '../inventory/inventory.service';
import { EquipmentService } from '../equipment/equipment.service';
import { PartyService } from './party.service';

/** Convert existing HTTP commands into durable data before any old mutation can execute. */
@Injectable()
export class PartyActionInterceptor implements NestInterceptor {
 constructor(private readonly party:PartyService,private readonly characters:CharacterService,private readonly inventory:InventoryService,private readonly equipment:EquipmentService){}
 intercept(context:ExecutionContext,next:CallHandler){
  if(context.getType()!=='http')return next.handle();
  const req=context.switchToHttp().getRequest();if(!req.user?.userId)return next.handle();
  const route=`${context.getClass().name}.${context.getHandler().name}`,body=req.body??{};
  let kind:string,payload:any;
  switch(route){
   case 'EquipmentController.equipItem':kind='equip';payload=body;break;
   case 'EquipmentController.unequipItem':kind='unequip';payload={slot:req.params.slot};break;
   case 'InventoryController.useConsumable':kind='use_item';payload=body;break;
   // Party members only, both: a change to the bag waits for the shared battle to end. Alone, it is immediate.
   case 'EquipmentController.socketEssence':kind='essence_socket';payload={essenceInventoryItemId:body.essenceInventoryItemId,essenceItemId:body.essenceItemId,equipmentInventoryItemId:body.equipmentInventoryItemId,equipmentItemId:body.equipmentItemId,equipmentInstanceData:body.equipmentInstanceData};break;
   // Discard: their party fights back to back, so an immediate discard would almost always
   // hit a shared battle. Solo discards stay immediate (InventoryController.discardStack).
   case 'InventoryController.discardStack':kind='discard_stack';payload={inventoryItemId:String(body.itemId??'')};break;
   case 'InventoryController.splitStack':kind='split_stack';payload={inventoryItemId:body.itemId,quantity:body.quantity};break;
   case 'GambitController.updateGambitPage':if(body.lines===undefined)return next.handle();kind='gambit_update';payload={pageId:req.params.pageId,...body};break;
   case 'GambitController.activateGambitPage':kind='gambit_activate';payload={pageId:req.params.pageId};break;
   case 'CharacterController.spendAttributes':kind='attributes';payload=body.attributes??body;break;
   default:return next.handle();
  }
  return from((async()=>{
   const c=await this.characters.getCharacterByUserId(req.user.userId);if(!c)throw new NotFoundException('Character not found');
   if((kind==='discard_stack'||kind==='essence_socket')&&!await this.party.member(c.id))return lastValueFrom(next.handle());
   const requestId=String(body.clientRequestId??req.headers['idempotency-key']??randomUUID());
   if(kind==='gambit_update')delete payload.clientRequestId;
   const state=await this.party.enqueue(c.id,requestId,kind,payload).catch(async (error: unknown)=>{
    if(kind==='split_stack' && error instanceof HttpException){
     await this.inventory.recordSplitFailure(c.id,error.message,`split-submit:${requestId}`);
    }
    throw error;
   });
   const action=state.intent ?? state.actions.find((item:any)=>item.clientRequestId===requestId);
   if(kind==='split_stack'){
     const snapshot=await this.characters.readConsistentSnapshot(c.id, async()=>({
       equipment:await this.equipment.getEquipment(c.id),
       inventory:await this.inventory.getInventory(c.id),
     }));
     return {...state,intent:action,...snapshot,items:snapshot?.inventory};
   }
   const character=await this.characters.getCharacterDtoById(c.id);
   const equipment=await this.equipment.getEquipment(c.id);
   const inventory=await this.inventory.getInventory(c.id);
   return {...(route==='CharacterController.spendAttributes'?character:{}),...state,intent:action,character,equipment,inventory,stateVersion:character?.stateVersion};
  })());
 }
}
