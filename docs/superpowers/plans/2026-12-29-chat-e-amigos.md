# Chat e amigos: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** PM, chat de grupo, item no chat, bloqueio, amizade e janela Friends [F].

**Arquitetura:** módulo novo `social` (amigos, bloqueio, trava de popup). O chat atual ganha dois canais em Redis. Tudo que vai a jogadores escolhidos passa por um canal Redis único, `gateway:direct`, que o gateway entrega nas salas `char:<id>`.

**Tecnologia:** NestJS, TypeORM, Redis, Socket.IO, Angular 18 (signals).

**Spec:** `docs/superpowers/specs/2026-12-29-chat-e-amigos-design.md`

## Regras gerais

- Convites de grupo e amizade valem 60 s, sem barra de tempo. Um popup por vez por destinatário.
- Global: 1 mensagem a cada 5 s. PM e Grupo: 1 por segundo. Texto até 200 caracteres, marcas de item incluídas; até 3 itens.
- 100 amigos e 200 bloqueados por personagem. Histórico de PM e Grupo: 40 linhas, 7 dias.
- Quem está bloqueado nunca descobre: convite responde `TARGET_BUSY`, PM responde `TARGET_OFFLINE`.
- Não assinar canais Redis novos por personagem: `setupRedisSubscribers` abre uma conexão para cada um.
- pt-BR e inglês em `core/locale.service.ts`, uma frase inteira por chave. Nomes de skill em inglês.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.
- Testes da API: `node apps/api/test/<arquivo>` depois de `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Specs: `ng test --watch=false --include=<arquivo>` em `apps/frontend`.
- Cada etapa termina com testes verdes e commit de arquivos explícitos. A última atualiza `STATUS.md` e `SPEC.md`.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Dois convites ao mesmo tempo para a mesma pessoa: um popup, um "ocupado" (etapa 2).
- Item vendido ou movido entre o CTRL+clique e o envio: erro claro e o texto continua no campo (etapa 4).
- Sair do grupo com uma mensagem de grupo escrita: não vaza para o Global (etapa 5).
- Rolado para cima com 40 linhas novas chegando: a linha lida não se move (etapa 5).
- Bloquear alguém com linhas já na tela: elas somem na hora (etapa 6).

## Etapa 1: tabelas e bloqueio

**Arquivos:** criar `apps/api/src/database/migrations/1802000000000-SocialGraph.ts`, `database/entities/{friendship,character-block}.entity.ts`, `modules/social/{social.module,social.service,social.controller}.ts`, `apps/api/test/social-blocks.test.js`.
**Tabelas:**
- `character_blocks("blockerId","blockedId","createdAt")`, PK (blockerId, blockedId), índice em blockedId.
- `friendships(id,"requesterId","addresseeId",status CHECK in ('pending','accepted'),"expiresAt","createdAt")`, único em `(least(requesterId,addresseeId), greatest(...))`.
- `global_chat_messages.items jsonb NULL`.
- `party_invites.mode` aceita também `'request'` (usado pelo plano da lista de jogadores).

**Produz:** `SocialService`: `block(me, name)`, `unblock(me, characterId)`, `blocks(me): {characterId,name}[]`, `isBlockedBetween(a, b): Promise<boolean>`, `blockersOf(id): Promise<string[]>`. Rotas `GET|POST /social/blocks`, `DELETE /social/blocks/:id`.

- [x] Teste: bloquear por nome; inexistente dá `CHARACTER_NOT_FOUND`; a si mesmo dá `CANNOT_BLOCK_SELF`; o 201º dá `BLOCK_LIST_FULL`; bloquear duas vezes não falha; bloquear apaga a amizade. A migration lança erro no `down`.
- [x] Ver falhar, implementar, ver passar. Commit.

## Etapa 2: amizade e popup único

**Arquivos:** criar `modules/social/popup-lock.service.ts`, `apps/api/test/social-friends.test.js`; modificar `social.service.ts`, `social.controller.ts`, `modules/party/party.service.ts` (`invite`, `accept`, `cancelInvite`, AutoParty), `modules/gateway/nanommo.gateway.ts`.
**Produz:**
- `PopupLockService.claim(targetId, ref): Promise<boolean>` (`SET popup:<id> ref EX 60 NX`) e `release(targetId, ref)` (só apaga se o valor for `ref`).
- `DirectMessenger.send(characterIds: string[], event: string, payload: object)`, que publica em `gateway:direct`. O gateway assina em `mapPresenceSubscriber` e emite para `char:<id>`.
- `requestFriend(me, name)`, `answerFriend(me, id, accept)`, `removeFriend(me, characterId)`, `friends(me): FriendView[]` com `{characterId,name,level,weaponType,online,mapId}`.
- Rotas `GET|POST /social/friends`, `POST /social/friends/:id/answer {accept}`, `DELETE /social/friends/:id`. Eventos `social:friendRequest {id,name,expiresAt}` e `social:changed`.

- [x] Teste: pedido aceito cria amizade para os dois; recusado ou vencido some; offline dá `TARGET_OFFLINE`; já amigos dá `ALREADY_FRIENDS`; o 101º, de qualquer lado, dá `FRIEND_LIST_FULL`; pedidos cruzados viram amizade.
- [x] Teste: convite de grupo e de amizade simultâneos: um passa, o outro dá `TARGET_BUSY`. Responder solta a trava. Convite que falha numa regra também solta. Bloqueado recebe `TARGET_BUSY`. AutoParty não usa a trava e pula pares bloqueados.
- [x] Implementar. Rodar os testes `party-*.test.js`. Commit.

## Etapa 3: PM e grupo no servidor

**Arquivos:** criar `modules/chat/private-chat.service.ts`, `apps/api/test/chat-private-group.test.js`; modificar `chat.service.ts`, `chat.controller.ts`, `nanommo.gateway.ts` (`handleChatSend`).
**Produz:** `chat:send` recebe `{channel:'global'|'whisper'|'party', message, target?, items?: string[]}`. As linhas ganham `targetName?`, `targetCharacterId?` e `items?`. Chaves `chat:whisper:<characterId>` e `chat:party:<partyId>`. `GET /chat/history/whisper|party`.

- [x] Teste: o PM chega aos dois lados e a mais ninguém; offline dá `TARGET_OFFLINE` e nada é gravado; nome sem diferenciar maiúsculas; PM a si mesmo dá `CANNOT_WHISPER_SELF`; grupo sem grupo dá `NOT_IN_PARTY`; quem saiu não lê o histórico; filtro de linguagem e limites por canal.
- [x] Teste: no Global, a emissão usa `.except(blockersOf(sender))` nas salas `char:`; o histórico de quem bloqueou não traz o bloqueado; no grupo, o bloqueio também vale.
- [x] Implementar. Rodar `grind-monster-expansion-chat-journal` e `craft-announcements`. Commit.

## Etapa 4: item na mensagem

**Arquivos:** criar `modules/chat/chat-items.ts`, `apps/api/test/chat-items.test.js`; modificar `chat.service.ts`, `private-chat.service.ts`, `chat-history.service.ts`.
**Produz:** `resolveChatItems(characterId, message, rowIds): Promise<ChatItem[]>`, com `ChatItem = {itemId, instanceData}`. O texto traz as marcas `[[0]]`, `[[1]]`, `[[2]]`; a posição é o índice em `items`.

- [x] Teste: item da mochila e item vestido passam com `instanceData` real; item de outro personagem ou inexistente dá `CHAT_ITEM_GONE`; mais de 3 dá `TOO_MANY_CHAT_ITEMS`; marca sem item correspondente é recusada; vender depois não muda a linha gravada.
- [x] Implementar e commit.

## Etapa 5: o chat na tela

**Arquivos:** criar `apps/frontend/src/app/features/play/chat/{chat-draft.store,chat-command,chat-line.component}.ts` e specs; modificar `idle-chat.component.{ts,html,css}` e spec.
**Produz:**
- `parseChatCommand(text): {kind:'whisper',target,body}|{kind:'reply',body}|{kind:'block',name}|null`.
- `ChatDraftStore`: `text`, `items`, `channel: 'global'|'party'`, `addItem(row)`, `whisperTo(name)`, `lastWhisperFrom`.
- `app-chat-line`: troca as marcas pelo nome do item, com `app-item-tooltip` ao passar o mouse ou focar.

- [x] Spec: `/pm Ana` com espaço no fim deixa o campo rosa; `/pm` sozinho não; `/r` sem PM recebido avisa; os comandos `/sleep` e de GM seguem iguais.
- [x] Spec: a escolha Global/Grupo só existe em grupo. Ao sair do grupo volta para Global e, se havia texto para o grupo, ele fica no campo e o envio espera nova confirmação do canal.
- [x] Spec: rolado para cima, erro do System e 40 linhas novas não mudam `scrollTop` da linha lida; aparece "novas mensagens ↓"; no fim da lista, segue descendo. As linhas não são cortadas enquanto se lê acima (teto de 200).
- [x] Spec: apagar parte do nome de um item remove o item inteiro do rascunho; `CHAT_ITEM_GONE` mantém o texto.
- [x] Implementar e commit.

## Etapa 6: cliques, janela Friends e Guia

**Arquivos:** criar `core/social.store.ts`, `features/social/friends-window.component.ts` e specs, `assets/ui/window-friends.svg`; renomear `party-invite-popup.component.ts` para `social-popup.component.ts`; modificar `windows/game-window-defs.ts`, `components.ts` (`onItemClick`), `inventory-grid.html`, os itens vestidos em `character-summary`, `town-player-card.component.ts`, `guide-content.ts`.
**Produz:** `SocialStore`: `friends`, `blocks`, `request`, `addFriend(name)`, `answer(accept)`, `block(name)`, `unblock(id)`, `isBlocked(id)`.

- [x] Spec: CTRL+clique põe o item no texto, sem enviar e sem abrir o menu; SHIFT+clique divide a pilha; "Mostrar no chat" aparece para todo item, inclusive de quest; item vestido também funciona.
- [x] Spec: F abre Friends, mas não digitando; online primeiro; offline sem PM; a aba Block só tem nomes, campo e desbloquear; bloquear some com as linhas do chat na hora.
- [x] Spec: o popup mostra grupo ou amizade com os segundos restantes e sem barra; `TARGET_BUSY` vira a linha "Fulano está ocupado. Tente de novo em instantes."
- [x] Guia: tópico "Atalhos" em Primeiros passos, lendo as teclas de `GAME_WINDOW_DEFS`.
- [x] Implementar. Conferir com dois navegadores no `pnpm dev:local` (PM, grupo, item +10, bloqueio, dois convites): **falta**, Docker desligado aqui; visto em imagem com dados de exemplo. Build de produção. SPEC 12.3, STATUS, ENGINEERING_NOTES (`gateway:direct`). Commit.
