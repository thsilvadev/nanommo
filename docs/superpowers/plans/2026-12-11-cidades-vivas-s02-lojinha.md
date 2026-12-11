# S2: Lojinha (shop title), implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each player set a short shop title on the Market page. While the character stands in a town and has at least one active Market listing, a gold, merchant-style bubble with a little `$` shows over their head. Clicking it opens the Market filtered by that seller.

**Architecture:** A nullable `shopTitle` column on `characters`; the migration is written but not executed. `PUT /market/shop-title` validates the title (length and the language filter). The town roster entry gains `shop: { title, until } | null`, filled only when the character has a title **and** an active listing. Market events republish the roster entry. The client draws a second bubble kind in the town runtime, hidden while a chat bubble is up and once `until` passes. `GET /market/listings` gains a `sellerCharacterId` filter.

**Tech Stack:** NestJS 10 + TypeORM (PostgreSQL), Redis pub/sub (`gateway:map:presence`), Angular 18, three.js sprites.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §4

## Global Constraints

- Title: trimmed, at most **40** characters, no line breaks. An empty title deletes it (`null`).
- Prohibited language is **refused on save** with `400 PROHIBITED_SHOP_TITLE`, using `containsProhibitedLanguage(text, true)` from `apps/api/src/modules/moderation/language-filter.ts`, the same filter as character names and chat.
- The bubble shows only with a title **and** at least one active sell listing (`status='active'`, `expiresAt > now`, `escrowedItemQuantity > 0`).
- The bubble shows online or offline (asleep), standing or walking. It is hidden while that character's chat bubble is up, and comes back when the chat bubble goes.
- Look: gold plate (`#f1d18c` on `#3a2712`, border `#c59a52`), a stylised `$` on the left, Georgia, at most 2 lines, **bigger** than the chat bubble.
- Clicking the bubble navigates to `/play/market?seller=<characterId>&sellerName=<name>`, which shows only that seller's listings plus a removable chip "Loja de {nome} ×" ("{name}'s shop ×" in en).
- The JWT carries `userId`. Resolve the character with the existing `resolveCharacterId(req)` in `MarketController`.
- **Migrations are written, never executed.** No deploy.
- Shared working tree: stage files by path.

## Review Focus

- A listing **expires by time** with no event: the bubble must disappear at `until` without a roster push. The client test lives in Task 4.
- A title made of whitespace, or `"  ok  "`: whitespace-only saves `null`, the other saves `"ok"`. The tests live in Task 2.
- A **41-character** title, or one with `\n`: `400`. The tests live in Task 2.
- A seller sells their **last** listing by purchase: the entry is republished with `shop: null`. The test lives in Task 3.
- An entry from an older server without `shop`: no bubble and no error (`shop` is optional). The test lives in Task 4.

---

### Task 1: Column, migration and roster field types

**Files:**
- Modify: `apps/api/src/database/entities/character.entity.ts` (add `@Column({ type: 'varchar', length: 40, nullable: true }) shopTitle!: string | null;`)
- Create: `apps/api/src/database/migrations/1801000000000-CharacterShopTitle.ts`. The class `CharacterShopTitle1801000000000` runs `ALTER TABLE characters ADD COLUMN "shopTitle" varchar(40) NULL`, and `down()` throws "forward-only", following the pattern of `1800800000000-UserRole.ts`. Check that `1801000000000` is greater than the newest migration timestamp on the branch; if not, bump it.
- Modify: `packages/shared/src/town/town-scene.types.ts`. `TownRosterEntry` gains `shop?: TownShop | null;` and the type `export interface TownShop { title: string; until: number /* epoch ms: latest active listing expiry */ }`, exported from `packages/shared/src/town/index.ts`.
- Test: `apps/api/test/character-shop-title-migration.test.js` (source-contract, in the style of the existing migration contract tests).

