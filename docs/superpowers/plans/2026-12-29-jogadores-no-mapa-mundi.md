# Jogadores no mapa-múndi: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** três zooms no mapa, com pinos de retratos e, de perto, um ponto por personagem.

**Arquitetura:** uma camada nova dentro de `.world` desenha a partir de `GET /world/players`. A posição dos pontos é uma função pura de id e relógio.

**Tecnologia:** NestJS, Angular 18.

**Spec:** `docs/superpowers/specs/2026-12-29-jogadores-no-mapa-mundi-design.md`

**Depende de:** chat e amigos (PM e bloqueio).

## Regras gerais

- Quadrado de 153 px no zoom 1. Zoom de 0,5 a `max(1, 0,9 × menor lado do canvas ÷ 153)`. Faixas: longe até 0,8; médio até 2; perto acima de 2.
- Clicar no chão viaja em todos os zooms. Clicar no pino aproxima. Clicar no retrato abre o cartão. Nenhum dos dois viaja.
- Só mapas em `discoveredMapIds`, decidido no servidor.
- pt-BR e inglês em `core/locale.service.ts`, uma frase inteira por chave. Nomes de skill em inglês.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.
- Testes da API: `node apps/api/test/<arquivo>` depois de `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Specs: `ng test --watch=false --include=<arquivo>` em `apps/frontend`.
- Cada etapa termina com testes verdes e commit de arquivos explícitos. A última atualiza `STATUS.md` e `SPEC.md`.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Soltar o arrasto em cima de um pino ou retrato: não abre nem viaja (etapa 3).
- Mapa com 300 pessoas: no máximo 50 retratos e 150 pontos, com o total certo no pino (etapas 1 e 4).
- `prefers-reduced-motion`: pontos parados (etapa 4).
- Trocar de personagem: não sobra jogador do anterior (etapa 2).

## Etapa 1: leitura

**Arquivos:** criar `modules/presence/world-players.service.ts`, `modules/map/world.controller.ts`, `apps/api/test/world-players.test.js`.
**Produz:** `GET /world/players → {maps: {mapId,total,offline,online: WorldPlayer[]}[]}`; `WorldPlayer = {characterId,name,level,partyId,look}`, com `look` de `loadArenaLooks`. Resposta base em cache Redis de 10 s por mapa; filtros por jogador depois do cache.

- [ ] Teste: mapa não explorado não vem; bloqueados não vêm nem contam; o próprio não vem; 50 online por mapa com `total` real; 40 leituras em 10 s fazem uma consulta por mapa.
- [ ] Implementar e commit.

## Etapa 2: zoom

**Arquivos:** criar `apps/frontend/src/app/features/play/world-map/{world-zoom,world-players.store}.ts` e specs; modificar `components.ts` (`onWheel`, `zoomMax`).
**Produz:** `zoomBand(zoom): 'far'|'mid'|'near'`, `maxZoom(width, height)`, `zoomToTile(mapId)` (300 ms; imediato com movimento reduzido).

- [ ] Spec: o ponto sob o mouse não se move ao dar zoom; o mapa abre no zoom de hoje; redimensionar corrige o zoom; a leitura ocorre ao abrir e a cada 15 s, só com o mapa visível e fora da faixa longe.
- [ ] Implementar e commit.

## Etapa 3: pinos

**Arquivos:** criar `world-map/world-pins.component.ts` e spec; modificar `map-board.html`.

- [ ] Spec: até 3 retratos e "+N" = total menos os mostrados; só offline mostra pontinhos e número; nada em mapa vazio; tamanho fixo na tela; não cobre o pino do próprio jogador nem o destino.
- [ ] Usar `PartyFaceService.face(look)`; sem retrato, a inicial do nome.
- [ ] Clique aproxima até o mapa e não viaja. Commit.

## Etapa 4: pontos e cartão

**Arquivos:** criar `world-map/{dot-walk,world-dots.component,player-popover.component}.ts` e specs.
**Produz:** `dotPosition(seed: string, nowMs: number): {x,y}` de 0,08 a 0,92 do quadrado, passo máximo de 0,02 por segundo; membros do grupo a até 0,06 do líder.

- [ ] Spec: mesma semente e hora, mesma posição; sem saltos ao longo de 10 min; sempre dentro do quadrado.
- [ ] Spec: online tem retrato clicável; offline é ponto sem clique nem foco; só quadrados na tela; um relógio para todos.
- [ ] Spec: cartão com nome, nível, PM, amizade e bloquear, sem convite nem assistir.
- [ ] Imagens dos três zooms. **Aprovação do usuário.** Medir quadros com 5 mapas cheios: acima de 50 fps nesta máquina. STATUS, SPEC, build. Commit.
