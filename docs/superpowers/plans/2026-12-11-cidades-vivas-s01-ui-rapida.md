# S1: UI rápida, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the skill tooltip denser (one-line metrics plus a big icon), strip the frame from passive skill icons, add profession tooltips, and drop "Currently in:" from the map header.

**Architecture:** Frontend-only changes in Angular standalone components, plus one reproducible Node script that rewrites the passive skill SVGs from `skill_trees.json`. Nothing changes on the backend.

**Tech Stack:** Angular 18 (standalone, signals), Karma/Jasmine, Node 20 ESM script.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §3

## Global Constraints

- Directions, copy and values come from spec §3; text marked **(usuário)** there is literal.
- UI text is localized: every new string gets an `en` and a `pt-BR` entry through `LocaleService.t()` (`apps/frontend/src/app/core/locale.service.ts`).
- Active skill icons stay exactly as they are.
- Gathering tooltip shows **no speed number**, only the time estimate.
- Locked recipes are black and white (`filter: grayscale(1)` plus opacity 0.55). Unlocked ones are in colour. Icons are 24 px in a grid.
- Never edit `apps/frontend/public/data/*` by hand. This session doesn't touch catalogues.
- Shared working tree: stage only the files you changed, by path (`git add <path>`).
- Frontend unit tests need Chrome (`CHROME_BIN`). If Chrome is unavailable, at least run `cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit` and say so in STATUS.

## Review Focus

- A skill with **no SVG icon** (most monster skills only have some): the big icon slot must collapse and leave no broken image. The test lives in Task 1.
- A skill whose metric values are all equal (`displayValues` collapses them to one value) must still render on one line. The test lives in Task 1.
- A **level 0 or missing** profession level on old characters: every recipe shows as locked and nothing throws. The test lives in Task 3.
- Gathering level higher than 270: `calculateGatheringBaseDurationSeconds` floors at 30 s, so the tooltip shows `00:30`, not a negative value. The test lives in Task 3.
- Narrow screens: the profession tooltip must stay inside the viewport through `TooltipPositionDirective`. This is checked manually in Task 4.

---

### Task 1: Skill tooltip metrics in one line, with a big icon

**Files:**
- Modify: `apps/frontend/src/app/shared/skill-tooltip.component.ts`
- Modify: `apps/frontend/src/styles.css` (the `.skill-card-resources` / `.skill-metric` rules)
- Create: `apps/frontend/src/app/shared/skill-tooltip.component.spec.ts`

**Interfaces:**
- Produces: `SkillTooltipComponent.iconUrl(): string` returns `'/assets/ui/skill-icons/' + skill.id + '.svg'`, and the signal `iconFailed` is set on `(error)`.

- [ ] **Step 1: Write the failing spec**

```ts
it('renders each metric as one row with label and values side by side', () => {
  // skill with metrics sp/cooldown/cast/range (use a real entry from skill_trees.json, e.g. the real `wisp_flow` entry (Light Wisp))
  const rows = el.querySelectorAll('.skill-card-resources .skill-metric');
  rows.forEach(r => expect(getComputedStyle(r).display).toBe('grid'));
  rows.forEach(r => expect(r.querySelector('span')!.getBoundingClientRect().top)
    .toBeCloseTo(r.querySelector('.skill-rank-values')!.getBoundingClientRect().top, 0));
});
it('shows the big skill icon in the resources block', () => {
  const img = el.querySelector('.skill-card-resources img.skill-card-icon') as HTMLImageElement;
  expect(img.getAttribute('src')).toBe('/assets/ui/skill-icons/wisp_flow.svg');
});
it('removes the icon when it fails to load', () => {
  img.dispatchEvent(new Event('error')); fixture.detectChanges();
  expect(el.querySelector('img.skill-card-icon')).toBeNull();
});
```

- [ ] **Step 2: Run and see it fail**

Run: `cd apps/frontend && npx ng test --include='**/skill-tooltip.component.spec.ts' --watch=false`
Expected: FAIL, because `.skill-card-icon` doesn't exist.

- [ ] **Step 3: Implement**

The resources block becomes a two-column grid: metric rows on the left, and on the right the `<img class="skill-card-icon">` (72×72, `align-self:end`, `justify-self:end`). Each `.skill-metric` is `display:grid; grid-template-columns: 16px auto 1fr; column-gap:6px; align-items:baseline`. Remove the old stacked layout, where the values sat below the label. `@if (!iconFailed())` guards the image.

- [ ] **Step 4: Run and see it pass** (same command). Expected: PASS.

- [ ] **Step 5: Visual check**

