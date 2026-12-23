// Conferência da ficha criada pelo Passo a passo, com os compêndios reais.
// Roda DENTRO do Foundry, só num mundo de teste: cria a ficha numa pasta própria,
// confere contra os documentos dos compêndios e as regras do livro que o módulo
// já usa, apaga a ficha e guarda só o resultado. Como rodar: docs/MAPA-DO-MODULO.md.
import {CreatorApp} from '../src/app.mjs';
import {resolvedPlanItems,hasHeroBoost,bodyTexts} from '../src/benefits.mjs';
import {actorTrainingUpdate} from '../src/training.mjs';
import {walletTotal,normalize,bodyFromProse} from '../src/rules.mjs';
import * as V from './varredura-foundry.mjs';

export const PASTA='Varredura do criador';
const PENDENTES=[];
async function apagaPendentes(){const ids=PENDENTES.splice(0).filter(id=>/^Varredura \d+$/.test(game.actors.get(id)?.name??''));if(ids.length){await respira(300);await Actor.deleteDocuments(ids);}}
const ESTADO=globalThis.__conferencia??={rodando:false,feitas:0,total:0,causas:new Map(),linhas:[],parar:false,inicio:0,fim:0,cadeias:new Map()};
const fonte=item=>item._stats?.compendiumSource??item.flags?.core?.sourceId??null;
const conta=lista=>lista.reduce((m,x)=>m.set(x,(m.get(x)??0)+1),new Map());
const texto=html=>String(html??'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ');

export async function pasta(){
  return game.folders.find(f=>f.type==='Actor'&&f.name===PASTA)??Folder.create({name:PASTA,type:'Actor'});
}

/** Tamanho escrito em prosa no legado → chave do sistema. */
const TAMANHOS={tiny:/\bminuscul[oa]s?\b/,sm:/\bpequen[oa]s?\b/,med:/\bmedi[oa]s?\b/,lg:/\bgrandes?\b/,huge:/\benormes?\b/,gig:/\bcolossa(l|is)\b/};
/** Frase "Tamanho…" da descrição do legado. Mais de um tamanho citado = escolha do jogador (não confirmado). */
function tamanhoDaProsa(html){
  const frase=normalize((texto(html).match(/Tamanho[^.]*\./i)??[''])[0]);
  const achados=Object.entries(TAMANHOS).filter(([,re])=>re.test(frase)).map(([chave])=>chave);
  return achados.length===1?achados[0]:achados.length>1?'escolha':null;
}
function deslocamentoDaProsa(html){const m=(texto(html).match(/Deslocamento[^.]*?(\d+(?:[.,]\d+)?)\s*m\b/i));return m?Number(m[1].replace(',','.')):null;}

/** Quanto os efeitos aplicados somam/multiplicam num campo; fórmula (ex.: @proficiency * 2) é avaliada com os dados da ficha. */
function somaEfeitos(actor,chave){
  let soma=0,fator=1,achou=false;const dados=actor.getRollData();
  for(const efeito of actor.appliedEffects??[])for(const c of efeito.changes??[]){
    if(c.key!==chave)continue;achou=true;
    let n=Number(c.value);
    if(!Number.isFinite(n)){try{n=Roll.safeEval(Roll.replaceFormulaData(String(c.value),dados));}catch{n=NaN;}}
    if(!Number.isFinite(n))continue;
    const modo=c.type??c.mode;if(modo==='multiply'||modo===1)fator*=n;else soma+=n;
  }
  return {soma,fator,achou};
}

/**
 * Confere uma ficha recém-criada. Cada divergência vira anota(causa, detalhe) com o
 * esperado, a fonte da regra e o valor que saiu.
 */