- [ ] **Step 1:** Write the test. It asserts the migration file exists, adds `"shopTitle" varchar(40)` to `characters`, has a forward-only `down`, and that the migrations index or glob picks it up (follow `data-source-migration-config.test.js`). It also asserts the entity declares `shopTitle` with length 40.
- [ ] **Step 2:** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/character-shop-title-migration.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement the entity column, the migration and the shared type.
- [ ] **Step 4:** Rebuild both and re-run. Expected: PASS. Also run `node apps/api/test/data-source-migration-config.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/database/entities/character.entity.ts apps/api/src/database/migrations/1801000000000-CharacterShopTitle.ts packages/shared/src/town/ apps/api/test/character-shop-title-migration.test.js
git commit -m "feat(market): coluna shopTitle (migração escrita, não executada)"
```

### Task 2: Endpoint `PUT /market/shop-title` and `GET /market/shop-title`

**Files:**
- Create: `apps/api/src/modules/market/shop-title.ts` (pure validation)
- Create: `apps/api/src/modules/market/dto/shop-title.dto.ts` (`class ShopTitleDto { @IsOptional() @IsString() @MaxLength(200) title?: string | null }`; the real 40-character limit is applied after trim by `normalizeShopTitle`)
- Modify: `apps/api/src/modules/market/market.controller.ts`, `apps/api/src/modules/market/market.service.ts`
- Test: `apps/api/test/market-shop-title.test.js`

**Interfaces:**
- Produces:
  - `normalizeShopTitle(raw: unknown): string | null`. It trims and collapses internal whitespace runs to one space. It returns `null` for empty input. It throws `BadRequestException('SHOP_TITLE_TOO_LONG')` above 40, `BadRequestException('SHOP_TITLE_INVALID')` on `\n`/`\r` or a non-string, and `BadRequestException('PROHIBITED_SHOP_TITLE')` when `containsProhibitedLanguage(title, true)`.
  - `MarketService.setShopTitle(characterId: string, raw: unknown): Promise<{ shopTitle: string | null }>` saves, then calls `TownRosterService.refresh(characterId)`.
  - `MarketService.getShopTitle(characterId): Promise<{ shopTitle: string | null }>`.

- [ ] **Step 1: Write the failing test** (direct-execution, requiring `apps/api/dist/apps/api/src/modules/market/shop-title.js`):

```js
assert.equal(normalizeShopTitle('   '), null);
assert.equal(normalizeShopTitle('  Poções   do  Zé '), 'Poções do Zé');
assert.throws(() => normalizeShopTitle('x'.repeat(41)), /SHOP_TITLE_TOO_LONG/);
assert.equal(normalizeShopTitle('x'.repeat(40)).length, 40);
assert.throws(() => normalizeShopTitle('a\nb'), /SHOP_TITLE_INVALID/);
assert.throws(() => normalizeShopTitle(42), /SHOP_TITLE_INVALID/);
assert.throws(() => normalizeShopTitle(<a word the filter blocks, taken from language-filter's own test fixtures>), /PROHIBITED_SHOP_TITLE/);
// source contract: controller has @Put('shop-title') and @Get('shop-title') using resolveCharacterId
```

- [ ] **Step 2:** Build the API and run `node apps/api/test/market-shop-title.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement. `MarketModule` must import whatever provides `TownRosterService` (check how `town-event.module` imports it). Use `forwardRef` only if a cycle appears.
- [ ] **Step 4:** Rebuild and run. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/market/ apps/api/test/market-shop-title.test.js
git commit -m "feat(market): endpoint do título da lojinha com filtro de linguagem"
```

### Task 3: Roster carries `shop`, republished on market changes, plus the seller filter

**Files:**
- Modify: `apps/api/src/modules/presence/town-roster.service.ts`
  - `RosterRow` gains `shopTitle?: string | null; shopUntil?: Date | string | null`.
  - `snapshot()` SQL adds `c."shopTitle"` and `(SELECT max(o."expiresAt") FROM market_orders o WHERE o."characterId" = c.id AND o.type = 'sell' AND o.status = 'active' AND o."expiresAt" > now() AND o."escrowedItemQuantity" > 0) AS "shopUntil"`. Check the real table name in the `MarketOrder` entity's `@Entity()`.
  - `rowOf()` runs the same sub-select for one character.
  - `toEntry()` sets `shop = row.shopTitle && row.shopUntil ? { title: row.shopTitle, until: ms(row.shopUntil) } : null`.
