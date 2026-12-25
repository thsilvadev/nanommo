# Condições antigas de Gambit que continuam paradas

**Status:** dívida técnica aberta
**Área:** `packages/shared/src/battle-engine/legacy-gambit.ts`
**Prioridade sugerida:** baixa
**Levantado em:** 2026-12-23, na revisão final da fundação de progressão

## Resumo

Páginas de Gambit salvas no formato antigo são traduzidas na leitura (`self_hp_below_percent`, `self_sp_below_percent`, `foe_hp_below_percent` e `foe_hp_band`). Três condições não são traduzidas, e o motor não as avalia. Em uma página que o jogador nunca reabriu, essas linhas nunca disparam:

- `foe_element_is`: o editor a converte para `foe_element_weak`, que significa outra coisa (fraqueza, não o elemento do alvo). Por isso o servidor não faz essa troca sozinho.
- `skill_ready`
- `item_in_stock`

## Como resolver

Decidir o que cada uma deve virar (ou se a linha deve ser desativada com aviso) e só então traduzir na leitura.
