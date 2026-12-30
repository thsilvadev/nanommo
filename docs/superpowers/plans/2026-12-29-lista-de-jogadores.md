# Lista de jogadores do mapa: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** botão "Players in map" que abre a lista, com PM e convite de grupo.

**Arquitetura:** um serviço lê os jogadores do mapa direto do PostgreSQL e o online do Redis. O pedido ao líder reaproveita `party_invites` com `mode='request'`: `inviterId` é o líder e `candidateId` é quem pede, então `tryAccepted` não muda.

**Tecnologia:** NestJS, Angular 18.

**Spec:** `docs/superpowers/specs/2026-12-29-lista-de-jogadores-design.md`

**Depende de:** chat e amigos (PM, bloqueio, trava de popup e a migration que aceita `'request'`).

## Regras gerais

- Só o mapa do próprio personagem, até 100 linhas. Sem assistir lutas.
- O número conta você: nunca é 0. Com 1, apagado e sem clique.
- pt-BR e inglês em `core/locale.service.ts`, uma frase inteira por chave. Nomes de skill em inglês.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.
- Testes da API: `node apps/api/test/<arquivo>` depois de `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Specs: `ng test --watch=false --include=<arquivo>` em `apps/frontend`.
- Cada etapa termina com testes verdes e commit de arquivos explícitos. A última atualiza `STATUS.md` e `SPEC.md`.

## Pontos de atenção (cada um ganha teste na etapa dona)

- O líder sai do grupo ou do mapa com o pedido aberto: o pedido é cancelado, sem entrar em grupo errado (etapa 2).
- Quem pediu entra em outro grupo antes da resposta: cancelado (etapa 2).
- Trocar de mapa com a lista aberta: fecha, sem mostrar o mapa anterior (etapa 3).
- Pessoa fica offline com a lista aberta: os botões somem na leitura seguinte e o convite dá aviso (etapa 3).

## Etapa 1: leitura

**Arquivos:** criar `modules/presence/map-players.service.ts`, `apps/api/test/map-players.test.js`; modificar `modules/map/map.controller.ts`.
**Produz:** `GET /maps/current/players → {mapId, players: MapPlayer[]}`; `MapPlayer = {characterId,name,level,weaponType,online,partyId,partyLeaderId,partySize}` em `packages/shared/src/types`.

- [ ] Teste: sem o próprio e sem quem ele bloqueou; quem está em transição de mapa não aparece; online antes de offline, grupos juntos, depois nível; 100 no máximo. A rota vem antes das rotas com `:mapId`.
- [ ] Implementar e commit.

## Etapa 2: pedido ao líder

**Arquivos:** modificar `party.service.ts` (`invite`, `accept`, `cancelInvite`, vencimento) e `party.controller.ts`; criar `apps/api/test/party-join-request.test.js`.
**Produz:** `requestJoin(requesterId, memberId, requestId)` em `POST /party/requests {characterId}`; evento `party:joinRequest` ao líder.

- [ ] Teste: o líder recebe e só ele aceita; quem pediu não consegue aceitar; líder offline dá `PARTY_LEADER_OFFLINE`; grupo cheio dá `PARTY_FULL`; mapas diferentes dão `PARTY_SAME_MAP_REQUIRED`; quem já tem grupo dá `ALREADY_IN_PARTY`; líder com popup dá `TARGET_BUSY`; recusa e vencimento avisam quem pediu.
- [ ] Teste: convite comum em mapa de grind funciona. Rodar todos os `party-*.test.js`. Commit.

## Etapa 3: botão e painel

**Arquivos:** criar `apps/frontend/src/app/features/play/players/{players-button,players-panel}.component.ts` e specs, `core/map-players.store.ts`, `assets/ui/{players,handshake}.svg`; modificar `map-board.html`, `map-board.css`, `components.ts` (`playersInMap`), `social-popup.component.ts`, `first-trip-hint.component.ts` (posição).
**Produz:** `inviteState(player, me): 'invite'|'request'|'disabled'` com o motivo; o `handshake.svg` segue a referência do usuário (duas mãos que se seguram, traço de gravura).

- [ ] Spec: 0 ou ausente mostra 1; 1 é apagado e não abre; 2 acende; funciona na cidade e no grind.
- [ ] Spec: offline cinza e sem botões; balão preenche `/pm Nome `; os três estados do aperto de mãos; clique fora e Esc fecham; relê quando `map:presence` muda e a cada 10 s aberto, nunca fechado.
- [ ] Spec: o popup do líder diz "Fulano quer entrar no grupo".
- [ ] Imagem do botão e da lista em 1920 e 1366 px, cidade e grind. **Aprovação do usuário.**
- [ ] Card da cidade com PM, amizade e bloquear. STATUS, SPEC. Build de produção. Commit.
