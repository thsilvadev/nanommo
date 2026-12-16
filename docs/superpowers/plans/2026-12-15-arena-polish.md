# Arena do torneio: acabamento — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o acabamento da arena do torneio (15 itens do design): espadão, letreiro da rádio, noite com lua e amanhecer, ringue 10×10, som com a aba escondida, Double Attack com dois golpes, equipamento no desfile, ícone de desarmado, maestria do grind, túnica dos bots, timer e bombas na morte súbita, e "Gear influence" no card.

**Architecture:** As regras de combate novas (morte súbita aos 240 s, bombas) entram no motor compartilhado (`packages/shared/src/battle-engine/group-simulator.ts`) sob `tournamentRulesVersion: 2`. A versão 1 (raios aos 300 s) continua para os replays. A API do torneio monta a maestria a partir do grind, a túnica dos bots, `showcaseGear` e `gearInfluence`. O frontend (Angular 18 + three.js) faz a pose, o espelho do golpe, o estádio, os efeitos, o HUD, o letreiro e o áudio.

**Tech Stack:** pnpm monorepo, TypeScript, NestJS 10 (API), Angular 18 + three.js (frontend), Karma/Jasmine (frontend), scripts Node com `node:assert` (API e motor).

**Spec:** `docs/superpowers/specs/2026-12-15-arena-polish-design.md` (leia antes de cada tarefa; os números de item do design são citados como "design §N").

## Como trabalhar

- Worktree: `/home/thiagopereira/Documents/Projetos/nanommo/.claude/worktrees/arena-polish`, branch `worktree-arena-polish` (saída da `develop`). Commit a cada tarefa; **nunca** dar push, merge, deploy ou rodar migration.
- Motor e API: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`, depois `node apps/api/test/<arquivo>.test.js` (os testes usam `packages/shared/dist` e `apps/api/dist`; dist velho é teste velho).
- Frontend com WebGL por software: `cd apps/frontend && npx ng test --karma-config ../../.superpowers/karma-gl.conf.js --include='src/app/<caminho>.spec.ts'` (a config já está em `.superpowers/`, excluída do git). Sem WebGL: `npx tsc -p tsconfig.spec.json --noEmit`.
- Prints: `node tools/arena-assets/preview/shoot-arena.mjs <saida> <shot…>` (Chromium em `/snap/bin/chromium`; shots em `tools/arena-assets/preview/arena-entry.ts`). Prints vão para `debug-logs/arena-polish/` (ignorado pelo git).
- Build final: `pnpm --filter @nanommo/frontend build --configuration production` (avisos de CSS budget/CommonJS são conhecidos).
- Se o disco encher no build, apague o `.angular` **desta** worktree.

## Global Constraints

- Combate: tick fixo de 500 ms; converter segundos com `secondsToBattleTicks`; nada de `Math.random()` no motor (só `Mulberry32` com semente).
- `tournamentRulesVersion: 1` precisa dar o mesmo resultado de antes, evento por evento (replays). As regras novas só valem com `2`.
- Morte súbita v2: **240 s** (tick 480). Bombas: primeira **1 s** depois do início; intervalos seguintes **28, 14, 7, 4, 2, 1 s** e daí em diante **1 s**; explosão **3 s** (6 ticks) depois de pousar; **350 de dano puro** em 3×3; empurrão de **2 casas**.
- Relógio da luz: dia até **90 s**, pôr do sol **90–150 s**, noite **150–210 s**, amanhecer **210–240 s**, dia depois de 240 s.
- Bots: só `equip_body_magic_t1` (Scholar's Tunic), sem `instanceData`.
- Maestria do jogador: a mesma regra do snapshot do grind (`battle.service.ts` ~l.463): para cada categoria, `rank = max(0, floor(Number(skillRanks[id] ?? 0)))`, só para skills de `data.getSkillsForWeapon(categoria)`. O design fala em "ocultos/descontinuados", mas o grind não filtra isso; vale o grind, uma regra só.
- Textos novos em en e pt no `locale.service.ts`: `Gear influence:` → `Influência do equipamento:`; `Sudden death` → `Morte súbita`; `Unarmed` já existe; `← Grind` é igual nas duas línguas (a chave `Back to Grind` sai).
- Letreiro: `♫ {álbum} - {título}`, vindo de `https://rainwave.cc/api4/info?sid=1` (`sched_current.songs[0].albums[0].name`, `.title`, `sched_current.end`).
- Regra do repositório: todo evento de batalha novo vem com receita em `vfx-recipes.ts` (`node scripts/validate-visual-effects.js` precisa passar).
- Sons novos só entram depois da aprovação do usuário (Task 12).

## Review Focus

1. **Replay de partida antiga** (`tournamentRulesVersion: 1`) depois da mudança: precisa dar os mesmos eventos de antes. Teste na Task 1.
2. **Bomba empurrando para uma casa ocupada ou para fora da grade:** o lutador para na última casa livre, e nunca dois vivos ficam na mesma casa. Teste na Task 1.
3. **Jogador sem nenhuma linha em `weapon_proficiencies`** (personagem novo): maestria vazia, Gambit padrão só com poções e ataque, sem erro. Teste na Task 2.
4. **API do Rainwave fora do ar ou lenta** (timeout, JSON inesperado): o letreiro some, nada quebra e as consultas não disparam em loop. Teste na Task 10.
5. **Aba escondida por minutos e de volta:** nenhum som toca duas vezes, e a música não reinicia a conexão a cada volta. Teste na Task 11.

---

### Task 1: Motor — morte súbita aos 240 s e bombas (`tournamentRulesVersion: 2`)

