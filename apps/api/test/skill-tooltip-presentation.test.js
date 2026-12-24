const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const path=require('node:path').resolve(__dirname,'../../frontend/src/app/core/skill-tooltip.ts');
const mod={exports:{}};
if(fs.existsSync(path))new Function('module','exports',ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mod,mod.exports);
assert.equal(typeof mod.exports.skillTooltipModel,'function','structured tooltip model exists');
const model=mod.exports.skillTooltipModel;
const skills=Object.values(require('../../../skill_trees.json').trees).flat();
const h=model(skills.find(s=>s.id==='light_of_heaven'));
assert(h.description.includes('maximum HP'));assert(h.description.includes('complete 20'));
assert.deepEqual(h.effects[0].values,[50,100,150,200,250]);
assert.deepEqual(h.metrics.find(m=>m.icon==='mana').values,[30,60,90,120,150]);
assert.deepEqual(h.metrics.find(m=>m.icon==='cooldown').values,[0,0,0,0,0]);
for(const skill of skills){const m=model(skill);assert(m.description.length>10);assert(!/floor\(|MATK|ATK\s*[+*/]|\bint\b/.test(m.description),skill.id);assert(m.effects.length>0||!skill.effect||skill.effect.type==='blink_away',skill.id);if(!skill.effect)assert.equal(model(skill,true).description,skill.descriptionPt,skill.id);}
assert(model(skills.find(s=>s.id==='wisp_flow'),true).description.includes('metade'));
console.log('skill-tooltip-presentation: passed');
const overload=require('../../../skill_trees.json').monsterSkills.find(s=>s.id==='monster_skill_psychic_overload');
assert.equal(model(overload).description,overload.description,'preserve monster-specific 3x MATK description');
const scorpion=require('../../../skill_trees.json').monsterSkills.find(s=>s.id==='monster_skill_scorpion_sting');
assert.equal(model(scorpion).description,scorpion.description);
assert.equal(model(scorpion,true).description,scorpion.descriptionPt,'monster skill description in Portuguese');
assert.equal(model(overload,true).description,overload.description,'without descriptionPt the English text stays');
assert.deepEqual(model(skills.find(s=>s.id==='blinkstrike')).metrics.find(m=>m.icon==='range')?.values,['Any']);
assert.deepEqual(model(skills.find(s=>s.id==='power_strike')).metrics.find(m=>m.icon==='range')?.values,[1]);
for(const pt of [false,true]){
 const heal=model(skills.find(s=>s.id==='light_of_heaven'),pt);
 assert.equal(heal.note,pt?'A cura é limitada ao HP que falta.':'Healing is limited to missing HP.');
 assert(!/shadow|sombra/i.test(heal.description+' '+heal.note),'hide the Shadow interaction in healing tooltip copy');
}

for(const field of ['description','effectDescription']){
 const copy=skills.find(s=>s.id==='light_of_heaven')[field];
 assert(!/shadow|sombra/i.test(copy));assert(copy.includes('Healing is limited to missing HP.'));
}
const fireBall=skills.find(s=>s.id==='fire_ball');
assert(model(fireBall).description.includes('80% of your Magic Attack'));assert(model(fireBall,true).description.includes('80% do seu Ataque Mágico'));
assert.deepEqual(model(fireBall).effects[0].values,[20,40,60,80,100]);
const rows=id=>Object.fromEntries(model(skills.find(s=>s.id===id),true).effects.map(x=>[x.label,x.values.join('/')+(x.unit??'')]));
assert.deepEqual(rows('concentration'),{DEX:'3/4/5',AGI:'3/4/5'});
assert.deepEqual(rows('arrow_rain'),{'Dano do seu Ataque':'80/90/100/110/120%'});
assert.deepEqual(rows('pinning_shot'),{'Dano do seu Ataque':'60/70/80/90%','Duração do Root':'2/3/4/5 s'});
assert.deepEqual(rows('hunters_mark'),{'Dano a mais que o alvo toma':'8/12/16%'});
assert.deepEqual(rows('piercing_shot'),{'Dano do seu Ataque Mágico':'140/160/180/200/220%','Dano extra por casa percorrida':'10%'});
for(const id of ['arrow_rain','pinning_shot'])assert.equal(model(skills.find(s=>s.id===id),true).description,skills.find(s=>s.id===id).descriptionPt,id+' speaks for itself');
const shadowStep=model(skills.find(s=>s.id==='shadow_step'));
assert.deepEqual(shadowStep.effects[0].values,[3,6,9,12,15],'how long the invisibility lasts at each rank');
assert(shadowStep.note.includes('cooldown'));
assert(/melts the ice/.test(model(fireBall).note)&&model(fireBall).effects.some(x=>x.label==='Extra damage per Freeze stack'&&x.values[0]===10&&x.unit==='%')&&model(fireBall).note.startsWith('Burn'),'Fire Ball says it melts the ice, beside Burn');
assert(/derrete o gelo/.test(model(fireBall,true).note)&&model(fireBall,true).effects.some(x=>x.label==='Dano extra por acúmulo de Freeze'&&x.values[0]===10));
const iceBolt=model(skills.find(s=>s.id==='ice_bolt'));
assert(iceBolt.description.includes('60% of your Magic Attack'));assert.deepEqual(iceBolt.effects[0].values,[15,30,45,60,75]);assert(/1 stack of Freeze for 15 seconds/.test(iceBolt.note));assert(/1 acúmulo de Freeze por 15 segundos/.test(model(skills.find(s=>s.id==='ice_bolt'),true).note));
const fireWall=model(skills.find(s=>s.id==='fire_wall'));
assert(/20% of your Magic Attack/.test(fireWall.description)&&/up to 2 cells/.test(fireWall.description));
assert.deepEqual(fireWall.effects.map(x=>x.values),[[10,20,30,40],[8,9,10,11]],'damage and duration at each rank');
const stormSlow=require('../../../status_effects.json').statusEffects.find(s=>s.id==='blizzard');
const blizzard=model(skills.find(s=>s.id==='blizzard'),false,stormSlow);
const slowRows=(pt,status)=>model(skills.find(s=>s.id==='blizzard'),pt,status).effects.slice(1).map(r=>[r.label,r.values[0],r.unit]);
assert.deepEqual(slowRows(false,stormSlow),[['Attack Speed of foes inside',-25,'%'],['Cast Time Reduction of foes inside',-25,'%'],['Move Speed of foes inside',-25,'%']]);
assert.deepEqual(slowRows(true,{moveSpeedMultiplier:0.6}),[['Velocidade de Movimento de quem está dentro',-40,'%']],'from the status, and only what it slows');
assert.deepEqual(slowRows(false,undefined),[]);assert(!/25/.test(JSON.stringify(model(skills.find(s=>s.id==='blizzard'),true))));
assert(/3×3.*10 seconds.*60% of your Magic Attack.*every second/.test(blizzard.description)&&/Your Gambit waits until it ends, potions included/.test(blizzard.note)&&!/line/.test(blizzard.note));
assert(/3×3.*10 segundos.*60%.*a cada segundo/.test(model(skills.find(s=>s.id==='blizzard'),true).description));
assert.deepEqual(blizzard.effects[0].values,[72,144,216,288]);
assert.deepEqual(model(skills.find(s=>s.id==='frost_heart')).effects.map(x=>x.values),[[4,6,8,10,12]]);
