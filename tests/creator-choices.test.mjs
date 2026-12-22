import test from 'node:test';
import assert from 'node:assert/strict';
import {generationFixture} from './generation-fixture.mjs';
import {buildCharacterPlan} from '../src/benefits.mjs';
import {grantOptions} from '../src/npc-templates.mjs';
import {generateCharacter,interpretRequest} from '../src/generation.mjs';
import {parseMoneyRule,registerBackgroundMoney,startingMoney,backgroundRules} from '../src/rules.mjs';
import {seeded} from './generation-fixture.mjs';
globalThis.foundry={applications:{api:{ApplicationV2:class{}}}};
const {CreatorApp}=await import('../src/app.mjs');
const uuid=id=>`Compendium.fixture.Item.${id}`;
function setup(){
  globalThis.game={user:{id:'p',isGM:false,can:()=>true},actors:new Map(),world:{id:'t'},settings:{get:()=>true}};
  const app=new CreatorApp();app.catalog=generationFixture();app.loading=false;app.element={};app.rerender=async()=>{};app.screen='manual';return app;
}
async function click(app,op,dataset={}){const error=console.error;console.error=()=>{};try{await app.handleClick({target:{closest:()=>({disabled:false,dataset:{op,...dataset}})}});}finally{console.error=error;}}
const change=(app,name,value,extra={})=>app.handleChange({target:{name,value:String(value),dataset:{},...extra}});
/** Catálogo mínimo com documentos soltos por uuid. */
function miniCatalog(rows){
  const docs=rows.map(row=>({img:'',...row,system:{benefits:[],feats:[],...row.system}}));
  return {items:docs,list:type=>docs.filter(row=>row.type===type),entry:id=>docs.find(row=>row.uuid===id),document:async id=>docs.find(row=>row.uuid===id),extras:(type,owner)=>docs.filter(row=>row.type===type&&row.parent===owner)};
}

test('ninguém começa com atributos escolhidos: INT só recebe valor se a pessoa der',async()=>{
  const app=setup();
  assert.ok(Object.values(app.draft.attributes).every(value=>value===null));
  assert.equal(app.draft.boost,null);
  assert.ok(app.stepIssues(7).length);
  app.draft.selections={class:uuid('class0'),background:uuid('military')};
  await app.prepareTrainingPlan();
  assert.ok(!app.trainingPlan.groups.some(group=>group.id==='intelligence-bonus'));
  assert.doesNotThrow(()=>app.renderAttributes());
  await app.renderEquipment();
});

test('distribuir troca as posições em vez de repetir e libera a etapa sem depender do botão',async()=>{
  const app=setup();
  for(let i=0;i<6;i++)await change(app,`slot-${i}`,i);
  await change(app,'boost',5);
  assert.deepEqual(Object.values(app.draft.attributes),[3,2,1,1,0,0]);
  assert.deepEqual(app.stepIssues(7),[]);
  await change(app,'slot-0',1);
  assert.deepEqual(app.draft.slots.slice(0,2),[1,0]);
  assert.equal(new Set(app.draft.slots).size,6);
});

test('mudar a INT remove a escolha extra que deixou de existir',async()=>{
  const app=setup();app.draft.selections={class:uuid('class0'),background:uuid('military')};
  Object.assign(app.draft,{method:'manual',attributes:{str:1,dex:0,con:0,int:2,wis:0,cha:0}});
  await app.prepareTrainingPlan();
  assert.equal(app.trainingPlan.groups.find(group=>group.id==='intelligence-bonus').count,1);
  app.trainingChoices['intelligence-bonus']=['skill:apti'];app.trainingChoices['intelligence-bonus:apti']=['forg'];
  app.draft.attributes.int=1;await app.prepareTrainingPlan();
  assert.deepEqual(Object.keys(app.trainingChoices).filter(key=>key.startsWith('intelligence')),[]);
});

test('clicar de novo na mesma opção não apaga as escolhas seguintes',async()=>{
  const app=setup();app.draft.selections={class:uuid('class0'),background:uuid('military')};
  app.trainingChoices={'class-skills':['skill:cult']};app.sums.class=10;
  await click(app,'select',{type:'class',uuid:uuid('class0')});
  assert.deepEqual(app.trainingChoices,{'class-skills':['skill:cult']});assert.equal(app.sums.class,10);
  await click(app,'select',{type:'curse',uuid:uuid('curse')});
  assert.deepEqual(app.trainingChoices,{'class-skills':['skill:cult']});
});

test('mudar o nível mantém as escolhas que continuam válidas e descarta as outras',async()=>{
  const app=setup();app.draft.selections={legacy:uuid('tora'),heritage:uuid('stone'),class:uuid('class2'),background:uuid('military')};app.draft.level=5;
  await app.prepareBenefitPlan();
  for(const group of app.benefitPlan.groups)app.benefitChoices[group.id]=group.granting==='path'?[uuid('path1')]:[uuid(`spell${group.atLevel===1?0:7}`)];
  await change(app,'level',2);await app.prepareBenefitPlan();
  assert.deepEqual(Object.values(app.benefitChoices).flat().sort(),[uuid('path1'),uuid('spell0')]);
});