export async function confere(app,actor,anota){
  const cat=app.catalog,L=app.draft.level;
  // 1. Itens: o plano resolvido + truques do bônus de INT + inventário.
  const plano=resolvedPlanItems(app.benefitPlan,app.benefitChoices);
  const esperados=plano.map(i=>i.entry.uuid);
  for(const s of app.trainingResolved?.spells??[])esperados.push(s);
  const inventario=new Map((app.equipmentResolved?.items??[]).map(i=>[i.entry.uuid,i]));
  const naFicha=conta(actor.items.map(fonte).filter(Boolean));
  const quer=conta(esperados);
  // Trilha Avançada: a mesma trilha escolhida de novo vira um item só, com path-01 e path-02 (é assim que o Skyfall guarda).
  const vezesTrilha=new Map();
  for(const [uuid,n] of quer)if(cat.entry(uuid)?.type==='path'){vezesTrilha.set(uuid,n);quer.set(uuid,1);}
  for(const [uuid,n] of quer){
    const tem=naFicha.get(uuid)??0;
    if(tem<n)anota(`item faltando na ficha: ${cat.entry(uuid)?.type??'?'}`,`${V.nome(uuid)} — esperado ${n}, saiu ${tem} (fonte: system.benefits do plano)`);
    if(tem>n&&!inventario.has(uuid))anota(`item repetido na ficha: ${cat.entry(uuid)?.type??'?'}`,`${V.nome(uuid)} — esperado ${n}, saiu ${tem}`);
  }
  for(const [uuid,item] of inventario){
    const doc=await cat.document(uuid),base=Math.max(1,Number(doc.system?.quantity)||1);
    const total=actor.items.filter(i=>fonte(i)===uuid).reduce((s,i)=>s+(Number(i.system?.quantity)||0),0);
    if(total<base*item.quantity)anota('equipamento faltando ou com quantidade menor',`${item.entry.name}: esperado ${base*item.quantity}, saiu ${total}`);
  }
  for(const [uuid,n] of naFicha)if(!quer.has(uuid)&&!inventario.has(uuid))anota(`item a mais na ficha: ${cat.entry(uuid)?.type??'?'}`,`${V.nome(uuid)} x${n}`);
  // Sem origem: os ataques básicos e o Ataque Desarmado que o próprio Skyfall põe em toda ficha.
  for(const item of actor.items)if(!fonte(item)&&item.type!=='ability'&&item.name!=='Ataque Desarmado')anota('item sem origem de compêndio',`${item.type} ${item.name}`);
  // 2. Efeitos: os do compêndio, sem faltar, sem repetir e ativos.
  const aplicados=new Set((actor.appliedEffects??[]).map(e=>e.uuid));
  for(const item of actor.items){
    // Cache do catálogo: fromUuid ida-e-volta ao servidor por item deixava a conferência 10× mais lenta.
    const doc=fonte(item)?await cat.document(fonte(item)).catch(()=>fromUuid(fonte(item))):null;if(!doc)continue;
    const nomesFonte=conta(Array.from(doc.effects??[]).map(e=>e.name)),nomesItem=conta(Array.from(item.effects??[]).map(e=>e.name));
    for(const [n,q] of nomesFonte)if((nomesItem.get(n)??0)<q)anota('efeito faltando no item',`${item.name}: “${n}”`);
    for(const [n,q] of nomesItem)if(q>(nomesFonte.get(n)??0))anota('efeito repetido ou a mais no item',`${item.name}: “${n}” x${q}`);
    for(const ef of item.effects??[]){
      const original=Array.from(doc.effects??[]).find(e=>e.name===ef.name);
      // Efeito de uso (tipo modification, ou com duração) só entra quando a habilidade é usada.
      if(!original||original.disabled||ef.disabled||!ef.transfer||ef.type==='modification'||ef.isTemporary)continue;
      if(!aplicados.has(ef.uuid)&&!ef.isSuppressed)anota('efeito do item não está ativo na ficha',`${item.name}: “${ef.name}”`);
    }
  }
  const porOrigem=conta((actor.appliedEffects??[]).map(e=>`${e.parent?.name??'?'}|${e.name}`));
  for(const [k,q] of porOrigem)if(q>1)anota('efeito aplicado duas vezes',`${k.replace('|',': ')} x${q}`);
  // 3. Atributos, nível, classe e trilha.
  const finais=app.finalAttributes();
  for(const [k,v] of Object.entries(finais))if(actor._source.system.abilities?.[k]?.value!==v)anota('atributo diferente do escolhido',`${k}: esperado ${v}, saiu ${actor._source.system.abilities?.[k]?.value}`);
  if(actor.system.level?.value!==L)anota('nível diferente do escolhido',`esperado ${L}, saiu ${actor.system.level?.value}`);
  const prof=L>=9?4:L>=5?3:2;
  if(actor.system.proficiency!==prof)anota('bônus de proficiência errado',`nível ${L}: esperado ${prof} (livro: 2/3/4 nos níveis 1/5/9), saiu ${actor.system.proficiency}`);
  const classe=actor.items.find(i=>i.type==='class');
  const origens=Array.from(classe?.system?.origin??[]).filter(o=>/^class-\d\d$/.test(o)).length;
  if(origens!==L)anota('marcos de classe incompletos',`esperado class-01..class-${String(L).padStart(2,'0')}, saiu ${origens}`);
  const trilhas=actor.items.filter(i=>i.type==='path');
  if(trilhas.length!==vezesTrilha.size)anota('trilha faltando ou a mais',`esperado ${vezesTrilha.size}, saiu ${trilhas.length}`);
  const espacos=trilhas.reduce((n,t)=>n+Array.from(t.system?.origin??[]).filter(o=>/^path-\d\d$/.test(o)).length,0);
  const querEspacos=[...vezesTrilha.values()].reduce((a,b)=>a+b,0);
  if(espacos!==querEspacos)anota('espaços de trilha (path-01/02) diferentes das escolhas',`esperado ${querEspacos}, saiu ${espacos}: ${trilhas.map(t=>`${t.name} ${Array.from(t.system.origin)}`).join('; ')}`);
  // 4. PV e PE (livro: dado máximo no 1º nível, valor fixo do dado nos demais, CON por nível; 3 PE por nível).
  const dado=Number(String(classe?.system?.hitDie?.die??'').match(/d(\d+)/i)?.[1]);
  if(dado){
    const hp=actor.system.modifiers.hp,fonteHp=actor._source.system.modifiers?.hp??{};
    const rd=actor.getRollData();
    const abl=(hp.abilities?.length?hp.abilities:['con']).reduce((s,a)=>s+(Number(rd[a])||0),0);
    const porNivel=(hp.levelExtra??[]).reduce((s,b)=>s+Number(rd[b]||b||0),0);
    const extraEfeitos=(hp.totalExtra??[]).reduce((s,b)=>s+Number(rd[b]||b||0),0)-(fonteHp.totalExtra??[]).reduce((s,b)=>s+Number(b||0),0);
    const fixos=app.draft.hpMethod==='rolled'?app.draft.hpRolls.reduce((s,v)=>s+v,0):(Math.floor(dado/2)+1)*(L-1);
    const esperado=dado+fixos+L*(abl+porNivel)+extraEfeitos;
    if(actor.system.resources.hp.max!==esperado)anota('PV máximo diferente do livro',`d${dado}, nível ${L}, CON ${abl}: esperado ${esperado} (livro p. 64: máximo no 1º nível, ${Math.floor(dado/2)+1} fixo depois), saiu ${actor.system.resources.hp.max}`);
    const ep=actor.system.modifiers.ep,epPorNivel=(ep.levelExtra??[]).reduce((s,b)=>s+Number(rd[b]||b||0),0),epTotal=(ep.totalExtra??[]).reduce((s,b)=>s+Number(rd[b]||b||0),0);
    const epEsperado=3*L+L*epPorNivel+epTotal;
    if(actor.system.resources.ep.max!==epEsperado)anota('PE máximo diferente',`esperado ${epEsperado} (3 por nível + efeitos), saiu ${actor.system.resources.ep.max}`);
    if(actor.system.resources.hp.value!==actor.system.resources.hp.max)anota('PV atual não preenchido',`${actor.system.resources.hp.value}/${actor.system.resources.hp.max}`);
    if(actor.system.resources.ep.value!==actor.system.resources.ep.max)anota('PE atual não preenchido',`${actor.system.resources.ep.value}/${actor.system.resources.ep.max}`);
  }else anota('classe sem dado de vida na ficha');
  // 5. Treinamento: o que o módulo grava tem que estar na ficha como gravou.
  if(app.trainingResolved){
    const upd=foundry.utils.flattenObject(actorTrainingUpdate(app.trainingResolved,{force:false}));
    for(const [chave,valor] of Object.entries(upd)){
      if(!chave.startsWith('system.'))continue;
      const atual=foundry.utils.getProperty(actor._source,chave);
      const igual=Array.isArray(valor)?JSON.stringify([...valor].sort())===JSON.stringify([...(atual??[])].sort()):atual===valor;
      if(!igual)anota('treinamento gravado diferente',`${chave}: esperado ${JSON.stringify(valor)}, saiu ${JSON.stringify(atual)}`);
    }
  }
  // 6. Moedas.
  const dinheiro=app.purchaseResolved?.cashRemaining??app.money()?.cash;
  if(Number.isFinite(dinheiro)&&walletTotal(actor.system.currency)!==dinheiro)anota('moedas diferentes',`esperado ${dinheiro}, saiu ${walletTotal(actor.system.currency)}`);
  // 7. Tamanho e deslocamento: prosa do legado → herança → traços (livro p. 60-81; o Skyfall não tem campo nem efeito).
  const corpo=bodyFromProse(bodyTexts(app.benefitPlan));
  const legado=await cat.document(app.draft.selections.legacy);
  if(!corpo.size&&tamanhoDaProsa(`${legado.system?.description?.value??''}`)==='escolha')anota('não confirmado: legado oferece mais de um tamanho e a herança não decide',legado.name);
  if(corpo.size&&actor.system.size!==corpo.size)anota('tamanho na ficha diferente da prosa do legado/herança',`${legado.name}: esperado ${corpo.size}, ficha ${actor.system.size}`);
  // Base gravada = prosa (ou os 9 m do sistema); final = base com os efeitos aplicados.
  const base=Number.isFinite(corpo.walk)?corpo.walk:9;
  if(actor._source.system.movement?.walk!==base)anota('deslocamento base gravado diferente da prosa do legado/herança',`${legado.name}: esperado ${base} m, gravado ${actor._source.system.movement?.walk} m`);
  const ef=somaEfeitos(actor,'system.movement.walk'),esperado=Math.round((base*ef.fator+ef.soma)*10)/10;
  if(Math.round(actor.system.movement.walk*10)/10!==esperado)anota('deslocamento final diferente de base + efeitos',`${legado.name}: ${base} m${ef.achou?` ×${ef.fator} + ${ef.soma}`:''} = ${esperado}, ficha ${actor.system.movement.walk} m`);
  // Deslocamentos especiais citados na prosa dos itens da ficha sem campo preenchido: não confirmado.
  const tipos={swim:/nata[cç][aã]o|nadar/i,flight:/\bvoo\b|voar/i,burrow:/escava[cç][aã]o|escavar/i,climb:/escalada|escalar/i};
  for(const item of actor.items.filter(i=>['legacy','heritage','feature','feat'].includes(i.type))){
    const t=texto(item.system?.description?.value);
    for(const [tipo,re] of Object.entries(tipos))if(re.test(t)&&/deslocamento/i.test(t)&&!(actor.system.movement?.[tipo]>0))
      anota(`regra só em prosa, sem efeito no compêndio: deslocamento de ${tipo}`,`${item.name} (o Escalador do mesmo compêndio faz isso por efeito @movement.walk)`);
  }
  // 8. Herói Avançado aplicado.
  if(hasHeroBoost(app.benefitPlan)&&!app.draft.heroBoost)anota('Herói Avançado sem atributo escolhido');
  return actor;
}

