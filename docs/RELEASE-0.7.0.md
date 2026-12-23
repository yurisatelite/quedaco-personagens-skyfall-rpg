# 0.7.0 — Ficha conferida com os compêndios reais, níveis 1 a 12

Rodamos o Passo a passo com todas as opções reais da mesa de teste (Foundry 14.370, Skyfall 1.1.2, `skyfall-core` + `quedaco-escolas`), criamos as fichas de verdade num mundo de teste e conferimos cada uma contra os compêndios e o livro. O que não fechava foi corrigido:

- **Tamanho e deslocamento entram na ficha.** No Skyfall eles só existem no texto do legado e da herança; a ficha nascia Média com 9 m. Agora Gnomo, Pixie, Tatsunoko, Urodelo e Walshie nascem Pequenos; Gnomo, Tatsunoko, Tôra e Walshie com 7,5 m; Anuro segue a herança (Bufonin Médio, Ranin Pequeno); Sabido "Compacto" fica Pequeno com 7,5 m.
- **Gnomo recebe as duas heranças.** "2 Heranças Maiores" pedia uma maior só, e "1 Herança Maior e 2 Menores" pedia uma menor só (livro p. 80–81).
- **Sabido escolhe como o legado manda:** "2 Heranças Maiores" ou "1 Herança Maior e 2 Menores", em vez de uma herança solta.
- **PV certo com bônus de efeito.** Ao ajustar a vida por nível, o criador copiava para a ficha o bônus que já vinha de efeito (ex.: Sangue Empoderado +3), e ele contava duas vezes.
- **Talento de trilha no nível certo.** O talento de trilha do 5º nível podia vir de uma trilha que só chega no 7º.
- **Talento repetido.** Só se repete o talento cujo texto deixa; a tela bloqueia os demais, e o que se repete entra duas vezes na ficha.

Fica para decidir ou para o compêndio: deslocamentos especiais escritos só em texto (Anfíbio, Audacioso, Corpo Ágil, Maúna Iguana, Patinhas Grudentas), "Estoque Ampliado" apontando para itens que não existem, e o aviso "hurt already exists" que o próprio Skyfall às vezes mostra ao criar quem repete a trilha no 7º nível.

Conferência e varredura: `tools/conferencia-ficha.mjs` e `tools/varredura-foundry.mjs` (como rodar em `docs/MAPA-DO-MODULO.md`).