**Files:**
- Modify: `packages/shared/src/types/group-battle.ts` (`tournamentRulesVersion?: 1 | 2`)
- Create: `packages/shared/src/battle-engine/tournament-bombs.ts` (funções puras)
- Modify: `packages/shared/src/battle-engine/group-simulator.ts` (~l.35–40 e o bloco dos raios ~l.286)
- Modify: `packages/shared/src/index.ts` (exportar)
- Modify: `apps/api/src/modules/tournament/tournament.service.ts:166` (`tournamentRulesVersion: 2`)
- Test: `apps/api/test/tournament-bombs.test.js` (novo); `apps/api/test/tournament-battle.test.js` continua passando sem mudança

**Interfaces:**
- Produces (exportados de `@nanommo/shared`):
  - `TOURNAMENT_SUDDEN_DEATH_SECONDS: Record<1 | 2, number>` = `{ 1: 300, 2: 240 }`
  - `TOURNAMENT_BOMB_GAPS_SECONDS = [1, 28, 14, 7, 4, 2] as const` (depois disso, 1 s para sempre)
  - `TOURNAMENT_BOMB = { fuseSeconds: 3, damage: 350, radius: 1, pushCells: 2 } as const`
  - `tournamentBombLandTicks(suddenDeathTick: number, throughTick: number): number[]`
  - `bombPushTarget(bomb: GridPosition, unit: GridPosition, occupied: ReadonlySet<string>, pickDirection: () => [number, number]): GridPosition`
- Eventos novos (o frontend usa nas Tasks 8 e 9):
  - `tournament_bomb_land`: `payload = { type: 'action', bombId: number, cell: GridPosition, explodesAtTick: number }`.
  - `tournament_bomb_explode`: um evento por atingido, `actorId` = o atingido, `payload = { type: 'action', bombId, cell, damage: 350, damageType: 'pure' }`. Depois dele vem o `move` com `reason: 'push'` quando a posição mudou.
  - Os dois são registrados com um ator sintético `{ id: 'stadium', team: 'none' }` no `land`. Ajustar `actorEvent` só o necessário e conferir que `arena-actions.ts`/`DAMAGING` ignora ator desconhecido.

- [ ] **Step 1: Escrever o teste que falha** — `apps/api/test/tournament-bombs.test.js` (mesmo cabeçalho de `tournament-battle.test.js`). Asserções:
  - `tournamentBombLandTicks(480, 620)` deep-equals `[482, 538, 566, 580, 588, 592, 594, 596, 598, 600, …]` até 620 (de 2 em 2 depois de 594).
  - Com `tournamentRulesVersion: 2` e atores que não se matam (`atk: 1`), nenhum evento `tournament_lightning`; o primeiro `tournament_bomb_land` está no tick 482; cada `tournament_bomb_explode` está em `explodesAtTick` = pouso + 6, com `damage` 350.
  - Todo explodido estava, no tick da explosão, a distância de Chebyshev ≤ 1 da `cell`.
  - Depois de cada explosão, nenhum par de vivos divide casa, e toda posição é válida (`row`/`column` em 0..9).
  - `bombPushTarget({row:5,column:5}, {row:5,column:6}, new Set(), …)` → `{row:5,column:8}`; com `5:7` ocupada → `{row:5,column:6}` (não anda); na borda `{row:5,column:9}` → fica.
  - Casa do centro: usa `pickDirection`.
  - Mesma semente → `JSON.stringify(events)` idêntico em duas execuções; `replayBattleV2` até um tick no meio da morte súbita dá os mesmos eventos que a simulação até ali.
  - Versão 1 inalterada: rodar o fixture de `tournament-battle.test.js` com `tournamentRulesVersion: 1` e conferir que o primeiro raio continua no tick 600.
- [ ] **Step 2: Rodar e ver falhar** — build shared+api; `node apps/api/test/tournament-bombs.test.js` → falha (`tournamentBombLandTicks is not a function`).
- [ ] **Step 3: Implementar.** Em `group-simulator.ts`:
  - `suddenDeathTick = secondsToBattleTicks(TOURNAMENT_SUDDEN_DEATH_SECONDS[version])`;
  - os raios rodam só se a versão for 1;
  - na versão 2, a cada tick de pouso, sortear a casa com `new Mulberry32(`${input.seed}:bomb:${n}`)`, linha e coluna 0..9; registrar o `land` e guardar a bomba pendente;
  - no `explodesAtTick`, **antes** das ações do tick e logo depois do bloco onde hoje estão os raios: dano em quem está vivo na área, na ordem de `units`; `death()` em quem zerar;
  - depois, empurrões em ordem de distância decrescente do centro, para quem está na borda da área sair antes e abrir espaço; `interruptCast(unit, 'displaced')` e o evento `move` com `reason: 'push'`, como na l.202;
  - a direção da casa do centro vem de `new Mulberry32(`${input.seed}:bomb:${n}:push:${unit.id}`)`, uma das 8 direções;
  - atualizar `durationTicks` como faz o bloco dos raios.
- [ ] **Step 4: Rodar e ver passar** — `tournament-bombs`, `tournament-battle`, `tournament-area-skills`, `blinkstrike-landing`, `cast-interruption` passam.
- [ ] **Step 5: Commit** — `feat(tournament): sudden death at 240 s with bombs from the stands (rules v2), lightning kept for v1`.

### Task 2: API — maestria do grind, túnica dos bots, `showcaseGear` e `gearInfluence`

