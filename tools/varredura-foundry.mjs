// Varredura do Passo a passo com os compêndios reais da mesa.
// Roda DENTRO do Foundry, num mundo de teste, como Mestra. Nunca cria Atores:
// bloqueia preCreateActor e createCharacter enquanto roda e para na revisão.
// Como rodar: docs/MAPA-DO-MODULO.md, seção "Varredura com os compêndios reais".
import {CreatorApp} from '../src/app.mjs';
import {Catalog} from '../src/catalog.mjs';
import {interpretRequest,generateCharacter} from '../src/generation.mjs';
import {normalize} from '../src/rules.mjs';
import {validateBenefitChoices} from '../src/benefits.mjs';

const ESTADO=globalThis.__varredura??={rodando:false,feitas:0,total:0,combos:0,causas:new Map(),linhas:[],inicio:0,fim:0,parar:false};
let atual=null;
const limpa=texto=>String(texto?.message??texto).replace(/\s+/g,' ').trim().slice(0,300);
// Logs de depuração do próprio Skyfall (console.warn com nome de método) não são erro.
const RUIDO=/Deprecated since|deprecat|Cannot set language|^(Identity|Class|Path|Legacy|Heritage)\.[_a-zA-Z]+/i;
function anota(causa,detalhe=''){
  if(!atual)return;
  const chave=limpa(causa);atual.push({causa:chave,detalhe:limpa(detalhe)});
}
if(!globalThis.__varreduraGanchos){
  globalThis.__varreduraGanchos=true;
  for(const nivel of ['error','warn']){
    const original=console[nivel].bind(console);
    console[nivel]=(...args)=>{const texto=args.map(limpa).join(' ');if(atual&&!RUIDO.test(texto))anota(`console.${nivel}: ${texto}`);return original(...args);};
    const aviso=ui.notifications[nivel].bind(ui.notifications);
    ui.notifications[nivel]=(mensagem,...args)=>{if(atual){anota(`aviso na tela: ${limpa(mensagem)}`);return null;}return aviso(mensagem,...args);};
  }
  addEventListener('unhandledrejection',event=>anota(`erro solto: ${limpa(event.reason)}`));
}

export let cat=null;
export {anota,semente,nome,completaProgressao};
export async function catalogo(){cat??=await new Catalog(game).load();return cat;}
const semente=n=>{let s=(n%2147483646)+1;return()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};};
const nome=uuid=>cat.entry(uuid)?.name??'—';

