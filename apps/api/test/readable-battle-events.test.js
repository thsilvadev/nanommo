const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
/** A frontend file and the ones it imports by a relative path. */
const load=file=>{const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,id=>load(path.resolve(path.dirname(file),id)));return exports;};
const {battleEventText:text,battleEventTone:tone,visibleBattleEvent}=load(path.resolve(__dirname,'../../frontend/src/app/features/play/battle-event-text'));
const name=id=>({stun:'Stun',violent_shot:'Violent Shot',pot_hp_large:'Large HP Potion'}[id]??id);
assert.equal(text({action:'status_expire',status:'stun'},'Hero','Treant',name),"Treant's Stun expires.");
assert.equal(text({action:'target'},'Hero','Treant',name),'Hero targets Treant.');
assert.equal(text({action:'cast_start',skillId:'violent_shot'},'Hero','Treant',name),'Hero begins casting Violent Shot.');
assert.equal(text({action:'regen',hpGain:12,spGain:4},'Hero','Hero',name),'Hero regenerates 12 HP and 4 SP.');
assert.equal(visibleBattleEvent({action:'regen',hpGain:0,spGain:0}),false);
assert.equal(visibleBattleEvent({action:'regen',payload:{hpGain:4}}),true);
assert.equal(text({action:'move',fromPosition:1,toPosition:2},'Hero','Foe',name),'Hero moves ( 1 ) space →.');
assert.equal(text({action:'move',payload:{from:{column:7},to:{column:4}}},'Foe','Hero',name),'Foe moves ( 3 ) spaces ←.');
assert.equal(text({action:'move',spacesMoved:1,direction:'left'},'Foe','Hero',name),'Foe moves ( 1 ) space ←.');
assert.equal(tone({actor:'monster',action:'regen',hpGain:10}),'foe-regen');
assert.equal(tone({actor:'monster',action:'sp_regen',amount:5}),'foe-regen');
assert.equal(tone({actor:'character',action:'regen',hpGain:10}),'healing');
assert.equal(tone({actor:'monster',action:'use_skill',healAmount:10}),'healing');
console.log('readable-battle-events passed');
