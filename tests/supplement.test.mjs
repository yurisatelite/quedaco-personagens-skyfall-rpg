import test from 'node:test';
import assert from 'node:assert/strict';
import {Catalog} from '../src/catalog.mjs';
import {buildCharacterPlan} from '../src/benefits.mjs';
import {buildTrainingPlan} from '../src/training.mjs';

const docs=[
  {uuid:'L',type:'legacy',name:'Urodelo',system:{benefits:[{_id:'g',type:'grant',granting:'feat',query:'legacy;curse',level:0}],feats:[]}},
  {uuid:'H',type:'heritage',name:'Herança Nova (Urodelo)',system:{benefits:[{_id:'t',type:'feature',uuid:'T',level:0}]},flags:{quedaco:{parent:'Urodelo'}}},
  {uuid:'T',type:'feature',name:'Traço novo',system:{}},
  {uuid:'F',type:'feat',name:'Talento novo (Urodelo)',system:{},flags:{quedaco:{parent:'Urodelo'}}},
  {uuid:'B',type:'background',name:'Antecedente Novo',system:{},flags:{quedaco:{training:{fixed:['fitn'],options:['mani','pres'],count:1,languages:2}}}}
];
async function catalog(){
  const pack={documentName:'Item',collection:'x',metadata:{label:'x'},getIndex:async()=>docs};
  globalThis.fromUuid=async uuid=>docs.find(doc=>doc.uuid===uuid);
  return new Catalog({packs:[pack]}).load();
}

test('herança e talento de suplemento entram no legado oficial',async()=>{
  const cat=await catalog();
  assert.deepEqual((await cat.linkedItems('L',{type:'heritage',level:0})).map(item=>item.uuid),['H']);
  const plan=await buildCharacterPlan(cat,{legacy:'L',heritage:'H'},{},1);
  assert.deepEqual(plan.included.map(item=>item.entry.uuid),['H','T']);
  assert.deepEqual(plan.groups[0].options.map(item=>item.uuid),['F']);
});

test('a Corte do Crepúsculo, sem vínculo no compêndio, entra no Elfe',async()=>{
  docs.push({uuid:'E',type:'legacy',name:'Elfe',system:{benefits:[]}},{uuid:'C',type:'heritage',name:'Corte do Crepúsculo',system:{benefits:[]}});
  const cat=await catalog();
  assert.deepEqual((await cat.linkedItems('E',{type:'heritage',level:0})).map(item=>item.uuid),['C']);
});

test('antecedente de suplemento traz o próprio treino',async()=>{
  await catalog();
  const plan=buildTrainingPlan('Combatente','Antecedente Novo');
  assert.ok(plan.fixed.skills.includes('fitn'));
  assert.equal(plan.groups.find(group=>group.id==='background-skills').options.length,2);
  assert.equal(plan.groups.find(group=>group.id==='background-languages').count,2);
});
