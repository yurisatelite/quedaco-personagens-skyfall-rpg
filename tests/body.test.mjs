import test from 'node:test';
import assert from 'node:assert/strict';
import {bodyFromProse} from '../src/rules.mjs';
import {actorSource} from '../src/adapter.mjs';
// Frases curtas no formato das descrições do skyfall-core / quedaco-escolas (23/12/2026).
const GNOMO='<p><strong>Tamanho:</strong> você é uma criatura Pequena, com altura entre 90 cm e 1,10 m.</p><p><strong>Deslocamento:</strong> seu deslocamento é de 7,5 m (5 q).</p>';
const ANURO='<p>Tamanho: anuros podem ser criaturas de tamanho Pequeno, medindo entre 90 cm e 1,20 m, ou de tamanho Médio, entre 1,70 m e 1,95 m, conforme seu tipo.</p><p>Deslocamento: sua velocidade de deslocamento é de 9 m (6 q).</p>';
test('tamanho e deslocamento do legado saem da prosa (o Skyfall não tem campo nem efeito para eles)',()=>{
  assert.deepEqual(bodyFromProse([GNOMO]),{size:'sm',walk:7.5});
  assert.deepEqual(bodyFromProse(['<p>Tamanho Pequeno. Traços …</p><p>Deslocamento de 9 m.</p>']),{size:'sm',walk:9});
  assert.deepEqual(bodyFromProse(['Tamanho: você é uma criatura Média, com altura entre 1,20 m e 1,40 m.','Deslocamento: seu deslocamento é de 7,5 m (5 q).']),{size:'med',walk:7.5});
});
test('legado com dois tamanhos não decide; o traço da herança decide (Anuro: Corpo Forte/Corpo Ágil)',()=>{
  assert.deepEqual(bodyFromProse([ANURO]),{walk:9});
  assert.deepEqual(bodyFromProse([ANURO,'Corpo Forte: seu tamanho é Médio. O deslocamento do seu salto aumenta em +3 m (2 q).']),{walk:9,size:'med'});
  assert.deepEqual(bodyFromProse([ANURO,'Corpo Ágil: seu tamanho é Pequeno e você tem deslocamento de escalada igual a 9 m (6 q).']),{walk:9,size:'sm'});
});
test('herança que redefine o corpo prevalece sobre o legado (Sabido: Compacto)',()=>{
  assert.deepEqual(bodyFromProse(['Tamanho Médio. Deslocamento de 9 m.','Tamanho Pequeno, deslocamento de 7,5 m e proficiência na proteção de DES.']),{size:'sm',walk:7.5});
});
test('frases que não falam do próprio corpo não mudam tamanho nem deslocamento',()=>{
  assert.deepEqual(bodyFromProse([GNOMO,'Membros Alongados: você é capaz de agarrar criaturas de tamanho até Grande.','Corredor: você aumenta o seu deslocamento em +3 m (2 q).','Mais 3 m de deslocamento.','você pode nadar com velocidade igual ao seu deslocamento']),{size:'sm',walk:7.5});
  assert.deepEqual(bodyFromProse([]),{});
});
test('a ficha nasce com o tamanho e o deslocamento do legado; sem eles, fica o padrão do sistema',()=>{
  const draft={name:'Fenella',attributes:{str:0,dex:2,con:1,int:0,wis:1,cha:-1},cash:0};
  const comCorpo=actorSource({...draft,size:'sm',walk:7.5},'u');
  assert.equal(comCorpo.system.size,'sm');assert.equal(comCorpo.system.movement.walk,7.5);
  const sem=actorSource(draft,'u');
  assert.equal('size' in sem.system,false);assert.equal('movement' in sem.system,false);
});
import {bodyTexts} from '../src/benefits.mjs';
test('os textos do corpo vêm do legado, da herança e dos traços deles, nessa ordem; classe fica fora',()=>{
  const doc=(uuid,type,description)=>({uuid,type,system:{description:{value:description}}});
  const row=(d,parentUuid)=>({entry:{uuid:d.uuid,type:d.type},document:d,parentUuid});
  const legado=doc('L','legacy',ANURO),heranca=doc('H','heritage','Ranin'),corpo=doc('F','feature','Corpo Ágil: seu tamanho é Pequeno.'),classe=doc('C','class','Tamanho Grande.'),golpe=doc('G','feature','você é uma criatura Grande');
  const plan={roots:[row(legado),row(classe)],included:[row(heranca,'L'),row(corpo,'H'),row(golpe,'C')]};
  const textos=bodyTexts(plan);
  assert.equal(textos.length,3);assert.match(textos[2].text,/Corpo Ágil/);
  assert.deepEqual(bodyFromProse(textos),{walk:9,size:'sm'});
  assert.deepEqual(bodyTexts(null),[]);
});
test('texto que repete o deslocamento já aplicado por efeito não conta duas vezes (Sabido: Compacto −1,5 m por efeito)',()=>{
  const ef=value=>[{changes:[{key:'system.movement.walk',type:'add',value}]}];
  const doc=(uuid,type,description,effects=[])=>({uuid,type,effects,system:{description:{value:description}}});
  const row=(d,parentUuid)=>({entry:{uuid:d.uuid,type:d.type},document:d,parentUuid});
  const sabido=doc('S','legacy','Tamanho Médio. Deslocamento de 9 m.'),mista=doc('X','heritage',''),compacto=doc('A','heritage','Tamanho Pequeno, deslocamento de 7,5 m.'),traco=doc('TA','feature','Compacto.',ef(-1.5));
  const plan={roots:[row(sabido)],included:[row(mista,'S'),row(traco,'A')],chosen:[row(compacto,'X')]};
  assert.deepEqual(bodyFromProse(bodyTexts(plan)),{size:'sm',walk:9},'7,5 m vem do efeito sobre os 9 m do legado');
  // Walshie: legado 7,5 m e a herança Desbravadora soma +1,5 por efeito; o legado continua valendo.
  const walshie=doc('W','legacy','Tamanho: Você é uma criatura Pequena. Deslocamento: seu deslocamento é de 7,5 m (5 q).'),desbravadora=doc('D','heritage','Desbravadora'),intrepido=doc('I','feature','Intrépido.',ef(1.5));
  assert.deepEqual(bodyFromProse(bodyTexts({roots:[row(walshie)],included:[row(desbravadora,'W'),row(intrepido,'D')]})),{size:'sm',walk:7.5});
});