**Files:**
- Modify: `apps/api/src/modules/tournament/tournament-loadout.ts`
- Modify: `apps/api/src/modules/tournament/tournament-attributes.ts`
- Modify: `apps/api/src/modules/tournament/tournament.service.ts` (sorteio ~l.120–140; salvar/travar ~l.425–445; fechamento ~l.205–225; `publicFighter` ~l.481)
- Test: `apps/api/test/tournament-grind-mastery.test.js` (novo), `apps/api/test/tournament-gear-influence.test.js` (novo); `tournament-attributes`, `tournament-default-gambits` e `tournament-draw` continuam passando

**Interfaces:**
- Produces:
  - `grindTournamentMastery(data: DataService, rows: Array<{ weaponType: string; level: number; skillRanks?: Record<string, unknown> }>): TournamentMastery[]` (regra do grind nas Global Constraints)
  - `BOT_BODY_ITEM = 'equip_body_magic_t1'`; `botGear(botIndex: number): TournamentGear[]` → arma de `BOT_WEAPONS` + `{ id: 'bot-body', itemId: BOT_BODY_ITEM, slot: 'body' }`
  - `reservedAttributePoints(bonuses: Partial<TournamentAttributes>): TournamentAttributes`: a parte de `tournamentAttributes` que reserva os bônus com o corte proporcional a 490. `tournamentAttributes` passa a usá-la, com resultado idêntico.
  - `gearInfluence(gear: TournamentGear[]): Partial<TournamentAttributes>`: soma `instanceData.rolledAttribute`/`rolledValue` como `tournamentActor` faz hoje e devolve `reservedAttributePoints(...)` só com as chaves > 0. `tournamentActor` passa a usar `gearInfluence` para `guaranteed`.
  - `TournamentFighter.showcaseGear?: Array<{ slot: string; itemId: string }>`, gravado no sorteio a partir do `gear` e nunca atualizado.
  - Na visão pública: `gearInfluence` vai junto com `gear` (mesma regra `visibleBuild`); `showcaseGear` vai só quando `prep && !visibleBuild`.

- [ ] **Step 1: Escrever os testes que falham.**
  - `tournament-grind-mastery`:
    - `grindTournamentMastery(data, [{ weaponType: 'sword', level: 4, skillRanks: { power_strike: 3, ghost: 2, swordsmanship: '1.9' } }])` → `[{ category: 'sword', level: 4, ranks: { power_strike: 3, swordsmanship: 1 } }]` (usar ids reais de `skill_trees.json` e um id falso);
    - `[]` → `[]`;
    - `fighterDefaultGambits(data, gear, [])` dá só poções + ataque;
    - `botGear(0)` contém `equip_body_magic_t1` no slot `body` e não tem `instanceData`.
  - Teste de contrato no fonte, no estilo dos testes do repo, que leem o `.ts`: `tournament.service.ts` não chama mais `rollTournamentMastery` para jogador, só no ramo do bot; e o caminho de salvar/travar e o de fechamento chamam `grindTournamentMastery`.
  - `tournament-gear-influence`:
    - `gearInfluence([{ itemId:'x', slot:'body', instanceData:{ rolledAttribute:'STR', rolledValue: 12 } }, { …rolledAttribute:'dex', rolledValue: 4 }])` deep-equals `{ str: 12, dex: 4 }`;
    - sem `instanceData` → `{}`;
    - bônus somando 980 → valores somam 490;
    - `tournamentAttributes(b, seed)` igual ao valor de antes para 3 sementes fixas (gravar o esperado rodando a versão antiga antes de mexer).
- [ ] **Step 2: Rodar e ver falhar** (build api; os dois testes novos falham por função inexistente).
- [ ] **Step 3: Implementar.**
  - No sorteio:
    - jogador → `grindTournamentMastery` das linhas de `weapon_proficiencies` (buscar `level` e `skillRanks`);
    - bot → `rollTournamentMastery` como hoje e `botGear(botIndex)`;
    - `showcaseGear = gear.map(({ slot, itemId }) => ({ slot, itemId }))`.
  - Ao salvar/travar e no fechamento, para jogadores ainda destravados: reler `weapon_proficiencies` e recalcular `fighter.mastery` **antes** de `fighterDefaultGambits`/`gambitAlert`.
- [ ] **Step 4: Rodar e ver passar**: os dois testes novos, `tournament-attributes`, `tournament-default-gambits`, `tournament-draw`, `tournament-gambit-skill-validation`. O `tournament-lifecycle.postgres` só roda com Postgres de pé; se não houver, dizer no STATUS.
- [ ] **Step 5: Commit** — `feat(tournament): players fight with their Grind Mastery; bots wear a Scholar's Tunic; showcase gear and gear influence in the public view`.

### Task 3: Card do lutador — "Gear influence" e ícone de desarmado

**Files:**
- Create: `apps/frontend/assets/ui/weapon-types/unarmed.svg` (punho fechado; copiar `viewBox`, `stroke-width`, `stroke-linecap`/`linejoin` e `fill="none"` de `sword.svg`)
- Modify: `apps/frontend/src/app/shared/weapon-type-icon.ts` (incluir `'unarmed'`)
- Modify: `tournament-unit-card.component.{ts,html,css}` e o tipo do lutador no frontend (`gearInfluence?: Partial<Record<'str'|'agi'|'dex'|'vit'|'int'|'luk', number>>`)
- Modify: `apps/frontend/src/app/core/locale.service.ts`
- Test: `tournament-unit-card.component.spec.ts`

**Interfaces:**
- Consumes: `gearInfluence` da Task 2.
- Produces: `weaponTypeIcon('unarmed') === '/assets/ui/weapon-types/unarmed.svg'`.

