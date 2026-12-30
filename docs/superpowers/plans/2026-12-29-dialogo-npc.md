# Diálogo do NPC: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** tirar a fala do painel e levá-la a uma caixa de RPG acima do chat, com respostas à direita.

**Arquitetura:** o texto letra a letra sai do `VendorPanel` para um `NpcSpeechStore`, lido pela caixa nova e pelo painel. As escolhas continuam no `VendorStore`. A API não muda.

**Tecnologia:** Angular 18.

**Spec:** `docs/superpowers/specs/2026-12-29-dialogo-npc-design.md`; visual: `mockups/2026-12-29-dialogo-npc.html`

## Regras gerais

- Fala em IM Fell English (OFL, arquivo e licença em `public/assets/fonts`), nome em Cinzel. Velocidade atual: 24 ms por letra.
- Independente dos outros planos.
- pt-BR e inglês em `core/locale.service.ts`, uma frase inteira por chave. Nomes de skill em inglês.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.
- Testes da API: `node apps/api/test/<arquivo>` depois de `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Specs: `ng test --watch=false --include=<arquivo>` em `apps/frontend`.
- Cada etapa termina com testes verdes e commit de arquivos explícitos. A última atualiza `STATUS.md` e `SPEC.md`.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Trocar de NPC no meio da fala: a antiga não continua (etapa 1).
- Enter com o diálogo aberto e o foco no chat: envia a mensagem, não escolhe resposta (etapa 2).
- Fala longa em tela baixa: a caixa rola por dentro e não cobre o chat (etapa 2).
- Entrega sem espaço na mochila: o erro aparece na caixa e a quest continua ativa (etapa 3).

## Etapa 1: fala fora do painel

**Arquivos:** criar `apps/frontend/src/app/features/play/npc-dialogue/npc-speech.store.ts` e spec; modificar `components.ts` (`VendorPanel`) e `vendor-panel.html`.
**Produz:** `NpcSpeechStore`: `text`, `shown`, `typing`, `reveal()`; `answers: Signal<DialogueAnswer[]>` com `{id,label,news,run()}`, juntando opções de quest (`select`, oferta, entrega, fechar) e de diálogo.

- [ ] Spec: a ordem de prioridade da fala é a de hoje (`questSpeechOverride`, interação, diálogo, saudação); trocar de NPC recomeça; mesma fala em NPC diferente recomeça.
- [ ] Spec: `answers` cobre cada tipo de `chooseQuestInteraction` e `chooseDialogue`.
- [ ] Implementar; o painel ainda desenha tudo. Rodar `vendor*` e `grind-layout` specs. Commit.

## Etapa 2: a caixa

**Arquivos:** criar `apps/frontend/src/app/features/play/npc-dialogue/npc-dialogue.component.{ts,html,css}` e spec; modificar `map-board.html`, `vendor-panel.html`, `styles.css`.

- [ ] Spec: só aparece na cidade, com NPC e fala; respostas apagadas durante a fala e ativas no fim; clique ou Espaço completa; setas e Enter escolhem; Esc encerra; nenhuma tecla age com `isTypingTarget`.
- [ ] Spec: fica acima do chat aberto ou fechado (`bottomInset`) e não cobre a coluna de botões em 1366 px; em tela estreita as respostas vão para baixo.
- [ ] No painel, sair a fala e as respostas. Botões de loja e craft aparecem desde o início, na mesma posição; o da quest fica inativo até a fala acabar.
- [ ] Imagens com Pajé Piatã, Uncle Phillip e um NPC só de loja. **Aprovação do usuário.** Commit.

## Etapa 3: encerrar, andar e entregar

**Arquivos:** modificar `town-scene.component.ts` (saída nova `groundClicked`), `components.ts`, `vendor-panel.html`, `quests-window.component.ts` e specs.

- [ ] Spec: clicar no chão anda, tira a seleção e volta o seletor; arrastar a câmera não encerra.
- [ ] Spec: escolher no seletor chama o mesmo caminho do clique na cena, inclusive o NPC que passeia (`TOWN_WANDERER_NPC_IDS`). Extrair `walkToNpc(id)` em `TownSceneComponent`.
- [ ] Spec: a janela Quests não tem "Turn in" e não chama `/turn-in`; com itens mostra "Vá entregar os itens ao {name}.", sem itens "Vá falar com {name}."
- [ ] Spec: entregar pelo diálogo mostra a fala final; `QUEST_REWARD_NO_SPACE` aparece na caixa.
- [ ] STATUS, SPEC. Build de produção. Commit.