- Modify: `apps/api/src/modules/market/market.service.ts`. After a successful commit of `placeSellOrder`, `purchaseOrder` (republish the **seller**) and `cancelOrder`, and for every seller affected by `expireOrders()`, call `townRoster.refresh(characterId)`, best-effort with a logged warning on failure.
- Modify: `searchListings(filters)` gains `sellerCharacterId?: string`. It is validated as a UUID (otherwise `400`) and added to the `find` `where`. The controller passes the query param through.
- Test: extend `apps/api/test/town-roster.test.js` (it already exercises `toEntry` and `snapshot` with fakes; follow its fake-repo pattern) and `apps/api/test/market-shop-title.test.js`.

**Interfaces:**
- Consumes: `TownShop` (Task 1), `MarketService.setShopTitle` (Task 2).
- Produces: `TownRosterEntry.shop` from the server; `GET /market/listings?sellerCharacterId=<uuid>`.

- [ ] **Step 1: Write the failing tests**
  - `toEntry` with `shopTitle: 'Zé'` and `shopUntil` set gives `shop: { title: 'Zé', until }`.
  - With `shopTitle` set and `shopUntil` null, it gives `shop: null`.
  - With `shopTitle` null, it gives `shop: null`.
  - Source contract: `purchaseOrder`, `cancelOrder`, `placeSellOrder` and `expireOrders` each reference `townRoster.refresh`.
  - `searchListings({ sellerCharacterId: 'not-a-uuid' })` rejects.
- [ ] **Step 2:** Build and run `node apps/api/test/town-roster.test.js && node apps/api/test/market-shop-title.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run both, plus `node apps/api/test/player-market-mailbox-contract.test.js` (regression). Expected: all PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/presence/town-roster.service.ts apps/api/src/modules/market/ apps/api/test/town-roster.test.js apps/api/test/market-shop-title.test.js
git commit -m "feat(town): roster com a lojinha e filtro do market por vendedor"
```

### Task 4: Shop bubble in the town scene

**Files:**
- Create: `apps/frontend/src/app/features/play/town-scene/town-shop-bubble.ts`
- Create: `apps/frontend/src/app/features/play/town-scene/town-shop-bubble.spec.ts`
- Modify: `apps/frontend/src/app/features/play/town-scene/town-character.ts` (owns an optional `ShopBubble` next to the speech `bubble`)
- Modify: `apps/frontend/src/app/features/play/town-scene/town-runtime.ts`. `pick()` can return `{ kind: 'shop', id: characterId }`: test the shop sprites **before** the characters, because the bubble sits above heads.
- Modify: `apps/frontend/src/app/features/play/town-scene/town-scene.types.ts`. `TownPick.kind` adds `'shop'`.
- Modify: `apps/frontend/src/app/features/play/town-scene/town-scene.component.ts` (`click()` on `'shop'` calls `router.navigate(['/play/market'], { queryParams: { seller: id, sellerName } })`; hovering a shop shows the pointer cursor)

**Interfaces:**
- Consumes: `TownRosterEntry.shop` (Task 1).
- Produces:

```ts
export class ShopBubble {
  constructor(title: string);
  readonly sprite: THREE.Sprite;          // name 'shop-bubble', userData.pick = { kind: 'shop', id }
  visible(nowMs: number, shop: TownShop | null | undefined, chatUp: boolean): boolean;
  step(scale: number, plateTop: number): void;
  dispose(): void;
}
export function shopBubbleVisible(shop: TownShop | null | undefined, nowMs: number, chatUp: boolean): boolean;
```

- [ ] **Step 1: Write the failing spec**