- [ ] **Step 1: Escrever os testes que falham.**
  - Com `gearInfluence: { str: 12, dex: 4 }`, o card expandido tem `.gear-influence` com título `Gear influence:` e itens com os textos `STR +12` e `DEX +4`, nessa ordem (ordem fixa STR, AGI, DEX, VIT, INT, LUK).
  - Com `{}`, mostra `—`. Sem o campo (build escondida), não existe `.gear-influence`.
  - Sem armas, `.weapons img[data-weapon-type="unarmed"]` existe, com `title` "Unarmed" e nenhum texto `.weapon`.
- [ ] **Step 2: Rodar e ver falhar** (karma, `--include` do spec do card).
- [ ] **Step 3: Implementar.**
  - `.build` vira uma grade de 2 colunas: as linhas atuais à esquerda; à direita, um `<aside class="gear-influence">` que ocupa todas as linhas (`grid-row: 1 / -1`), alinhado ao topo, com a mesma fonte das `.attributes`.
  - Abaixo de ~380 px de largura do card (container query ou `@media` do painel), o bloco desce para o fim.
  - No `@empty` das armas, usar o ícone.
- [ ] **Step 4: Rodar e ver passar**; print do card com a API simulada, como em `debug-logs/tournament-header-weapon-icons/`, salvo em `debug-logs/arena-polish/card.png`, e conferir visualmente que preenche o espaço da imagem do usuário.
- [ ] **Step 5: Commit** — `feat(tournament): gear influence column and clenched-fist Unarmed icon on fighter cards`.

### Task 4: Desfile da preparação com equipamento

**Files:**
- Modify: `apps/frontend/src/app/features/play/tournament/prep-showcase.ts` (`ShowcaseFighter.showcaseGear`, `showcaseLoadout`)
- Modify: `tournament-showcase.component.ts`, se ele montar o lutador sem passar pelo `showcaseLoadout`
- Test: `prep-showcase.spec.ts`, `tournament-showcase.component.spec.ts`

**Interfaces:**
- Consumes: `showcaseGear` da Task 2; `weaponTypeIcon('unarmed')` da Task 3.

- [ ] **Step 1: Escrever os testes que falham.**
  - `showcaseLoadout({ showcaseGear: [{slot:'body',itemId:'equip_body_magic_t1'},{slot:'mainHand',itemId:'equip_knife'}] }, item)` → `equipment.body === 'equip_body_magic_t1'`, `hands.main === 'dagger'`.
  - Com `gear` presente, `gear` ganha de `showcaseGear`.
  - Sem nenhum dos dois, o fallback de hoje (arma comum da maestria principal).
  - No componente, um lutador sem arma mostra o ícone de punho onde hoje mostra o ícone da arma.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** (`fighter.gear?.length ? gear : fighter.showcaseGear?.length ? showcaseGear : fallback`).
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** — `feat(tournament): the preparation showcase dresses every fighter (opponents in their draw-time gear)`.

### Task 5: Espadão — golpe contínuo, braços, torção e lâmina por fora da coxa

**Files:**
- Modify: `apps/frontend/src/app/shared/character-viewer/greatsword-pose.ts`
- Modify: `tools/arena-assets/preview/arena-entry.ts` (shots novos)
- Test: `apps/frontend/src/app/shared/character-viewer/greatsword-pose.spec.ts` (existente; acrescentar)

**Interfaces:**
- Produces (exportado, para os testes): `greatswordKeys(side, slash, body)` mantém a assinatura; novo `GREATSWORD_HOLDS: ReadonlyArray<[number, number]>` = intervalos de `slash` onde a espada pode ficar parada (`[[0, 0.02], [0.32, 0.55], [0.97, 1]]`).

- [ ] **Step 1: Escrever os testes que falham.**
  - **Sem parada no meio:** amostrar `greatswordKeys('right', p, body)` com p de 0,03 a 0,31 em passos de 0,005; a velocidade da mão (`|Δhand|/Δp`) nunca cai abaixo de 25% da média do trecho. O mesmo de 0,56 a 0,96. Repetir para `'left'`.
  - **Mão fora da barriga:** no rig real (os testes do rig com a espada já existem; reaproveitar o setup, destro e canhoto), em `CombatIdle` e em `Idle`, a mão principal fica a ≥ 0,12 m do eixo do tronco (pelvis→spine_03), medido no plano horizontal, e na frente da coxa do lado da bainha.
  - **Mão livre no cabo:** em `CombatIdle` e `Idle`, sem item na outra mão, a distância da mão livre ao cabo (o ponto a `OFF_HAND_SPACING_M` do grip na direção do pomo) é < 0,05 m.
  - **Torção:** em espera, a rotação acumulada de `spine_01..03` em Y aponta para o lado da bainha, entre 10° e 25°.
  - **Lâmina fora da coxa:** em `Idle`, `Walk` (4 fases) e `CombatIdle`, a distância do segmento grip→ponta ao segmento coxa→joelho (`thigh_*`→`calf_*`) dos dois lados é ≥ 0,06 m, e a ponta fica a < 0,08 m do chão.
- [ ] **Step 2: Rodar e ver falhar** (karma, `--include` do spec da espada); fazer os prints de antes: shots novos `stadium_greatsword_guard` (`melee: true`, `focus: 'a0'`, `look: 'berserker'`, de frente) e `stadium_greatsword_guard_back` (yaw −150), além dos existentes `stadium_greatsword` e `stadium_greatsword_back`, em `debug-logs/arena-polish/before/`.
- [ ] **Step 3: Implementar.**
  - Trocar o `smooth` por trecho por uma Catmull-Rom centrípeta pelas chaves, aplicada à mão, à direção da lâmina e à torção. A desaceleração só existe nos intervalos de `GREATSWORD_HOLDS`.
  - Chave de espera: mão em `x = −out·(hipX + 0.10…0.16)`, `z ≈ 0.18–0.24`, ajustada pelos testes.
  - Torção de espera `−out·~0.3 rad`, distribuída 25/35/40% entre `spine_01/02/03`; acrescentar os três ossos ao `restoreList`.
  - Direção de espera da lâmina mais para trás e para fora (heading com |x| ≥ |z|).
  - Descobrir por que a mão livre não chega ao cabo em `CombatIdle` (conferir o peso de `greatswordHoldWeight`, o alvo e o polo) e corrigir a causa.
