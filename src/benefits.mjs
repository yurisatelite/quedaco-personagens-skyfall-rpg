import {normalize} from './rules.mjs';

const array=value=>value==null?[]:Array.from(value instanceof Set&&value.toObject?value.toObject():value);
const rootTypes=['legacy','curse','background','class'];
// As três classes do Livro Básico escolhem a primeira trilha no 2º nível e,
// no 7º, avançam a mesma trilha ou escolhem uma segunda.
const pathChoiceLevels=[2,7];
const occultistCantripChoices=[[1,3,'Conexão Superficial · truques mágicos'],[5,1,'Conexão Rasa · truque mágico'],[9,1,'Conexão Profunda · truque mágico']];

async function entriesFromUuids(catalog,uuids){
  const entries=[];
  for(const uuid of uuids){const item=catalog.entry?.(uuid)??catalog.items.find(entry=>entry.uuid===uuid);if(item)entries.push(item);}
  return [...new Map(entries.map(entry=>[entry.uuid,entry])).values()];
}
// Na trilha, 1 marca as características iniciais e 2 as avançadas; não é nível de personagem.
function allowedBenefit(document,benefit,targetLevel,advanced){
  const level=Number(benefit.level??0);
  if(document.type==='class')return level>=1&&level<=targetLevel;
  if(document.type==='path')return advanced?level===2:level<=1;
  return level===0;
}