test('talentos de suplemento continuam na lista final de escolhas',async()=>{
  const catalog=miniCatalog([
    {uuid:'L',type:'legacy',name:'Anuro',system:{feats:['A'],benefits:[{_id:'g',type:'grant',granting:'feat',query:'legacy;curse',level:0}]}},
    {uuid:'A',type:'feat',name:'Oficial'},{uuid:'N',type:'feat',name:'Do suplemento',parent:'Anuro'},
    {uuid:'C',type:'curse',name:'Aetherídeo'},{uuid:'M',type:'feat',name:'Da maldição',parent:'Aetherídeo'}]);
  const plan=await buildCharacterPlan(catalog,{legacy:'L',curse:'C'},{},1);
  const options=await grantOptions(plan,plan.groups[0],catalog,{});
  assert.deepEqual(options.map(option=>option.uuid).sort(),['A','M','N']);
});

const pathCatalog=()=>miniCatalog([
  {uuid:'K',type:'class',name:'Combatente'},
  {uuid:'P',type:'path',name:'Devoto',system:{benefits:[{_id:'i',type:'feature',uuid:'I',level:1},{_id:'v',type:'feature',uuid:'V',level:2},{_id:'h',type:'feature',uuid:'H',level:2}]}},
  {uuid:'Q',type:'path',name:'Outra',system:{benefits:[{_id:'j',type:'feature',uuid:'J',level:1}]}},
  {uuid:'I',type:'feature',name:'Inicial'},{uuid:'V',type:'feature',name:'Avançada'},{uuid:'H',type:'feature',name:'Herói Avançado'},{uuid:'J',type:'feature',name:'Inicial da outra'}]);
test('característica avançada da trilha só entra no nível 7, repetindo a mesma trilha',async()=>{
  const catalog=pathCatalog(),at=async(level,first,second)=>{
    const empty=await buildCharacterPlan(catalog,{class:'K'},{},level),paths=empty.groups.filter(group=>group.granting==='path');
    const plan=await buildCharacterPlan(catalog,{class:'K'},Object.fromEntries(paths.map((group,i)=>[group.id,[[first,second][i]]])),level);
    return plan.included.map(item=>[item.entry.uuid,item.atLevel]);
  };
  assert.deepEqual(await at(2,'P'),[['I',2]]);
  assert.deepEqual(await at(7,'P','P'),[['I',2],['V',7],['H',7]]);
  assert.deepEqual(await at(7,'P','Q'),[['I',2],['J',7]]);
});

test('vínculo quebrado no compêndio vira aviso e não trava a criação',async()=>{
  const catalog=miniCatalog([{uuid:'L',type:'legacy',name:'Elfe',system:{benefits:[{_id:'x',type:'feature',uuid:'SUMIU',level:0},{_id:'y',type:'feature',uuid:'T',level:0}]}},{uuid:'T',type:'feature',name:'Traço'}]);
  const plan=await buildCharacterPlan(catalog,{legacy:'L'},{},1);
  assert.deepEqual(plan.included.map(item=>item.entry.uuid),['T']);
  assert.deepEqual(plan.missing,[{owner:'Elfe',uuid:'SUMIU'}]);
});

test('Herói Avançado pede o atributo e soma +1 na ficha',async()=>{
  const app=setup();app.benefitPlan={groups:[],included:[{entry:{name:'Herói Avançado'}}]};
  Object.assign(app.draft,{method:'manual',level:7,attributes:{str:4,dex:0,con:0,int:1,wis:0,cha:0}});
  assert.match(app.stepIssues(7).join(' '),/Herói Avançado/);
  await change(app,'heroBoost','str');
  assert.deepEqual(app.stepIssues(7),[]);assert.equal(app.finalAttributes().str,5);assert.equal(app.draft.attributes.str,4);
});

test('antecedente de suplemento usa o dinheiro descrito no próprio equipamento',()=>{
  assert.deepEqual(parseMoneyRule('Carimbos, papéis e T$ 4d6+10.'),{dice:4,sides:6,bonus:10});
  assert.equal(parseMoneyRule('Sem dinheiro.'),null);
  registerBackgroundMoney('Burocrata',{dice:4,sides:6,bonus:10});registerBackgroundMoney('Sem Bolsa',null);
  assert.equal(startingMoney('Combatente','Burocrata',10,12).cash,42);
  assert.equal(startingMoney('Combatente','Sem Bolsa',10,null).cash,20);
  registerBackgroundMoney('Militar',{dice:9,sides:6,bonus:99});assert.equal(backgroundRules('Militar').dice,3);
});

test('valor acordado com o mestre vale mesmo sem rolar os dados',()=>{
  const app=setup();app.draft.selections={class:uuid('class0'),background:uuid('military')};
  assert.equal(app.money(),null);app.draft.moneyOverride=77;assert.equal(app.money().cash,77);
  assert.doesNotThrow(()=>app.renderMoney());
});

test('gerador respeita a classe: Combatente não sai com INT na posição principal',async()=>{
  const catalog=generationFixture();
  for(let seed=1;seed<=40;seed++){
    const row=await generateCharacter(catalog,interpretRequest(catalog,{text:'',level:1,fixed:{class:uuid('class0'),legacy:uuid('tora')}}),{random:seeded(seed)});
    assert.ok(Math.max(row.draft.attributes.str,row.draft.attributes.dex)===3,`semente ${seed}`);
  }
});