- [ ] **Step 4: Rodar e ver passar**; prints de depois em `debug-logs/arena-polish/after/`, conferindo de frente, de costas e com a guarda, e mais um quadro do golpe a 18% (shot com `atMs` no meio de um ataque, se o fixture permitir).
- [ ] **Step 5: Commit** — `fix(character): greatsword hold at the hip with both hands, torso turned to the scabbard, blade clear of the thigh and a slash without a mid stop`.

### Task 6: Double Attack — segundo golpe com o clipe espelhado

**Files:**
- Modify: `apps/frontend/src/app/shared/character-viewer/body-asset.ts` (clipes `AttackOff`)
- Modify: `apps/frontend/src/app/shared/character-animation/animation-state.ts` (`offHandStrike`)
- Modify: `apps/frontend/src/app/shared/character-animation/apply-animation-state.ts`
- Modify: `apps/frontend/src/app/shared/character-viewer/character-rig.ts` (a troca de canhoto também troca o par `AttackOff`)
- Modify: `apps/frontend/src/app/features/play/arena/arena-actions.ts` (detectar o ataque duplo)
- Test: `animation-state.spec.ts`, `apply-animation-state.spec.ts`, `arena-actions.spec.ts`

**Interfaces:**
- Produces:
  - `AnimationState.offHandStrike?: { startedAtMs: number; speed: number }`
  - `DOUBLE_STRIKE_DELAY_MS = 250` (em `animation-state.ts`)
  - `UPPER_BODY_BONES: readonly string[]` (em `body-asset.ts`: `spine_01..03`, `neck_01`, `Head`, `clavicle_*`, `upperarm_*`, `lowerarm_*`, `hand_*` e os dedos `*_01..03_*`)
  - No `BodyAsset`: `offHandActions: { normal: AnimationAction; mirrored: AnimationAction }`. `normal` é o espelho do Attack filtrado a `UPPER_BODY_BONES`, para destros; `mirrored` é o Attack original filtrado, para canhotos. A troca de mão do rig escolhe qual dos dois tocar.

- [ ] **Step 1: Escrever os testes que falham.**
  - `arena-actions.spec`: um `attack` cujo `payload.damageComponents.length === 2` gera `anim.offHandStrike` com `startedAtMs === swing.startedAtMs + 250 / swing.speed` (acelerado com o golpe) e a mesma `speed`. Com um componente, não gera. Com arco ou espadão (estilos próprios), não gera.
  - `apply-animation-state.spec`: com `offHandStrike` ativo, o peso de `AttackOff` > 0 durante a janela e 0 fora dela.
  - `body-asset` (rig, SwiftShader): o clipe `AttackOff` só tem trilhas de `UPPER_BODY_BONES`, e nenhuma de `pelvis`, `thigh_*`, `calf_*` ou `foot_*`.
  - No meio da janela de `AttackOff` (destro), a mão **esquerda** se move pelo menos 0,3 m em relação ao `CombatIdle`, e a direita continua no golpe principal.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
  - Gerar os dois clipes filtrando as trilhas de `mirrorClip(Attack)` e de `Attack` por `UPPER_BODY_BONES`, com nomes `AttackOff`/`AttackOffMirror`, criados ao lado de `mirrorSources`.
  - O `AttackOff` é aplicado aditivamente por cima: peso total na janela, com entrada e saída de ~60 ms.
  - Vale no grind e no torneio (o caminho é o mesmo `arena-actions`). O retrato e a cidade não têm Double Attack.
- [ ] **Step 4: Rodar e ver passar**; print com um fixture de adaga dupla (novo shot `stadium_double_attack`, `look` com `mainHandType: 'dagger', offHandType: 'dagger'`, `atMs` no meio do segundo golpe).
- [ ] **Step 5: Commit** — `feat(arena): Double Attack strikes again with the off hand, using the mirrored Attack on the upper body`.

### Task 7: Estádio — ringue 10×10, relógio da luz, lua, luar e tochas na borda

**Files:**
- Modify: `apps/frontend/src/app/features/play/arena/stadium/stadium-layout.ts` (`RING_SLABS = 10`, nova `RING_MARGIN_M = 0.25`)
- Modify: `stadium-textures.ts` (`ringTexture`), `stadium-geometry.ts` (`buildRing`, `buildLawn`, `buildRubble`), `stadium-buildings.ts` (caminho e degraus do portão), `stadium-decor.ts` (guarda-sóis)
- Modify: `stadium-daylight.ts`, `stadium-torches.ts`, `tournament-stadium.ts`
- Modify: o shader do domo do céu (`arenaSkyDome`; achar com `grep -rn "export function arenaSkyDome"`)
- Modify: `tools/arena-assets/preview/arena-entry.ts` (shots `stadium_night` e `stadium_night_side` com `atMs: 180_000`, novo `stadium_dawn` com `atMs: 225_000`)
- Test: `stadium-daylight.spec.ts`, `tournament-stadium.spec.ts`, novo `stadium-layout.spec.ts`