export async function buildCharacterPlan(catalog,selections={},choices={},targetLevel=1){
  const level=Math.max(1,Math.min(12,Number(targetLevel)||1));
  const rootEntries=rootTypes.map(type=>catalog.entry?.(selections[type])??catalog.items.find(item=>item.uuid===selections[type])).filter(Boolean);
  const roots=[],included=[],chosen=[],repeatable=new Set(),includedByUuid=new Map(),groups=new Map(),missing=[],queue=[],queued=new Set();
  const enqueue=(entry,document,atLevel=1,selected=false,advanced=false,copy='')=>{const key=`${document.uuid}|${atLevel}|${selected}|${advanced}|${copy}`;if(queued.has(key))return;queued.add(key);queue.push({entry,document,atLevel,selected,advanced});};
  for(const entry of rootEntries){const document=await catalog.document(entry.uuid);roots.push({entry,document});enqueue(entry,document,entry.type==='class'?1:0);}
  const curse=roots.find(root=>root.entry.type==='curse')?.document;
  // Herança de suplemento: o Legado oficial não aponta para ela, então entra pela flag do próprio item.
  const legacyRoot=roots.find(root=>root.entry.type==='legacy'),extraHeritage=legacyRoot&&catalog.extras?.('heritage',legacyRoot.entry.name).find(item=>item.uuid===selections.heritage);
  if(extraHeritage){const child=await catalog.document(extraHeritage.uuid),node={entry:extraHeritage,document:child,originId:null,parentUuid:legacyRoot.document.uuid,atLevel:1};included.push(node);includedByUuid.set(extraHeritage.uuid,node);enqueue(extraHeritage,child,1);}
  const processQueue=async()=>{
    while(queue.length){
      const {document,atLevel,advanced}=queue.shift();
      // O mesmo item pode apontar várias vezes para o mesmo filho (Gnomo: "2 Heranças Maiores" → 2× "Herança Maior").
      // Cada vínculo repetido entra de novo na fila e soma mais uma escolha nos blocos do filho.
      const linkCount=new Map();
      for(const benefit of array(document.system?.benefits).filter(item=>allowedBenefit(document,item,level,advanced))){
        const benefitLevel=(document.type==='path'?0:Number(benefit.level??0))||atLevel||1;
        if(benefit.uuid){
          const linked=catalog.entry?.(benefit.uuid)??catalog.items.find(item=>item.uuid===benefit.uuid);
          if(benefit.type==='heritage'&&linked?.uuid!==(catalog.entry?.(selections.heritage)?.uuid??selections.heritage))continue;
          if(!linked){if(!missing.some(row=>row.uuid===benefit.uuid))missing.push({owner:document.name,uuid:benefit.uuid});continue;}
          const child=await catalog.document(linked.uuid);
          if(!includedByUuid.has(linked.uuid)){
            const node={entry:linked,document:child,originId:benefit._id,parentUuid:document.uuid,atLevel:benefitLevel};
            included.push(node);includedByUuid.set(linked.uuid,node);
          }
          const copy=linkCount.get(linked.uuid)??0;linkCount.set(linked.uuid,copy+1);
          enqueue(linked,child,benefitLevel,false,false,copy?`${document.uuid}#${copy}`:'');continue;
        }
        if(benefit.type!=='grant')continue;
        const key=`${document.uuid}|${benefit.granting}|${benefit.query??''}|${benefitLevel}`;
        const group=groups.get(key)??{id:key,title:benefit.title??document.name,owner:document,granting:benefit.granting,query:benefit.query??'',originIds:[],options:[],count:0,atLevel:benefitLevel,populated:false};
        group.originIds.push(benefit._id);group.count+=Math.max(1,Number(benefit.quantity)||1);groups.set(key,group);
      }
    }
  };
  const populate=async group=>{
    let uuids=[];
    if(group.granting==='feat'){
      // A consulta do sistema diz de quem pode vir o talento (ex.: "legacy;curse;class;path").
      const wanted=String(group.query).split(';').filter(Boolean),byOrigin=wanted.length&&wanted.every(token=>['legacy','curse','class','path'].includes(token));
      const owners=[{entry:catalog.entry?.(group.owner.uuid)??{name:group.owner.name},document:group.owner}];
      if(byOrigin){
        for(const root of roots)if(wanted.includes(root.entry.type))owners.push(root);
        // Só trilhas que a personagem já tem neste nível: a do 7º não dá talento no 5º.
        if(wanted.includes('path'))for(const other of [...groups.values()].filter(row=>row.granting==='path'&&row.atLevel<=group.atLevel))for(const uuid of array(choices[other.id]).filter(Boolean)){const entry=catalog.entry?.(uuid);if(entry?.type==='path'&&!owners.some(row=>row.entry?.uuid===entry.uuid))owners.push({entry,document:await catalog.document(entry.uuid)});}
        if(!wanted.includes(group.owner.type))owners.shift();
      }else if(group.owner.type==='legacy'&&curse)owners.push({entry:{name:curse.name},document:curse});
      for(const {entry,document} of owners){uuids.push(...array(document.system?.feats));uuids.push(...(catalog.extras?.('feat',entry.name)??[]).map(item=>item.uuid));}
    }else if(group.granting==='path')uuids.push(...catalog.list('path').map(item=>item.uuid));
    // Herança composta (Sabido): as opções são as heranças maiores ou menores do legado.
    else if(group.granting==='heritage')uuids.push(...array(group.owner.system?.heritages?.[group.query]));
    else if(group.granting==='spell'){
      const query=normalize(group.query),owner=normalize(group.owner.name);
      for(const spell of catalog.list('spell')){
        const document=await catalog.document(spell.uuid),descriptors=array(document.system?.descriptors).map(normalize);
        if((owner==='conexao superficial'||query.includes('cantrip')||query.includes('truque'))&&!descriptors.includes('cantrip'))continue;
        if(query.includes('shallow')||query.includes('rasa')){if(!descriptors.includes('shallow')&&!descriptors.includes('rasa'))continue;}
        if(query.includes('deep')||query.includes('profunda')){if(!descriptors.includes('deep')&&!descriptors.includes('profunda'))continue;}
        uuids.push(spell.uuid);
      }
    }
    group.options=await entriesFromUuids(catalog,uuids);group.populated=true;
    for(const uuid of array(choices[group.id]).filter(Boolean)){
      const entry=catalog.entry?.(uuid)??catalog.items.find(item=>item.uuid===uuid);
      // Repetir no 7º nível a trilha do 2º dá as características avançadas dela (livro, “Trilha Avançada”).
      const advanced=entry?.type==='path'&&[...groups.values()].some(other=>other.granting==='path'&&other.atLevel<group.atLevel&&array(choices[other.id]).includes(uuid));
      if(!entry)continue;
      const document=await catalog.document(entry.uuid);
      if(entry.type==='heritage')chosen.push({entry,document,parentUuid:group.owner.uuid});
      if(entry.type==='feat'&&repeatableFeat(document))repeatable.add(entry.uuid);
      enqueue(entry,document,group.atLevel,true,advanced);
    }
  };
  await processQueue();
  // Alguns compêndios antigos não registram o grant de trilha na classe. A tabela
  // de progressão ainda determina essas escolhas; criar o grupo aqui mantém a
  // seleção utilizável sem inventar uma concessão em outro nível.
  const classRoot=roots.find(root=>root.entry.type==='class');
  if(classRoot){
    for(const pathLevel of pathChoiceLevels.filter(item=>item<=level)){
      const exists=[...groups.values()].some(group=>group.granting==='path'&&group.atLevel===pathLevel);
      if(exists)continue;
      const id=`${classRoot.document.uuid}|path-choice|${pathLevel}`;
      groups.set(id,{id,title:pathLevel===2?'Escolha de trilha':'Trilha avançada (mesma do nível 2) ou segunda trilha',owner:classRoot.document,granting:'path',query:'',originIds:[],options:[],count:1,atLevel:pathLevel,populated:false});
    }
    // A tabela do Ocultista concede 3 truques no 1º nível e mais um nos
    // níveis 5 e 9. Alguns compêndios legados omitem os grants; só criamos
    // estes grupos quando o conteúdo nativo não os forneceu.
    if(normalize(classRoot.entry.name)==='ocultista'){
      for(const [spellLevel,count,title] of occultistCantripChoices.filter(([spellLevel])=>spellLevel<=level)){
        const exists=[...groups.values()].some(group=>group.granting==='spell'&&group.atLevel===spellLevel);
        if(exists)continue;
        const id=`${classRoot.document.uuid}|cantrip-choice|${spellLevel}`;
        groups.set(id,{id,title,owner:classRoot.document,granting:'spell',query:'cantrip',originIds:[],options:[],count,atLevel:spellLevel,populated:false});
      }
    }
  }
  while(true){const pending=[...groups.values()].filter(group=>!group.populated);if(!pending.length&&!queue.length)break;for(const group of pending)await populate(group);await processQueue();}
  return {level,roots,included,chosen,repeatable,missing,groups:[...groups.values()].sort((a,b)=>a.atLevel-b.atLevel||a.title.localeCompare(b.title,'pt-BR'))};
}

