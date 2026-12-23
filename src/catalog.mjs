import { auditCatalog } from './coverage.mjs';
import { normalize, parseMoneyRule, registerBackgroundMoney } from './rules.mjs';
import { registerBackground } from './training.mjs';
import { registerBackgroundNote } from './equipment.mjs';

export const ITEM_TYPES = ['legacy','heritage','curse','background','class','path','feature','feat','ability','spell','weapon','armor','clothing','equipment','consumable','loot','sigil','seal'];
const CREATION_TYPES=new Set(['legacy','heritage','curse','background','class','path','feature','feat','ability']);
const EQUIPMENT_TYPES=new Set(['weapon','armor','clothing','equipment','consumable','loot']);

function sourceScore(entry){
  const source=normalize(entry.source);
  if(CREATION_TYPES.has(entry.type)&&source.includes('criacao de personagem'))return 0;
  if(EQUIPMENT_TYPES.has(entry.type)&&source.includes('equipamento'))return 0;
  if(entry.type==='spell'&&source.includes('magia'))return 0;
  return 10;
}
// O Skyfall pode reutilizar `system.identifier` em Legados e Heranças. Nesses dois
// tipos, o nome é a identidade de catálogo: não podemos fundir Anuro, Draco etc.
function identity(entry){
  const name=normalize(entry.name);
  if(['legacy','heritage'].includes(entry.type))return `${entry.type}|${name}`;
  return `${entry.type}|${normalize(entry.system?.identifier)||name}`;
}

// Opções que o compêndio oficial traz sem vínculo com nenhum dono. A Corte do Crepúsculo é a
// herança de Elfes do universo alternativo do Livro Básico (p. 424), liberada pela Mestra.
const UNLINKED={'heritage|corte do crepusculo':'Elfe'};