**Interfaces:**
- Produces:
  - `stadiumDaylight(elapsedMs)` passa a devolver também `moon: { visible: number; intensity: number }`.
  - `torchLight(elapsedMs, index)`: acende a partir de 150 s, com o mesmo escalonamento de 150 ms e 500 ms de ignição, e apaga na ordem inversa entre 225 s e 240 s.
  - `RING_HALF_M = RING_SLABS * ARENA_CELL_M / 2` (= 12 m); a borda de pedra fica em `RING_HALF_M + RING_MARGIN_M`.
  - `TORCH_SPOTS`: os 4 cantos e o meio das bordas de trás, esquerda e direita, a `RING_HALF_M + RING_MARGIN_M + 1.2`, mais as 2 do portão. Os 4 cantos continuam com `light: true`.

- [ ] **Step 1: Escrever os testes que falham.**
  - `stadium-daylight.spec`:
    - `dusk` 0 em 89 999 e 1 em 150 000;
    - `night` 1 em 150 000 e em 209 999;
    - em 225 000 a luz está entre a noite e o dia;
    - em 240 000 e em 300 000 o `sun` é igual ao do meio-dia e `moon.visible === 0`;
    - `moon.visible === 1` em 180 000;
    - `torchLight(150_000 + 300, 0) > 0`;
    - `torchLight(240_000, i) === 0` para todo i;
    - `torchLight(null, 0) === 0`.
  - `stadium-layout.spec`:
    - `RING_HALF_M === 12`;
    - todo `TORCH_SPOTS` fica fora de `|x|,|z| ≤ RING_HALF_M + RING_MARGIN_M`;
    - nenhum fica na borda da frente (`z > RING_HALF_M` com `|x| < RING_HALF_M`).
  - `tournament-stadium.spec`: a regra atual ("nada acima do piso dentro do ringue") passa com o `RING_HALF_M` novo; o piso mede `2 * (RING_HALF_M + RING_MARGIN_M)`.
  - Contrato da textura: `ringTexture` desenha `RING_SLABS + 1` linhas de junta por eixo, dentro da área das lajes (que exclui a faixa lisa), e a contagem de rachaduras, lascas, desgaste e sujeira continua 46/42/70/120. Expor essas contagens como constantes e testá-las.
- [ ] **Step 2: Rodar e ver falhar**; prints de antes (`stadium_melee`, `stadium_sunset`, `stadium_night`, `stadium_night_side`).
- [ ] **Step 3: Implementar.**
  - **Textura:** a faixa lisa é uma margem da mesma cor de pedra, sem juntas, ocupando `RING_MARGIN_M / (2*(RING_HALF_M+RING_MARGIN_M))` da imagem de cada lado.
  - **Paletas:** `DAWN` (rosa e dourado frios, diferente do `SUNSET`).
  - **Lua:**
    - uniforms `uMoonDir` e `uMoon` (0..1) no domo, com o disco e o halo desenhados no shader;
    - posição no céu do fundo, atrás do portão, a ~25° de elevação;
    - a luz direcional à noite usa a direção da lua e a cor `#9fb4ff`, com intensidade bem maior que a `NIGHT` atual (0,55); ajustar até os lutadores do centro ficarem legíveis no `stadium_night`.
  - A luz quente do alto que existia no design original **não** entra: no alto só existe a lua.
- [ ] **Step 4: Rodar e ver passar**; prints de depois (`stadium_melee`, `stadium_sunset`, `stadium_night`, `stadium_night_side`, `stadium_dawn`, `stadium_low`), conferindo a faixa lisa, o meio-fio, o gramado no lugar da laje extra, a lua bem visível e as tochas nos cantos e no meio das bordas.
- [ ] **Step 5: Commit** — `feat(stadium): 10x10 ring with a plain margin, moonlit night with a visible moon, torches round the edge, dawn at sudden death`.

### Task 8: Timer da partida e lado cliente da morte súbita

**Files:**
- Create: `apps/frontend/src/app/features/play/tournament/tournament-match-clock.component.ts` (standalone, OnPush)
- Modify: `tournament.component.{ts,html,css}` (entra dentro de `.broadcast`, junto de `app-arena-scene`)
- Modify: `locale.service.ts`
- Test: `tournament-match-clock.component.spec.ts`

**Interfaces:**
- Consumes: `TOURNAMENT_SUDDEN_DEATH_SECONDS[2]` (Task 1), via `@nanommo/shared`.
- Produces: `matchClockLabel(elapsedMs: number, suddenDeathMs: number): { text: string; sudden: boolean }` (função pura exportada).

- [ ] **Step 1: Escrever os testes que falham.** `matchClockLabel`:
  - (0, 240000) → `{ text: '4:00', sudden: false }`
  - (1, 240000) → `'4:00'` (arredonda para cima)
  - (239001, 240000) → `'0:01'`
  - (240000, 240000) → `{ text: '+0:00', sudden: true }`
  - (252400, 240000) → `'+0:12'`
  - Componente: com `sudden`, renderiza o rótulo "Sudden death"/"Morte súbita" e a classe `.sudden` (vermelho).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
  - Tempo decorrido = agora do servidor (`Date.now() + offset`, como o resto do componente) − `battle.startAtMs`.
  - Atualiza com um `setInterval` de 250 ms fora da zona, escrevendo no DOM direto, como o HUD da arena.
  - Fica no alto, ao centro do palco; não aparece fora de partida.
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** — `feat(tournament): match clock counting down normal time, then sudden death`.

### Task 9: Bombas na arena (efeitos visuais e plateia)

