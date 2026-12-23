import test from 'node:test';
import assert from 'node:assert/strict';
import {Catalog} from '../src/catalog.mjs';
import {buildCharacterPlan,validateBenefitChoices,resolvedPlanItems,bodyTexts} from '../src/benefits.mjs';
import {bodyFromProse} from '../src/rules.mjs';
// Estrutura do Sabido no quedaco-escolas (23/12/2026): a descrição diz "Escolha uma herança maior e
// duas menores, ou duas maiores", mas o legado aponta para as 9 heranças soltas, marcadas (Maior)/(Menor).
const heranca=(id,name,texto='')=>({uuid:id,type:'heritage',name,system:{description:{value:texto},benefits:[{_id:`b${id}`,type:'feature',uuid:`T${id}`,level:0}]}});
const docs=[
  {uuid:'S',type:'legacy',name:'Sabido',system:{description:{value:'<p>Construto com alma. Escolha uma herança maior e duas menores, ou duas maiores. Tamanho Médio. Deslocamento de 9 m.</p>'},benefits:['A','B','C','D','E'].map(id=>({_id:`h${id}`,type:'heritage',uuid:id,level:0}))}},
  heranca('A','Compacto (Maior)','<p>Tamanho Pequeno, deslocamento de 7,5 m e proficiência na proteção de DES.</p>'),heranca('B','Elemental (Maior)'),
  heranca('C','Corredor (Menor)'),heranca('D','Parrudo (Menor)'),heranca('E','Oportunista (Menor)'),
  ...['A','B','C','D','E'].map(id=>({uuid:`T${id}`,type:'feature',name:`Traço ${id}`,system:{benefits:[]}})),
  {uuid:'E2',type:'legacy',name:'Elfe',system:{description:{value:'Escolha uma corte.'},benefits:[{_id:'x',type:'heritage',uuid:'V',level:0}]}},
  {uuid:'V',type:'heritage',name:'Corte do Verão',system:{benefits:[]}},
  {uuid:'K',type:'class',name:'Combatente',system:{benefits:[]}},{uuid:'Bg',type:'background',name:'Artista',system:{benefits:[]}},
];
async function catalogo(){
  globalThis.fromUuid=async uuid=>docs.find(doc=>doc.uuid===uuid);
  return new Catalog({packs:[{documentName:'Item',collection:'x',metadata:{label:'x'},getIndex:async()=>docs}]}).load();
}
const nomes=lista=>lista.map(item=>item.name);
test('Sabido: no lugar das 9 heranças soltas, as duas combinações da regra do legado',async()=>{
  const cat=await catalogo(),sabido=cat.list('legacy').find(l=>l.name==='Sabido');
  assert.deepEqual(nomes(await cat.linkedItems(sabido.uuid,{type:'heritage',level:0})),['2 Heranças Maiores','1 Herança Maior e 2 Menores']);
  assert.deepEqual(nomes(await cat.linkedItems('E2',{type:'heritage',level:0})),['Corte do Verão'],'legado sem a regra não muda');
});
test('2 Heranças Maiores pede duas maiores; 1 Maior e 2 Menores pede uma e duas',async()=>{
  const cat=await catalogo(),[duas,mista]=await cat.linkedItems('S',{type:'heritage',level:0});
  const plano=await buildCharacterPlan(cat,{legacy:'S',heritage:duas.uuid,class:'K',background:'Bg'},{},1);
  assert.deepEqual(plano.groups.map(g=>[g.title,g.count,nomes(g.options)]),[['Herança Maior',2,['Compacto (Maior)','Elemental (Maior)']]]);
  const plano2=await buildCharacterPlan(cat,{legacy:'S',heritage:mista.uuid,class:'K',background:'Bg'},{},1);
  assert.deepEqual(plano2.groups.map(g=>[g.title,g.count,g.options.length]).sort(),[['Herança Maior',1,2],['Herança Menor',2,3]]);
  assert.equal(validateBenefitChoices(plano2,{}).length,2);
});
test('na ficha entram as heranças escolhidas e seus traços, nunca a combinação; o corpo vem da herança escolhida',async()=>{
  const cat=await catalogo(),[duas]=await cat.linkedItems('S',{type:'heritage',level:0});
  let plano=await buildCharacterPlan(cat,{legacy:'S',heritage:duas.uuid,class:'K',background:'Bg'},{},1);
  const escolhas={[plano.groups[0].id]:['A','B']};
  plano=await buildCharacterPlan(cat,{legacy:'S',heritage:duas.uuid,class:'K',background:'Bg'},escolhas,1);
  assert.deepEqual(validateBenefitChoices(plano,escolhas),[]);
  const uuids=resolvedPlanItems(plano,escolhas).map(item=>item.entry.uuid);
  for(const id of ['S','A','B','TA','TB'])assert.ok(uuids.includes(id),id);
  assert.ok(!uuids.includes(duas.uuid),'a combinação não vira item');
  assert.deepEqual(bodyFromProse(bodyTexts(plano)),{walk:7.5,size:'sm'});
});