```ts
it('hidden without shop / after until / while chat is up', () => {
  expect(shopBubbleVisible(undefined, 0, false)).toBeFalse();
  expect(shopBubbleVisible({ title: 'Zé', until: 1000 }, 999, false)).toBeTrue();
  expect(shopBubbleVisible({ title: 'Zé', until: 1000 }, 1000, false)).toBeFalse();
  expect(shopBubbleVisible({ title: 'Zé', until: 1000 }, 10, true)).toBeFalse();
});
it('is taller than a chat bubble for the same text', () => { /* compare sprite.scale.y of ShopBubble('Zé') vs SpeechBubble('Zé') */ });
it('runtime pick returns the shop before the character under it', () => { /* town-runtime.spec pattern: entry with shop, pick at the bubble's screen point → kind 'shop' */ });
```

- [ ] **Step 2:** `cd apps/frontend && npx ng test --include='**/town-shop-bubble.spec.ts' --include='**/town-runtime.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement. Draw on a canvas texture with the `NanoBubble` font loaded by `loadBubbleFont()`, then the `$` glyph and wrapped text (`wrapBubbleText`, max 2 lines). Make it about 1.25× the chat bubble's units per px. Put the bubble above the name plate; when the chat bubble shows, the shop bubble hides.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/
git commit -m "feat(town): balão da lojinha sobre a cabeça"
```

### Task 5: Market page (title field and seller filter), docs

**Files:**
- Modify: `apps/frontend/src/app/features/play/market.component.ts|html|css`
  - A "Título da sua lojinha" field with a `0/40` counter, a live preview of the plate, and an **OK** button. It calls `PUT /market/shop-title` and shows the localized server error (`PROHIBITED_SHOP_TITLE` becomes a friendly message). On init it loads `GET /market/shop-title`.
  - It reads `seller` and `sellerName` from `ActivatedRoute.queryParamMap`. When present, `loadListings()` adds `sellerCharacterId` and a chip "Loja de {nome} ×" shows. Clicking × clears the query params and reloads.
- Modify: `apps/frontend/src/app/core/locale.service.ts` (strings)
- Create: `apps/frontend/src/app/features/play/market-shop-title.spec.ts`
- Create: `openspec/changes/market-shop-title/` (proposal, tasks, and a spec delta for the market and town-scene capabilities). Validate it with `pnpm exec openspec validate market-shop-title --strict`.
- Modify: `STATUS.md`, `ARCHITECTURE.md` (a dated entry: "Lojinha: título no Character, balão via roster `shop`, `until` cobre expiração sem evento").

- [ ] **Step 1:** Write the spec. With `?seller=abc&sellerName=Zé`, the listings request includes `sellerCharacterId=abc` and the chip text contains "Zé". Clicking × navigates without the params. OK sends `PUT /market/shop-title` with the trimmed text, and the counter shows `n/40`.
- [ ] **Step 2:** Run `npx ng test --include='**/market-shop-title.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS. Then `npx tsc -p tsconfig.spec.json --noEmit` (clean) and `pnpm --filter @nanommo/frontend build --configuration production` (only the known CSS-budget warnings).
- [ ] **Step 5:** Manual check against the local stack (`pnpm dev:local`, per the local-dev doc). Running the migration, even against the local dev database, needs the user's explicit OK first (CLAUDE.md: never run migrations unless asked). Ask, and if they say no, skip this manual step and say so in STATUS. Two characters in Sierra: A sets a title and lists an item, and B sees the bubble. A cancels the listing, and the bubble goes away. A says something in chat, the bubble hides, then returns. B clicks the bubble and the Market opens filtered. Save prints to `debug-logs/cidades-vivas/s02/`.
- [ ] **Step 6:** Write the STATUS entry (exact commands and results; "migration written, not run in production") and the ARCHITECTURE entry. Validate the openspec change.
- [ ] **Step 7: Commit**

```bash
git add apps/frontend/src/app/features/play/market.component.* apps/frontend/src/app/features/play/market-shop-title.spec.ts apps/frontend/src/app/core/locale.service.ts openspec/changes/market-shop-title STATUS.md ARCHITECTURE.md
git commit -m "feat(market): campo da lojinha e market filtrado por vendedor"
```