**Files:**
- Modify: `apps/frontend/src/app/features/play/arena/vfx/vfx-recipes.ts` (receitas `TOURNAMENT_BOMB_*`)
- Modify: `apps/frontend/src/app/features/play/arena/vfx/vfx-projection.ts` (casos `tournament_bomb_land` e `tournament_bomb_explode`)
- Modify: `apps/frontend/src/app/features/play/arena/arena-actions.ts` (`tournament_bomb_explode` em `DAMAGING`, para o número de dano e o flinch)
- Modify: `apps/frontend/src/app/features/play/arena/stadium/stadium-crowd-cues.ts` (explosão → `gasp`)
- Modify: `apps/frontend/src/app/shared/game-audio.service.ts` (por enquanto, a explosão usa o som de impacto e explosão do Fire Blast; a Task 12 troca)
- Modify: `tools/arena-assets/preview/arena-entry.ts` (shots `stadium_bomb_fuse` e `stadium_bomb_blast`; fixture com eventos de bomba) e o `vfx-bench`
- Test: `vfx-projection.spec.ts`, `stadium-crowd-cues.spec.ts`, `arena-actions.spec.ts`

**Interfaces:**
- Consumes: os eventos da Task 1.
- Produces: `bombBlink(msLeft: number): number` (0..1, puro), que pisca cada vez mais rápido. A frequência vai de 2 Hz (3 s antes) a 12 Hz (no fim).

- [ ] **Step 1: Escrever os testes que falham.**
  - `vfx-projection`: um `tournament_bomb_land` gera:
    - uma peça de arco da arquibancada (lado mais próximo da casa) até a casa, terminando no tick do pouso;
    - a bomba parada piscando até `explodesAtTick`;
    - a marca 3×3 no chão com a mesma duração.
  - `tournament_bomb_explode` gera a explosão uma vez por `bombId`, mesmo com vários atingidos.
  - `bombBlink`: o número de picos em [3000, 2000] ms é menor que em [1000, 0] ms.
  - `stadium-crowd-cues`: uma explosão de bomba devolve `gasp`, respeitando o intervalo mínimo de 1,2 s.
  - `arena-actions`: o atingido tem flinch e número de dano 350.
  - `node scripts/validate-visual-effects.js` passa.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar**, reaproveitando as peças existentes (o `beam`/`slash` não serve; usar a explosão do Fire Blast para o estouro e uma esfera escura com brilho vermelho para a bomba).
- [ ] **Step 4: Rodar e ver passar**; prints `stadium_bomb_fuse` e `stadium_bomb_blast`; olhar no `vfx-bench --serve`.
- [ ] **Step 5: Commit** — `feat(arena): bombs thrown from the stands blink and blow up in sudden death`.

### Task 10: Cabeçalho — `← Grind` e letreiro da rádio

**Files:**
- Create: `apps/frontend/src/app/features/play/tournament/now-playing.service.ts`
- Create: `apps/frontend/src/app/features/play/tournament/now-playing-ticker.component.ts`
- Modify: `tournament.component.html:31-35` (letreiro antes do `.soul-token`; o link vira `← Grind`), `tournament.component.css`, `locale.service.ts` (remover `Back to Grind`)
- Test: `now-playing.service.spec.ts`, `now-playing-ticker.component.spec.ts`

**Interfaces:**
- Produces:
  - `NowPlayingService.track: Signal<string | null>`, `start(): void`, `stop(): void`
  - `parseRainwave(json: unknown): { text: string; endsAtMs: number } | null`
  - `nextPollDelayMs(endsAtMs: number | null, nowMs: number): number` → `clamp(endsAtMs + 2000 − now, 10_000, 60_000)`; sem `endsAtMs`, 60 000.

- [ ] **Step 1: Escrever os testes que falham.**
  - `parseRainwave(fixture)` → `{ text: 'Super Mario 3D World - Sprawling Savannah', endsAtMs: 1797364118000 }`. Usar um fixture salvo com o formato real (`sched_current.songs[0].albums[0].name`, `title`, `sched_current.end`).
  - JSON sem `sched_current`, título vazio ou `null` → `null`.
  - `nextPollDelayMs`: fim daqui a 3 s → 10 000; daqui a 30 s → 32 000; daqui a 5 min → 60 000; `null` → 60 000.
  - Serviço (`HttpTestingController`, ou `fetch` espionado):
    - um erro de rede deixa `track` em `null` e agenda nova tentativa em 60 s, sem loop;
    - `stop()` cancela o timer;
    - timeout de 8 s.
  - Componente:
    - texto `♫ ` + faixa;
    - quando a largura do texto passa da caixa, ganha a classe `.scrolling`, com animação CSS da direita para a esquerda em loop;
    - quando cabe, não ganha;
    - com `prefers-reduced-motion: reduce`, nunca rola e usa `text-overflow: ellipsis` com `title` completo;
    - `track() === null` → o elemento não existe.
  - O link para o grind tem o texto `← Grind`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
  - O serviço é provido pelo `TournamentComponent`. `start()` no init, quando o torneio está habilitado; `stop()` no destroy.
  - Não para com a aba escondida (o Task 11 mantém a música; o letreiro acompanha).
  - Largura fixa de `22ch` (`max-width` menor em telas estreitas).
  - Rolagem por `@keyframes` com `translateX`; duração proporcional ao comprimento, ~40 px/s; o texto duplicado com um separador `   ♫   ` para o loop ser contínuo.
- [ ] **Step 4: Rodar e ver passar**; print do cabeçalho com um título curto e um longo.
- [ ] **Step 5: Commit** — `feat(tournament): now-playing ticker from Rainwave beside the Soul Tokens; Back to Grind becomes ← Grind`.

### Task 11: Som do torneio com a aba escondida

**Files:**
- Modify: `apps/frontend/src/app/features/play/tournament/tournament.component.ts` (`onVisibilityChange` ~l.167; `syncMusic` ~l.222; `prepareArena` ~l.253; o laço de som que hoje sai do frame, perto de `crowdAudio` ~l.105 e de `playTournamentEvent` ~l.85)
- Test: `tournament.component.spec.ts` (ou um spec novo `tournament-audio-clock.spec.ts`, se ficar mais simples extrair a lógica)

