# Mapa do módulo — por funcionalidade

## Modelos e dependências — 0.3.3 (21/10/2026)

`npc-templates.mjs` adia erros de dependência até estabilizar o grafo e seleciona
a façanha correspondente ao estilo. `npc-description.mjs` também espera as
dependências. Capability `npcTemplateResolution` em `main.mjs`. Regressões em
`npc-templates.test.mjs` e `npc-description.test.mjs`. Prévia privada de 37 modelos
com estrutura real passou; criação e recursos derivados ainda requerem Foundry.

## Liberação de jogadores e grupos — 0.3.0 (20/10/2026)

- `src/player-access.mjs`: settings de liberação/restauração, fila de toggle da Mestra, concessão de ACTOR_CREATE para PLAYER/TRUSTED, remoção apenas das concessões próprias; assertCreatorAccess valida toggle e permissão nativa. Padrão desligado. `PLAYER_MODES`/`canUseCreatorMode`/`assertCreatorMode`: jogador só usa o modo `manual` (Passo a passo); `random` (Personagem aleatório) e `group` (Grupo por descrição) são da Mestra — cartões escondidos em `creator-layout.mjs#modeCards`, ações recusadas em `app.mjs` (`handleClick`, `generateProposals`, `createProposals`) e tela de gerador volta para o início em `_renderHTML`. Teste: `tests/creator-modes.test.mjs`. No Passo a passo, "Sortear restante" e o menu ⋯ ("Conferir conteúdo") também só aparecem e só funcionam para a Mestra (v0.4.3). As funções de NPC da API já recusavam jogador.
- `src/main.mjs`: botão da Mestra no Diretório de Atores; oculta entrada do jogador e fecha janela ao desligar. API setPlayerCreationEnabled/isPlayerCreationEnabled e capabilities playerCreationControl/npcProfileSelection. preCreateActor cobre o caminho normal dos drafts do módulo.
- `src/adapter.mjs:createDraft` e `src/app.mjs:start`: checam liberação, inclusive janela aberta antes de desligar. Não alteram ownership de Actors existentes.
- `src/npc-description.mjs`: purposeProfileId explícito valida escopo e impede troca silenciosa do perfil sorteado; sobrenome automático com maior variação em lote.
- `tests/player-access*.test.mjs`: permissões, restauração seletiva, falha parcial, criação/propriedade, botões com DOM simulado. `tests/npc-description.test.mjs`: perfil explícito e rejeição de ausente.
- Fonte primária local: Foundry 13 `client/game.mjs` registra core.permissions/onChange para atualizar game.permissions e sidebar; `common/constants.mjs` define ACTOR_CREATE/defaultRole 3; `common/documents/user.mjs:hasPermission` lê override individual antes do papel. Não é preciso reload para atualizar a permissão nativa.
- Documentação de uso/limites: `docs/RELEASE-0.3.0.md`; contrato de grupos no Cadastro 0.20.0, não neste Criador.

## Descrição e ânima — 0.2.0 (20/10/2026)

`src/npc-description.mjs` expõe catálogo de criação/treinamento e prepara propostas
de NPCs por reconhecimento local de nomes, nível e perfis de propósito/ânima.
Escopos regionais têm precedência. Compila escolhas por grupo/UUID, sem completar
heranças de gnomo com opções não priorizadas. Ausência/ambiguidade vira pendência.
`npc-templates.mjs` valida benefitChoices explícitas e preserva ânima na biografia.
O grafo de benefícios continua em benefits.mjs. A fila persistente é do Cadastro.
Testes: `tests/npc-description.test.mjs`. Leitura do sourcemap local confirmou
BenefitsDialog.addGrant: query seleciona portadores por tipo/identifier, e as
opções feat vêm dos system.feats desses portadores. Esse critério foi reutilizado
por grantOptions, sem criar regra própria de concessão.

## Lotes de NPCs — 0.1.9 (17/10/2026)

