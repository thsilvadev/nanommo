# Gambit Cards no celular / toque

**Status:** adiado — o mobile está descontinuado por enquanto (decisão do usuário, 2026-12-21)
**Área:** frontend, `features/play/arena/gambit-cards/`
**Prioridade sugerida:** baixa até o mobile voltar
**Levantado em:** 2026-12-21 (spec `docs/superpowers/specs/2026-12-21-gambit-cards-design.md`, "Mobile findings")

## O problema

As cartas de gambit sobre a arena foram feitas para mouse:

1. **Hover não existe no toque.** A frase da linha aparece ao passar o mouse; no toque, um toque teria de mostrar a frase e também ligar/desligar a linha.
2. **20 cartas no tamanho de ícone ficam apertadas num celular.** O tamanho já encolhe com a quantidade (`--gambit-card-size` usa `cqi` e o número de cartas), mas abaixo de ~28 px o ícone deixa de ser legível e o alvo de toque fica pequeno demais.

## Proposta para quando o mobile voltar

- Toque abre um popover com a frase e um interruptor liga/desliga dentro dele (nada muda com um toque só); toque longo começa o arraste.
- Para páginas longas: encolher com a quantidade, quebrar em duas fileiras, ou juntar linhas idênticas consecutivas numa carta com selo "×2" (juntar também pode valer no desktop se páginas de 20 cartas ficarem poluídas).
