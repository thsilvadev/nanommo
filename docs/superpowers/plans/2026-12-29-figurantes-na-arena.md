# Figurantes na arena: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** jogadores do mesmo mapa passam correndo no fundo da arena.

**Arquitetura:** uma função pura diz quem passa, onde e quando, a partir do mapa e do relógio. A cena desenha com `TownCharacter` numa camada própria, separada da batalha.

**Tecnologia:** NestJS, three.js, Angular 18.

**Spec:** `docs/superpowers/specs/2026-12-29-figurantes-na-arena-design.md`

**Depende de:** lista de jogadores (leitura do mapa) e mapa-múndi (cartão do jogador).

## Regras gerais

- Só correm. Até 3 na tela, 1 em aparelho fraco (resolução adaptativa já reduzida). Sem sombra. Intervalo de 20 a 40 s.
- Faixa z = −17 a −20 m; em God's Bridge z = −13,8 m, antes do parapeito (−14,6 m); em Iporá a areia acaba perto de −25 m.
- Nunca na arena do torneio. A batalha e sua projeção não mudam.
- pt-BR e inglês em `core/locale.service.ts`, uma frase inteira por chave. Nomes de skill em inglês.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.
- Testes da API: `node apps/api/test/<arquivo>` depois de `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Specs: `ng test --watch=false --include=<arquivo>` em `apps/frontend`.
- Cada etapa termina com testes verdes e commit de arquivos explícitos. A última atualiza `STATUS.md` e `SPEC.md`.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Pessoa sai do mapa no meio da corrida: termina e não volta (etapa 1).
- Aba escondida e reaberta: ninguém surge no meio da tela (etapa 2).
- Trocar de região ou desmontar com modelo ainda carregando: nada fica na memória da GPU (etapa 2).
- Clique numa pessoa atrás de um lutador: vale o lutador (etapa 3).

## Etapa 1: quem passa e quando

**Arquivos:** criar `apps/frontend/src/app/features/play/arena/passers/passer-schedule.ts` e spec; modificar `map-players.service.ts` (`GET /maps/current/players?looks=1` inclui `look`) e seu teste.
**Produz:** `passersAt(mapId, players, nowMs, limit): Passer[]`, com `Passer = {characterId, lane, direction: 1|-1, progress}`. Usa Mulberry32 com semente mapa + janela de tempo; corrida de 5,5 m/s.

- [ ] Spec: mesma entrada, mesmo resultado em qualquer cliente; nunca mais que `limit`; grupos juntos, a 1,2 m; intervalos entre 20 e 40 s; lista vazia não quebra; o próprio e membros do meu grupo não passam.
- [ ] Implementar e commit.

## Etapa 2: desenhar

**Arquivos:** criar `arena/passers/passer-layer.ts` e spec; modificar `arena-runtime.ts`, `arena-scene.component.ts`.
**Produz:** `PasserLayer(factory, scene)`: `update(passers, looks, region, cameraX, nowMs)`, `setQuality(ratio)`, `dispose()`; `ArenaRuntimeHandle.setPassers?(source)`.

- [ ] Spec: usa `drive` com `base: 'Sprint'`; altura de `terrainHeight`; o modelo só entra pronto e fora do quadro; no máximo 3 corpos guardados; sem sombra; `dispose` libera tudo.
- [ ] Spec: média abaixo de 30 fps por 3 s: ninguém novo entra por 60 s. `actorCount()` e a câmera não os contam.
- [ ] Implementar. Medir com e sem, em luta 5×5: custo de até 2 ms por quadro nesta máquina. Commit.

## Etapa 3: nome, clique e opção

**Arquivos:** modificar `arena-scene.component.{ts,html,css}`, `shared/game-settings.component.{ts,html}`; criar `arena/passers/passer-preference.service.ts` e specs.

- [ ] Spec: nome discreto acima da cabeça, atrás das barras da luta; clicar em online abre o cartão com PM, convite e amizade; offline não reage; arrastar a câmera não abre.
- [ ] Spec: opção "Outros jogadores na arena" ligada por padrão, guardada no navegador; desligada, não lê `looks`.
- [ ] Imagens nas 8 regiões. **Aprovação do usuário.** STATUS, SPEC, `VISUAL_EFFECTS.md` se couber. Build. Commit.
