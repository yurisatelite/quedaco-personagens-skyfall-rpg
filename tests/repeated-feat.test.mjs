import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCharacterPlan,validateBenefitChoices,resolvedPlanItems} from '../src/benefits.mjs';
import {addResolvedPlan} from '../src/adapter.mjs';
// Livro: talento só se repete quando o próprio texto diz ("pode escolher este talento outras vezes",
// "quantas vezes quiser", "mais de uma vez"). Peso do Metal não diz; Magia Penetrante diz.
const docs=[
  {uuid:'C',type:'class',name:'Combatente',system:{benefits:[{_id:'g1',type:'grant',granting:'feat',query:'',level:1},{_id:'g4',type:'grant',granting:'feat',query:'',level:4}],feats:['P','M'],hitDie:{die:'1d10'}}},
  {uuid:'P',type:'feat',name:'Peso do Metal',system:{description:{value:'<p>Você ignora a penalidade de armadura pesada.</p>'},benefits:[]}},
  {uuid:'M',type:'feat',name:'Magia Penetrante',system:{description:{value:'<p>Seus ataques mágicos ignoram resistência. Você pode escolher este talento quantas vezes quiser.</p>'},benefits:[]}},
];
const catalog={items:docs,entry:id=>docs.find(d=>d.uuid===id),document:async id=>({...docs.find(d=>d.uuid===id),toObject(){return structuredClone(docs.find(d=>d.uuid===id));}}),list:type=>docs.filter(d=>d.type===type)};
async function planoCom(uuid){
  const vazio=await buildCharacterPlan(catalog,{class:'C'},{},4);
  const escolhas=Object.fromEntries(vazio.groups.filter(g=>g.granting==='feat').map(g=>[g.id,[uuid]]));
  return {plano:await buildCharacterPlan(catalog,{class:'C'},escolhas,4),escolhas};
}
test('talento que não se repete não pode ser escolhido em dois níveis',async()=>{
  const {plano,escolhas}=await planoCom('P');
  assert.ok(validateBenefitChoices(plano,escolhas).some(erro=>/Peso do Metal.*não se repete/.test(erro)));
});
test('talento que o texto deixa repetir passa e entra duas vezes na ficha',async()=>{
  const {plano,escolhas}=await planoCom('M');
  assert.ok(!validateBenefitChoices(plano,escolhas).some(erro=>/não se repete/.test(erro)));
  assert.ok(plano.repeatable.has('M'));
  let enviados=[];
  const actor={isOwner:true,items:[],createEmbeddedDocuments:async(_t,data)=>{enviados.push(...data);return data;}};
  await addResolvedPlan(actor,resolvedPlanItems(plano,escolhas),catalog);
  assert.equal(enviados.filter(item=>item.name==='Magia Penetrante').length,2);
});
test('na tela, o segundo bloco recusa o talento que não se repete e aceita o que se repete',async()=>{
  globalThis.foundry={applications:{api:{ApplicationV2:class{}}}};
  globalThis.game={user:{id:'p',isGM:false,can:()=>true},actors:new Map(),world:{id:'t'},settings:{get:()=>true}};
  const {CreatorApp}=await import('../src/app.mjs');
  const app=new CreatorApp();app.catalog=catalog;app.loading=false;app.rerender=async()=>{};app.screen='manual';
  Object.defineProperty(app,'element',{value:{querySelector:()=>null},configurable:true});
  Object.assign(app.draft,{level:4,selections:{class:'C'}});
  const plan=await app.prepareBenefitPlan(),[g1,g4]=plan.groups.filter(g=>g.granting==='feat');
  const click=async(group,uuid)=>{app.message='';const erro=console.error;console.error=()=>{};try{await app.handleClick({target:{closest:()=>({disabled:false,dataset:{op:'chooseBenefit',group:group.id,uuid}})}});}finally{console.error=erro;}await app.prepareBenefitPlan();};
  await click(g1,'P');await click(g4,'P');
  assert.match(app.message,/não se repete/);assert.deepEqual(app.benefitChoices[g4.id]??[],[]);
  await click(g1,'P');await click(g1,'M');await click(g4,'M');
  assert.equal(app.message,'');assert.deepEqual(app.benefitChoices[g4.id],['M']);
});
