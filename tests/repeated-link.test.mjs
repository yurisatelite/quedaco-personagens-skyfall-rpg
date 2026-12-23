import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCharacterPlan,validateBenefitChoices,resolvedPlanItems} from '../src/benefits.mjs';
import {grantOptions} from '../src/npc-templates.mjs';
// Estrutura do skyfall-core (23/12/2026): a herança "2 Heranças Maiores" do Gnomo aponta DUAS vezes
// para o item "Herança Maior", que concede 1 talento. Livro p. 80-81: duas heranças maiores.
const docs=[
  {uuid:'G',type:'legacy',name:'Gnomo',system:{benefits:[{_id:'h1',type:'heritage',uuid:'H2',level:0},{_id:'h2',type:'heritage',uuid:'H1',level:0}]}},
  {uuid:'H2',type:'heritage',name:'2 Heranças Maiores',system:{benefits:[{_id:'a',type:'feature',uuid:'M',level:0},{_id:'b',type:'feature',uuid:'M',level:0}]}},
  {uuid:'H1',type:'heritage',name:'1 Herança Maior e 2 Menores',system:{benefits:[{_id:'c',type:'feature',uuid:'M',level:0},{_id:'d',type:'feature',uuid:'m',level:0},{_id:'e',type:'feature',uuid:'m',level:0}]}},
  {uuid:'M',type:'feature',name:'Herança Maior',system:{benefits:[{_id:'g1',type:'grant',granting:'feat',query:'',level:0}]}},
  {uuid:'m',type:'feature',name:'Herança Menor',system:{benefits:[{_id:'g2',type:'grant',granting:'feat',query:'',level:0}]}},
  {uuid:'C',type:'class',name:'Combatente',system:{benefits:[]}},
  {uuid:'B',type:'background',name:'Artista',system:{benefits:[]}},
];
const catalog={items:docs,entry:id=>docs.find(d=>d.uuid===id),document:async id=>docs.find(d=>d.uuid===id),list:type=>docs.filter(d=>d.type===type)};
const grupos=plan=>plan.groups.map(g=>`${g.owner.name} x${g.count}`).sort();
test('vínculo repetido no mesmo item conta duas vezes: 2 Heranças Maiores dá duas escolhas de maior',async()=>{
  const plan=await buildCharacterPlan(catalog,{legacy:'G',heritage:'H2',class:'C',background:'B'},{},1);
  assert.deepEqual(grupos(plan),['Herança Maior x2']);
  assert.equal(plan.included.filter(row=>row.entry.uuid==='M').length,1,'o item-contêiner entra uma vez só');
  const g=plan.groups[0];
  assert.match(validateBenefitChoices(plan,{}).join(' '),/escolha 2 opções/,'a revisão pede as duas maiores');
});
test('1 Herança Maior e 2 Menores: uma maior e duas menores',async()=>{
  const plan=await buildCharacterPlan(catalog,{legacy:'G',heritage:'H1',class:'C',background:'B'},{},1);
  assert.deepEqual(grupos(plan),['Herança Maior x1','Herança Menor x2']);
});