function novoApp(){
  const app=new CreatorApp();
  app.catalog=cat;app.loading=false;
  // No Foundry, element é só leitura; a varredura usa um elemento falso para nunca abrir janela.
  Object.defineProperty(app,'element',{value:{querySelector:()=>null,querySelectorAll:()=>[],clientWidth:1240},configurable:true});
  app.rerender=async()=>{};app.render=async()=>app;app.saveDraft=()=>{};app.clearSavedDraft=()=>{};
  return app;
}
async function clica(app,op,dataset={}){
  app.message='';
  await app.handleClick({target:{closest:()=>({disabled:false,dataset:{op,...dataset},textContent:''})}});
  if(app.message)anota(`mensagem ao clicar em ${op}${dataset.type?` (${dataset.type})`:''}: ${app.message}`,nome(dataset.uuid));
}
/** Preenche o que ficou vazio na progressão, como um jogador faria: primeira opção livre de cada bloco. */
async function completaProgressao(app,forcar=[]){
  for(let passe=0;passe<16;passe++){
    const plano=await app.prepareBenefitPlan();let mudou=false;
    for(const {grupo,uuid} of forcar){
      const g=plano.groups.find(row=>grupo(row));
      if(g&&!(app.benefitChoices[g.id]??[]).includes(uuid)){
        if(!g.options.some(o=>o.uuid===uuid)){anota('opção forçada não aparece no bloco',`${g.title}: ${nome(uuid)}`);continue;}
        app.benefitChoices[g.id]=[uuid,...(app.benefitChoices[g.id]??[]).filter(x=>x!==uuid)].slice(0,g.count);mudou=true;
      }
    }
    // Como um jogador: não repete magia nem talento já escolhido em outro bloco.
    const unicos=['spell','feat'];
    const usados=new Set(Object.entries(app.benefitChoices).filter(([id])=>unicos.includes(plano.groups.find(g=>g.id===id)?.granting)).flatMap(([,l])=>l));
    for(const row of plano.included)if(row.entry.type==='feat')usados.add(row.entry.uuid);
    // Como um jogador diante do aviso "não se repete": tira a escolha que repete talento já concedido ou já escolhido.
    const vistos=new Set(plano.included.filter(row=>row.entry.type==='feat').map(row=>row.entry.uuid));
    for(const g of plano.groups.filter(row=>row.granting==='feat')){
      const antes=app.benefitChoices[g.id]??[],depois=antes.filter(uuid=>plano.repeatable?.has(uuid)||!vistos.has(uuid));
      depois.forEach(uuid=>vistos.add(uuid));
      if(depois.length!==antes.length){app.benefitChoices[g.id]=depois;mudou=true;}
    }
    for(const g of plano.groups){
      const atuais=[...(app.benefitChoices[g.id]??[])].filter(Boolean);
      if(atuais.length>=g.count)continue;
      for(const o of g.options){if(atuais.length>=g.count)break;if(atuais.includes(o.uuid)||(unicos.includes(g.granting)&&usados.has(o.uuid)))continue;atuais.push(o.uuid);if(unicos.includes(g.granting))usados.add(o.uuid);}
      if(atuais.length!==(app.benefitChoices[g.id]??[]).length){app.benefitChoices[g.id]=atuais;mudou=true;}
    }
    // Como um jogador diante do aviso "Façanhas de combate: escolha X, correspondente ao estilo": troca para X.
    const pedido=validateBenefitChoices(plano,app.benefitChoices).map(erro=>erro.match(/Façanhas de combate: escolha “(.+?)”/)?.[1]).find(Boolean);
    const facanha=pedido&&plano.groups.find(g=>g.query==='combat-prowess'),opcao=facanha?.options.find(o=>o.name===pedido);
    if(opcao&&!(app.benefitChoices[facanha.id]??[]).includes(opcao.uuid)){app.benefitChoices[facanha.id]=[opcao.uuid];mudou=true;}
    if(!mudou)return plano;
  }
  anota('progressão não estabiliza ao preencher as escolhas');
  return app.benefitPlan;
}

/**
 * Percorre o Passo a passo de uma combinação até a revisão.
 * combo: {legacy,heritage,class,background,curse?,level,forcar?:[{grupo:fn,uuid}],rotulo}
 */
