# Arte do mapa-múndi: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** cada quadrado mostra o lugar certo, com nitidez no zoom perto.

**Arquitetura:** uma tabela descreve o terreno de cada quadrado. Scripts cortam a arte em blocos com margem, montam rascunho, máscara e texto, chamam o gerador, encaixam o resultado, ampliam e cortam em pedaços.

**Tecnologia:** Node, sharp, API do Google (`gemini-nano-banana-3`), Real-ESRGAN (ncnn/Vulkan, cabe nesta máquina), Angular 18.

**Spec:** `docs/superpowers/specs/2026-12-29-arte-do-mapa-design.md`; guias: `mockups/2026-12-29-mapa-grade.jpg` e `mockups/2026-12-29-mapa-alvo.jpg`

**Depende de:** `2026-12-29-ipora-e-numeracao.md` (nomes, ids e coleta).

## Regras gerais

- Arte final 9180×7956 (612 px por quadrado) e geral de 2295×1989, até 1,2 MB. Pedaço em WebP, até 90 KB.
- Quadrados fora da tabela não são repintados. Nada de lugar novo sem nome no jogo.
- Chave em `~/.gemini_api_key` (permissão 600): nunca em log, commit, URL ou conversa. Só vão ao Google recortes do mapa, imagens de cenário e texto sobre a paisagem; nenhum dado de jogador, do usuário ou nome do projeto.
- Imagens em 2K, nunca 4K. Orçamento de US$ 4, com teto de US$ 3,50 no script, somado em `tools/map-art/spend.json`: ao chegar, o script para e eu pergunto.
- Todo mapa de `maps.json` mostra um detalhe do que se coleta nele, sem ícone nem texto.
- Licença do modelo de ampliação em `tools/map-art/README.md`.
- pt-BR e inglês em `core/locale.service.ts`, uma frase inteira por chave. Nomes de skill em inglês.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.
- Testes da API: `node apps/api/test/<arquivo>` depois de `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Specs: `ng test --watch=false --include=<arquivo>` em `apps/frontend`.
- Cada etapa termina com testes verdes e commit de arquivos explícitos. A última atualiza `STATUS.md` e `SPEC.md`.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Gerador muda o que está fora da máscara: o encaixe usa só a área da máscara (etapa 1).
- Imagem devolvida em outro tamanho ou deslocada: o encaixe corrige ou recusa com o motivo (etapa 1).
- Emenda visível entre bloco novo e arte antiga (etapa 1).
- Pedaço ainda não baixado: aparece a imagem geral, nunca um buraco (etapa 4).
- Quadrado com névoa: seu pedaço não é baixado (etapa 4).

## Etapa 1: tabela e ferramentas

**Arquivos:** criar `tools/map-art/{cells.json,cells.mjs,cut.mjs,draft.mjs,paint.mjs,fit.mjs,README.md}` e `tools/map-art/test/map-art.test.mjs`.
**Produz:**
- `cells.json`: 195 entradas `{x,y,terrain,passable:'walk'|'boat'|'deep'|'wall'|'cloud',repaint,scene,gather?}`; `gather` confere com o `gatheringPool`.
- `draft.mjs <bloco>`: rascunho com recortes da arte e imagens das arenas (`tools/arena-assets/preview`). `paint.mjs <bloco>`: chama a API, guarda cada tentativa e soma o gasto; `--dry` mostra o pedido sem enviar.
- `cut.mjs <bloco>`: recorte, máscara e texto, com margem de meio quadrado. `fit.mjs <bloco> <imagem>`: alinha pela margem, iguala a cor e mistura 24 px de borda.

- [ ] Teste: todo mapa de `maps.json` cai numa célula `walk`; os quadrados a repintar são os da tabela do design; encaixar o próprio recorte devolve a arte igual (diferença média abaixo de 1); deslocado 8 px é corrigido; proporção errada é recusada.
- [ ] Teste do `paint.mjs` com servidor falso: a chave só vai no cabeçalho; para no teto; 429 espera e tenta até 3 vezes.
- [ ] Implementar e commit.

## Etapa 2: amostra (para aqui até você aprovar)

- [ ] O usuário cria a chave (passo a passo no README) e a salva com `!`, fora da conversa.
- [ ] Gerar Menace Hills com a divisa de Green Grounds 2: é o bloco que mais muda e testa a transição. Confirmar que a máscara funciona.
- [ ] Encaixar, ampliar 4× e mostrar antes/depois: geral e no zoom perto. **Aprovação do usuário** do estilo e da nitidez. Conferir o custo real da primeira imagem no painel do Google antes da segunda. Se 8 tentativas (US$ 0,50) não bastarem, parar e propor a saída 3 do design.

## Etapa 3: os outros blocos

- [ ] Um por vez, com aprovação, nesta ordem, para o dinheiro cobrir primeiro o que está errado: rio do oeste e faixa de terra; rio até a ponte e Forest Ruins; Iporá 0 a 4; Wastelands; barreiras e passagem; Green Grounds 4 e cultivos; Caetê; Kwaiouá Forest (só os detalhes de coleta).
- [ ] Se o teto chegar antes do fim: os blocos que faltam ficam com a arte atual ampliada, e os detalhes de coleta são montados com recortes e modelos do jogo, sem custo.
- [ ] Imagem final com a grade por cima, conferida quadrado a quadrado contra `cells.json`. Commit da fonte.

## Etapa 4: no jogo

**Arquivos:** criar `tools/map-art/tiles.mjs`, `apps/frontend/src/app/features/play/world-map/world-tiles.component.ts` e spec; modificar `tools/character-assets/build-map-art.mjs`, `map-art.ts`, `map-board.html`, `scripts/validate-world-map.js`.
**Produz:** `/assets/maps/tiles/<col>-<linha>.webp?v=N`; `MAP_ART_VERSION = 2`.

- [ ] Spec: só no zoom acima de 2, só quadrados revelados e na tela; entra por cima da geral quando carrega; erro de rede deixa a geral.
- [ ] Validador: 195 pedaços, tamanho e peso dentro do limite.
- [ ] Imagens nos três zooms. STATUS, SPEC. Build. Commit.

**Ordem:** as etapas 1 a 3 só dependem da etapa 1 do plano de Iporá. A etapa 4 vem depois da etapa 2 do plano do mapa-múndi.