export const buildLevelOnePlan=(catalog,selections={})=>buildCharacterPlan(catalog,selections,{},1);

export const prowessByStyle={
  'combate com escudo':'facanha com escudo','combate com arma pesada':'facanha com arma pesada',
  'combate com arma a distancia':'facanha com arma a distancia','combate com duas armas':'facanha de duas armas',
  'combate desarmado':'facanha desarmada','combate montado':'facanha montada','combate com uma arma':'facanha com uma arma'
};

/** Herói Avançado (trilha avançada): +1 em um atributo à escolha, até +5. */
export const hasHeroBoost=plan=>Boolean(plan?.included.some(item=>normalize(item.entry.name).startsWith('heroi avancado')));

/** O livro só deixa repetir o talento cujo texto diz ("escolher este talento outras vezes", "quantas vezes
 *  quiser", "mais de uma vez", "várias vezes"). Os demais valem uma vez por personagem. */
export function repeatableFeat(document){return /escolher este talento (?:outras vezes|quantas vezes|mais de uma vez|varias vezes)/.test(normalize(String(document?.system?.description?.value??'').replace(/<[^>]+>/g,' ')));}
export function validateBenefitChoices(plan,choices={}){
  const errors=[];
  // Talento repetido entre blocos (ou já concedido sem escolha) só vale se ele se repete.
  const featPicks=[...plan.included.filter(row=>row.entry.type==='feat').map(row=>row.entry.uuid),...plan.groups.filter(group=>group.granting==='feat').flatMap(group=>array(choices[group.id]).filter(Boolean))];
  for(const uuid of new Set(featPicks.filter((uuid,index)=>featPicks.indexOf(uuid)!==index)))if(!plan.repeatable?.has(uuid)){const name=plan.groups.flatMap(group=>group.options).find(option=>option.uuid===uuid)?.name??plan.included.find(row=>row.entry.uuid===uuid)?.entry.name??'Talento';errors.push(`Talento “${name}” escolhido mais de uma vez; ele não se repete.`);}
  for(const group of plan.groups){const selected=array(choices[group.id]).filter(Boolean);if(selected.length!==group.count)errors.push(`Nível ${group.atLevel} · ${group.title}: escolha ${group.count===1?'uma opção':`${group.count} opções`}.`);if(new Set(selected).size!==selected.length)errors.push(`${group.title}: não repita a mesma opção.`);const allowed=new Set(group.options.map(option=>option.uuid));if(selected.some(uuid=>!allowed.has(uuid)))errors.push(`${group.title}: existe uma opção inválida ou indisponível.`);}
  const style=plan.groups.find(group=>group.query==='fighting-style'),prowess=plan.groups.find(group=>group.query==='combat-prowess'&&normalize(group.title)==='facanhas de combate');
  if(style&&prowess){const styleName=style.options.find(option=>option.uuid===array(choices[style.id])[0])?.name,prowessName=prowess.options.find(option=>option.uuid===array(choices[prowess.id])[0])?.name,expected=prowessByStyle[normalize(styleName)];if(expected&&normalize(prowessName)!==expected)errors.push(`Façanhas de combate: escolha “${prowess.options.find(option=>normalize(option.name)===expected)?.name??expected}”, correspondente ao estilo selecionado.`);}
  return errors;
}