/** Catálogo canônico dos compêndios. Itens soltos do Mundo não entram nas escolhas. */
export class Catalog {
  constructor(game){this.game=game;this.items=[];this.allItems=[];this.aliases=new Map();this.failures=[];this.packs=[];this.documents=new Map();}
  async load(){
    this.items=[];this.allItems=[];this.aliases.clear();this.failures=[];this.packs=[];this.documents.clear();
    for(const pack of this.game.packs){
      if(pack.documentName!=='Item')continue;
      if(pack.metadata?.system&&pack.metadata.system!=='skyfall')continue;
      if(pack.visible===false){this.failures.push({pack:pack.collection,reason:'Compêndio sem permissão de leitura.'});continue;}
      try{
        const index=await pack.getIndex({fields:['type','img','system.identifier','system.price','system.quantity','system.capacity','system.category','system.purpose','system.type','system.descriptors','flags.quedaco']});
        this.packs.push({id:pack.collection,label:pack.metadata.label,count:index.size??index.length});
        for(const entry of index)if(ITEM_TYPES.includes(entry.type))this.allItems.push({...entry,uuid:entry.uuid??`Compendium.${pack.collection}.Item.${entry._id}`,source:pack.metadata.label});
      }catch(error){this.failures.push({pack:pack.collection,reason:error.message});}
    }
    const chosen=new Map();
    for(const entry of this.allItems){const key=identity(entry),current=chosen.get(key);if(!current||sourceScore(entry)<sourceScore(current))chosen.set(key,entry);}
    this.items=[...chosen.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.uuid.localeCompare(b.uuid));
    for(const entry of this.allItems)this.aliases.set(entry.uuid,chosen.get(identity(entry))?.uuid??entry.uuid);
    // Antecedentes de suplemento trazem o próprio treino numa flag do item.
    for(const entry of this.items){const data=entry.type==='background'&&entry.flags?.quedaco?.training;if(data){registerBackground(entry.name,data);registerBackgroundNote(entry.name,data.equipment);registerBackgroundMoney(entry.name,data.money??parseMoneyRule(data.equipment));}}
    await this.composeHeritages();
    this.audit=auditCatalog(this.items);
    return this;
  }
  /** Legado cuja regra é "uma herança maior e duas menores, ou duas maiores", mas cujo compêndio lista
   *  as heranças soltas, marcadas (Maior)/(Menor) — o Sabido do quedaco-escolas. Cria as duas
   *  combinações como o Gnomo do livro tem e esconde as soltas da lista de heranças. As combinações
   *  só organizam a escolha: na ficha entram as heranças escolhidas dentro delas. */
  async composeHeritages(){
    this.compositeMembers=new Set();
    for(const legacy of this.items.filter(item=>item.type==='legacy')){
      let document;try{document=await this.document(legacy.uuid);}catch{continue;}
      if(!/uma heranca maior e duas menores ou duas maiores/.test(normalize(String(document?.system?.description?.value??'').replace(/<[^>]+>/g,' '))))continue;
      const linked=Array.from(document.system?.benefits??[]).filter(benefit=>benefit.type==='heritage'&&benefit.uuid).map(benefit=>this.entry(benefit.uuid)).filter(Boolean);
      const major=linked.filter(item=>/\(maior\)\s*$/i.test(item.name)),minor=linked.filter(item=>/\(menor\)\s*$/i.test(item.name));
      if(!major.length||!minor.length)continue;
      for(const item of [...major,...minor])this.compositeMembers.add(item.uuid);
      const make=(key,name,grants)=>{
        const uuid=`QuedacoComposite.${legacy.uuid}.${key}`;
        this.items.push({uuid,_id:key,name,type:'heritage',img:legacy.img,source:'QUEDAÇO',flags:{quedaco:{parent:legacy.name,composite:true}}});
        this.documents.set(uuid,{uuid,name,type:'heritage',img:legacy.img,effects:[],system:{description:{value:`<p>${name} de ${legacy.name}, como manda o legado. Escolha as heranças em Progressão e benefícios.</p>`},
          benefits:grants.map(([query,quantity])=>({_id:`${key}-${query}`,type:'grant',granting:'heritage',query,quantity,level:0,title:query==='maior'?'Herança Maior':'Herança Menor'})),
          heritages:{maior:major.map(item=>item.uuid),menor:minor.map(item=>item.uuid)}}});
      };
      make('2M','2 Heranças Maiores',[['maior',2]]);
      make('1M2m','1 Herança Maior e 2 Menores',[['maior',1],['menor',2]]);
    }
  }
  entry(uuid){const canonical=this.aliases.get(uuid)??uuid;return this.items.find(item=>item.uuid===canonical)??this.allItems.find(item=>item.uuid===uuid);}
  /** Itens de suplemento que se declaram parte de um Legado, Maldição, Classe ou Trilha (flags.quedaco.parent). */
  extras(type,ownerName){const owner=normalize(ownerName);return this.items.filter(item=>item.type===type&&owner&&normalize(item.flags?.quedaco?.parent??UNLINKED[`${type}|${normalize(item.name)}`])===owner);}
  list(type,query=''){return this.items.filter(item=>(!type||item.type===type)&&item.name.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));}
  async document(uuid){
    if(this.documents.has(uuid))return this.documents.get(uuid);
    const requested=this.allItems.some(item=>item.uuid===uuid)?uuid:(this.entry(uuid)?.uuid??uuid);
    if(!this.allItems.some(item=>item.uuid===requested)&&!this.items.some(item=>item.uuid===requested))throw Error('O documento não pertence ao catálogo acessível desta mesa.');
    if(!this.documents.has(requested)){
      const doc=await fromUuid(requested);
      if(!doc||doc.visible===false)throw Error('O documento não pôde ser lido. Confira as permissões do compêndio.');
      this.documents.set(requested,doc);
    }
    return this.documents.get(requested);
  }
  async benefits(uuid,{type,level=0}={}){const document=await this.document(uuid);const benefits=Array.from(document.system?.benefits??[]);return benefits.filter(benefit=>(!type||benefit.type===type)&&(level==null||Number(benefit.level??0)===Number(level)));}
  async linkedItems(uuid,options={}){
    const benefits=await this.benefits(uuid,options),linked=[];
    for(const benefit of benefits){if(!benefit.uuid)continue;const item=this.entry(benefit.uuid);if(item)linked.push(item);else this.failures.push({pack:uuid,reason:`Benefício aponta para documento inacessível: ${benefit.uuid}`});}
    if(options.type==='heritage')linked.push(...this.extras('heritage',this.entry(uuid)?.name));
    return [...new Map(linked.map(item=>[item.uuid,item])).values()].filter(item=>options.type!=='heritage'||!this.compositeMembers?.has(item.uuid));
  }
  async auditBenefits(types=['legacy','heritage','curse','background','class','path']){
    const identities=this.items.filter(item=>types.includes(item.type)),referencedHeritages=new Set(),missing=[];let benefits=0;
    for(const item of identities){const document=await this.document(item.uuid);for(const benefit of Array.from(document.system?.benefits??[])){benefits+=1;if(benefit.type==='heritage'&&benefit.uuid)referencedHeritages.add(this.aliases.get(benefit.uuid)??benefit.uuid);if(benefit.uuid&&!this.entry(benefit.uuid))missing.push({source:item.name,type:benefit.type,uuid:benefit.uuid});}}
    const unlinkedHeritages=this.items.filter(item=>item.type==='heritage'&&!referencedHeritages.has(item.uuid)).map(item=>({name:item.name,uuid:item.uuid}));
    return {identities:identities.length,benefits,missing,unlinkedHeritages};
  }
  report(){return {foundry:this.game.version,system:{id:this.game.system.id,version:this.game.system.version},packs:this.packs,failures:this.failures,duplicatesRemoved:this.allItems.length-this.items.length,...this.audit};}
}