`src/npc-templates.mjs`: `prepareNpcBatch` valida até 200 modelos com um catálogo,
gera prévia assinada incluindo dados resolvidos, aponta erros individuais e
conflitos de nomes/IDs. `createNpcBatch` confere assinatura, cria em sequência
pelo mesmo motor individual e vincula relações das fichas novas ao final.
Relatório contém created/existing/errors, results e warnings. Equipe, tags,
origem e contexto ficam na flag npcModel. Somente Mestra; execute em um cliente
da Mestra ativa. `src/main.mjs` publica capacidade npcBatch.
`tests/npc-batch.test.mjs` cobre prévia, assinatura, conflito, criação fictícia,
repetição, relação e falha parcial. O parser humano e a seleção de modelos
pertencem ao Cadastro: `modulo/src/npc-batch-content.mjs` e `npc-models.mjs`.

> Índice para achar onde cada parte mora antes de sair procurando. Atualize sempre que
> criar ou mexer numa área. O sistema por baixo (campos da ficha, tipos de Item) está em
> [REFERENCIA-SKYFALL.md](REFERENCIA-SKYFALL.md).

## Entrada e API

| Peça | Onde |
|---|---|
| Botão **Criar personagem** no Diretório de Atores | [main.mjs: addActorCreatorButton](../src/main.mjs) (hook `renderActorDirectory`) |
| API / protocolo QUEDAÇO v1 (`open`, `getStatus`, modelos de NPC) | `main.mjs`, hook `ready` → `module.api` e `Hooks.callAll('quedaco:register')` |
| Fonte Outfit/Noka | [branding.mjs](../src/branding.mjs) |
| Testes | [bootstrap.test.mjs](../tests/bootstrap.test.mjs) — garante entrada só no Diretório de Atores |

## Criação de personagem (jogador)

| Peça | Onde |
|---|---|
| Interface, navegação, 13 etapas, rascunho | [app.mjs](../src/app.mjs) |
| Catálogo canônico dos compêndios | [catalog.mjs](../src/catalog.mjs), [coverage.mjs](../src/coverage.mjs) |
| Grafo de benefícios/escolhas | [benefits.mjs](../src/benefits.mjs) |
| Marcos de classe 1–12 | [progression.mjs](../src/progression.mjs) |
| Perícias, proteções, idiomas | [training.mjs](../src/training.mjs) |
| Equipamento inicial e compras | [equipment.mjs](../src/equipment.mjs) |
| Regras puras (atributo, vida, dinheiro, capacidade) | [rules.mjs](../src/rules.mjs) |
| Gravação no Foundry (Actor, itens, trilha `path-01/02`) | [adapter.mjs](../src/adapter.mjs) |
| Visual | `styles/creator.css` |
| Testes | `benefits`, `equipment`, `integration`, `path-progression`, `progression`, `rules`, `training` em `tests/` |
| Falta conhecido | [COBERTURA.md](COBERTURA.md), seção "Pendente" |

## Modelos de NPC (15/10/2026)

`src/npc-templates.mjs` resolve modelos com os motores de catálogo, benefícios,
treinamento, progressão e adapter deste criador. `src/main.mjs` publica a capacidade
opcional `npcTemplates` e os métodos de prévia, criação e relações. Não depende do principal.
Identidade do modelo em flag própria evita adotar fichas por nome. Falhas deixam
`needs-review` e não apagam Actors. Testes: `tests/npc-templates.test.mjs` (dados falsos).
Conferir a ficha completa nos compêndios reais do Foundry 13. Contrato:
[MODELOS-DE-NPC.md](MODELOS-DE-NPC.md).

## Empacotamento

### Fluxo e identidade visual (v0.4.0)

- `creator-layout.mjs`: cinco grupos, marca tipográfica e cartões dos três modos.
- `app.mjs`: tela inicial, configuração de jogadores interna, prévia, edição e
  criação de grupos pelo mesmo fluxo manual. Diretório tem somente uma entrada.
- `generation.mjs`: interpretação local, sorteio com escolhas fixas, perfis de
  campanha/ânima, busca de treinamento sem duplicatas e equipamento inicial.
- `styles/quedaco-ui.css` e `docs/IDENTIDADE-VISUAL.md`: padrão reutilizável.
- `styles/creator.css`: composição por container, resumo recolhível e moedas iguais.
- Testes: `generation.test.mjs`, `creator-workflow.test.mjs` e bootstrap.
- `tools/preview.mjs`: harness visual local com dados fictícios e Actor.create
  desativado; `tools/validate-generation.mjs`: prévia somente-leitura de exportação
  privada. Nenhum desses dados/harness é incluído no pacote instalado.

### Varredura com os compêndios reais (23/12/2026)