export function resolvedPlanItems(plan,choices={}){
  const selected=[];
  for(const group of plan.groups)array(choices[group.id]).forEach((uuid,index)=>{if(!uuid)return;const entry=group.options.find(option=>option.uuid===uuid);if(entry)selected.push({entry,originId:group.originIds[index]??group.originIds[0],parentUuid:group.owner.uuid,atLevel:group.atLevel});});
  // A herança composta (Sabido) só organiza a escolha; ela mesma não vira item na ficha.
  const real=item=>!item.entry.flags?.quedaco?.composite;
  return [...plan.roots.map(root=>({entry:root.entry,document:root.document,originId:null,parentUuid:null,level:root.entry.type==='class'?plan.level:undefined,atLevel:root.entry.type==='class'?1:0})),...plan.included,...selected].filter(real);
}
/** Textos do corpo, do mais geral ao mais específico: legado, herança, heranças escolhidas e os traços
 *  que descem deles. Traços de classe e trilha ficam de fora. Alimenta bodyFromProse (rules.mjs).
 *  Quando o próprio item (ou um traço dele) já muda o deslocamento por efeito, o número do texto não
 *  conta: o Compacto diz "7,5 m" e tem o efeito −1,5 sobre os 9 m do legado. */
export function bodyTexts(plan){
  if(!plan)return [];
  const text=doc=>[doc?.system?.traits?.size,doc?.system?.traits?.movement,doc?.system?.description?.value].filter(Boolean).join(' ');
  const walkEffect=doc=>Array.from(doc?.effects??[]).some(effect=>Array.from(effect?.changes??[]).some(change=>change.key==='system.movement.walk'));
  const legacy=plan.roots?.find(row=>row.entry.type==='legacy'),heritage=plan.included?.find(row=>row.entry.type==='heritage');
  const owners=new Set([legacy?.entry.uuid,heritage?.entry.uuid].filter(Boolean));
  // Heranças escolhidas dentro de uma composta (Sabido) contam como herança.
  const picked=(plan.chosen??[]).filter(row=>row.entry.type==='heritage'&&owners.has(row.parentUuid));
  for(const row of picked)owners.add(row.entry.uuid);
  for(let pass=0;pass<plan.included.length;pass++)for(const row of plan.included)if(owners.has(row.parentUuid))owners.add(row.entry.uuid);
  const traits=plan.included.filter(row=>row!==heritage&&owners.has(row.entry.uuid));
  const heritageUuids=new Set([heritage,...picked].filter(Boolean).map(row=>row.entry.uuid));
  // Traços que descem de um item, sem atravessar para outra herança (o legado não herda os efeitos da herança).
  const below=uuid=>{const found=new Set([uuid]);for(let pass=0;pass<traits.length;pass++)for(const row of traits)if(found.has(row.parentUuid)&&!heritageUuids.has(row.entry.uuid))found.add(row.entry.uuid);return traits.filter(row=>found.has(row.entry.uuid));};
  const source=row=>row&&{text:text(row.document),walk:![row,...below(row.entry.uuid)].some(item=>walkEffect(item.document))};
  return [source(legacy),source(heritage),...picked.map(source),...traits.map(row=>({text:text(row.document),walk:!walkEffect(row.document)}))].filter(item=>item?.text);
}
