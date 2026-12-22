import test from 'node:test';
import assert from 'node:assert/strict';
import {generateCharacter,interpretRequest} from '../src/generation.mjs';
import {canUseCreatorMode} from '../src/player-access.mjs';
import {generationFixture,seeded} from './generation-fixture.mjs';
globalThis.foundry={applications:{api:{ApplicationV2:class{}}}};
const {CreatorApp}=await import('../src/app.mjs');

// Criação liberada pela Mestra e permissão nativa de criar Atores: o único limite que sobra é o modo.
function setup(isGM){
  globalThis.game={user:{id:isGM?'gm':'player',isGM,can:()=>true},actors:new Map(),world:{id:'test'},settings:{get:()=>true}};
  const app=new CreatorApp();app.catalog=generationFixture();app.loading=false;app.element={};app.rerender=async()=>{};return app;
}
async function click(app,op,dataset={}){
  const button={disabled:false,dataset:{op,...dataset}};
  const error=console.error;console.error=()=>{};
  try{await app.handleClick({target:{closest:()=>button}});}finally{console.error=error;}
}
const cards=html=>[...html.matchAll(/class="sy-mode-card" data-op="(\w+)"/g)].map(match=>match[1]);

test('tela inicial: Mestra vê os três modos, jogador vê só o Passo a passo',async()=>{
  assert.deepEqual(cards(await setup(true)._renderHTML()),['manual','random','group']);
  assert.deepEqual(cards(await setup(false)._renderHTML()),['manual']);
});

test('jogador abre o Passo a passo; aleatório e grupo são recusados pela ação',async()=>{
  for(const op of ['random','group']){
    const app=setup(false);await click(app,op);
    assert.equal(app.screen,'home',op);assert.match(app.message,/Somente a Mestra/,op);
  }
  const app=setup(false);await click(app,'manual');assert.equal(app.screen,'manual');assert.equal(app.message,'');
  assert.equal(canUseCreatorMode('manual'),true);
});

test('Mestra entra nos três modos',async()=>{
  for(const op of ['manual','random','group']){
    const app=setup(true);await click(app,op);assert.equal(app.screen,op);assert.equal(app.message,'',op);
  }
});

test('jogador que chega ao gerador por fora dos botões volta à tela inicial',async()=>{
  for(const screen of ['random','group']){
    const app=setup(false);app.screen=screen;const html=await app._renderHTML();
    assert.equal(app.screen,'home');assert.doesNotMatch(html,/sy-generation/);assert.deepEqual(cards(html),['manual']);
  }
});

test('jogador não gera, edita nem cria prévias, mesmo com o estado montado à mão',async()=>{
  const original=CreatorApp.prototype.createCharacter;let writes=0;
  CreatorApp.prototype.createCharacter=async function(){writes++;this.actor={id:`actor${writes}`};};
  try{
    for(const screen of ['random','group']){
      const app=setup(false);app.screen=screen;
      await assert.rejects(app.generateProposals(),/Mestra/,screen);
      const row=await generateCharacter(app.catalog,interpretRequest(app.catalog,{text:'anão Combatente nível 4'}),{random:seeded(7)});
      row.reviewed=true;app.generated=[row];
      await assert.rejects(app.createProposals(),/Mestra/,screen);
      for(const op of ['createGenerated','rerollGenerated','editGenerated']){
        app.screen=screen;app.message='';await click(app,op,{index:'0'});
        assert.match(app.message,/Somente a Mestra/,`${screen} ${op}`);assert.equal(app._editingRow,null,`${screen} ${op}`);
      }
    }
    assert.equal(writes,0);
  }finally{CreatorApp.prototype.createCharacter=original;}
});

test('Mestra gera e cria a prévia do personagem aleatório',async()=>{
  const original=CreatorApp.prototype.createCharacter;let writes=0;
  CreatorApp.prototype.createCharacter=async function(){writes++;this.actor={id:`actor${writes}`};this.message='Criada';};
  try{
    const app=setup(true);await click(app,'random');app.generator.text='anão Combatente nível 4';
    await app.generateProposals();assert.equal(app.generated.length,1);
    app.generated[0]=await generateCharacter(app.catalog,interpretRequest(app.catalog,{text:'anão Combatente nível 4'}),{random:seeded(7)});
    app.generated[0].reviewed=true;await app.createProposals();
    assert.equal(writes,1);assert.equal(app.generated[0].createdActorId,'actor1');
  }finally{CreatorApp.prototype.createCharacter=original;}
});

test('no Passo a passo, Sortear restante e Conferir conteúdo são só da Mestra',async()=>{
  const row=await generateCharacter(generationFixture(),interpretRequest(generationFixture(),{text:'anão Combatente nível 4'}),{random:seeded(3)});
  for(const isGM of [true,false]){
    const app=setup(isGM);await app.loadProposal(row);app._editingRow=null;const html=await app._renderHTML();
    assert.equal(/data-op="fillRandom"/.test(html),isGM,`fillRandom isGM=${isGM}`);
    assert.equal(/data-op="audit"/.test(html),isGM,`audit isGM=${isGM}`);
    assert.match(html,/data-op="createCharacter"/);
  }
  for(const op of ['fillRandom','audit']){
    const app=setup(false);await app.loadProposal(row);app._editingRow=null;const before=JSON.stringify(app.draft);
    await click(app,op);assert.match(app.message,/Somente a Mestra/,op);assert.equal(JSON.stringify(app.draft),before,op);
  }
});