Os testes de `tests/` usam uma mesa falsa. Para passar o Passo a passo por **todas** as
opções reais, use [tools/varredura-foundry.mjs](../tools/varredura-foundry.mjs). Ele roda
dentro do Foundry, como Mestra, num mundo de teste; nunca no servidor online nem no mundo
oficial. Enquanto roda, bloqueia `preCreateActor` e `createCharacter`: para na revisão.

1. `npm run package` e copie `dist/quedaco-personagens-skyfall-rpg-<versão>/quedaco-personagens-skyfall-rpg/`
   para `E:\RPG\QUEDACO\skyfall-v14\test-foundry\Data\modules\quedaco-personagens-skyfall-rpg\`.
   Copie também `tools/varredura-foundry.mjs` para a subpasta `teste/varredura.mjs` dali.
2. O Foundry de teste roda em `http://localhost:30001`, mundo **Teste criador**
   (`main.js --dataPath=E:/RPG/QUEDACO/skyfall-v14/test-foundry --world=teste-criador --port=30001`).
   Entre como Gamemaster e recarregue a página.
3. No console (F12):
   ```js
   const V=await import('/modules/quedaco-personagens-skyfall-rpg/teste/varredura.mjs?'+Date.now());globalThis.V=V;
   const L=await V.listas(),T=await V.listaTrilhas(),H=await V.listaEscolhasDeHeranca();
   V.zera();V.roda([...L.niveis,...T,...H,...L.base],{nome:'tudo'});
   ```
   Acompanhe com `V.resumo()` (feitas, causas agrupadas, até 5 exemplos cada);
   `__varredura.linhas` guarda cada combinação com problema; `__varredura.parar=true` interrompe.
4. Listas: `base` = cada legado × herança × classe × antecedente no nível 1, com as maldições
   em rodízio (6 + sem maldição); `niveis` = cada classe nos níveis 1–12; `listaTrilhas` = cada
   classe × cada trilha, do nível em que a classe escolhe a trilha (2) até o 12;
   `listaEscolhasDeHeranca` = cada opção de bloco dentro de legado/herança (heranças maiores e
   menores do Gnomo, famílias do Kishin…) forçada uma vez.

Como cada combinação anda: clica `manual`, seleciona legado, herança, maldição, antecedente e
classe pelo mesmo `handleClick` da tela, sorteia o resto como o "Sortear restante", completa
blocos vazios com a primeira opção livre, abre as 13 etapas (`_renderHTML`) e lê `errors()`.
Anota: herança que não aparece, bloco sem opções, benefício que aponta para item ausente,
texto `undefined`/`NaN` na tela, erro de console/aviso, exceção e pendência da revisão.
Rodada de 23/12/2026 (Foundry 14.370, Skyfall 1.1.2, `skyfall-core` + `quedaco-escolas`, 1624
opções): ~5 combinações por segundo, ~20 min para as 5659. Resultado no relatório da sessão e
em `docs/COBERTURA.md`, se o Yuri decidir as pendências.

### Conferência da ficha criada, níveis 1–12 (23/12/2026)

[tools/conferencia-ficha.mjs](../tools/conferencia-ficha.mjs) vai além da varredura: **cria** a ficha pelo
`createCharacter` do módulo, confere e apaga. Só em mundo de teste. Fichas nascem na pasta de Atores
"Varredura do criador"; `C.limpa()` apaga o que sobrar e a pasta.

Copie também `tools/conferencia-ficha.mjs` e `tools/varredura-foundry.mjs` para `teste/` do módulo no
Foundry de teste (mesmos nomes) e, no console:
```js
const C=await import('/modules/quedaco-personagens-skyfall-rpg/teste/conferencia-ficha.mjs');globalThis.C=C;
const V=await import('/modules/quedaco-personagens-skyfall-rpg/teste/varredura-foundry.mjs');
const L=await V.listas(),H=await V.listaEscolhasDeHeranca(),cadeias=await C.listaCadeias();
const pares=L.pares.map((p,i)=>({...p,class:L.classes[i%3].uuid,background:L.antecedentes[(i*5)%24].uuid,level:1,rotulo:`${V.nome(p.legacy)} / ${V.nome(p.heritage)}`}));
C.zera();C.roda({cadeias,soltos:[...pares,...H]});   // acompanhe com C.resumo(); no fim, C.limpa()
```
`listaCadeias` = cada classe × cada trilha, a **mesma** personagem (escolhas sorteadas uma vez no nível 12)
criada nos níveis 1 a 12; confere também que nada do nível anterior some ao subir.