/** Espera sem setTimeout (aba escondida atrasa timers): deixa o _onCreate do sistema terminar. */
const respira=ms=>new Promise(resolve=>{const fim=performance.now()+ms,canal=new MessageChannel();canal.port1.onmessage=()=>performance.now()>=fim?resolve():canal.port2.postMessage(0);canal.port2.postMessage(0);});
/** Cria a ficha pelo próprio createCharacter do módulo, na pasta da varredura. */
async function criaEConfere(app,anota,{manter=false}={}){
  const p=await pasta();
  // Só a ficha que o criador está fazendo (flag creator): nenhum outro Ator criado ao mesmo tempo vai para a pasta.
  const gancho=Hooks.on('preCreateActor',doc=>{if(doc.flags?.['quedaco-personagens-skyfall-rpg']?.creator&&/^Varredura \d+$/.test(doc.name))doc.updateSource({folder:p.id});});
  // createCharacter pausa 250 ms entre etapas; em aba escondida o setTimeout vira 1 min.
  const original=globalThis.setTimeout;
  globalThis.setTimeout=(fn,ms,...a)=>ms===250?(queueMicrotask(()=>fn(...a)),0):original(fn,ms,...a);
  let actor=null;
  try{
    app.draft.name=`Varredura ${app.draft.level}`;
    await app.createCharacter(false);actor=app.actor;
    if(/pendências/.test(app.message))anota('criação terminou com pendências',app.message);
    await confere(app,actor,anota);
    return actor;
  }finally{
    globalThis.setTimeout=original;Hooks.off('preCreateActor',gancho);
    // Apagar uma ficha de ~30 itens leva segundos no servidor: junta e apaga em lote (roda()).
    if(actor&&!manter)PENDENTES.push(actor.id);
  }
}

