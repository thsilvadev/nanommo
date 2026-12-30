# Arte do mapa-múndi: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** cada quadrado mostra o lugar certo, com nitidez no zoom perto.

**Arquitetura:** uma tabela descreve o terreno de cada quadrado. Scripts cortam a arte em blocos com margem, geram máscara e texto para o gerador de imagem, encaixam o resultado, ampliam e cortam em pedaços.

**Tecnologia:** Node, sharp, Real-ESRGAN (ncnn/Vulkan, cabe nesta máquina), Angular 18.

**Spec:** `docs/superpowers/specs/2026-12-29-arte-do-mapa-design.md`; guia: `mockups/2026-12-29-mapa-grade.jpg`

## Regras gerais

- Arte final 9180×7956 (612 px por quadrado) e geral de 2295×1989, até 1,2 MB. Pedaço em WebP, até 90 KB.
- Quadrados fora da tabela não são repintados. Nada de lugar novo sem nome no jogo.
- O usuário gera as imagens na ferramenta dele; os scripts não chamam serviço externo.
- Licença do modelo de ampliação em `tools/map-art/README.md`.
- pt-BR e inglês em `core/locale.service.ts`, uma frase inteira por chave. Nomes de skill em inglês.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.
- Testes da API: `node apps/api/test/<arquivo>` depois de `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Specs: `ng test --watch=false --include=<arquivo>` em `apps/frontend`.
- Cada etapa termina com testes verdes e commit de arquivos explícitos. A última atualiza `STATUS.md` e `SPEC.md`.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Imagem devolvida em outro tamanho ou deslocada: o encaixe corrige ou recusa com o motivo (etapa 1).
- Emenda visível entre bloco novo e arte antiga (etapa 1).
- Pedaço ainda não baixado: aparece a imagem geral, nunca um buraco (etapa 4).
- Quadrado com névoa: seu pedaço não é baixado (etapa 4).

## Etapa 1: tabela e ferramentas

**Arquivos:** criar `tools/map-art/{cells.json,cells.mjs,cut.mjs,fit.mjs,README.md}` e `tools/map-art/test/map-art.test.mjs`.
**Produz:**
- `cells.json`: 195 entradas `{x,y,terrain,passable:'walk'|'boat'|'deep'|'wall'|'cloud',repaint,prompt?}`.
- `cut.mjs <bloco>`: recorte, máscara e texto, com margem de meio quadrado. `fit.mjs <bloco> <imagem>`: alinha pela margem, iguala a cor e mistura 24 px de borda.

- [ ] Teste: todo mapa de `maps.json` cai numa célula `walk`; os quadrados a repintar são os da tabela do design; encaixar o próprio recorte devolve a arte igual (diferença média abaixo de 1); deslocado 8 px é corrigido; proporção errada é recusada.
- [ ] Implementar e commit.

## Etapa 2: amostra (para aqui até você aprovar)

- [ ] Cortar o bloco Wastelands + Caelum e entregar recorte, máscara e texto ao usuário.
- [ ] Encaixar a imagem, ampliar 4× e mostrar antes/depois: geral e no zoom perto. **Aprovação do usuário** do estilo e da nitidez.

## Etapa 3: os outros blocos

- [ ] Um por vez, com aprovação: Menace Hills e barreiras do norte; passagem (0,1); barreiras do centro e Green Grounds 4; rio e Forest Ruins; Iporá; Caetê.
- [ ] Imagem final com a grade por cima, conferida quadrado a quadrado contra `cells.json`. Commit da fonte.

## Etapa 4: no jogo

**Arquivos:** criar `tools/map-art/tiles.mjs`, `apps/frontend/src/app/features/play/world-map/world-tiles.component.ts` e spec; modificar `tools/character-assets/build-map-art.mjs`, `map-art.ts`, `map-board.html`, `scripts/validate-world-map.js`.
**Produz:** `/assets/maps/tiles/<col>-<linha>.webp?v=N`; `MAP_ART_VERSION = 2`.

- [ ] Spec: só no zoom acima de 2, só quadrados revelados e na tela; entra por cima da geral quando carrega; erro de rede deixa a geral.
- [ ] Validador: 195 pedaços, tamanho e peso dentro do limite.
- [ ] Imagens nos três zooms. STATUS, SPEC. Build. Commit.

**Ordem:** as etapas 1 a 3 não dependem dos outros planos. A etapa 4 vem depois da etapa 2 do plano do mapa-múndi.