**Interfaces:**
- Produces: `TournamentAudioClock` (classe pura em `features/play/tournament/tournament-audio-clock.ts`):
  - `due(events: ReadonlyArray<ArenaEvent>, nowMs: number): ArenaEvent[]`: devolve cada evento uma única vez, só os de até 1,5 s atrás, como a regra atual da torcida;
  - `reset(battleId: string): void`.

- [ ] **Step 1: Escrever os testes que falham.**
  - `TournamentAudioClock.due`:
    - chamado duas vezes com o mesmo `now`, não repete;
    - um evento de 5 s atrás não volta;
    - eventos no futuro esperam;
    - `reset` com outro id zera o estado.
  - Componente:
    - com `document.hidden` simulado como `true`, `onVisibilityChange` **não** chama `music.setScene(null)` nem `setTournamentEffectsActive(false)`;
    - o polling continua (`setInterval` ainda registrado);
    - `syncMusic` com a aba escondida mantém `'radio'`;
    - ao voltar para a aba, `setScene` não é chamado de novo com a mesma cena (não reabre o stream).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
  - Tirar `document.hidden` das condições de música e de efeitos.
  - Manter o polling em qualquer visibilidade.
  - Mover os disparos de som (eventos, murmúrio, reações, torcida) do frame para um `setInterval` de 100 ms fora da zona, que usa `TournamentAudioClock` e o relógio da partida. O frame continua desenhando só o visual.
  - Na volta para a aba, o `playback.suppressOnNextFrame()` continua valendo só para o visual.
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** — `fix(tournament): music, polling and battle sounds keep going in a hidden tab, like the Grind`.

### Task 12: Som da bomba (pesquisa e aprovação do usuário)

**Files:**
- Create (fora do repo): `~/Documents/Projetos/nanommo-sons-candidatos/bomba/` com os candidatos e um `LEIAME.md` (fonte, licença, autor e link de cada um)
- Modify, depois da aprovação: `tools/arena-assets/sounds/prepare-sounds.mjs` (entradas novas), `apps/frontend/public/assets/sounds/tournament/skills/` (ou `…/tournament/bomb/`), `CREDITS.md`, `game-audio.service.ts` (mapa de sons; trocar o placeholder da Task 9)
- Test: `game-audio.service.spec.ts`

- [ ] **Step 1: Pesquisar** sons de licença livre: pavio aceso ou chiado, um "tic" de alerta opcional e explosão grave. Fontes preferidas: Kenney, OpenGameArt e Freesound com filtro CC0. CC-BY só se for muito melhor, e então com crédito. Baixar de 3 a 5 candidatos de cada tipo para a pasta acima, com o `LEIAME.md`. Não usar nada sem licença clara.
- [ ] **Step 2: PARAR e pedir aprovação ao usuário**, listando os arquivos. Não seguir sem resposta.
- [ ] **Step 3: Escrever o teste que falha**:
  - `tournament_bomb_land` toca `bomb_fuse` (em loop até a explosão, ou uma vez, conforme o candidato aprovado);
  - `tournament_bomb_explode` toca `bomb_blast` uma vez por `bombId`, com o dedupe de 200 ms que já existe;
  - os dois respeitam o volume e o mudo dos efeitos.
- [ ] **Step 4: Cortar e codificar** os aprovados com `prepare-sounds.mjs` (WebM/Opus, normalizado, como no pacote D); decodificar de volta no Chromium para conferir que têm conteúdo.
- [ ] **Step 5: Implementar a troca**; rodar e ver passar.
- [ ] **Step 6: Commit** — `feat(audio): approved bomb fuse and blast sounds for tournament sudden death`.

### Task 13: Documentação e validação final

**Files:**
- Modify: `STATUS.md` (substituir a entrada "design (sem código)" de 2026-12-15 por uma entrada de implementação com a validação exata), `ARCHITECTURE.md` (entradas datadas: regras do torneio v2 com bombas; maestria do torneio vinda do grind; `showcaseGear`/`gearInfluence` na visão pública; som do torneio fora do laço de desenho), `SPEC.md` (completar a adenda de 2026-12-15 com morte súbita aos 240 s, bombas, túnica dos bots e "Gear influence"), `ENGINEERING_NOTES.md` (só se aparecer uma armadilha nova)

- [ ] **Step 1: Rodar tudo:**
  - build shared + api;
  - testes de Node: `tournament-*` (exceto os que pedem Postgres), `battle-tickrate-500ms`, `blinkstrike-landing`, `cast-interruption`;
  - Karma com SwiftShader para `arena/**`, `tournament/**`, `shared/character-viewer/**`, `shared/character-animation/**` e `game-audio`;
  - `node scripts/validate-visual-effects.js`;
  - build de produção do frontend.
  - Anotar os números de passou/total.
- [ ] **Step 2: Se o Docker estiver de pé** (`docker ps`), conferir no jogo:
  - um torneio com uma partida chegando à morte súbita: timer, amanhecer, bombas, som de aba escondida e letreiro;
  - o espadão;
  - o Double Attack no grind.
  - Se não estiver, escrever "não verificado no jogo" no STATUS.
- [ ] **Step 3: Escrever os documentos** no padrão de cada um:
  - STATUS em português, com o título datado e branch, bullets curtos, "Validação:" com os comandos e números, e a frase "Nenhuma migração, push ou deploy";
  - SPEC em inglês, como as adendas vizinhas.
- [ ] **Step 4: Commit** — `docs: status, architecture and spec for the tournament arena polish`.
