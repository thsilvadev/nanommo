// Every item of the catalogue, in both languages: player-facing words only, and the texts that once lied.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const core=path.join(__dirname,'../../frontend/src/app/core');
const load=file=>{const exported={};new Function('exports','require',ts.transpileModule(fs.readFileSync(path.join(core,file+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exported,id=>id.startsWith('./')?load(id.slice(2)):require(id));return exported;};
const {itemLines}=load('item-tooltip-lines');
const items=Object.values(require('../../../items.json')).flat().filter(i=>i&&i.id),trees=require('../../../skill_trees.json');
const skills=[...Object.values(trees.trees).flat(),...trees.essenceSkills],skill=id=>skills.find(s=>s.id===id);
const item=id=>items.find(i=>i.id===id);
const text=(id,context={})=>itemLines(typeof id==='string'?item(id):id,{skill,...context}).map(l=>l.label+': '+l.value).join('\n');
const pt={portuguese:true};
assert.match(text('equip_sword_t2',{stats:[{label:'Attack',value:'+28'}],crafting:true}),/Required level: 18[\s\S]*Attack: \+28[\s\S]*Crafted bonus: \+2 to \+8 in one of STR/);
assert.match(text('equip_sword_t2',{...pt,crafting:true}),/Bônus de fabricação: \+2 a \+8 em FOR/);
assert.match(text('fairy_in_a_bottle'),/full HP and 0 SP/);assert.match(text('fairy_in_a_bottle'),/60 seconds, shared by all Super Tonics/);
assert.match(text('food_bread'),/HP: \+4 every 10 seconds\nSP: \+1 every 10 seconds/);
assert.match(text('tonic_fontoura'),/Raises Defense by 15\nDuration: 30 seconds/);
assert.match(text('mat_bronze_ingot'),/Blacksmithing/);
// A curing item that also wards says what it protects against and for how long, from its data.
assert.match(text('antidote'),/Protection against Poison: 3 minutes/);assert.doesNotMatch(text('antidote'),/Duration|180 seconds/);
assert.match(text('antidote',pt),/Cura Veneno[\s\S]*Proteção contra Veneno: 3 minutos/);
const warding=seconds=>text({...item('antidote'),effect:{...item('antidote').effect,durationSeconds:seconds}});
assert.match(warding(360),/: 6 minutes/);assert.match(warding(60),/: 1 minute$/m);assert.match(warding(90),/: 90 seconds$/m);
for(const {id,description,showDescription,effect,type} of items)for(const context of [{},pt]){
  const value=text(id,{...context,crafting:true});
  assert.doesNotMatch(value,/[a-z]+_[a-z]+|[{}]|undefined|null|NaN|\btick/,id+' must not expose data keys');
  if(description&&!showDescription)assert(!value.includes(description),id+' must not repeat its description');
  if(context.portuguese)assert.doesNotMatch(value,/\b(the|every|seconds|Restores|damage)\b/,id+' must be all in Portuguese');
  if(effect||type==='essence')assert(itemLines(item(id),{...context,skill}).some(l=>!l.meta),id+' must say what it does');
}
assert.equal(items.filter(i=>i.showDescription&&!i.locales?.['pt-BR']?.description).length,0);
console.log('craft-item-tooltip-copy passed');