/** depois(app,anota): passo extra dentro da mesma captura de erros (a conferência da ficha usa). */
export async function percorre(combo,indice=0,{depois=null,telas=true}={}){
  const problemas=[];atual=problemas;
  const app=novoApp();
  try{
    await clica(app,'manual');
    await app.handleChange({target:{name:'name',value:'Varredura',dataset:{}}});
    await app.handleChange({target:{name:'level',value:String(combo.level??1),dataset:{}}});
    await clica(app,'select',{type:'legacy',uuid:combo.legacy});
    if(!app.heritageOptions.some(h=>h.uuid===combo.heritage))anota('herança não aparece na lista do legado',`${nome(combo.legacy)} → ${nome(combo.heritage)}`);
    await clica(app,'select',{type:'heritage',uuid:combo.heritage});
    if(combo.curse)await clica(app,'select',{type:'curse',uuid:combo.curse});else await clica(app,'noCurse');
    await clica(app,'select',{type:'background',uuid:combo.background});
    await clica(app,'select',{type:'class',uuid:combo.class});
    // O restante é sorteado como no botão "Sortear restante" e depois conferido pela própria tela.
    const d=app.draft;
    const pedido=interpretRequest(cat,{text:'',level:d.level,fixed:{...d.selections},noCurse:d.noCurse,animal:''});
    // combo.linha: proposta já sorteada (mesmas escolhas em todos os níveis de uma cadeia).
    const linha=combo.linha?structuredClone(combo.linha):await generateCharacter(cat,pedido,{random:semente(indice+7)});
    if(combo.linha)linha.draft.level=d.level;else for(const issue of linha.issues)anota(`sorteio: ${issue}`);
    linha.draft={...linha.draft,name:'Varredura'};
    await app.loadProposal(linha,null);app._editingRow=null;
    const plano=await completaProgressao(app,combo.forcar??[]);
    for(const g of plano.groups)if(!g.options.length)anota(`escolha sem opções: ${g.title} (${g.granting}${g.query?` ${g.query}`:''}, nível ${g.atLevel})`);
    for(const m of plano.missing??[])anota(`benefício aponta para item ausente: ${m.owner}`,m.uuid);
    // Trilha forçada depois do sorteio pode trazer o +1 do Herói Avançado: escolhe como um jogador faria.
    // Fora da INT, porque +1 em INT pede mais um "Bônus de INT" que o sorteio não preencheu.
    if(!app.draft.heroBoost&&app.errors().some(erro=>/Herói Avançado/.test(erro))){
      const a=app.draft.attributes;await app.handleChange({target:{name:'heroBoost',value:Object.keys(a).filter(k=>k!=='int').sort((x,y)=>a[y]-a[x]).find(k=>a[k]<5),dataset:{}}});
    }
    await app.prepareTrainingPlan();
    await app.prepareEquipmentPlan();
    app.attributesFinalized=true;app.equipmentFinalized=true;
    // telas:false pula o desenho das 13 etapas (a conferência de ficha já tem a varredura para isso).
    for(let passo=0;telas&&passo<13;passo++){
      app.step=passo;app.visited.add(passo);
      try{
        const html=await app._renderHTML();
        const texto=html.replace(/<[^>]+>/g,' ');
        if(/\bundefined\b|\bNaN\b|\[object Object\]/.test(texto))anota(`texto quebrado na etapa ${passo}`,(texto.match(/.{0,50}(\bundefined\b|\bNaN\b|\[object Object\]).{0,50}/)??[''])[0]);
        if(passo===12&&!/data-op="createCharacter"/.test(html))anota('revisão sem botão de criar ficha');
      }catch(erro){anota(`erro ao abrir a etapa ${passo}: ${limpa(erro)}`);}
    }
    for(const erro of app.errors())anota(`revisão: ${erro}`);
    if(depois)await depois(app,anota);
  }catch(erro){anota(`exceção: ${limpa(erro)}`,erro?.stack?.split('\n')[1]?.trim());}
  finally{atual=null;}
  return problemas;
}

/** Listas de combinações. Cada uma devolve objetos para percorre(). */
export async function listas(){
  await catalogo();
  const classes=cat.list('class'),antecedentes=cat.list('background'),maldicoes=[null,...cat.list('curse').map(c=>c.uuid)];
  const pares=[];for(const l of cat.list('legacy'))for(const h of await cat.linkedItems(l.uuid,{type:'heritage',level:0}))pares.push({legacy:l.uuid,heritage:h.uuid});
  const base=[];let i=0;
  for(const p of pares)for(const c of classes)for(const b of antecedentes){base.push({...p,class:c.uuid,background:b.uuid,curse:maldicoes[i%maldicoes.length],level:1,rotulo:`${nome(p.legacy)} / ${nome(p.heritage)} / ${c.name} / ${b.name} / ${maldicoes[i%maldicoes.length]?nome(maldicoes[i%maldicoes.length]):'sem maldição'} / nível 1`});i++;}
  const niveis=[];i=0;
  for(const c of classes)for(let n=1;n<=12;n++){const p=pares[(i*7)%pares.length],b=antecedentes[(i*5)%antecedentes.length];niveis.push({...p,class:c.uuid,background:b.uuid,level:n,rotulo:`${nome(p.legacy)} / ${nome(p.heritage)} / ${c.name} / ${b.name} / nível ${n}`});i++;}
  return {pares,base,niveis,classes,antecedentes};
}
/** Trilhas: descobre em que nível cada classe escolhe a trilha e força cada uma, desse nível até o 12. */
export async function listaTrilhas(){
  const {pares,classes,antecedentes}=await listas();const saida=[];let i=0;
  for(const c of classes){
    const app=novoApp();const p=pares[0];
    Object.assign(app.draft,{level:12,selections:{legacy:p.legacy,heritage:p.heritage,class:c.uuid,background:antecedentes[0].uuid},noCurse:true});
    const plano=await app.prepareBenefitPlan();
    const g=plano.groups.find(row=>row.granting==='path');
    if(!g){saida.push({erro:`${c.name}: nenhum bloco de trilha no nível 12`});continue;}
    for(const o of g.options)for(let n=g.atLevel;n<=12;n++){
      const par=pares[(i*11)%pares.length],b=antecedentes[(i*3)%antecedentes.length];i++;
      saida.push({...par,class:c.uuid,background:b.uuid,level:n,forcar:[{grupo:row=>row.granting==='path',uuid:o.uuid}],rotulo:`${c.name} / trilha ${o.name} / nível ${n} / ${nome(par.legacy)} / ${nome(par.heritage)} / ${b.name}`});
    }
  }
  return saida;
}
/** Escolhas feitas dentro da herança (heranças maiores/menores, famílias): cada opção uma vez. */
export async function listaEscolhasDeHeranca(){
  const {pares,classes,antecedentes}=await listas();const saida=[];let i=0;
  for(const p of pares){
    const app=novoApp();
    Object.assign(app.draft,{level:1,selections:{...p,class:classes[0].uuid,background:antecedentes[0].uuid},noCurse:true});
    const plano=await app.prepareBenefitPlan();
    const daHeranca=new Set([p.heritage]);
    for(let k=0;k<plano.included.length;k++)for(const row of plano.included)if(daHeranca.has(row.parentUuid))daHeranca.add(row.entry.uuid);
    for(const g of plano.groups.filter(row=>daHeranca.has(row.owner.uuid)||row.owner.uuid===p.legacy))for(const o of g.options){
      const c=classes[i%classes.length],b=antecedentes[(i*7)%antecedentes.length];i++;
      const id=g.id;
      saida.push({...p,class:c.uuid,background:b.uuid,level:1,forcar:[{grupo:row=>row.id===id,uuid:o.uuid}],rotulo:`${nome(p.legacy)} / ${nome(p.heritage)} / escolha “${g.title}”: ${o.name} / ${c.name} / ${b.name}`});
    }
  }
  return saida;
}