Run the frontend (`pnpm --filter @nanommo/frontend start`, or the user's `pnpm dev:local`). Open Character → Mastery, hover Light Wisp (`wisp_flow`) and compare it against `docs/superpowers/specs/assets/2026-12-11-cidades-vivas/ref-skill-tooltip-atual.png`. Save a print to `debug-logs/cidades-vivas/s01/skill-tooltip.png`.

- [ ] **Step 6: Commit**

```bash
git add apps/frontend/src/app/shared/skill-tooltip.component.ts apps/frontend/src/app/shared/skill-tooltip.component.spec.ts apps/frontend/src/styles.css
git commit -m "ui(skills): métricas em linha e ícone grande na tooltip"
```

### Task 2: Passive icons without the frame

**Files:**
- Create: `scripts/passive-skill-icon-frame.mjs`
- Modify: every `apps/frontend/assets/ui/skill-icons/<id>.svg` whose skill has `kind: 'passive'` in `skill_trees.json`, searching both `trees.*` and `monsterSkills`
- Create: `apps/api/test/passive-skill-icons.test.js` (direct-execution Node contract test, in the style of `town-scenes-catalog.test.js`)

**Interfaces:**
- Produces: CLI `node scripts/passive-skill-icon-frame.mjs [--check]`. Without `--check` it rewrites the files. With `--check` it exits 1 when any passive icon still has the old frame.

- [ ] **Step 1: Write the failing contract test**

The test asserts that for every passive skill with an SVG:
- (a) there is no `<rect x="10" y="10" width="108" height="108"` (the inner frame);
- (b) there are no corner tick paths (`M17 19h18`);
- (c) the outer `<rect x="3" y="3"` has `stroke="#000"`, `stroke-width="2"` and `vector-effect="non-scaling-stroke"`.

It also asserts that for every **active** skill SVG, the file's sha256 equals its `git show HEAD:<path>` content. That is, active icons are untouched.

- [ ] **Step 2: Run and see it fail**

Run: `node apps/api/test/passive-skill-icons.test.js`. Expected: FAIL on the first passive icon.

- [ ] **Step 3: Implement the script**

The script reads `skill_trees.json` and collects the passive ids. For each `<id>.svg` that exists:
- remove the inner `rect` (x=10) and the corner `path` (`M17 19h18…`);
- replace the outer rect's `stroke="#d7c49a" stroke-width="3"` with `stroke="#000" stroke-width="2" vector-effect="non-scaling-stroke"`.

Keep the outer rect's fill and everything else. The script must be idempotent: running it twice is a no-op. It logs the ids it changed and the passive ids that have no SVG.

- [ ] **Step 4: Run the script, then the test**

Run: `node scripts/passive-skill-icon-frame.mjs && node scripts/passive-skill-icon-frame.mjs --check && node apps/api/test/passive-skill-icons.test.js`
Expected: the test reports all passing. Open two icons in the browser at 34 px and 72 px and confirm the line looks 2 px at both sizes.

- [ ] **Step 5: Commit**

```bash
git add scripts/passive-skill-icon-frame.mjs apps/api/test/passive-skill-icons.test.js apps/frontend/assets/ui/skill-icons/
git commit -m "ui(skills): ícones passivos só com contorno preto de 2px"
```

### Task 3: Profession tooltips

**Files:**
- Create: `apps/frontend/src/app/features/character/profession-tooltip.ts` (pure model)
- Create: `apps/frontend/src/app/features/character/profession-tooltip.spec.ts`
- Modify: `apps/frontend/src/app/features/character/character-page.component.ts` (`professionRows()` gains `tooltip`)
- Modify: `apps/frontend/src/app/features/character/character-page.component.html:77` (the `profession-row` gets a `<div class="item-tooltip profession-tooltip" role="tooltip">`; the class `item-tooltip` is what makes `TooltipPositionDirective` (selector `.item-tooltip:not(...)`) keep it on screen; import the directive in the component)
- Modify: `apps/frontend/src/app/features/character/character-page.component.css`
- Modify: `apps/frontend/src/app/core/locale.service.ts` (new strings)

**Interfaces:**
- Consumes: `CatalogService.getCookingRecipes() / getBlacksmithRecipes() / getAlchemyRecipes()`, `CatalogService.itemIcon(id, false)`, `calculateGatheringBaseDurationSeconds` from `@nanommo/shared`.
- Produces:

```ts
export type ProfessionId = 'gathering' | 'cooking' | 'blacksmith' | 'alchemy';
export interface RecipeChip { itemId: string; icon: string; name: string; requiredLevel: number; unlocked: boolean }
export type ProfessionTooltip =
  | { kind: 'recipes'; title: 'You can cook:' | 'You can forge:' | 'You can brew:'; recipes: RecipeChip[] }
  | { kind: 'gathering'; perResource: string /* mm:ss */ };
export function professionTooltip(id: ProfessionId, level: number, recipes: any[], icon: (id: string) => string, name: (id: string) => string): ProfessionTooltip;
export function formatMmSs(seconds: number): string;
```

- [ ] **Step 1: Write the failing spec**

```ts
it('lists every cooking recipe by order, unlocked up to the level', () => {
  const t = professionTooltip('cooking', 1, recipes, icon, name) as any;
  expect(t.title).toBe('You can cook:');
  expect(t.recipes.map((r: any) => r.itemId)).toEqual(sortedByOrder.map(r => r.outputItemId));
  expect(t.recipes.filter((r: any) => r.unlocked).every((r: any) => r.requiredLevel <= 1)).toBeTrue();
});
it('forge/brew titles', () => { /* blacksmith → 'You can forge:', alchemy → 'You can brew:' */ });
it('level 0/undefined locks everything', () => { expect(professionTooltip('alchemy', NaN, recipes, icon, name).recipes.every(r => !r.unlocked)).toBeTrue(); });
it('gathering estimate in an empty 25-sized map', () => {
  expect((professionTooltip('gathering', 1, [], icon, name) as any).perResource).toBe('05:00');
  expect((professionTooltip('gathering', 31, [], icon, name) as any).perResource).toBe('04:30');
  expect((professionTooltip('gathering', 999, [], icon, name) as any).perResource).toBe('00:30');
});
```

- [ ] **Step 2: Run and see it fail**

Run: `cd apps/frontend && npx ng test --include='**/profession-tooltip.spec.ts' --watch=false`. Expected: FAIL, because the module doesn't exist.

- [ ] **Step 3: Implement the model, then wire it into the page**

`perResource = formatMmSs(calculateGatheringBaseDurationSeconds(25, 1, level))`.

Template:
- Recipe kind: `<p>{{locale.t(title)}}</p>`, then a CSS grid (`grid-template-columns: repeat(auto-fill, 24px); gap: 3px`) of `<img>` with `[class.locked]="!r.unlocked"`, `[attr.title]="name + ' · ' + locale.t('Level') + ' ' + requiredLevel"` and `alt` set to the name.
- Gathering kind: the sentence. The `en` copy is literal: "Roughly one resource per {mm:ss} in an empty 25-sized map. The bigger and more crowded the map, the longer it takes." The `pt-BR` copy: "Cerca de um recurso a cada {mm:ss} num mapa vazio de tamanho 25. Quanto maior e mais cheio o mapa, mais demora."
- Titles in `pt-BR`: "Você sabe cozinhar:", "Você sabe forjar:", "Você sabe preparar:".

The tooltip shows on `:hover` and `:focus-within` of a `tabindex="0"` row, the same pattern as the mastery tooltips.

- [ ] **Step 4: Run the spec and type-check**

Run: `cd apps/frontend && npx ng test --include='**/profession-tooltip.spec.ts' --watch=false && npx tsc -p tsconfig.spec.json --noEmit`. Expected: PASS and no type errors.

- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/character/profession-tooltip.ts apps/frontend/src/app/features/character/profession-tooltip.spec.ts apps/frontend/src/app/features/character/character-page.component.* apps/frontend/src/app/core/locale.service.ts
git commit -m "ui(professions): tooltips com receitas e estimativa de coleta"
```

### Task 4: Map header without "Currently in", plus docs

**Files:**
- Modify: `apps/frontend/src/app/features/play/map-board.html:4` → `<h1>{{mapName()}}</h1>`
- Modify: any spec or test that matches `Currently in` (`grep -rn "Currently in" apps packages` should return nothing afterwards)
- Modify: `STATUS.md` (a new dated entry at the top)

- [ ] **Step 1:** Edit the header, then run `grep -rn "Currently in" apps/frontend/src apps/api/test`. Expected: no output.
- [ ] **Step 2:** Manual check. Open the town and a grind map: the header shows only the map name. Hover each profession row in a narrow window (≤ 900 px wide) and confirm the tooltip stays inside the viewport. Save prints to `debug-logs/cidades-vivas/s01/`.
- [ ] **Step 3:** Add a STATUS.md entry listing the exact commands run in Tasks 1–4 and their results, including whether Karma ran or only `tsc`.
- [ ] **Step 4: Commit**

```bash
git add apps/frontend/src/app/features/play/map-board.html STATUS.md
git commit -m "ui(map): cabeçalho só com o nome do mapa"
```