O que confere em cada ficha, e de onde vem o esperado:
- itens: `resolvedPlanItems` + truques do bônus de INT + inventário, sem faltar nem repetir (Trilha Avançada = 1 item com `path-01` e `path-02`);
- efeitos de cada item iguais aos do compêndio e ativos (efeito de uso, `modification`/com duração, fica de fora);
- atributos, nível, proficiência 2/3/4 (níveis 1/5/9), marcos `class-01..NN`;
- PV pelo livro (máximo do dado no 1º nível, metade+1 depois, CON e bônus de efeito por nível) e PE = 3 por nível + efeitos, ambos preenchidos;
- treino (`actorTrainingUpdate`) gravado como saiu, moedas;
- tamanho e deslocamento pela prosa de legado → herança → traços (`bodyFromProse`); deslocamento especial só em prosa sai como "regra só em prosa, sem efeito no compêndio".
O Skyfall põe sozinho os ataques básicos e o Ataque Desarmado (sem origem); a conferência ignora.
Cuidados aprendidos em 23/12/2026: apague em lote (já é assim: 25 por vez); o andamento fica no
localStorage — se o Foundry reiniciar, rode de novo com `C.roda({...},{etiqueta,retoma:true})`; não rode duas
abas com o mesmo usuário (o Skyfall automatiza status nas duas e gera erro falso); não crie Atores à mão
durante a conferência. `C.limpa()` só apaga Ator chamado "Varredura N" com a flag do criador.
Rodada final (0.7.0): 828 fichas em 69 cadeias × níveis 1–12, mais 32 cadeias refeitas e 355 fichas soltas
no código final; varredura do Passo a passo: 5126 combinações. Nenhuma divergência do módulo.

### Corpo, heranças compostas e repetição (v0.7.0)

- `rules.bodyFromProse` + `benefits.bodyTexts`: tamanho e deslocamento do legado/herança/traços gravados em `system.size` e `system.movement.walk` (`adapter.actorSource`). Teste: `tests/body.test.mjs`.
- `buildCharacterPlan`: vínculo repetido do mesmo item conta de novo (Gnomo "2 Heranças Maiores" = 2 escolhas). Teste: `tests/repeated-link.test.mjs`.
- `Catalog.composeHeritages`: legado com regra "uma maior e duas menores, ou duas maiores" e heranças soltas (Maior)/(Menor) — o Sabido — ganha as duas combinações (`QuedacoComposite.<legado>.2M/1M2m`, documento só em memória); as escolhidas viram itens, a combinação não. Teste: `tests/composite-heritage.test.mjs`.
- Talento de trilha (`query` com `path`) só oferece trilhas já escolhidas até aquele nível. Teste: `tests/path-feat-level.test.mjs`.
- `repeatableFeat` + `validateBenefitChoices`: talento só se repete se o texto dele disser; a tela bloqueia o repetido e a ficha recebe as duas cópias do que se repete. Teste: `tests/repeated-feat.test.mjs`.
- `applyHitPointProgression` lê `actor._source` (não o derivado) para não gravar bônus de efeito como base. Teste em `tests/integration.test.mjs`.

### Pasta dos personagens (v0.3.4)

`player-access.mjs` registra `playerCreationFolder` e resolve a pasta pelo ID.
`main.mjs` apresenta o painel de liberação com seletor de pastas de Atores e
hierarquia. `adapter.createDraft` valida novamente o destino antes de criar a
ficha; `actorSource` mantém None como padrão e Owner para a conta da sessão.
Não migra Actors anteriores nem interfere na criação por modelos de NPC.
Testes: `player-folder.test.mjs`, `player-access.test.mjs` e
`player-access-bootstrap.test.mjs`. Conferência entre contas no Foundry pendente.

`tools/package.mjs` copia uma **lista fixa** de arquivos de `src/`. Arquivo novo precisa
entrar nessa lista. `tools/release.ps1` roda testes, empacota e monta o zip com `/` como
separador (o Foundry em Linux não aceita `\`). `tools/diagnostic-macro.js` é uma macro
somente-leitura que audita os compêndios do Livro Básico.