/** Roda uma lista em segundo plano. Acompanhe por __varredura; pare com __varredura.parar=true. */
export async function roda(lista,{inicio=0,nome:etiqueta='lista'}={}){
  if(ESTADO.rodando)throw Error('Já há uma varredura rodando.');
  const bloqueio=Hooks.on('preCreateActor',()=>{anota('tentou criar Ator (bloqueado)');return false;});
  const criar=CreatorApp.prototype.createCharacter;
  CreatorApp.prototype.createCharacter=async()=>{throw Error('Varredura: criação de ficha bloqueada.');};
  Object.assign(ESTADO,{rodando:true,parar:false,feitas:inicio,total:lista.length,etiqueta,inicio:Date.now(),fim:0});
  try{
    for(let k=inicio;k<lista.length&&!ESTADO.parar;k++){
      const combo=lista[k];
      const problemas=combo.erro?[{causa:combo.erro,detalhe:''}]:await percorre(combo,k);
      ESTADO.combos++;
      for(const {causa,detalhe} of problemas){
        const c=ESTADO.causas.get(causa)??{n:0,exemplos:[]};c.n++;
        if(c.exemplos.length<5)c.exemplos.push(`${combo.rotulo??''}${detalhe?` — ${detalhe}`:''}`);
        ESTADO.causas.set(causa,c);
      }
      if(problemas.length)ESTADO.linhas.push({lista:etiqueta,rotulo:combo.rotulo,problemas});
      ESTADO.feitas=k+1;
      // Pausa curta sem setTimeout: aba escondida atrasa timers em até 1 minuto.
      if(k%25===0)await new Promise(r=>{const canal=new MessageChannel();canal.port1.onmessage=()=>r();canal.port2.postMessage(0);});
    }
  }finally{
    Hooks.off('preCreateActor',bloqueio);CreatorApp.prototype.createCharacter=criar;
    ESTADO.rodando=false;ESTADO.fim=Date.now();
  }
  return resumo();
}
export function resumo(){
  return {feitas:ESTADO.feitas,total:ESTADO.total,combos:ESTADO.combos,rodando:ESTADO.rodando,etiqueta:ESTADO.etiqueta,segundos:Math.round(((ESTADO.fim||Date.now())-ESTADO.inicio)/1000),
    causas:[...ESTADO.causas].sort((a,b)=>b[1].n-a[1].n).map(([causa,c])=>({causa,n:c.n,exemplos:c.exemplos}))};
}
export function zera(){Object.assign(ESTADO,{feitas:0,total:0,combos:0,causas:new Map(),linhas:[],parar:false});}
