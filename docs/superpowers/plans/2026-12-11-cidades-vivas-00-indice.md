# Cidades vivas + UI: índice das 12 sessões

Design: `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md`. Cada sessão tem o próprio plano, que deve ser executado numa sessão nova, um por vez, na ordem abaixo. A coluna "depende de" lista o que precisa estar mesclado antes.

| # | Plano | Depende de | Observação |
|---|---|---|---|
| S1 | `2026-12-11-cidades-vivas-s01-ui-rapida.md` | — | Só frontend. |
| S2 | `2026-12-11-cidades-vivas-s02-lojinha.md` | — | Migração escrita, não executada. |
| S3 | `2026-12-11-cidades-vivas-s03-ilustracoes-pipeline.md` | — | Termina entregando `tools/item-illustrations/prompts.md` ao usuário. |
| S4 | `2026-12-11-cidades-vivas-s04-ilustracoes-import.md` | S3 + as 12 folhas geradas pelo usuário | Revisão interativa. |
| S5 | `2026-12-11-cidades-vivas-s05-base-cidades.md` | — | Cria a ferramenta de prints das cidades, usada por todas as sessões seguintes. |
| S6 | `2026-12-11-cidades-vivas-s06-interiores-outpost.md` | S5 | |
| S7 | `2026-12-11-cidades-vivas-s07-kwaioua.md` | S5, S6 | |
| S8 | `2026-12-11-cidades-vivas-s08-sierra.md` | S5, S6 | O Smashing Spree precisa continuar cabendo 500 vasos. |
| S9 | `2026-12-11-cidades-vivas-s09-caelum-layout.md` | S5, S6, S8 | |
| S10 | `2026-12-11-cidades-vivas-s10-caelum-muralha.md` | S9 | Muda o protocolo de movimento (com change no OpenSpec). |
| S11 | `2026-12-11-cidades-vivas-s11-fauna-galinha-cachorro.md` | S6, S8 | |
| S12 | `2026-12-11-cidades-vivas-s12-fauna-gato-araras-macaco.md` | S11, S7, S9 | |

## Para abrir uma sessão

Cole numa sessão nova, trocando o número:

> Execute o plano `docs/superpowers/plans/2026-12-11-cidades-vivas-s0N-….md` (design em `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md`). Trabalhe num branch próprio a partir de `develop`.

## Regras que valem para todas

- Nada de migração executada nem deploy sem pedido explícito.
- `debug-logs/` é ignorado pelo git: prints servem só para revisão.
- A árvore de trabalho é compartilhada: faça `git add` só dos arquivos alterados, pelo caminho.
- Toda sessão termina com uma entrada no `STATUS.md` que diga exatamente o que foi validado.