/** Uma combinação: monta pelo Passo a passo, cria, confere, apaga. Devolve as fontes dos itens. */
export async function confereCombo(combo,indice=0,opcoes={}){
  let fontes=null;
  const problemas=await V.percorre(combo,indice,{telas:false,depois:async(app,anota)=>{
    const actor=await criaEConfere(app,anota,opcoes);
    fontes=actor.items.map(fonte).filter(Boolean);
  }});
  return {problemas,fontes};
}

/** Cadeias de nível: mesma pessoa (mesmas escolhas) criada do nível 1 ao 12. */
export async function listaCadeias(){
  await V.catalogo();const cat=V.cat;
  const {pares,classes,antecedentes}=await V.listas();
  const saida=[];let i=0;
  for(const c of classes){
    const app=new CreatorApp();app.catalog=cat;
    Object.assign(app.draft,{level:12,selections:{legacy:pares[0].legacy,heritage:pares[0].heritage,class:c.uuid,background:antecedentes[0].uuid},noCurse:true});
    const plano=await app.prepareBenefitPlan();const g=plano.groups.find(r=>r.granting==='path');
    for(const o of g?.options??[]){
      const par=pares[(i*11)%pares.length],b=antecedentes[(i*5)%antecedentes.length],k=i++;
      saida.push({cadeia:`${c.name} / ${o.name}`,legacy:par.legacy,heritage:par.heritage,class:c.uuid,background:b.uuid,trilha:o.uuid,semente:k});
    }
  }
  return saida;
}

