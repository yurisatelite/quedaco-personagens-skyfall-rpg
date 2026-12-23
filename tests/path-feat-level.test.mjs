import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCharacterPlan} from '../src/benefits.mjs';
// Especialista do skyfall-core: no 5º nível, "talento de trilha" (grant feat, query "path"). Quem escolhe
// Arcanista no 2º e Cavaleiro Tóptero no 7º só tem a Arcanista no 5º: o talento vem dela.
const docs=[
  {uuid:'C',type:'class',name:'Especialista',system:{benefits:[{_id:'p2',type:'grant',granting:'path',level:2},{_id:'f5',type:'grant',granting:'feat',query:'path',level:5},{_id:'p7',type:'grant',granting:'path',level:7}],feats:[]}},
  {uuid:'A',type:'path',name:'Arcanista',system:{benefits:[],feats:['FA']}},
  {uuid:'T',type:'path',name:'Cavaleiro Tóptero',system:{benefits:[],feats:['FT']}},
  {uuid:'FA',type:'feat',name:'Alvo Preciso',system:{benefits:[]}},
  {uuid:'FT',type:'feat',name:'Ás dos Ares',system:{benefits:[]}},
];
const catalog={items:docs,entry:id=>docs.find(d=>d.uuid===id),document:async id=>docs.find(d=>d.uuid===id),list:type=>docs.filter(d=>d.type===type)};
test('talento de trilha do 5º nível só oferece trilhas que a personagem já tem no 5º nível',async()=>{
  let plan=await buildCharacterPlan(catalog,{class:'C'},{},12);
  const p2=plan.groups.find(g=>g.granting==='path'&&g.atLevel===2),p7=plan.groups.find(g=>g.granting==='path'&&g.atLevel===7);
  const escolhas={[p2.id]:['A'],[p7.id]:['T']};
  plan=await buildCharacterPlan(catalog,{class:'C'},escolhas,12);
  const f5=plan.groups.find(g=>g.granting==='feat'&&g.atLevel===5);
  assert.deepEqual(f5.options.map(o=>o.name),['Alvo Preciso']);
});
import {grantOptions} from '../src/npc-templates.mjs';
test('a tela (grantOptions) também só oferece no 5º nível os talentos da trilha que a personagem já tem',async()=>{
  let plan=await buildCharacterPlan(catalog,{class:'C'},{},12);
  const p2=plan.groups.find(g=>g.granting==='path'&&g.atLevel===2),p7=plan.groups.find(g=>g.granting==='path'&&g.atLevel===7);
  const escolhas={[p2.id]:['A'],[p7.id]:['T']};
  plan=await buildCharacterPlan(catalog,{class:'C'},escolhas,12);
  const f5=plan.groups.find(g=>g.granting==='feat'&&g.atLevel===5);
  assert.deepEqual((await grantOptions(plan,f5,catalog,escolhas)).map(o=>o.name),['Alvo Preciso']);
});
