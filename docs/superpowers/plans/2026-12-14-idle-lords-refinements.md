# Refinamentos Idle Lords — plano de implementação

> Execução nativa (o Thiago saiu e pediu para trabalhar sem parar); revisão do branch inteiro no fim.

**Goal:** implementar os blocos A (Sierra), B (interface/câmera do torneio) e C (regras/dados do torneio) do design.

**Spec:** `docs/superpowers/specs/2026-12-14-idle-lords-refinements-design.md` (a seção "Respostas finais" prevalece).

**Branches:** `feat/idle-lords-refines` (B + C, commits separados) e `feat/sierra-refines` (A), ambos a partir de `develop`.

## Global Constraints

- `HOUSE_BET_ST = 20`, num lugar só (`tournament-settlement.ts`), exportado.
- Resultado da partida: 15 s. Sino: `America/Sao_Paulo`, uma badalada por hora (formato 12 h, 0 h → 12).
- Atributos: base 5, nada abaixo; restante uniforme sobre composições (barras e estrelas, Mulberry32, mesma seed).
- Diet de cortesia: 3 comidas distintas `type: food`, nível 3, ativas a luta toda.
- Migrations escritas, não executadas. Nada de push/deploy. Textos en/pt. Stage só arquivos explícitos.

## Review Focus

1. Aposta concorrente de jogador × retirada da casa no mesmo lado: a casa nunca fica num lado com jogador no acerto.
2. Retry do acerto com casa: idempotente (casa não paga duas vezes).
3. Setup salvo com item vendido entre salvar e sortear: sai sem erro.
4. Câmera automática sem eventos de dano (início, sudden death sem ninguém batendo): volta ao quadro geral, sem NaN.
5. Rankings com bots e com time campeão sem jogador: bots fora do ranking de jogadores.

## Tarefas

### C1 — Atributos sem viés
- `apps/api/src/modules/tournament/tournament-attributes.ts`: trocar o laço ponto a ponto por composição uniforme
  (sortear 5 divisores distintos em `remaining + 5` posições). Teste: `apps/api/test/tournament-attributes.test.js`
  (soma 490+30, mínimo 5, determinismo, garantias preservadas, ≥1 atributo ≥ 300 em ~2–9% de 4000 seeds).

### C2 — Aposta da casa + mínimo + resultado 15 s + apostas públicas
- `tournament-settlement.ts`: `settlePool(bets, winner, rakeBps, house?)` onde `house: { a: boolean; b: boolean }`
  diz em que lados a casa está (lados sem jogador). Retorna também `houseLoss` (ST criados) e
  `houseGain` (ST destruídos). Regras do design + respostas finais. Teste em `tournament-settlement.test.js`.
- `tournament.service.ts` `settle()`: lados da casa = lados sem aposta de jogador no fechamento; casa contra casa = nada;
  intervalo 15 s; `view()` expõe `bets` com `{side, amount}` agregados incluindo a casa e, após `settled_at`,
  `ledger: [{name, side, amount, payout}]` + linha da casa.

### C3 — Setup salvo (Build setup) + Diet de cortesia
- Migration `TournamentSetup`: tabela `tournament_setups(character_id uuid PK FK, gear jsonb, courtesy jsonb, diet jsonb,
  updated_at)`; copia `tournament_courtesy` existente.
- Service: `getSetup(characterId)`, `saveSetup(characterId, {gear, courtesy, diet, lock?})` — valida como `prepare()`;
  se o personagem estiver numa preparação aberta e sem lock, aplica também ao roster (uma fonte só). `lock` só na
  janela. `start()` parte do setup salvo (gear filtrado pelo que existe). Auto-lock usa o setup salvo.
- `courtesyDiet(data, ids)` em `tournament-loadout.ts` → `foodBuffs`/`dietLevelByFood` no snapshot, nível 3,
  `remainingTicks` acima da duração máxima. Default: 3 comidas de maior regen total.
- Endpoints `GET/PUT /tournament/setup`. Rotas antigas `prepare` continuam (compat) delegando ao novo.

### C4 — Rankings
- Migration `TournamentTitles`: `tournament_titles(id, tournament_id, team_key, kind 'title'|'defense', at timestamptz,
  player_ids uuid[], names jsonb)` + backfill a partir de `tournaments` completados.
- Grava linha ao final (`title` para campeão novo, `defense` quando `idle-lords` vence). `GET /tournament/rankings`.

### C5 — Testes de área e skills equipadas
- Teste: Fire Blast e Heavy Swing atingem vários personagens num 5v5 (adapter do torneio); `tournamentActor` não
  inclui skill de arma não equipada.

### B1 — Abas e Build setup
- `tournament.component.*`: abas Live / Build setup / Rankings. A edição sai do Live para um componente
  `tournament-setup.component.ts` (gear, cortesia, diet, Gambit, cadeado). Live na preparação mostra só os times
  com cadeado.

### B2 — Live: apostas centradas, resultado 15 s com ledger, tooltips do modal do header, skills só da arma equipada.

### B3 — Câmera: seletor Auto/Seguir (grind + torneio), clique para seguir, localStorage, câmera automática por dano.

### B4 — Números de dano sem sobreposição.

### A1–A6 — Sierra: chão, meio-fio, moinho, bug do zoom, sino na igreja com badaladas, cata-vento.

Cada tarefa termina com seus testes e um commit; `STATUS.md` no fim de cada branch.