/** Roda cadeias nível 1→12 e/ou combos soltos; acompanhe com resumo().
 *  Retomável: o andamento fica no localStorage; se o Foundry reiniciar, chame de novo com {retoma:true}. */
const CHAVE='quedaco-conferencia-andamento';
function salva(){try{localStorage.setItem(`${CHAVE}:${ESTADO.etiqueta}`,JSON.stringify({etiqueta:ESTADO.etiqueta,feitas:ESTADO.feitas,total:ESTADO.total,inicio:ESTADO.inicio,causas:[...ESTADO.causas],linhas:ESTADO.linhas}));}catch{}}
export async function roda({cadeias=[],soltos=[]}={},{etiqueta='conferência',retoma=false}={}){
  if(ESTADO.rodando)throw Error('Já há uma conferência rodando.');
  const cat=await V.catalogo();
  let pular=0;
  if(retoma){try{const s=JSON.parse(localStorage.getItem(`${CHAVE}:${etiqueta}`)??localStorage.getItem(CHAVE)??'null');if(s?.etiqueta===etiqueta){pular=s.feitas;Object.assign(ESTADO,{causas:new Map(s.causas),linhas:s.linhas,inicio:s.inicio});}}catch{}}
  else Object.assign(ESTADO,{causas:new Map(),linhas:[],inicio:Date.now()});
  Object.assign(ESTADO,{rodando:true,parar:false,feitas:pular,total:cadeias.length*12+soltos.length,etiqueta,fim:0});
  const registra=(rotulo,problemas)=>{
    for(const {causa,detalhe} of problemas){const c=ESTADO.causas.get(causa)??{n:0,exemplos:[]};c.n++;if(c.exemplos.length<6)c.exemplos.push(`${rotulo}${detalhe?` — ${detalhe}`:''}`);ESTADO.causas.set(causa,c);}
    if(problemas.length)ESTADO.linhas.push({rotulo,problemas});ESTADO.feitas++;salva();
  };
  const talvezApague=async()=>{if(PENDENTES.length>=25)await apagaPendentes();};
  let unidade=0;
  try{
    for(const cad of cadeias){
      if(ESTADO.parar)break;
      if(unidade+12<=pular){unidade+=12;continue;}
      // A proposta é sorteada no nível 12 com a trilha escolhida; os níveis menores usam o que cabe nela.
      const base={legacy:cad.legacy,heritage:cad.heritage,class:cad.class,background:cad.background,level:12,forcar:[{grupo:r=>r.granting==='path',uuid:cad.trilha}]};
      let anterior=null,linha=null;
      const preparo=await V.percorre(base,cad.semente,{depois:async app=>{linha=app.snapshot();}});
      if(!linha){for(let L=1;L<=12;L++,unidade++)if(unidade>=pular)registra(`${cad.cadeia} / nível ${L}`,preparo.length?preparo:[{causa:'cadeia não montou no nível 12',detalhe:''}]);continue;}
      for(let L=1;L<=12;L++,unidade++){
        if(ESTADO.parar)break;
        if(unidade<pular)continue;
        const combo={...base,linha,level:L,rotulo:`${cad.cadeia} / nível ${L} / ${V.nome(cad.legacy)} / ${V.nome(cad.heritage)} / ${V.nome(cad.background)}`,semente:cad.semente};
        const {problemas,fontes}=await confereCombo(combo,cad.semente);
        if(anterior&&fontes){
          const agora=conta(fontes);
          for(const [u,q] of conta(anterior))if((agora.get(u)??0)<q&&cat.entry(u)?.type!=='path')problemas.push({causa:'item do nível anterior sumiu ao subir de nível',detalhe:`${V.nome(u)} (nível ${L-1} → ${L})`});
        }
        anterior=fontes;registra(combo.rotulo,problemas);await talvezApague();
      }
    }
    for(const [k,combo] of soltos.entries()){if(ESTADO.parar)break;if(unidade++<pular)continue;const {problemas}=await confereCombo(combo,k);registra(combo.rotulo,problemas);await talvezApague();}
  }finally{await apagaPendentes();ESTADO.rodando=false;ESTADO.fim=Date.now();salva();}
  return resumo();
}
export function resumo(){
  return {feitas:ESTADO.feitas,total:ESTADO.total,rodando:ESTADO.rodando,etiqueta:ESTADO.etiqueta,segundos:Math.round(((ESTADO.fim||Date.now())-ESTADO.inicio)/1000),
    causas:[...ESTADO.causas].sort((a,b)=>b[1].n-a[1].n).map(([causa,c])=>({causa,n:c.n,exemplos:c.exemplos}))};
}
export function zera(){Object.assign(ESTADO,{feitas:0,total:0,causas:new Map(),linhas:[],parar:false});}
/** Apaga as fichas que sobraram e a pasta da varredura. */
export async function limpa(){
  const p=game.folders.find(f=>f.type==='Actor'&&f.name===PASTA);
  // Só a pasta da varredura e, fora dela, só fichas com o nome exato que a varredura usa E a flag do criador.
  // (Sem a pasta, comparar folder?.id com undefined pegava todo Ator sem pasta — erro de 23/12/2026.)
  // Só fichas da varredura: nome exato e flag do criador (na pasta ou fora dela). Nada mais é apagado.
  const ids=game.actors.filter(a=>/^Varredura \d+$/.test(a.name)&&a.flags?.['quedaco-personagens-skyfall-rpg']?.creator).map(a=>a.id);
  if(ids.length)await Actor.deleteDocuments(ids);
  if(p)await p.delete();
  return {apagadas:ids.length,pasta:Boolean(p)};
}
