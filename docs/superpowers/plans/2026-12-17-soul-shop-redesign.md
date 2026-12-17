# Soul Shop + Donate Modal Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. (User chose Native/inline execution.)

**Goal:** Restyle the Soul Shop page, its purchase modal, the PIX donate modal and the top-bar ST balance in the approved "Cofre arcano" look, with painted art cropped from one sheet.

**Architecture:** An offline crop script turns the user's sheet into 16 WebPs under `apps/frontend/public/assets/ui/soul-shop/`. The two Soul Shop components keep their logic and get new templates and readable (non-minified) CSS; motion is pure CSS layered on the static art. `LocaleService` gains one number formatter shared by shop, dialog and top bar.

**Tech Stack:** Node 20 + sharp 0.33.5 (tools/item-illustrations), Angular 18 standalone + Signals, CSS, Karma/Jasmine with `CHROME_BIN=/snap/bin/chromium`.

**Spec:** `docs/superpowers/specs/2026-12-17-soul-shop-redesign-design.md`

## Global Constraints

- "ST" only — no rendered "STs" in EN or PT.
- Palette: bg `linear-gradient(160deg,#1a1530,#120f1d 55%,#0e0b12)`, lines `#4c3f78`, titles `#f2dfa6` Georgia, body `#a9a0c2` Arial, accent `#8f86ff`, chips `#1d1838`; gold CTA `linear-gradient(#f8e3a6,#c99a46)` text `#1b1208`.
- Motions: float 3.4 s, twinkle 2.6 s staggered, CTA sweep+pulse 3.2 s, hover lift 180 ms / 3 px, sigil rotation 120 s at opacity ~0.07; all off under `prefers-reduced-motion: reduce`.
- Donate modal width `min(880px, 100vw - 32px)`, max-height 92vh; packs 3 cols ≥760 px, 2 below, 1 below 420 px; amounts nowrap.
- No change to purchase/donation behaviour, API, prices or packages. Decorative images `alt=""`; visible gold focus rings.
- Art at `/assets/ui/soul-shop/<name>.webp` (names in the spec's table); small token icons stay `/assets/ui/soul-token.svg`.
- Deliver: commit on `worktree-soul-shop-redesign`, merge into local `develop` (user authorised), never push.

## Review Focus

- Long PT strings ("Melhorias permanentes…", "Máximo atingido") in narrow cards → wrap inside the card, never overflow the price pill (screenshot at 390 px, Task 6).
- Donate modal on a 390 px phone → 1 column, scrolls inside 92vh, footer CTA reachable (screenshot, Task 6).
- Packages API returning an id without art → fallback `pack-brl_25.webp` (spec test, Task 4).
- Reduced-motion users → no animation (CSS `@media` check via computed style in spec, Task 3).
- Top bar between 600–1399 px → pill does not wrap the top bar (screenshot at 1024 px, Task 6).

---

### Task 1: Crop the sheet into 16 WebPs

**Files:** Create `tools/item-illustrations/import-soul-shop.mjs`; add script `"import:soul-shop": "node import-soul-shop.mjs"` to `tools/item-illustrations/package.json`; output `apps/frontend/public/assets/ui/soul-shop/*.webp` and `tools/item-illustrations/contact-soul-shop.png` (gitignored like `contact.png`, check `.gitignore`).

**Interfaces:** CLI `node import-soul-shop.mjs [sheetPath] [--out dir]`; default sheet `source/soul-shop-sheet.png`. Cell order row-major 1..16 → names `pack-brl_5, pack-brl_10, pack-brl_25, pack-brl_50, pack-brl_100, pack-brl_500, product-inventory, product-warehouse, product-gambit, product-rename, product-stylist, token-hero, sigil, banner-hoard, alt-gambit-map, alt-stylist-case`.

- [ ] Step 1: Implement: load RGBA with sharp; `clearHaze` when `looksHazy`; per cell (cell = width/4) keep every connected blob (`findBlobs` on alpha ≥ 24) whose area ≥ 1.5 % of the cell, zero the rest; zero pixels with alpha < 96 whose hue is pure red/magenta (hue 300–30°, sat > 0.6) — fringe; trim to the union bbox + 6 px; export WebP alpha quality 85 at native size (cap longest side 512, no upscaling). Write a contact sheet (4×4 on `#120f1d`).
- [ ] Step 2: Run `cd tools/item-illustrations && npm install && node import-soul-shop.mjs /home/thiagopereira/Documents/Projetos/nanommo/tools/item-illustrations/source/soul-shop-sheet.png`. Expected: 16 files, total < 500 KB; open the contact sheet and confirm no speckle remains and glows survive. Report any cell that can't be cleaned.
- [ ] Step 3: Commit the script, package.json and the 16 WebPs.

### Task 2: Locale number formatter + copy

**Files:** Modify `apps/frontend/src/app/core/locale.service.ts`.

**Interfaces:** Produces `LocaleService.formatNumber(n: number): string` (Intl, pt-BR/en-US from `locale()`) and `formatMoneyBRL(cents: number): string`.

- [ ] Step 1: Add the two methods; change "Donate and redeem STs" key/value to "Donate and redeem ST" / "Doe e resgate ST"; remove "Idle Lords is free. Donations help pay for the server."; add PT values for the spec's new strings: "Support Idle Lords", "The game is free. Your donation helps pay for the server — and you get ST, with a bonus on bigger packs.", "Donate with PIX", "Get ST", "Account upgrades", "Character services", "{base} + {bonus} bonus", "Generate PIX · {price}", "Pay with PIX". Grep the repo for any other "STs" in UI strings and fix.
- [ ] Step 2: Spec (in `locale.service.spec.ts` if present, else in the dialog spec): `formatNumber(61500)` → "61.500" in pt-BR and "61,500" in en-US.
- [ ] Step 3: Commit.

### Task 3: Soul Shop page + purchase modal

**Files:** Modify `features/soul-shop/soul-shop.component.{html,css,ts}`, `soul-shop.component.spec.ts`.

- [ ] Step 1: Template per spec layout: header (h1 "Soul Shop" + subtitle, no small label, no balance pill); donation banner (when enabled) with `banner-hoard.webp`, eyebrow "Support Idle Lords", h2 "Donate and redeem ST", shared intro string, CTA "Donate with PIX" opening the dialog; sections "Account upgrades" (inventory/warehouse/gambit cards with meter) and "Character services" (rename/stylist); cards with `product-*.webp`, price pill (svg icon + `formatNumber(cost)` + " ST", nowrap) or "Maximum reached"; sigil watermark element. Purchase modal keeps its logic, gets the arcane skin; its "Confirm purchase · N ST" uses `formatNumber`.
- [ ] Step 2: CSS in readable form with the Global Constraints values, hover/focus states, sparkle spans over the banner art, `@media (prefers-reduced-motion: reduce)` disabling animations, responsive grid (3+2 ≥900 px, then wraps; banner art hidden <560 px).
- [ ] Step 3: Update specs: existing tests still pass with new copy; add "renders no 'STs'"; "price pill shows 5.000 ST in pt-BR" (set locale signal); "card images point to /assets/ui/soul-shop/product-*.webp".
- [ ] Step 4: Run `CHROME_BIN=/snap/bin/chromium npx ng test --watch=false --browsers=ChromeHeadless --include='**/soul-shop/**/*.spec.ts'` from `apps/frontend` → all pass. Commit.

### Task 4: Donate modal

**Files:** Modify `features/soul-shop/pix-donation-dialog.component.{html,css,ts}`, `pix-donation-dialog.component.spec.ts`.

**Interfaces:** Add `art(id: string): string` → `/assets/ui/soul-shop/pack-${id}.webp` for the six known ids else `pack-brl_25.webp`; `sparkles(index: number): number[]` (1→6 by pack index). Use `locale.formatNumber` / `formatMoneyBRL` (drop the local `number`/`money` duplicates or delegate).

- [ ] Step 1: Step 1 view per spec: header title "Donate and redeem ST" + shared intro; pack cards (art, amount nowrap with svg icon, "{base} + {bonus} bonus" when bonus>0, ribbon "+N%", price button), selection state; footer disclaimer + CTA "Generate PIX · {price}" (disabled until selection). Step 2 view: `token-hero.webp`, "Pay with PIX", summary, framed QR, timer, copy, waiting dots, "Generating PIX…"; final states restyled (credited panel with hero coin). Keep all existing behaviour/timers.
- [ ] Step 2: CSS per Global Constraints (width, grid breakpoints, sweep/pulse, twinkle, reduced motion).
- [ ] Step 3: Specs: existing ones pass (update selectors/copy); add "amount and ST in one .amount element"; "unknown package id uses pack-brl_25 art"; "CTA reads 'Generate PIX · R$ 10,00' after selecting brl_10 in pt-BR".
- [ ] Step 4: Run the soul-shop specs → pass. Commit.

### Task 5: Top bar pill

**Files:** Modify `features/play/play.component.{html,css}` (and `.ts` only if a handler is needed — reuse `go('/play/soul-shop')`).

- [ ] Step 1: Replace the soul-token resource with a pill: svg icon, `formatNumber(c.soulTokens)`, gold button "Get ST" (`aria-label`), whole pill clickable to `/play/soul-shop`; Gold resource number also via `formatNumber`. CSS: same height as other resources; 600–1399 px the button collapses to an icon-only "+"-less gold coin button if needed; <600 px existing hide rule unchanged.
- [ ] Step 2: Spec in `play.component.spec.ts` if one exists (else skip with a note): clicking "Get ST" navigates to `/play/soul-shop`.
- [ ] Step 3: Commit.

### Task 6: Verify, screenshot, document, merge

- [ ] Step 1: `cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit`; soul-shop + play specs; `pnpm --filter @nanommo/frontend build --configuration production` (only the known warnings).
- [ ] Step 2: Layout check (the app is auth-gated, so no full-page screenshots): in the dialog and shop specs, render inside a host element sized 390, 768, 1024 and 1440 px wide and assert no element overflows horizontally (`el.scrollWidth <= el.clientWidth + 1` for the modal, each pack card, each product card and each price pill) and that `.amount` stays on one line (`getClientRects().length === 1`). The user does the visual look in the game; record that in STATUS.
- [ ] Step 3: STATUS.md dated entry (what changed, validation run, art pipeline command); `tools/item-illustrations/README.md` section for `import:soul-shop`.
- [ ] Step 4: Final review by one fresh reviewer (most capable model) over the whole branch; fix findings.
- [ ] Step 5: `git merge --ff-only` into local develop from the main checkout (leave the worktree first); report.
