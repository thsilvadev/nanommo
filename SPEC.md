# NanoMMO — Full Technical & Design Specification

> Single source of truth for building NanoMMO, a browser idle MMORPG, in an AI-assisted IDE.
> This document is intentionally exhaustive. Build it phase by phase (see §16 "Build Plan / AI Prompts"),
> not all at once. Every formula, schema and rule below is a decision already made — do not re-derive
> them, implement them as written. Where a value is explicitly marked `TUNABLE`, it is expected to be
> adjusted after playtesting without changing the surrounding system.

## Table of Contents

1. Product Overview & Pillars
2. Tech Stack & Monorepo Layout
3. Core Design Principles (determinism, server authority, seemless idle)
4. Data Model (TypeORM entities)
5. Attributes, Stats & Formulas
6. Progression: Character XP & Mastery
7. Battle Engine (tick simulation, action gauge, prediction queue)
8. Gambit System
9. Mastery Skill Trees
10. Items, Equipment & Inventory
11. Maps, Encounter Queues & Drops
12. Town: Vendor NPC, Warehouse, Chat
13. Market Trade
14. Mail System
15. Accounts, Auth & Security
16. WebSocket Protocol (event catalog)
17. Frontend Spec (routes, components, state, UX)
18. Infra, Docker, Redis, Caddy, CI/CD
19. Testing Strategy
20. Build Plan — Ordered AI Prompts
21. Appendix — JSON Data Files Reference

---

## 1. Product Overview & Pillars

NanoMMO is a **browser-based idle MMORPG**. There is no manual combat input. The player:

1. Creates an account and a single character.
2. Distributes attribute points and equips gear.
3. Configures a **Gambit page** (FFXII-style automated behavior script).
4. Selects a map to grind on. The character fights monsters automatically, one at a time,
   deterministically, for as long as it can sustain itself (potions/food) or until the player intervenes.
5. Returns to town to trade, manage inventory, chat, and use the Market.

**Pillars:**
- **Determinism.** Every battle outcome is a pure function of `(characterState, monsterState, seed)`. No live RNG during battle resolution — everything is computed once, up front.
- **Server-authoritative, client-light.** The client never computes outcomes; it only animates timers derived from server-provided timestamps.
- **Minimal network chatter.** The server pre-computes and pushes a short queue of upcoming battle results so the client can run "seemlessly" for minutes without a single extra request (see §7.4).
- **True idle.** Progress continues while the browser is closed, as long as the character stays on a map (town = paused when offline). No punishing offline penalties beyond running out of consumables.
- **Meaningful automation depth without code.** The Gambit system is the player's entire skill expression. It must be deep (up to 2 chained conditions, 20 lines, 3–25 account-unlocked pages) but never require the player to write logic — only compose from curated lists.

---

## 2. Tech Stack & Monorepo Layout

- **Backend:** NestJS (Node 20+, TypeScript strict), TypeORM, PostgreSQL 16, Redis 7 (BullMQ for scheduled jobs + pub/sub for cross-instance socket fanout), Socket.IO Gateway, class-validator/class-transformer for DTOs, Argon2id for password hashing.
- **Frontend:** Angular 18+ (standalone components, Signals for local/reactive state, RxJS for streams/socket events), Tailwind CSS + Angular CDK (drag-drop, overlay), i18n via `@angular/localize` (pt-BR default + en scaffold).
- **Realtime:** Socket.IO (namespaced: `/game`), authenticated via JWT passed in the `auth` handshake payload.
- **Infra:** Docker Compose (services: `db` [postgres], `redis`, `backend`, `caddy`), Caddy as reverse proxy + automatic HTTPS. Frontend deployed separately on Vercel (not part of docker-compose).
- **CI/CD:** GitHub Actions — build/test on PR, SSH deploy to a private VPS on push to `main` (mirrors the provided `deploy-backend.yml` pattern).

### 2.1 Monorepo layout

```
nanommo/
├── apps/
│   ├── api/                     # NestJS backend
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── account/
│   │   │   │   ├── character/
│   │   │   │   ├── battle/      # battle engine (pure functions, framework-agnostic core)
│   │   │   │   ├── gambit/
│   │   │   │   ├── inventory/
│   │   │   │   ├── equipment/
│   │   │   │   ├── map/
│   │   │   │   ├── town/        # vendor, warehouse
│   │   │   │   ├── chat/
│   │   │   │   ├── market/
│   │   │   │   ├── presence/    # gameplay map presence + reusable online presence
│   │   │   │   ├── mail/
│   │   │   │   └── gateway/     # Socket.IO gateway, thin — delegates to modules
│   │   │   ├── data/            # static JSON: monsters.json, items.json, npc_vendor.json,
│   │   │   │                    # gambit_catalog.json, skill_trees.json, char_xp_curve.json,
│   │   │   │                    # weapon_xp_curve.json — loaded & schema-validated at boot
│   │   │   ├── migrations/
│   │   │   └── main.ts
│   │   └── test/
│   └── web/                     # Angular frontend
│       └── src/app/
│           ├── core/            # auth guard, http interceptor, socket service
│           ├── state/           # signal-based stores (character, inventory, battle, chat, market)
│           ├── features/
│           │   ├── auth/
│           │   ├── character-sheet/
│           │   ├── gambit-editor/
│           │   ├── grind/       # map view + battle bar
│           │   ├── town/
│           │   ├── market/
│           │   ├── mail/
│           │   └── chat/
│           └── shared/          # UI kit, pipes, i18n
├── packages/
│   └── shared/                  # @nanommo/shared — published to nothing, just tsconfig path-mapped
│       ├── src/
│       │   ├── dto/             # request/response DTOs used by both apps
│       │   ├── enums/           # Attribute, DamageType, Slot, GambitConditionId, etc.
│       │   ├── types/           # BattleResult, GambitLine, ItemDefinition, MonsterDefinition...
│       │   └── battle-engine/   # the deterministic battle simulator — pure TS, zero deps,
│       │                        # imported by apps/api AND (optionally) apps/web for prediction/preview
├── docker-compose.yml
├── docker-compose.prod.yml
├── .github/workflows/
│   └── deploy-backend.yml
└── package.json                 # pnpm workspaces
```

**Why `battle-engine` lives in `packages/shared`:** it must be 100% pure (no DB, no Nest DI, no I/O) so it is trivially unit-testable with snapshot tests and so the frontend *could* run the exact same code for a local dry-run preview in the gambit editor in a future iteration, without duplicating logic. The backend module `battle/` is a thin wrapper that feeds this pure engine real character/monster data and persists results.

---

## 3. Core Design Principles (read this before implementing anything)

### 3.1 Determinism

A battle is a pure function:

```
simulateBattle(characterSnapshot, monsterDefinition, gambitPage, seed) -> BattleResult
```

Given the same four inputs, it **always** produces the same `BattleResult`, byte for byte. This is what
makes prediction (§7.4), crash recovery (§7.5), and snapshot testing (§19) possible. The only source of
randomness in the entire battle system is a seeded PRNG (`mulberry32`, see §11.2) — `Math.random()` must
never be called anywhere inside `packages/shared/battle-engine`.

### 3.2 Server authority

The client never decides an outcome. It:
- Sends **intents** (equip item, activate gambit page, select map, eat food) via REST or socket events.
- Receives **facts** (battle results, resolved timestamps, inventory diffs) and renders them.
- Animates progress bars from `startAt`/`endAt` timestamps it was given — it does not simulate anything itself for MVP (the shared battle-engine package exists for future client-side preview, not required at launch).

### 3.3 Seemless idle via the Battle Queue

See §7.4 for full detail. In short: the server keeps a rolling queue of the **next 5 battles**
already fully simulated and stored, so the client can animate for minutes without a round-trip, and the
server only needs to "resolve" (apply effects) one battle at a time via a scheduled job.

### 3.4 What "recalculation" means

The battle queue is invalidated and rebuilt from scratch whenever, and only whenever:
- The player changes their **active gambit page** (or edits the currently active one); during an active battle the change is persisted for future battles while the active battle snapshot remains unchanged (see §8.5).
- The player spends **attribute points** that change combat statistics; during an active battle the spend is accepted but only affects battles after the active snapshot resolves.
- The player changes **equipment**.
- The player consumes a **food** item manually from the inventory UI (as opposed to via gambit) or otherwise changes buffs outside of the auto-battle loop.
- The player switches **map**.
- The player **levels up** mid-queue in a way that changes stats (handled automatically by the resolver, not player-triggered, but still forces a requeue — see §7.6).

All future-combat mutations use one BattleService-owned boundary. If an unresolved queue entry satisfies `startAt <= now < endAt`, the mutation is still accepted after validation: persist the new Character/Gambit state, preserve the active BattleQueueEntry and its BullMQ job unchanged, and invalidate only stale future entries after that active battle. Do not schedule a replacement chain while the battle is active; rebuild the canonical queue to depth 5 after it resolves, using the new state. When no battle is active, invalidate stale unresolved entries and rebuild immediately if the character remains eligible to grind. Failed validation happens before queue invalidation. Editing an inactive Gambit page and re-activating the page that is already active are no-ops for queue invalidation.

Anything else (a battle resolving normally, a potion being consumed by the gambit as predicted) does **not** trigger recalculation — it was already accounted for in the original simulation.

After a successful HTTP equipment or consumable mutation, the frontend MUST apply the authoritative Character/Inventory/Equipment state returned by that mutation immediately. Attributes and Stats MUST NOT wait for a follow-up Character poll to reflect the new state. The client never recomputes gameplay formulas; it only presents the authoritative response.

---

## 4. Data Model (TypeORM entities)

Below is the authoritative schema. Field names are the actual TypeORM property names to use. `jsonb` columns are Postgres JSONB. All IDs are UUID v4 unless noted. Implement as TypeORM entity classes with decorators; this section defines contract, not literal decorator syntax.

### 4.1 `User`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| username | varchar(16), unique, **case-sensitive** | also the character name (1 char/account) |
| email | varchar, unique | |
| passwordHash | varchar | argon2id |
| cpfHash | varchar(64), unique | `HMAC-SHA256(cpf, PEPPER)`, hex. Raw CPF is **never stored**. |
| emailVerified | boolean, default false | |
| emailVerificationToken | varchar, nullable | |
| passwordResetToken | varchar, nullable | |
| passwordResetExpiresAt | timestamptz, nullable | |
| activeSessionId | varchar, nullable | single active session enforcement, see §15.5 |
| isMuted | boolean, default false | |
| muteExpiresAt | timestamptz, nullable | |
| createdAt / updatedAt | timestamptz | |

### 4.2 `Character`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| userId | uuid, FK → User, unique | 1:1 |
| name | varchar(16) | denormalized copy of `User.username` |
| dominantHand | varchar(5), default right | right/left; presentation only, never changes semantic hand API slots |
| sex | varchar(6), nullable | `male` / `female`; set once by the 3D creator. Also reserved for gendered PT-BR text |
| height | smallint, nullable | height band 1–4, derived by the server from `heightCm` (145 → 1, 146–175 → 2, 176–204 → 3, 205 → 4) |
| heightCm | smallint, nullable | 145–205; model scale |
| appearance | jsonb, nullable | `{ v: 1, hair, hairColor, skin, face, nose, mouth, mouthDetails, chest, facialHair, piercing, tattoo }`, each an index into `appearance_catalog.json` for that sex. **NULL means the character has not been through the 3D creator** |
| knownItemIds | jsonb, default [] | item IDs the character has seen/acquired; separate from inventory quantity |
| level | int, default 1 | 1–99 |
| xp | bigint, default 0 | current XP toward next level |
| unspentAttributePoints | int, default 0 | |
| str / agi / dex / vit / int / luk | int, default 5 each | base 5 |
| gold | bigint (numeric(15,0)), default 0 | cap 1,000,000,000,000 |
| hpCurrent | int | persisted so grind can resume mid-HP |
| spCurrent | int | |
| currentMapId | varchar, NOT NULL | canonical physical location; `map_town` = Town |
| status | enum('town','grinding','dead_pending_return') | |
| activeGambitPageId | uuid, FK → GambitPage, nullable | |
| lastDeathLog | jsonb, nullable | see §7.7, overwritten each death |
| activeFoodBuff | jsonb, nullable | `{ itemId, hpRegenPerTenTicks, spRegenPerTenTicks, expiresAt }` legacy fallback for food-buff state |
| diet | jsonb, default [] | ordered array of up to three unique food entries `{ itemId, consumedAt, digestUntil, dietLevel }`, oldest first and newest last; expired entries remain until shifted out |
| dietLevels | jsonb, default {} | `{ [itemId]: { level: 0..3, lastDigestUntil } }`; retained items own a streak level, evicted items have level 0 but may retain a future digestion boundary |
| autoFeed | boolean, default false | authoritative server-side food automation toggle |
| activeTempBuffs | jsonb, default [] | array of `{ source, stat, mult|flat, expiresAt|expiresAtTick }` from skills like Bloodlust |
| statusEffects | jsonb, default [] | persistent Character status rows `{ type, sourceSkillId, expiresAt? }`; finite effects carried across a successful FLEE use absolute ISO `expiresAt`. `appliedAtTick`/`expiresAtTick` are battle-snapshot-local only. |
| lastSeenAt | timestamptz | online/offline metadata; future heartbeat owns online freshness, not gameplay map membership |
| regenAnchorAt | timestamptz, nullable | stable origin for the character's globally aligned 10-second regeneration timeline |
| createdAt / updatedAt | timestamptz | |

Character creation bootstrap (one time only): seed the starter pack with 50 `pot_hp_small` and 5 `food_bread`. Characters start with a `Knife` (`equip_knife`, dagger, +11 ATK) equipped in `mainHand`; it is a dedicated starter item and is not added to inventory. A character with no active food buff is **Hungry** and cannot enter or continue grind until food is consumed. New characters start with current HP/SP equal to their authoritative maximums.

**3D appearance (one time only).** A new character is created with name, dominant hand, `sex`, `heightCm` and `appearance` in the same request; a character created before the 3D creator saves them once through `POST /characters/appearance` (a second save is refused with 409). The server validates every index against `appearance_catalog.json` for the chosen sex, derives the height band and applies a one-time base-attribute adjustment: band 1 STR −2 / LUK +2, band 2 STR −1 / LUK +1, band 3 STR +1 / LUK −1, band 4 STR +2 / LUK −2 (through the future-combat mutation path). While `appearance` is NULL every mutating game request and socket action is refused with `403 APPEARANCE_REQUIRED`; reads, auth, notifications and the creator itself stay available. The client shows the character as a three.js model (Idle) in the creator and in the Character Summary portrait, holding one placeholder model per hand weapon type.

### 4.3 Mastery category progress (`weapon_proficiencies` legacy table)
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| characterId | uuid, FK | |
| weaponType | varchar(16) | one of `sword`, `greatsword`, `dagger`, `bow`, `staff`, `rod`, `shield`, `rune` |
| level | int, default 0 | 0–20; derived from cumulative Mastery XP by the shared threshold table (§6.5) |
| xp | bigint, default 0 | cumulative Mastery XP for this category |
| spentSkillPoints | int, default 0 | ranks purchased in this category; must not exceed Mastery level |
| skillRanks | jsonb, default `{}` | map from skill ID to allocated rank; ranks survive death |

Unique index on `(characterId, weaponType)`. Character creation and the migration seed exactly one row for each of the eight categories at level 0, 0 XP, 0 spent points, and no learned ranks. The SQL table name remains `weapon_proficiencies` for compatibility; its legacy level-1-to-50 meaning is retired.

### 4.4 `InventoryItem` (also reused, with a `location` discriminator, for Warehouse)
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| characterId | uuid, FK | |
| location | enum('inventory','warehouse') | inventory = 50–80 slots, warehouse = 15–40 slots |
| slotIndex | int | position, enforced unique per `(characterId, location, slotIndex)` |
| itemId | varchar | references static `items.json` id |
| quantity | int, default 1 | stackables up to 50; equipment always 1 |
| instanceData | jsonb, nullable | for equipment: `{ rolledAttribute, rolledValue }` (see §10.3). Null for stackables. |

### 4.5 `EquippedItem`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| characterId | uuid, FK, unique with `slot` | |
| slot | enum(head, body, mainHand, offHand, shoes, cape, acceslukyLeft, acceslukyRight) | |
| itemId | varchar | |
| instanceData | jsonb, nullable | `{ rolledAttribute, rolledValue }` or catalogue-defined elemental affinity for shoes |

Catalog equipment with `slot: accesluky` is compatible with either persisted `acceslukyLeft` or `acceslukyRight`; the persisted EquippedItem always stores the explicit left/right slot.

### 4.6 `GambitPage`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| characterId | uuid, FK | |
| slotIndex | int(0-2) | exactly 3 rows per character, seeded empty at creation |
| title | varchar(30), nullable | |
| lines | jsonb | array (max 20) of `GambitLine`, see §8.2 for exact shape |

### 4.7 `BattleQueueEntry`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| characterId | uuid, FK | |
| sequenceIndex | int | 0..4, position within the rolling 5-deep queue |
| mapId | varchar | |
| monsterId | varchar | |
| startAt | timestamptz | |
| endAt | timestamptz | |
| outcome | enum('win','loss') | |
| log | jsonb | full deterministic tick log, see §7.7 |
| xpGain | bigint | |
| goldGain | int | |
| drops | jsonb | array of `{ itemId, quantity }` resolved at simulation time |
| hpAfter / spAfter | int | character HP/SP at the end of this battle, carried into the next |
| resolved | boolean, default false | flips true once the resolver job has applied its effects |
| seedUsed | varchar | the exact PRNG seed string used, for debugging/replay |

Indexed on `(characterId, sequenceIndex)`. Only unresolved future entries live here. On resolve the row is **marked resolved, not deleted**: the row stays as the audit trail of what was fought, and "unresolved entries" means `resolved = false` (the field above) — every read path filters on it, including `GET /battles/queue` and the §7.5 recovery pass. The only rows ever **deleted** are the ones that never happened: the rest of the chain after a death (§7.6) and the chain invalidated by a level-up (§6.3/§3.4). The last-death log is copied into `Character.lastDeathLog` separately, so nothing is lost by keeping resolved rows.

### 4.8 `MapKillCounter`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| characterId | uuid, FK | |
| mapId | varchar | |
| epoch | int, default 0 | increments every 10,000 kills on this map, see §11.2 |
| mapKillCount | int, default 0 | resets to 0 when epoch increments |
| perMonsterKillCount | jsonb, default {} | `{ [monsterId]: number }`, also resets per epoch |

Unique on `(characterId, mapId)`.

### 4.9 `MarketOrder`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| characterId | uuid, FK | owner |
| type | enum('sell','buy') | New orders may only use sell; buy is retained solely for legacy escrow reconciliation |
| itemId | varchar | |
| itemInstanceData | jsonb, nullable | server-copied canonical instance snapshot for sell listings; historical buy rows are legacy only |
| quantity | int | equipment orders always quantity = 1 |
| pricePerUnit | int | gold per unit; total listing/purchase value is capped at 999,999,999 gold |
| escrowedItemQuantity | int, nullable | for sell orders, mirrors `quantity` while in escrow |
| escrowedGold | bigint, nullable | legacy active buy-order escrow only; reconciled to idempotent Auction House mail, never matched |
| status | enum('active','fulfilled','cancelled','expired') | |
| createdAt | timestamptz | |
| expiresAt | timestamptz | sell listing expires seven days after creation; legacy rows retain their stored deadline |

### 4.10 `MarketDeal` (history, last 15 shown per player per §47)
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| buyerCharacterId | uuid, FK | |
| sellerCharacterId | uuid, FK | |
| itemId | varchar | |
| itemInstanceData | jsonb, nullable | server-copied canonical instance snapshot for sell listings; historical buy rows are legacy only |
| quantity | int | |
| pricePerUnit | int | gold per unit; total listing/purchase value is capped at 999,999,999 gold |
| feeCollected | bigint | 5% of `quantity*pricePerUnit`, paid by buyer |
| dealAt | timestamptz | |

### 4.11 `MailMessage`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| recipientCharacterId | uuid, FK | |
| itemId | varchar, nullable | null for pure-gold mails (not used in MVP, but future-proof) |
| itemInstanceData | jsonb, nullable | server-copied canonical instance snapshot for sell listings; historical buy rows are legacy only |
| quantity | int, nullable | |
| subject | varchar | e.g. "Market sale delivery", "Order cancelled" |
| createdAt | timestamptz | |
| expiresAt | timestamptz | sell listing expires seven days after creation; legacy rows retain their stored deadline |
| collected | boolean, default false | |

### 4.12 GlobalChatMessage
Global messages are persisted in PostgreSQL with a UUID, nullable sender Character relation, sender-name snapshot, plain text and server timestamp. See §12.3 for retention and delivery. Idle Journal entries are character-scoped and Redis-only; they are not stored in this entity.

### 4.13 `ChatReport`
| field | type | notes |
|---|---|---|
| id | uuid, PK | |
| reporterUserId | uuid, FK | |
| reportedUserId | uuid, FK | |
| messageSnapshot | varchar(200) | the reported text, for moderation review |
| createdAt | timestamptz | |

A simple threshold job (e.g., 5 distinct reporters within 24h) auto-applies `User.isMuted = true` + `muteExpiresAt` (`TUNABLE`, default 24h global mute). Document this as a scheduled/triggered check in `chat` module; manual admin override is out of scope for MVP (no admin panel).

---

## 5. Attributes, Stats & Formulas

No classes. Every level-up grants **5 unspent attribute points** (`TUNABLE`), freely assignable to any of the 6 attributes. Base value at character creation is **5 in each attribute**.

These formulas were designed after the shape of Ragnarok Online (soft-cap DEF formula, ASPD-as-diminishing-returns), Priston Wars (elemental % resistance instead of flat magic defense), and MU Online (simple additive ATK from a primary stat + gear). They are original values tuned for this game, not copied numbers.

### 5.1 Attribute → Stat mapping

| Attribute | Feeds |
|---|---|
| STR (Força) | Physical ATK |
| AGI (Agilidade) | Attack Speed (ticks to fill the **basic Attack** action gauge), Evasion |
| DEX (Destreza) | Accuracy, Cast Time Reduction (CTR) |
| VIT (Vitalidade) | Max HP, HP regen |
| INT (Inteligência) | Max SP, SP regen, Magic ATK |
| LUK (Sorte) | Crit Chance |

### 5.2 Derived stat formulas

The six attributes are always present at character creation with value 5. Each point contributes to one or more derived stats through the following NanoMMO formulas. The design is inspired by Ragnarok Online relationships, but the numeric values are original to NanoMMO.

attack = floor(STR * 2) + weaponAttack
magicAttack = floor(INT * 2) + weaponMagicAttack
defense = equipmentDefense
maxHp = 50 + floor(VIT * 18) + 5 * (level - 1) + equipmentMaxHp
maxSp = 20 + floor(INT * 8) + 2 * (level - 1) + equipmentMaxSp
attackSpeed = 100 + floor(AGI * 2)
castTimeReduction = floor(DEX * 2)
evasion = 99 + floor(AGI / 3)
accuracy = 79 + floor(DEX / 3) + equipmentAccuracyModifier + passiveAccuracyModifier
hpRegenPerTenTicks = 1 + floor(VIT / 20)
spRegenPerTenTicks = 1 + floor(INT / 20)
critChance% = 1 + floor(LUK * 0.3 * 10) / 10

Attack Speed is displayed as a rating where higher is faster. Attack Speed affects only the character's basic Attack gauge: active status penalties are subtracted from the rating, then the effective value is clamped to 0–800 and converted to the preparation curve in §7.2 (16 ticks at AS 0 down to zero at AS 800, plus a fixed two-tick lock). Cast Time Reduction is derived as floor(DEX × 2), with no +100 baseline; 100 CTR removes one tick from a character skill's base cast duration. Players read this in the Game guide (tables of attributes, cast time and elements, each computed by the battle's own functions). Battle regeneration is recovered every 20 ticks (10 seconds); off-battle regeneration remains on globally aligned 10-second wall-clock boundaries.

At level 1 with all six attributes at 5 and the starter Knife's +11 ATK:

ATK 21 | MATK 10 | DEF 0 | Max HP 140 | Max SP 60
Attack Speed 110 | Cast Time Reduction 10
Evasion 100 | Precision 80
HP Regen 1 / 10 seconds | SP Regen 1 / 10 seconds
Critical 2.5%

Equipment stat bonuses are added to the corresponding attributes before these formulas. Flat equipment Max HP/Max SP and weapon ATK are added directly. Character base Move Speed is 50 + level, so each character level already contributes exactly +1 Move Speed (level 1 starts at 51).

**Physical damage mitigation (hybrid flat + relative DEF):**
```
raw = max(0, rawDamage)
armor = max(0, DEF) * 1.10
flatReduction = armor * 0.425
relativeReduction = raw * armor / (armor + 250)
finalPhysicalDamage = max(raw * 0.01, raw - flatReduction - relativeReduction)
```

Physical mitigation treats DEF (including buffs) as 10% more effective armor in both terms. Effective armor combines a flat reduction (0.425 damage per effective armor) with a relative reduction (`armor / (armor + 250)`) so DEF remains useful against both small early-game hits and large later-game hits. This scales DEF's contribution, rather than applying a flat 10% damage reduction: zero DEF still provides no mitigation. Physical damage cannot be reduced below 1% of its raw pre-mitigation value. Magical and pure damage are unchanged. These values are NanoMMO balance parameters, not a copied Dota formula; validate against representative equipment tiers and monster attacks before further tuning. Critical-hit scaling, monster damage-type multipliers, and direct-damage variance are applied in their existing order around physical mitigation.
The combined flat and relative terms have diminishing returns, while the 1% floor ensures that even very high DEF cannot fully negate physical hits. Unlike a purely percentage-based armor curve, the flat term also creates visible value at low DEF values; unlike pure flat reduction, relative mitigation scales against large late-game hits.

**Magic damage mitigation (absolute MDEF, 2026-12-26):**
```
mdef = equipment (base + 4 per refinement level) + statuses − the strongest Madness aura of the other side
finalMagicDamage = rawDamage * 100 / (100 + mdef)          when mdef ≥ 0
finalMagicDamage = rawDamage * (2 − 100 / (100 − mdef))    when an aura takes it below zero
```
MDEF is a number like DEF, not a percentage: 25 reduces magic damage by 20%, 50 by 33.3%, 100 by 50%, 200 by 66.7%. Every point is worth 1% more life against magic, there is no cap and nobody is immune. The code is `packages/shared/src/battle-engine/magic-defense.ts` (`MDEF_SCALE = 100`). The catalogue came from the old percentages: gear × 1.5 (which keeps a set worth 10 to 40% within 3 points of what it was), monsters converted exactly (55% → 122, 60% → 150), Kombucha 15 → 25, a soul 5 → 8, Madness 3/6/9/12/15 → 3/7/10/14/18 (the same effect on a foe without MDEF). Snapshots of fights generated before this rule carry `mdefPercent` and are still read as a percentage.

**Hit / evasion resolution:**
```
hitChance% = clamp(100 + accuracy - evasion, 5, 95)
```
Rolled once per basic attack at resolution time using the seeded PRNG (§11.2) — deterministic given the seed, not "live" randomness. Under this formula, Precision 80 versus Evasion 100 gives 80% hit / 20% miss. Monster Accuracy/Evasion values must be calibrated onto this same scale before these player baselines are active; do not reuse the current low monster Evasion values unchanged. Active abilities do not roll Accuracy/Evasion or critical hits unless an explicitly specified future exception says otherwise.

**Critical hits:**
```
isCrit = roll() < critChance%
damage = isCrit ? damage * critMultiplier : damage
```

### 5.3 Hand equipment and weapon identity

The eight canonical Mastery categories are Sword, Greatsword, Dagger, Bow, Staff, Rod, Shield, and Rune. Sword, Dagger, and Rod are one-handed primary weapons. Greatsword, Bow, and Staff occupy both hands. Dagger is the only weapon that may occupy either semantic hand; Shield and Rune are off-hand equipment. A secondary item may be equipped with an empty primary hand (for example Shield only, or the remaining Dagger after the primary one is removed); when a primary is present it must be a compatible one-handed weapon. Dagger + Dagger and Sword/Rod + Dagger are legal; Sword + Sword is forbidden. Shield and Rune may pair with any one-handed primary. The item catalogue's slot, twoHanded, and allowedOffHandTypes metadata is the authoritative compatibility contract; do not maintain a second hard-coded weapon-name matrix.

The semantic slots remain mainHand (primary) and offHand (secondary), independent of a character's saved dominantHand (right or left). Dominant hand mirrors only the UI presentation; API names and combat semantics never change. A two-handed equip returns a conflicting secondary item to inventory. The server validates final hand combinations for every equip mutation.

Main-hand weapon ATK contributes at 100%; secondary-hand weapon ATK contributes at 50%. Only the secondary weapon's ATK is reduced: attributes, defensive properties, and other bonuses/effects remain at full value. The equipped secondary weapon tooltip displays its original ATK struck through and the effective 50% contribution beside it, using the shared CatalogService tooltip path.

Basic Attack's damage type comes from the main-hand item and timing uses the universal Attack Speed formula (§7.2), not legacy weapon timing metadata. Active skills require the relevant mastery rank, required equipment, sufficient SP, and a ready cooldown; active abilities do not roll Accuracy/Evasion or critical hits. Positional abilities consume the battle-distance-movement contract at the end of this document.

---

## 6. Progression: Character XP & Mastery

### 6.1 Design intent

Reaching character level 60 should take roughly **1 month of continuous idle grinding** (excluding time spent in town), and the **single step from level 59 to 60 alone** should account for roughly **half of that month** — i.e. the curve is dominated by its own tail, early levels fly by, the last stretch dominates. Beyond level 60 (cap 99), growth becomes deliberately near-impossible, framing 99 as an aspirational horizon rather than a realistic target. Mastery is separate per category, starts at level 0, and is capped at level 10; skill points are earned by Mastery levels and spent on ranks.

Both curves below were derived, not guessed: a small simulation (`packages/shared` should ship the generator script as `scripts/generate-xp-curves.ts` for future rebalancing) assumed **~20 effective idle-hours/day**, an **average battle length of 15s**, and an average XP-per-kill of `18 * monsterLevel^1.15` (this constant also drives `xpReward` in `monsters.json` — the two are the same formula, keep them in sync). Solving for these targets yields a clean **geometric doubling curve** up to level 60, then a steeper geometric tail to 99.

### 6.2 Character XP formula

```
xpToNextLevel(L) =
  if L <= 60:  round(C1 * 2^(L-1))
  if L  > 60:  round(xpToNextLevel(60) * 1.35^(L-60))

C1 = 2.4433638740432053e-10   // derived constant, TUNABLE only via full curve regeneration
```

**Levels 1–14 are hand-tuned (2026-12-23)** and do not follow the formula: `45, 95, 145, 195, 470, 725, 915, 1075, 1445, 1700, 1950, 2350, 3100, 3900`. Stored XP is the XP of the current level, so a Character already above the new cost levels up on the next win. Targets for hunting time (median of the six weapons, `node scripts/measure-progression.js`): level 5 in about 10 minutes, 10 in about 1 hour, 15 in about 4 hours.

Do not hand-edit individual level values from 15 on — if rebalancing is needed, adjust `C1` and/or the two exponents (`2.0` early ratio, `1.35` late ratio) and regenerate the full table. The current Grind reward resolver applies a **0.25 global XP pacing multiplier** and a level-gap multiplier: 100% when the character is at most 3 levels above the monster, 70% at +4, 50% at +5, 30% at +6, and 5% at +7 or more. The character level is taken from the immutable battle snapshot; canonical monster `xpReward` values remain the base source data. The complete precomputed table (all 98 rows: `level, xpToNext, cumulativeXp, estHoursAtThisLevel, estDaysAtThisLevel`) ships as `char_xp_curve.json` (§21) — **load this at boot and use it directly**; do not recompute the formula at runtime, just index into the table by level for O(1) lookups.

Sanity checkpoints from the generated table (assumptions above): level 60 reached at ~600 idle-hours (~30 days); level 59→60 alone takes ~294 idle-hours (~14.7 days, essentially half the total climb to 60); level 90 is ~205 years; level 99 is deliberately beyond any realistic playtime. This matches the intent: fast early game, brutal late game, 99 as a horizon.

### 6.3 Level-up effects
- unspentAttributePoints += 5 per level.
- Native derived resources increase independently of attributes: maxHp += 5 and maxSp += 2 per level, through the level-aware formulas in §5.2.
- On resolution, current resources receive the same direct native gain: hpCurrent += 5 and spCurrent += 2 per level, each clamped to the newly derived maximum. Do not ratio-scale current resources.
- Character base Move Speed is 50 + level, which already supplies +1 Move Speed per level.
- Triggers a **battle queue recalculation** (§3.4) since stats changed.

The level-up resource gain is a fixed per-level increment, not a percentage adjustment. For multiple levels gained in one resolve, add 5 × levelsGained HP and 2 × levelsGained SP exactly once to the post-battle current resources, then clamp against the final level's derived maxima. Equipment and attribute bonuses still contribute to the final maxima but do not change the native per-level increments.

A single XP resolution SHALL consume every XP threshold crossed by the awarded XP, allowing multiple level gains when enough XP is awarded. Each crossed threshold is consumed in order and excess XP remains stored toward the next level. The reduced Grind XP rate is the pacing control. This is enforced server-side in the authoritative resolver.

### 6.3.1 Attribute allocation and future-battle safety

Spending unspent STR/AGI/DEX/VIT/INT/LUK points is a combat-state mutation because those attributes feed derived combat statistics. The server validates the complete spend before persisting it. If an unresolved `BattleQueueEntry` is currently in flight (`startAt <= now < endAt`), the request is still accepted: the Character attributes are updated, the active battle entry/job remain unchanged, and only stale future entries after that active battle are invalidated. The future chain is rebuilt from the persisted post-spend Character state after the active battle resolves. When no battle is in flight, the successful spend immediately invalidates the unresolved future chain through the same BattleService-owned discard/cancel/rebuild boundary used by level-up, equipment and food mutations.

### 6.4 XP loss on death

On loss, before returning to town: `xp = max(0, xp - floor(xpToNextLevel(currentLevel) * 0.05))` — i.e. **5% of the XP required for the current level** is lost, truncated to a whole number of XP and never dropping XP below 0.

Two things this deliberately does *not* do, both settled as of 2026-09-28 (previously listed as divergence #1 in `design.md`; the code was kept and this section was brought in line with it):

- **No `cumulativeXp` floor.** An earlier draft of this section clamped at `cumulativeXp[currentLevel-1]`. That clamp is undefined under the toward-next-level model §4.2 actually uses: `characters.xp` holds XP *toward the next level*, not a cumulative total, so there is no "previous level's threshold" to clamp at. The clamp at **0** is what actually prevents a de-level — a character who would lose more XP than they hold keeps their level and lands on exactly 0, never below.
- **No rounding up.** `floor`, not `round`: at level 10 that is 1 XP where `round` would give 2.

Implemented as written in `battle.service.ts:545-546`; verified by `apps/api/test-phase3-death.js` (level 10 → `floor(30 × 0.05) = 1`; level 20 seeded at 1 XP with `floor(73 × 0.05) = 3` → clamped to 0, level unchanged at 20).


### 6.5 Mastery XP and levels

Mastery XP is awarded transactionally when the authoritative BattleService resolves a battle, using only the immutable equipment snapshot and actions recorded by that battle. Defaults are 2 XP for a successful offensive action with a two-handed weapon; 1 XP for each occupied one-handed weapon hand per successful offensive action; and 1 defensive XP for each equipped Shield or Rune when an incoming enemy attack/ability is confirmed as landed. Two Daggers therefore credit 2 XP to Dagger per eligible offensive action. Basic-attack misses award no offensive XP. An action skipped because it is unlearned, unequipped, on cooldown, or lacks SP awards no XP. An incoming miss awards no defensive XP. A battle retry or duplicate delivery MUST NOT award the same Mastery XP twice.

All eight categories (sword, greatsword, dagger, bow, staff, rod, shield, rune) begin at level 0, 0 XP, and no learned ranks. Mastery level is capped at 20 and earned XP/levels/ranks survive death. The canonical shared data source must define the threshold table; frontend/backend must not independently derive it. Mastery thresholds are shared and continuous; validate their pacing against the active character XP curve and level-gap-adjusted rewards rather than treating older action-count checkpoints as current guarantees.

The cumulative XP at which each level starts is `MASTERY_LEVEL_XP_THRESHOLDS` (`packages/shared/src/battle-engine/mastery-rewards.ts`, 2026-12-23):

| Level | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| XP | 50 | 200 | 500 | 1,025 | 1,887 | 2,787 | 3,837 | 5,037 | 6,437 | 8,037 |

| Level | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---|---|---|---|---|---|---|---|---|---|
| XP | 9,887 | 11,937 | 14,237 | 16,787 | 19,587 | 22,637 | 25,987 | 29,637 | 33,637 | 37,987 |

At level 20 a category stops gaining XP, in solo and in party alike (`addMasteryXp`), and the screen says "Max level", so everyone starts from the same point if the cap ever rises. XP stored on the old curve (cap 10 at 21,152) is converted once, by the migration that ships with this curve and must run before the new API serves players, to the same level and the same share of that level (`rebaseMasteryXp`); XP above the old cap becomes exactly 8,037. Measured pace: Mastery 10 falls between Character levels 23 and 34, depending on the weapon. Change the curve only in the shared table.

Four API environment settings control reward amounts and must be validated as non-negative integers at boot: MASTERY_XP_TWO_HANDED_ACTION=2, MASTERY_XP_ONE_HANDED_ACTION=1, MASTERY_XP_SHIELD_ON_HIT=1, and MASTERY_XP_RUNE_ON_HIT=1. Environment parsing belongs to the API, never the shared simulator.

---

## 7. Battle Engine

Lives in `packages/shared/src/battle-engine/`. Pure functions only — no DB, no Date.now() (all "time" is tick-indexed integers; wall-clock timestamps are attached by the caller in `apps/api` after simulation).

### 7.1 The tick

**1 tick = 500 ms of in-game combat time.** A battle is simulated as a deterministic loop over integer ticks starting at 0, until one combatant's HP reaches 0. There is **no maximum tick count, timeout, or duration-based defeat**; a battle cannot be declared a loss merely because it lasted a long time. The simulator remains independent of wall-clock APIs. The API records `tickDurationMs = 500` on each `BattleQueueEntry` and its immutable log header, then converts `durationTicks` to timestamps (`endAt = startAt + max(500ms, durationTicks × tickDurationMs)`). The frontend uses the entry's recorded tick duration for event projections and renders the server-provided `startAt`/`endAt`; it never infers an outcome or fabricates progress.

### 7.2 Action gauges

Each combatant (character and monster) has an independent `attackGauge` for basic Attacks. The Character's preparation gauge uses `preparationTicks = 16 × (800 - effectiveAttackSpeed) / 800` and adds `1 / preparationTicks` per eligible half-second tick; a zero preparation is immediately ready. It preserves fractional progress when a status changes the refill rate. A resolved basic attack imposes a separate fixed two-tick (one-second) lock; after an event at N, N+1 is ineligible and N+2 is the earliest next event. Character skills use immediate Cast Gambit intent and a pending cast timer, not the character Cast gauge. Character `use_item` is also an immediate Cast Gambit intent (battle inputs with `itemRulesVersion: 1`): a condition-true, legal item line resolves on the character's next tick that is not casting a skill or inside the two-tick item lock, limited only by its cooldown category (Potions 10 s, Tonics 30 s, Super Tonics 60 s). Older persisted inputs replay with the legacy character Cast gauge for `use_item`, `defend`, and `wait`; monsters retain their existing Attack/Cast gauges. Gauge fires evaluate the Gambit for only that action type, then reset even if no matching action is legal (a wasted fire; see §7.3). Attack Speed affects only the basic Attack gauge.

```
effectiveAttackSpeed = clamp(attackSpeed - activeAttackSpeedPenalty, 0, 800)
preparationTicks = 16 * (800 - effectiveAttackSpeed) / 800
if preparationTicks == 0: attackGauge is immediately ready
else: attackGauge += 1 / preparationTicks
The legacy Character Cast gauge threshold (inputs without `itemRulesVersion: 1`) applies only to non-skill Cast actions and is `16 - 2 * floor(DEX * 0.05)` (minimum 6 ticks), exactly double its former tick threshold to preserve elapsed seconds. Character skills do not wait for this gauge.
```

The catalog contract is typed by `StatusEffectDefinition` in `packages/shared/src/types/index.ts`; supported status fields are `id`, `name`, `stackable`, `statusDurationTicks`, `maxStacks`, `moveSpeedPenalty`, `moveSpeedPenaltyPerStack`, `attackSpeedPenalty`, `attackSpeedPenaltyPerStack`, and `reapplication: "refresh"`. The active Attack Speed penalty is the sum of `attackSpeedPenaltyPerStack` for each active stackable-status stack (up to its catalogued `maxStacks`) and `attackSpeedPenalty` for each active non-stackable status. These are fixed rating-point subtractions, not percentages. The Character preparation curve is linear from 16 ticks (8 seconds) at effective Attack Speed 0 to zero preparation at 800. The separate two-tick resolving lock is fixed at one second and is never accelerated by rating or temporary multipliers. Expected event-to-event intervals are 18 ticks (9 seconds) at AS 0, 14 ticks (7 seconds) at AS 210 after discrete gauge quantization, and 2 ticks (1 second) at AS 800. `weaponBaseAttackTicks` values remain catalogued but do not override this rating-based Character interval. Applying, stacking, or expiring a status recalculates the next gauge increment and preserves progress already accumulated.

Status application contract: supported monster skills and character Mastery actions/passive procs can apply statuses to either combatant. IDs are resolved through canonical `status_effects.json`; duration, stackability, stack cap, reapplication policy and catalogue-defined penalties belong in the catalogue rather than being duplicated on the skill. Character passive effects such as Swordsmanship Bleed and Shield Bash additionally consume their skill-catalogue proc chance and payload. Passive procs are status/effect events, never new Gambit actions or gauge consumers; Shield Bash's stun event carries `sourceSkillId: "shield_bash"` and `passiveProc: true`. Format it as `<target> is stunned by Shield Bash.` without treating it as a character action. An absent status ID applies no status. `effect.statusChance` is optional (default 1) and clamped to 0–1; application is considered only after the action lands. The simulator does not consume a seeded RNG roll when application is impossible because a stack cap is reached or a non-stackable instance is active without a refresh policy; guaranteed chance 1 also does not advance the RNG stream. A stackable status is one runtime entry per active stack, each with its own `appliedAtTick`, `expiresAtTick`, optional `sourceSkillId`, source actor and resolved per-instance penalties. New stacks are ignored at `maxStacks` without refreshing existing stacks. A non-stackable status is ignored while active unless `reapplication: "refresh"`, which replaces the existing instance and starts a fresh duration. Duration is `max(1, floor(statusDurationTicks))`. Expiration is checked before actions each tick (`expiresAtTick <= tick`); losing a stack while others remain emits `status_stack_lessened`, while the final stack or a non-stackable expiry emits `status_ended`. Current catalogue modifiers wired into combat are Move Speed and Attack Speed penalties, plus effect-specific mechanics for Bleed, Burn, Stun, Disarm, War Cry and Magic Barrier; any additional status mechanic needs explicit field semantics and engine behavior, not just a new JSON row.

Monsters retain their catalogued `atkSpeedTicks` baseline from `monsters.json`; an active Attack Speed penalty adds `penalty * 18 / 800` ticks to that basic-attack interval without applying the Character preparation curve or cap. Monster Cast actions are evaluated deterministically each tick. When the first legal Cast-Gambit `use_skill` is selected and in range, the monster starts a pending cast immediately; its duration is `max(0, floor(baseCastTicks))`, defaulting to twelve ticks (the former six-second baseline) when the catalogue omits the field. Tick 0 is the initial instant, so a four-tick skill selected at T0 resolves at T4. While casting, the monster's basic-Attack gauge is held/reset and no second action resolves. SP is paid and cooldown begins when the skill resolves. Once a zero-cooldown skill resolves, the next legal cast may begin at that resolution boundary, without a second effect resolving on the same tick; this preserves Wailing Wraith Ice Bolt's T4/T8/T12 timing. Monster skills remain catalog-driven and do not use character CTR, equipment or mastery ranks.

Monster mana is a real battle resource. Every monster begins a battle at its catalogue `maxSp`; all current monsters use 60 max SP except `mon_venomviper` and `mon_wraith`, which use 80. Every monster regenerates 2 SP per 20 battle ticks (10 seconds), capped at max SP. Monster-skill costs are declared by `skill_trees.json`: `monster_skill_massive_damage` (Enraged Strike) costs 30 SP, `monster_skill_self_heal` (Regenerate) costs 15 SP, `monster_skill_ice_bolt` (Ice Bolt) costs 10 SP, and `monster_skill_stun` (Ground Slam) costs 30 SP. Costs are paid when the skill resolves; a skill without sufficient SP is illegal, so the monster Gambit evaluator may select its next legal line rather than spending mana it does not have. Battle event resource snapshots include both `spRemaining.character` and `spRemaining.monster`; monster `sp`/`maxSp` and their event values drive the realtime blue mana bar. Mana and skill costs must remain deterministic and snapshot-contained.

Character basic-Attack reach counts empty slots between the attacker and target. Only Bow has ranged basic-Attack reach: 8 empty slots, covering opposite ends of the ten-slot lane. Every other weapon, including Staff and Rod, requires adjacency (reach 0). Ranged skills retain their own catalogue reach and may select a ranged entry style without extending the weapon's basic Attack. Damage type is independent from reach. The Staff and Rod basic attack is **physical** (ATK against DEF), reach 0, with no bonus, in solo, party and tournament (`basicAttackForWeapons`).

A legal character `use_skill` Cast Gambit is evaluated at T0 and every tick. Once a selected skill is legal and in range, effective cast duration is `max(0, ceil(baseCastTicks - CTR / 100))`, defaulting base duration to 4 and allowing zero. Tick-native base casts are doubled so their unmodified elapsed seconds stay constant; the CTR coefficient is deliberately not doubled, so the same CTR rating removes half as many real seconds as before. A positive-duration cast resolves at `startTick + effectiveCastTicks`; a zero-duration cast resolves in the intention tick. SP is paid and cooldown starts at resolution. During casting, no other character skill, non-skill Cast action, or basic Attack resolves; the Attack gauge is held at zero through the resolution tick and resumes next tick. An out-of-range targeted skill sets movement intent only (no pending cast, SP cost, or cooldown); range is checked again at the next action phase after movement commits. Self/no-target skills skip range checks. The basic Attack action retains its existing two-tick resolution behavior. Monsters keep their existing cast gauge and `baseCastTicks` path unchanged.

Interruptible casts and Blink Strike landing (battle inputs with `skillRulesVersion: 1`; older persisted inputs replay unchanged): a pending cast of a character, bot or monster is cancelled when its caster is stunned, silenced, or displaced by another unit (a push that actually moves it); the engine records `cast_interrupted` (`cause: stun|silence|displaced`), no SP is paid and no cooldown starts (both happen only at resolution), and the caster's Gambit may start the cast again on its next free tick (silence keeps blocking it). Blink Strike lands on the first free in-grid cell around its target in this order: behind (opposite the caster), the caster's left, the caster's right, front, then back-left, back-right, front-left, front-right. If none is free it fails like a Miss: `use_skill` with `hit:false`, `reason:'blink_blocked'`, no movement and no damage, while its SP and cooldown are still spent.

Every action, without exception, also has a **cooldown** in ticks after it resolves (`cooldownTicks` for skills; consumable items use `cooldownInSeconds` from `items.json`, converted at runtime to 500 ms ticks). A cooldown of N blocks activation for the following N ticks after the action resolves; a new cast cannot start or advance while the action is on cooldown. Cooldown does not run concurrently with a new cast's cast time. The basic Attack's cooldown is `0` beyond its gauge refill. Consumable cooldown durations remain item-defined; do not hardcode a replacement duration. Manual off-battle use of a consumable must also start its configured cooldown. Seconds-based cooldowns remain authored in seconds and are converted to 500 ms ticks at the simulator boundary (two ticks per second). HP/SP-restoring potions share the existing `item:potion` cooldown category, with the duration read from the potion used; other consumables use their item-specific cooldown key when configured. Persist these manual-use cooldowns as absolute server timestamps. When a battle snapshot is created, convert any still-active deadline to remaining 500 ms ticks and seed the simulator's existing cooldown map; time elapsed while Traveling/Gathering continues to count, and normal battle ticks continue to reduce the remainder. Thus a fight entered before the deadline expires cannot immediately reuse a potion; no frontend timer is authoritative.

**Off-battle resource regeneration:** Character base HP/SP regeneration and all currently active Diet food bonuses accrue at globally aligned 10-second wall-clock boundaries in Town and on Grind maps whenever the character is not inside an authoritative unresolved battle interval, including Traveling, Gathering and encounter-search gaps. Food bonuses are evaluated per boundary against their individual `diet[].digestUntil`, with the legacy active-food fallback retained. A started unresolved `BattleQueueEntry` (including one overdue for resolution) is a hard write barrier: do not overwrite HP/SP or advance the regeneration checkpoint until its transactional resolver commits. Once resolved, catch-up skips every boundary owned by the historical battle, including its final boundary, so battle-timeline regeneration is not double-counted and a death respawn cannot regen on the same knockout tick. Persist `resourceRegenAt` separately from activity `lastSeenAt`; a server-side recovery pulse must publish a fresh Character/Inventory snapshot when HP/SP actually change. These rules supplement but do not replace the immutable battle queue projection.

For the specified Wailing Wraith Ice Bolt (`baseCastTicks = 4`, `cooldownTicks = 0`), the initial cast resolves at T4 and subsequent casts resolve at T8/T12/T16/...; the four-tick cast still represents two real seconds. The monster skill catalogue owns the cast duration and cooldown, while every 500 ms tick remains deterministic.

### 7.3 Gambit evaluation per tick

On every tick where a combatant's `attackGauge` or `castGauge` fires:
1. Walk the active gambit page's lines top to bottom, filtered to only lines whose action type matches the gauge that fired (an Attack-gauge fire can only trigger `attack`; a Cast-gauge fire can trigger `use_skill`, `use_item`, `defend`, or `wait`).
2. For each line, evaluate its condition(s) (1 or 2, both must be true, §8).
3. If the condition is true, check whether the **action is currently legal**: skill unlocked for the equipped weapon AND off cooldown AND enough SP; item present in inventory (`quantity > 0`) AND its cooldown category is free; etc.
4. First line that is both **condition-true** and **legal** executes and ends evaluation for that gauge-fire. A line that is condition-true but illegal is skipped entirely (does not block evaluation, per the confirmed rule) — the next line is checked as if the illegal one didn't exist.
5. If no line qualifies, the combatant does nothing this gauge-fire (gauge still resets and starts refilling toward the next fire). No implicit attack, auto-approach or fallback is added outside the configured legal lines. Movement intent is created only by a legal selected out-of-range action. The separate movement gauge starts at 0 at battle start/T0 and accumulates effective Move Speed on every 500 ms tick whether or not intent exists. This gauge is only a charging meter: movement requires an active legal out-of-range approach intent. With intent, movement is evaluated every combat tick; if the gauge is >= 200, move at most one adjacent space, subtract exactly 200 and retain all overflow for subsequent ticks. Ordinary movement never skips lane slots, even when the gauge contains multiple movement units; explicit movement skills/effects (for example Blinkstrike teleports and Violent Shot push) may move multiple spaces as their own resolved effects. Without a legal intent, no movement occurs but accrued gauge remains banked; lack of intent must not stop accumulation or erase progress.

A disarmed player character cannot execute its basic `attack` Gambit action. If that is the only otherwise-applicable line, it is illegal and does not create or continue movement intent merely to reach melee range; with no other legal line, the character remains stationary. Active skill/item lines still follow their own normal legality rules. This rule changes player-controlled character behavior only; retain the current monster-specific Disarm movement behavior.

Monsters follow the exact same engine using their own (much shorter, max 2-line) `gambit` array from `monsters.json`.

`every_n_ticks` is not a supported Gambit condition. Action frequency is determined by combat gauges, skill cooldowns, and ordinary state/legality predicates. Ruins Guardian (`mon_ruinsguardian`) uses an `always` condition for its stun line; the Ground Slam skill cooldown controls reuse.

### 7.4 The Battle Queue — seemless idle

To satisfy "minimum requests, seemless experience" (confirmed design), the server never simulates one battle at a time reactively. Instead:

1. When a character enters a map (or the queue empties), the backend simulates **the next 5 battles in one shot**, chained: battle 2 starts from battle 1's `hpAfter`/`spAfter`/statuses/cooldown states, and so on. Each is written as a `BattleQueueEntry` with real wall-clock `startAt`/`endAt`. Every new queue entry stores `tickDurationMs = 500` in the row and immutable log header. A battle lasting N simulated ticks is scheduled for `max(500 ms, N × 500 ms)`. Every encounter also has an authoritative wall-clock search gap before `startAt`: a deterministic integer from 2–6 seconds plus `max(1, floor(total active grinders on the map))` seconds; the count includes the Character being queued.
2. The full queue (5 entries, or fewer if a death cuts the chain short — see below) is sent to the client in one payload. The client renders the current battle's bar from `startAt`/`endAt` and has enough data to *know* what's coming next without asking.
3. A **BullMQ delayed job** is scheduled for each entry's `endAt`. When it fires, resolution SHALL lock the Character row and then the BattleQueueEntry row. Before applying any combat effects, it SHALL verify that the Character is still `status = 'grinding'` on the battle's `mapId`; an unresolved row that no longer matches the Character's authoritative location/activity is stale and SHALL be deleted without applying its HP/SP snapshot, rewards, inventory changes, or combat effects, then the live queue snapshot SHALL be republished. For an eligible battle, resolution applies all authoritative PostgreSQL effects in one transaction: simulated item consumption, XP/HP/SP and level-ups, Diet/Auto Feed, pending equipment substitutions, drops, kill-counter changes, death/Town routing, and any invalidated future rows. The transaction SHALL commit `resolved = true` together with those effects; a failed transaction rolls all of them back, leaving the battle eligible for a safe retry. Concurrent/duplicate jobs serialize on the Character lock; after the first commit, later callers see the retained audit row as resolved and do not apply effects again. BullMQ cleanup, map-presence synchronization, queue generation and Socket.IO publication happen after the database commit and are not used as the payout idempotency primitive. The backend publishes an authoritative `battle:resolved` snapshot containing the completed Character + Inventory state and its `stateRevision`; after queue maintenance, `battle:queueUpdated` carries that same final snapshot and revision so Redis channel ordering cannot expose stale state. The resolved row remains as the §4.7 audit trail and disappears from every live read path when committed as resolved; if remaining queue depth `< 5` and the character is still eligible to grind, the queue is topped back up to 5.
4. **If a battle in the pre-simulated chain ends in the character's death**, everything simulated *after* that point in the chain is simply never generated (the chain naturally stops there) — on resolve, the character is routed to town per §7.6, and no new battles are queued until the player returns to a map.

This means, under ideal "automaticozão" conditions (good gambit, enough potions/food), the client can go minutes without a single request, and the server does a small burst of CPU work only every ~5 battles instead of on every single kill. Auto Feed is evaluated at every authoritative battle-resolution boundary while Grind continues: the server walks the current Diet and consumes every configured food whose digestion has reached 0 and which is available in Inventory, regardless of whether another food buff is still active; the future queue is then rebuilt from the new Character + Inventory state when any food was consumed. When the same `itemId` occurs in multiple retained Diet slots, only its newest retained occurrence determines digestion eligibility. An older expired duplicate SHALL NOT make that food eligible while the newest occurrence is still digesting; Auto Feed skips that candidate and continues checking other foods without treating the normal eligibility conflict as a battle error.

Food expiry projection across unresolved future queue entries is only used to decide whether another future encounter can be appended. A projected buff becoming null because it expires during a future queued battle SHALL NOT move the real Character to Town while the persisted `activeFoodBuff.expiresAt` is still in the future. A battle whose `startAt` is before food expiry may resolve normally even if the food expires during that battle; no subsequent battle may start at or after expiry without an authoritative replacement food. Do not use a fixed expiry grace period, and include the map's encounter-search delay when deciding whether the next battle can start before expiry.

### 7.5 Crash / restart recovery

`BattleQueueEntry` rows are the source of truth, not the BullMQ job state. Every row and immutable log header SHALL carry `tickDurationMs = 500` after cutover. Before replaying or projecting any retained row, startup SHALL reject the entire startup if any entry has a missing/non-500 row value or log-header value; it SHALL keep Bull paused and the readiness gate closed and instruct the operator to run the guarded tick-rate cutover. It SHALL NOT resolve legacy one-second entries under the new clock. On backend boot, for every character with unresolved `BattleQueueEntry` rows whose `endAt < now()`, resolve them **synchronously in order** (oldest first) exactly as the scheduled job would have — applying effects, deaths, drops, and level-ups — before accepting new socket connections for that character. Then re-derive the live queue depth and top it back up to 5 if the character is still alive and still on a map. This guarantees zero data loss and zero "free time" exploits from server downtime.

World activity job lifecycle is observable through backend logs at normal `log`/`warn` levels, not only `debug`: `advance-travel` logs the queue job ID, Character ID, generation, schedule version, route segment, progress, delay, encounter/battle boundary, and result; `advance-stationary-activity` logs the job/cycle identity, elapsed non-battle interval, completed cycles, grants, and stale/no-op reason; battle resolution logs its job/battle identity and retry attempt. Queue completion/failure listeners must be registered with Bull event decorators. Every failed attempt includes job name/ID and `attemptsMade/maxAttempts`; periodic recovery explicitly logs when an absent/failed persisted activity job is re-armed. If a Travel job finds an unresolved started battle whose `endAt` is already in the past, it emits a dedicated warning so a stuck battle resolution cannot be mistaken for ordinary route progress. These logs are diagnostic only and do not change transactional authority or retry semantics.

### 7.6 Death handling

A battle outcome is never decided by elapsed time or tick count. `outcome = 'loss'` is valid only when the character's HP reaches 0 (including a simultaneous mutual knockout); reaching any elapsed-time threshold must never cause defeat.

On the `BattleQueueEntry` whose `outcome = 'loss'`:
- `Character.status = 'town'`, `Character.currentMapId = 'map_town'`
- `Character.hpCurrent = 1` (never 0, avoids edge cases elsewhere — `TUNABLE`, could be `round(maxHp*0.01)`)
- XP loss per §6.4 applied
- `Character.lastDeathLog` is **overwritten** with this battle's full log (§7.7) — only the single most recent death is ever kept, per spec
- Any remaining not-yet-resolved queue entries after this one are deleted (they were never valid — they assumed the character survived)
- Death rolls that map's `MapKillCounter` `epoch` forward and resets `mapKillCount`/`perMonsterKillCount` (§11.2), so the next visit draws a **fresh** encounter sequence. A loss never advances `mapKillCount`, so without this a character that keeps dying on the same map would meet the same killer again on every re-entry. Walking out of a map does not do this (§11.2).
- Frontend is notified via `characterDied` socket event so it can route the player to the Town view and surface the "last death" button/modal

### 7.7 Battle log format

Stored in `BattleQueueEntry.log` (and copied verbatim into `Character.lastDeathLog` on a loss). Shape:

```jsonc
{
  "header": {
    "tickDurationMs": 500,
    "mapId": "map_menace",
    "monsterId": "mon_venomviper",
    "seedUsed": "a1b2c3...",
    "characterSnapshot": { "level": 12, "hp": 940, "sp": 210, "atk": 88, "def": 40, /* ...full computed stats at battle start */ },
    "monsterSnapshot": { "hp": 860, "atk": 95, /* ... */ }
  },
  "events": [
    { "tick": 0, "actor": "character", "action": "attack", "target": "monster", "damage": 62, "damageType": "melee", "crit": false, "hpRemaining": { "character": 940, "monster": 798 } },
    { "tick": 4, "actor": "monster", "action": "use_skill", "skillId": "monster_skill_self_heal", "target": "monster", "healAmount": 215, "hpRemaining": { "character": 940, "monster": 1013 } },
    { "tick": 6, "actor": "character", "action": "use_item", "itemId": "pot_hp_medium", "target": "character", "healAmount": 180, "hpRemaining": { "character": 1120, "monster": 1013 } }
  ],
  "outcome": "loss",
  "durationTicks": 47
}
```

The frontend's "last death" modal renders: how the battle started (map, monster, starting stats), a scrollable event feed (damage sources highlighted), and the final blow.

Battle-log event ownership is explicit: `actor`/`sourceActor` identify who caused an action or status, while `target` identifies the combatant whose state changed. Presentation must name the target for status application, stack changes, expiration, and damage-over-time; it must not use the source actor as the affected unit. For example, Swordsmanship Bleed procced by the character applies to the monster and should read as the monster gaining Bleed; each DoT entry must name the monster as the damage recipient and state the actual damage amount and status. The live Grind feed and Battle History use the same semantics. Do not change the actual target to compensate for a presentation bug.

Bleed contract: Swordsmanship has a 1% proc chance per learned rank, applies at most five independent stacks to the foe, and each stack deals `damagePerStack × Swordsmanship rank` every ten ticks (5 s; base catalogued damagePerStack = 5, so rank 5 deals 25 pure damage per stack per tick). Bleed damage type is `pure`: it bypasses physical DEF and MDEF and is not run through physical/magic mitigation. Status damage targets the unit losing HP, while actor/sourceActor identify the status source. A successful action can award Mastery XP once regardless of the number of damage components/status procs it generates; DoT ticks never award Mastery action XP. Power Strike leaves the same Bleed, and Rupture spends them all (§9.0).

### Status-effect icon projection and target-aware presentation

The left Character summary's STATUS row and the Grind panel's monster STATUS area display one icon per currently active status from the canonical set: `freeze`, `bleed`, `slow`, `burn`, `stun`, `disarm`, `war_cry_def`, and `magic_barrier`. Status icons are derived from the battle's initial combatant snapshot plus status events through the currently elapsed tick; a status appears, stacks/refreshes, and disappears as its recorded application/expiry is crossed in real time. The monster panel must not render only the initial snapshot's status list. Show stack counts for stackable statuses and expose a status tooltip with its name, current count, remaining duration and relevant catalogued effects. The existing `/assets/ui/freeze.svg` asset and badge frame are retained, but its “Fre” lettering is replaced by a centered snowflake; preserve its blue palette, size, position, and real-time behavior. New effect icons use the provided `project/status_icons.png` references: Burn [4,1], Freeze [4,2], Bleed [9,1], Stun [9,4], Magic Barrier [11,7], War Cry [11,9], Disarm [12,9], Slow [13,9] (row/column, 1-based).

A status icon is a presentation of the authoritative battle log, not a client-side status simulation. Event reducers must honor `target` for which combatant owns a status and `sourceActor`/`actor` for who applied it. Damage-over-time logs must state the target, status name, and actual damage; a character-caused status on a monster must never be shown as a status on the character. The current canonical Bleed definition is 5 × Swordsmanship rank pure damage per stack every five ticks, max five stacks, with a 1%-per-rank application chance. New status icon references map 1-based atlas coordinates in `project/status_icons.png`: Burn [4,1], Freeze [4,2] (reuse `/assets/ui/freeze.svg` with its existing frame/blue palette/footprint, but replace “Fre” with a centered snowflake), Bleed [9,1], Stun [9,4], Magic Barrier [11,7], War Cry [11,9], Disarm [12,9], and Slow [13,9]. The Freeze badge keeps its present size, position and realtime behavior, replacing only “Fre” with a snowflake. For the other status icons, crop the referenced sprite with background removal when it remains clean at UI size; otherwise draw an original matching SVG. Both Character STATUS and the monster STATUS area show the active timeline state (initial snapshot plus events through the current battle tick), including stack count and tooltip; they must not depend only on the opening snapshot.

### 7.8 Balance note: under-leveling on purpose

Because the XP curve (§6) is intentionally punishing, a well-built gambit should let a character farm monsters **1–2 levels above the map's "comfortable" band** for faster XP/hour, at higher risk. Concretely: a level-3 character with a solid gambit (potion-on-low-HP, food-on-hungry, correct weapon matchup per §11.3 favored archetype) should be able to sustainably farm level 5–6 monsters in Green Grounds. This is achieved naturally by the formulas above (soft-cap physical mitigation means a slight level disadvantage isn't a hard wall) and should be validated in balance testing (§19.3) — if a level-3 character with the example gambit page (`gambit_catalog.json → exampleGambitPage`) reliably loses to a level-6 Dire Wolf Alpha, DEF/HP constants need adjustment, not the design intent.

---

## 8. Gambit System

Modeled directly on Final Fantasy XII's Gambit system, adapted for a single controlled character (no party). Full curated condition/action catalog ships as `gambit_catalog.json` (§21) — **the server is the only source of truth for what conditions/actions exist**; the frontend renders whatever that file contains, it does not hardcode the list.

### 8.1 Structure

- Each character has exactly **3 `GambitPage` rows**, seeded at character creation.
- Exactly **one page is active** at a time (`Character.activeGambitPageId`); the first page is active by default.
- The starter page contains the confirmed default behavior: `self_hp` `lt` 30 percent → use `pot_hp_small`, followed by `always` → attack nearest foe.
- Each page has an optional `title` (≤30 chars) and up to **20 lines**.
- Switching the active page is allowed during an active battle. Persist the new active page immediately, preserve the immutable active battle and its BullMQ job, invalidate only stale future entries, and rebuild the future queue after the active battle resolves. When no battle is active, rebuild immediately through the BattleService-owned mutation boundary.

### 8.2 Gambit line shape (stored in `GambitPage.lines`)

```ts
type GambitLine = {
  priority: number;                 // 1-20, execution order
  conditions: GambitCondition[];    // length 1 or 2; both must be true
  action: GambitAction;
}
type GambitCondition = { id: string; params?: Record<string, string|number> } // id from gambit_catalog.json "conditions"
type GambitAction    = { id: string; params?: Record<string, string|number> } // id from gambit_catalog.json "actions"
```

### 8.3 Conditions & actions catalog (summary — full list with params in `gambit_catalog.json`)

**Conditions** (full catalog is authoritative): `always`, `self_hp`, `self_sp`, `foe_hp`, `self_has_status`, `self_missing_status`, `foe_has_status`, `foe_element_is`, `skill_ready`, `item_in_stock`, and other entries present in `gambit_catalog.json`.

HP and SP conditions take `params` `{comparator, unit, value}` (for example `self_hp` with `{comparator: 'lt', unit: 'percent', value: 30}`). The retired ids `self_hp_below_percent`, `self_sp_below_percent` and `foe_hp_below_percent` still exist in saved pages; `normalizeLegacyGambitLines` (`packages/shared`) translates them on every read and nothing rewrites the stored page.

**Actions:** `attack` (basic attack with equipped weapon), `use_skill` (references a `skillId` — see §9), `use_item` (references an `itemId`), `defend` (reduces next incoming hit by a flat %, `TUNABLE` 30%), `wait` (explicit no-op, useful as a page's last fallback line instead of leaving a gap).

Gambit actions are target-aware: the action's catalog params define the valid target selector where applicable (`self`, `foe`, or another legal target). The frontend must expose those params rather than hiding them, and the engine must execute the selected target deterministically. Things like "ticks elapsed", "cooldown ready", "mana sufficient", "potions in stock" are not player-facing conditions — they are legality checks the engine performs automatically.

**Two conditions: ready, switched off (2026-12-25).** One line takes one condition, to keep the editor simple. With `GAMBIT_TWO_CONDITIONS_ENABLED=true` in the API's `.env` (restart it), the editor's "+ And" adds a second one; no line takes more than two. `GET /gambits/options` tells the editor. Off, the server refuses a new pair of conditions, and a pair saved before still fights, still saves and can be taken off. The rules of a pair:

- Two conditions about the foe must hold for the **same** foe, and two about an ally for the same ally.
- With conditions about different sides, the one on the action's side picks the target. For a skill that takes any target, the first condition picks it, and the editor says so.
- Example: `Foe: Status = Freeze, 3 stacks` and `Foe: HP > 30%` → Blizzard.
- On or off, a line may also use `foe_casting` (preparing or channeling a skill, or a monster preparing to flee), `self_cannot_attack` (no attack line of the page can act now) and `self_surrounded` (at least 2 to 8 foes next to the character). `foe_has_status` takes a minimum of `stacks` for a status that stacks.

**A self skill takes any condition (2026-12-26).** A skill that lands on its caster (Blood Rage, Bulwark, Blink) may be used on a Self, Ally or Foe condition, like Use item (Self): `Ally: SP > 500 → Blood Rage`. The Ally conditions count the character too. A foe or ally skill still needs a condition about that side, because the condition is what picks its target.

**Who gets it when several qualify (2026-12-26).** A lowest / highest / nearest / furthest condition decides. Without one: of the foes, the nearest; of the allies, the one with the most max HP (the tank), then the lowest share of its HP, then the furthest one it can get to. This holds for every skill and item on an ally. A revive draws among the fallen. The Guide tells the players.

**Buffs and debuffs outside a battle (2026-12-26).** Whatever is still on a character is drawn on it for as long as it lasts: on the walk between battles (the party sees it) and in town (everybody sees it). Not shown there: Invisible, the servant, and what ends with the fight. In town, at most 40 characters at once carry them (12 on a phone): one's own, then the nearest.

### 8.4 Validation (server-side, mandatory — client is not trusted)

On every `GambitPage` write:
- `lines.length <= 20`
- each line's `conditions.length` is 1, or 2 while `GAMBIT_TWO_CONDITIONS_ENABLED` is on (see 8.3); a `combinator` is refused (conditions are always joined by AND)
- a line takes at most one lowest / highest / nearest / furthest condition; with two conditions it must be about the side the action targets
- `self_cannot_attack` cannot be on an `attack` line, and Self: KO takes no second condition
- every `condition.id` and `action.id` exist in `gambit_catalog.json`
- every `condition.params`/`action.params` match the expected shape/enum from the catalog entry (e.g. `band` must be one of the 5 valid values)
- `use_skill` actions reference a real `skillId` from `skill_trees.json` (existence only — legality re: weapon-equipped is a runtime concern, not a save-time rejection, since the player might configure a page for a weapon they plan to equip later)
- `use_item` actions reference a real `itemId` from `items.json`

Reject the whole write with a 400 + field-level errors if any line fails validation — never silently drop invalid lines.

### 8.5 Frontend availability

Gambit item choices show only item IDs known to the character; item quantity remains an independent execution-time check. A character's known-item list is seeded from William's canonical vendor stock and updated idempotently on authoritative acquisition. The active-skill picker shows learned active skills only; passive skills are never Gambit actions. A saved skill line can be temporarily unavailable when the required weapon is not equipped; the editor shows a warning icon and the agreed tooltip, and the runtime skips that action without rewarding Mastery XP. Grind's active Gambit title shows a warning only when the active page contains a skill line disabled by missing equipment, and clicking it opens that Gambit page.

---

## 9. Mastery Skill Trees

skill_trees.json is the canonical definition source for eight Mastery categories with branching trees in Dagger (7 skills) and Staff (7), and two skills in each of the others, plus the existing monster-only skills. Skill progression is purchased with Mastery points; the retired automatic unlock schedule at proficiency levels 1/5/10/20/30/40/50 does not apply.

A skill opens when its prerequisite reaches the rank the tree asks for (§9.0). Each category grants one point per Mastery level gained, for a maximum of twenty points at Mastery 20. Per-skill `maxRank` may be from 1 through 10. A passive only operates while the source equipment is present in the immutable battle snapshot. An active skill is usable only when it is learned at rank 1 or greater, its required equipment is present, enough SP is available, and its cooldown is ready. Its Gambit line remains saveable but is unavailable when a requirement is not met. The one-time rollout reset clears every existing row's allocated skill ranks and spent-skill-point count while preserving each category's XP and level; every point earned at the preserved level becomes available again. The cheat endpoint `POST /reset-skilltree/:characterName` performs this same reset transactionally for one exact, unambiguous character name and is development/administrative-only.

The exact current effects, costs, cooldowns, status behavior, and position interactions for Swordsmanship/Power Strike, Brutality/Heavy Swing, Double Strike/Blinkstrike, Shield Bash/War Cry, Fire Ball/Fire Blast, Light Wisp/Light of Heaven, Fearless Focus/Violent Shot, and Arcane Dynamo/Magic Barrier are governed by the hand-equipment-mastery-skills OpenSpec change and the skill catalogue. Violent Shot deals 25 ranged physical damage per rank (50% below its former 50-per-rank value). Only when it actually displaces the monster, it applies `violent_shot_slow` to the monster for 12 combat ticks (6 seconds at 500 ms/tick), multiplying its effective combat-lane Move Speed by 0.2 (80% reduction). A blocked/no-displacement push grants no debuff; reapplication refreshes the same non-stackable status. Fire Ball deals 80% of MATK plus 20 per rank (optional `matkMultiplier`, default 1); Fire Blast is unchanged. Fire Ball and Fire Blast declare `burnDamage: source_matk_div_5` and apply Burn using the source Character's MATK divided by five (floor to an integer) as damage per tick, every five ticks; this is separate from each skill's direct hit damage. Current combat remains one character versus one monster; do not implement party support, multi-target AoE, PvP, or 5v5 combat as part of this contract. Positional skills must reuse the shared battle-distance-movement API.

Rank-scaled ability contracts: War Cry grants `10 × War Cry rank` DEF for 15 ticks/seconds. Light Wisp (display name renamed from Wisp Flow; stable skill ID remains `wisp_flow`) uses base raw damage `MATK + 25 × Light Wisp rank + floor(current SP before paying Light Wisp's own SP cost / 5)`; sample SP before charging Light Wisp and before any Arcane Dynamo refund from the same action. It must not estimate target-specific final damage in its tooltip.

Arcane Dynamo replaces Stored Essence as Rune node 1; Magic Barrier requires Arcane Dynamo rank 5. Arcane Dynamo is a passive active only while Rune equipment is present in the immutable snapshot. After each successful basic attack or resolved active skill it refunds `2 × Arcane Dynamo rank` SP (ranks 1–5: 2/4/6/8/10), capped by current SP and max SP. Misses, illegal/out-of-range actions that do not resolve, rejected SP/cooldown actions and periodic status ticks do not trigger a refund. Apply one refund per successful action, never per damage component. Retain Stored Essence as deprecated/hidden source/catalog data, not a learnable tree entry. The one-time reset of all existing Mastery allocations clears every category's persisted ranks, including Stored Essence, instead of migrating them; XP and Mastery levels remain unchanged and all earned points become available for redistribution.

Each category's pending Mastery rank draft is local and independent. Switching categories preserves each draft. Apply and Reset operate only on the currently selected category; Reset discards that category's pending additions only, never committed ranks. Apply submits the selected category's draft as one validated/idempotent transaction under `BattleService.runFutureCombatMutation()`; the active battle remains unchanged and only eligible future queue entries are invalidated/rebuilt. Pending `N/max` ranks and next-rank numeric increments are green; after commit they are shown in the normal color. The skill icon itself has no text/card and no tooltip controls. Tooltips show deterministic skill formulas/current rank values and bold every number, but never predict final damage after target DEF/MDEF and random variance.

The category Mastery tree renders each skill as a 64×64 icon only, with the first skill centred at the top, the branches laid out symmetrically below it and connector lines between them; name and rank show on hover or focus. Create 16 custom, high-quality PNG skill icons inspired by `project/skill_icons.png` (do not merely reuse unrelated sheet sprites), with the visual subject matching each skill's effect. On `/play/grind`, monsters expose icons for the monster skill IDs referenced by their own Gambit, using the same icon/tooltip pattern. Tooltips open on hover/focus, never contain controls, and show all applicable mechanics; numeric values are bold. When ranks are staged but not applied, rank-aware preview values show the next/current pending values with each increment rendered green, for example `64 (+15)`. After Apply commits those ranks, the ordinary value is shown in the normal color.

Mastery rank allocation is staged, not saved per icon click. Clicking a skill icon stages one rank if the selected category has points and the rank/prerequisites permit it. The visible `N/5` rank increases in green while pending. Apply submits and atomically commits the staged plan; after success the rank is shown in its normal color and tooltips reflect the committed definition. UI Reset discards pending allocations in the selected category only and can never refund an already committed rank. As a one-time data reset during rollout, all existing characters' ranks across all categories are cleared: preserve each proficiency row's character/category identity, `level` and `xp`, set `skillRanks = {}` and `spentSkillPoints = 0`, and do not rerun the reset on application startup. This restores every point earned at the preserved level for redistribution without erasing progress. The development/administrative cheat `POST /reset-skilltree/:characterName` applies the same reset to one exact, unambiguous character name; it is transactional, idempotent, guarded against unauthorized/production access, preserves all category XP and levels, and rejects missing/ambiguous targets without mutation. Mastery XP, levels and available points are per category and never transfer between weapon categories. Successful Apply must use the existing `BattleService.runFutureCombatMutation()` boundary so current battle snapshots/jobs remain untouched and only future queue entries are invalidated/rebuilt.

---


### 9.0 Branching trees and point rules (2026-12-23)

- Mastery level is capped at **20** in every category (§6.5) and each level gives one point, so a category has at most 20 points. Every tree costs 30: nobody buys a whole one, and a build picks a branch.
- A skill has at most one `prerequisite` (`{ skillId, rank }`), its parent in the tree, and one skill may open several, so a tree can branch. `alsoRequires` adds more gates of the same shape (Dispel and Madness). A skill's own cap is `maxRank`. Both come only from `skill_trees.json`; the server refuses a plan that skips a prerequisite, passes a cap or spends more points than the level gives.
- Tournament players fight with their own Mastery, up to 20. Bots have 10 points and spend them only on passives and on the skills their default page uses. A passive behind a skill the page never uses (Rally) is left alone.

**Dagger**

| Skill | Ranks | Needs | SP by rank | Recharge | Effect |
|---|---|---|---|---|---|
| Double Strike | 5 | | passive | | 5% per rank, for each Dagger, of one extra hit |
| Blinkstrike | 5 | Double Strike 5 | 10/20/30/40/50 | 30/25/20/15/10 s | Moves next to the target and deals ATK damage; never misses |
| Shadow Step | 5 | Blinkstrike 3 | 20/25/30/35/40 | 60 s, from the end of the effect | Invisible for 3/6/9/12/15 s |
| Venom Blade | 5 | Shadow Step 3 | 0, and 1 Deadly Poison | none | For 5 min, each hit has a 30% chance of 10/18/26/34/42 damage every 5 s for 30 s |
| Steal | 4 | Blinkstrike 3 | 0 | 90/80/70/60 s | 2/3/4/5% to steal an item, plus 1% for every 20 Move Speed over the target, up to 10% |
| Throatchaser | 3 | Steal 3 | 40 | 20 s | 40/55/70% to Silence for 5 s |
| Sand in the Eyes | 3 | Steal 3 | 40 | 20 s | 40/55/70% to Blind (-40 Accuracy) for 6 s |

- **Invisible:** no foe can target the character, who cannot attack or use skills but still uses items, and walks away from the foes. Area damage hits and reveals; Poison and Burn keep hurting without revealing. However it ends, the first basic attack that lands within 5 seconds is a sure critical (`ambush`). Invisibility left over goes into the next fight; if it runs out between two fights, there is no sure critical.
- **Steal** works once per monster, for the whole party, and never takes equipment or essences. It does not change the normal drops. The thief keeps the item whenever it ends the fight alive: victory, flight, stalemate, or a monster that escaped. A full bag loses it, as with any drop.

**Staff**

| Skill | Ranks | Needs | SP by rank | Cast | Recharge | Effect |
|---|---|---|---|---|---|---|
| Fire Ball | 5 | | 10 per rank | 5 s | 1 s | 0.8 × MATK + 20 per rank, 5% Burn; +10% for each Freeze on the target, and all of them are gone |
| Fire Blast | 5 | Fire Ball 5 | 100 per rank | 8 s | 25 s | MATK + 50 per rank in 3×3, 50% Burn |
| Blink | 2 | Fire Blast 5 | 30 | none | 30/20 s | Moves to the free cell farthest from the foes |
| Fire Wall | 4 | Fire Blast 5 | 40/50/60/70 | 3 s | 40 s | A 1×3 wall for 8/9/10/11 s: 0.2 × MATK + 10 per rank to whoever touches it, pushed back 2 cells. A full barrier (see Barriers) |
| Ice Bolt | 5 | Fire Blast 1 | 10 per rank | 4 s | 1 s | Water: 0.6 × MATK + 15 per rank, and 1 Freeze for 15 s (up to 3) |
| Frost Heart | 5 | Ice Bolt 5 | 20/25/30/35/40 | none | 60 s | 4/6/8/10/12 s without taking damage or being pushed or pulled; no action, movement or item |
| Blizzard | 4 | Frost Heart 5 | 500/550/600/650 | none | 60 s | Channeled for 10 s: 3×3 on the ground around the target, one blast per second of 0.6 × MATK + 72 per rank; foes inside lose 25% of Attack Speed, CTR and Move Speed |

- Each Freeze takes 10% of Attack Speed and 10% of Move Speed, up to 3 (30%), from characters and monsters alike (2026-12-26; it was 25 points of each). Points lost to other slows come off first. A monster's attack interval is read as the Attack Speed with the same preparation; one of 16 ticks or more has none to lose. The monsters' own Ice Bolt keeps its 5-second Freeze.
- Fire Wall and Blizzard stay on their cells. A foe that leaves the Blizzard stops taking damage.
- **A channel is one action, like an attack or a cast:** while it lasts no Gambit line is read, not even a potion line above it. Stun, Silence, a push or a pull, and death end it; the SP is not returned.
- Cast times are before CTR. The numbers live in `skill_trees.json`; this table follows it.

**Rod (2026-12-24)**

| Skill | Ranks | Needs | SP by rank | Cast | Recharge | Effect |
|---|---|---|---|---|---|---|
| Light of Heaven | 5 | | 30 per rank | 2/2.5/3/3.5/4 s | none | Heals 50 per rank, plus 1% of the target's max HP for every 20 MATK |
| Light Wisp | 5 | Light of Heaven 1 | 5 per rank | 6 s | 1 s | Holy: 0.5 × MATK + 20 per rank |
| Dispel | 2 | Light Wisp 3 and Light of Heaven 5 | 40 | 3/1 s | 20/10 s | Removes every debuff from an ally (or the caster), or every buff from a foe |
| Savior's Martyr | 3 | Dispel 2 | 120/160/200 | 10/8/6 s | 20 s | Heals every living member of the party for 12/16/20% of their own max HP |
| Life Blow | 5 | Savior's Martyr 2 | 150/175/200/225/250 | 8/7/6/5/4 s | 60 s | A KO ally returns with 20/30/40/50/60% HP |
| Madness | 5 | Light Wisp 5 and Light of Heaven 5 | 80 | 2 s | 60 s | Aura for 60 s: every living foe has 3/7/10/14/18 less MDEF |
| Necromastery | 2 | Madness 3 | 0 | none | none | Keeps the soul of a monster that falls, up to 1/2 souls; +5 MATK and +8 MDEF for each |
| Necromancer | 3 | Necromastery 2 | 200 | 3 s | 30 s | Spends a soul to raise that monster as a servant for 300/600/900 s, with 40% of its HP, ATK, MATK, DEF and MDEF |

- **Dispel** follows `polarity` in `status_effects.json`; a status without it stays, and so do food and essences. With nothing to remove the Gambit line is skipped. If the last one ends during the cast, the cast fizzles: no SP, no recharge.
- **Savior's Martyr** has target `party`: Self and Ally conditions can set it off, and a fallen ally only counts for a line that asks for KO.
- **Life Blow** only takes the condition Ally: Status = KO. The ally returns with the SP it fell with and no status. If the ally is already up when the cast ends, the cast fizzles: no SP, no recharge. Death costs XP only to whoever ends the fight fallen, so an ally revived in time loses nothing.
- **Madness** is a buff on the caster (`madness`) and nothing is written on the foes: the engine reads it from whoever carries it each time magic hurts someone (skills, magic basic attacks, areas, Burn, magic Poison, Magic Reflection). MDEF can go below zero, and then magic does more than its raw damage. DEF never changes. With two casters only the stronger counts. It ends at once if the caster falls or loses it to Dispel; what is left of it goes into the next fight, like the other timed buffs. Each foe shows its icon with "Madness of (caster)".
- **Necromastery** only takes the condition Foe: Status = KO (a second condition also counts, read on the foe that fell). It answers inside the fall itself, before the victory is decided, so the last monster gives its soul too. It uses no gauge, SP or cast, interrupts nothing the caster is doing, and counts as one skill use for Mastery. Stun and Silence block it. Each necromancer on the other side keeps one soul per fall. No soul comes from a player, a servant, a monster that got away, or one of rank `miniboss` or `boss`. A soul is one `necromastering` status with its `monsterId` and `monsterLevel`, without an end: it goes from fight to fight, through relogin and town, but only with the Rod in hand: taking it off, or changing it for another kind of weapon, clears them all (another Rod keeps them). During a fight this happens when the change of gear is applied, at its end. With no room, the oldest leaves. Dispel and the owner's fall clear them all, and a revive does not bring them back. One skull per soul circles the owner in the arena, on the hunting screen and in town, for everyone to see; the tooltip says "Soul of (monster)".
- **Necromancer** spends the newest soul whose monster is at most 5 levels above the caster; stronger ones are passed over and stay. With no such soul, with a servant already standing, or in the Tournament, the Gambit line is skipped. If the soul is gone when the cast ends, the cast fizzles: no SP, no recharge.
  - The servant is the monster as any fight starts it (no event or raid bonus) with 40% of its HP, ATK, MATK, DEF and MDEF, rounded down; the share is only in `SERVANT_STAT_SHARE` (`battle-engine/servant.ts`). Speed, accuracy, evasion, critical and attack interval are the monster's own. It fights with the attack and skill lines of the monster's Gambit: it never flees, uses items, keeps souls or raises anything.
  - It joins the running fight on the nearest free cell to its owner and acts from the next tick. It is a third body on the field: it fills a cell and foes may choose it, but it is never an "ally": no attack, heal, item, revive or ally condition of its own team reaches it, and area damage of its own team skips it.
  - It does not keep a team in the fight. When its owner falls it falls in the same tick, and a revive does not bring it back. If its owner flees, it goes along.
  - It gives and gets no XP, drops, quest progress or Mastery. What it kills counts as killed by its team.
  - Between fights it is only the owner's `servant` status, with the monster, the HP it has left and `expiresAt` in real time. It does not recover HP; each fight starts it with full SP, no status and its skills ready. It is gone at zero HP, when its time is up (in the middle of a fight too) and when its owner reaches or passes through a town, by any road. The souls stay. The status is neither buff nor debuff, so Dispel leaves it.
  - In the arena it is the monster's own model, a little smaller, with green eyes and a green outline, its own number key for the camera and the name "(monster) of (owner)". It walks beside its owner between fights. The owner's status icon shows the time it has left.

**Bow (2026-12-24)**

| Skill | Ranks | Needs | SP by rank | Cast | Recharge | Effect |
|---|---|---|---|---|---|---|
| Fearless Focus | 5 | | passive | | | Basic attacks with the Bow: 5 per rank to Accuracy and ATK, and 5 more for each empty space to the target |
| Violent Shot | 5 | Fearless Focus 5 | 20 per rank | 2 s | 18 s | 25 damage per rank, pushes the target to the end of its row and slows it |
| Concentration | 3 | Violent Shot 3 | 50/65/80 | 2 s | 60 s | +3/4/5 DEX and AGI for the whole party for 5 min; reveals the invisible foes within 1 cell |
| Arrow Rain | 5 | Concentration 2 | 33 | 2 s | 15 s | 0.8/0.9/1/1.1/1.2 × ATK on the target and every foe around it (3×3) |
| Pinning Shot | 4 | Violent Shot 3 | 20 | 1 s | 15 s | 0.6/0.7/0.8/0.9 × ATK and Root for 2/3/4/5 s; never interrupts a cast |
| Hunter's Mark | 3 | Pinning Shot 3 | 26 | none | 30 s | The target takes 8/12/16% more damage from everyone for 30 s |
| Piercing Shot | 5 | Hunter's Mark 2 | 33 | 3 s | 12 s | A slow arrow: 1.4/1.6/1.8/2/2.2 × MATK, magic, +10% for each cell it crossed before the hit |

- The five new skills reach 9 cells, like Violent Shot.
- **Concentration** has target `party` (`party_buff`): everyone still standing gets the `concentrated` status, servants aside. The status only carries the points; the engine adds what they are worth to Accuracy (the Bow's 0.5 included), Evasion, Attack Speed and Cast Time Reduction each time it reads them, by the formulas of the character sheet. Nothing is written on the character, so it all ends with the status. It is a buff, and what is left of it goes into the next fight.
- **Hunter's Mark** (`hunters_mark`) is one multiplier on the damage the target takes, whoever deals it: basic attacks, skills, areas, servants, Burn, magic Poison and what Magic or Physical Reflection sends back. `pure` damage does not count: Bleed, Holy on Shadow, Spines, the Tournament's bombs and lightning. It is a debuff, so Dispel takes it off a friend, and what is left of it goes into the next fight.
- **The stronger one counts** (`strongestBy` in `status_effects.json`) for both statuses: a weaker one changes nothing while a stronger one is there, and an equal or stronger one takes its place with its own full time. The Gambit skips a line that would change nothing, and a cast overtaken by a stronger one fizzles: no SP, no recharge. For Concentration, an invisible foe within reach is also a reason to cast.
- **Piercing Shot** lets go a projectile at the end of the cast, and its line is fixed there: from the archer through the cell the target is on, and on to the edge of the grid (`gridLine`; a step that falls exactly between two cells takes the lower row, or the lower column when the line runs along the rows). It is on the first cell one tick later and moves one cell per tick.
  - It hits each foe once: whoever is on its cell when it arrives, and whoever steps or is thrown onto that cell in the same tick. A foe that leaves the cell in time is missed. Allies and their servants are never hit; invisible foes are hit and revealed.
  - The damage uses the archer's MATK at the release. Fearless Focus does not add to it. A foe right beside the archer takes no bonus; one 5 cells away takes +40%.
  - Each hit is magic skill damage like any other: MDEF, barriers, reflection, Frost Heart and the passives that answer to damage. One shot is one skill use for Mastery, whoever it hits.
  - It goes on when the target or the archer falls, and ends at the edge or with the fight. Several may be in the air at once.

**Sword (2026-12-24)**

| Skill | Ranks | Needs | SP by rank | Cast | Recharge | Effect |
|---|---|---|---|---|---|---|
| Swordsmanship | 5 | | passive | | | 1% per rank for a basic attack to leave 1 Bleed: 5 damage per rank every 5 s |
| Power Strike | 5 | Swordsmanship 5 | 40 | 2 s | 10 s | ATK + 50 per rank, and always 1 Bleed on hit |
| Riposte | 4 | Power Strike 3 | 20 | none | 20 s | For 4/5/6/7 s, parries the next melee basic attack aimed at its owner |
| Rupture | 5 | Riposte 3 | 26 | 1 s | 15 s | 0.35/0.4/0.45/0.5/0.6 × ATK for each Bleed on the target, and takes them all |
| Sunder | 4 | Power Strike 3 | 20 | 1 s | 20 s | No damage: -8/12/16/20 DEF for 15 s |
| Execute | 4 | Sunder 3 | 40 | 3 s | 10 s | 4/6/8/10 × ATK on a target below 20% HP; nothing on any other |
| Rally | 3 | Execute 2 | passive | | | A kill by its owner gives the whole party +10/15/20% Attack Speed for 15 s |

- All the active skills reach 1 cell.
- **Bleed** is one pile of at most 5 on each target, whoever left them. Each one keeps the damage and the name of who left it. With 5 there, a new one does nothing. Power Strike's carries the damage of its owner's Swordsmanship, and does not end by time.
- **Riposte** (`riposte`, a buff): the parried blow does 0 damage and none of what comes with a hit (Lifesteal, Bleed, stuns). Whoever struck takes their own ATK as physical damage against their own DEF. It is spent on the first blow, also one that would have missed. Ranged attacks and skills go through and do not spend it. The returned damage cannot be parried or reflected, may kill, and the kill is the riposter's: experience, drops, soul and Rally. The blow's event is `attack` with `parried: true`, which is not a miss. It ends when its owner falls.
- **Rupture** is one blow, so DEF counts once, with the ATK of who uses it. It takes every Bleed on the target, those of others included. The Gambit skips its line on a target with no Bleed; if they are gone by the end of the cast it fizzles: no SP, no recharge.
- **Sunder** (`sunder`, a debuff) never takes DEF below 0. Only the stronger one counts. The Gambit skips its line on a target with an equal or stronger one. Dispel takes it off a friend.
- **Execute** looks at the HP when the blow lands, not when the cast starts. Too much HP: no damage, 40 SP and the recharge spent all the same, and "Too healthy!" on screen (`reason: 'too_healthy'`). The Gambit casts it whenever its line says so, so the line should carry the HP condition. Half damage on Bosses.
- **Rally** (`rally`, a buff) needs its owner standing. Any damage of the owner counts, Bleed included. Everyone of the party still standing gets it, servants aside. It does not stack: a new kill renews the time, and a weaker one changes nothing while a stronger one is there. The fall of a servant, or a kill by the owner's servant, gives nothing.
- What is left of Riposte, Sunder and Rally goes into the next fight.

**Greatsword (2026-12-24)**

| Skill | Ranks | Needs | SP | Cast | Recharge | Effect |
|---|---|---|---|---|---|---|
| Brutality | 5 | | passive | | | +5 STR per rank |
| Heavy Swing | 5 | Brutality 5 | (unchanged) | | | Area blow around its owner that disarms the target |
| Whirlwind | 5 | Heavy Swing 5 | 25 | none | 60 s | Channeled for 6 s: a blow at 2, 4 and 6 s, 0.8/0.95/1.1/1.25/1.4 × ATK each on every foe in the 3×3 around its owner. Meanwhile no skill has any effect on its owner |
| Earthbreaker | 4 | Whirlwind 3 | 30 | 1 s | 30 s | 0.5/0.6/0.7/0.8 × ATK and Stun for 1.5/2/2.5/3 s on every foe in the 3×3 |
| Blood Rage | 5 | Heavy Swing 3 | 20 | none | 60 s | For 60 s, damage dealt × (1 + 0.2/0.3/0.4/0.5/0.6 × share of HP missing); damage taken × 1.15 |
| Last Stand | 2 | Blood Rage 3 | passive | | | Once per fight, the first blow that would kill leaves 1 HP, and nothing kills for 3/5 s |
| Reaper | 4 | Last Stand 2 | 25 | 1.5 s | 20 s | 1.2/1.4/1.6/1.8 × ATK; a kill heals 15% of max HP |

- All the active skills reach 1 cell.
- **Whirlwind** (`whirlwind`, a buff) is a channel by the rules of Blizzard: one action, no Gambit line, step, basic attack or potion until it ends, and the SP is not returned. Its area stays where it started, as its owner does not move.
- **No skill has any effect** (status flag `skillImmune`): no damage, status, heal, push, pull or theft, from foe or friend, whether it comes from an aimed skill, an area, the ground, an arrow, a passive that answers a blow (Spines, Silk Snare), Rally or a party buff. A foe's Madness does not reach it, and an item thrown by a foe is spent for nothing. The skill lands all the same: SP and recharge are spent and the others in its area are hit (`reason: 'no_effect'`, "Immune" on screen). The Gambit of a friend skips it as a target; a foe's does not, except for Dispel, which finds nothing to take.
- Basic attacks still hurt it, with whatever comes with them (Bleed, poison, a monster's stun or pull), and so do the statuses it already had and the damage that Riposte or a reflection gives back. So only a stun, a Silence, a push or a pull that is not a skill ends the spin early, besides death.
- **Earthbreaker** cuts the casts of whoever it stuns. Bosses are hurt and not stunned.
- **Blood Rage** (`blood_rage`, a buff) reads the HP at each blow, basic attacks included. Pure damage, damage over time and damage given back do not grow. The 15% counts for any damage taken that is not pure, and adds to Hunter's Mark. What is left of it goes into the next fight; a fall ends it, and Dispel takes it.
- **Last Stand** (`last_stand`) answers any loss of HP: blows, skills, damage over time, damage given back, the tournament's bombs. It comes before the Fairy, which is not spent. While it lasts, HP does not go below 1 and healing works. Afterwards the next killing blow kills, or the Fairy saves. Not again in the same fight, not even after a Fairy; ready again in the next one. Its window does not go into the next fight. Neither a buff nor a debuff for Dispel.
- **Reaper** heals only if its own blow is what brings the target down. One who is raised at once by a Fairy, or saved by Last Stand, was not. The last kill of a fight counts.

**Shield (2026-12-24)**

| Skill | Ranks | Needs | SP | Cast | Recharge | Effect |
|---|---|---|---|---|---|---|
| Shield Bash | 5 | | passive | | | (unchanged) A basic attack taken from beside may stun whoever struck |
| War Cry | 5 | Shield Bash 5 | (unchanged) | | | +10 DEF per rank for 15 s |
| Provoke | 3 | War Cry 3 | 40/50/60 | none | 25 s | For 4/6/8 s every foe in the 3×3 can only aim at the caster, who gets +5/10/15 DEF |
| Guardian Link | 4 | Provoke 3 | 30 | 1 s | 60 s | For 60 s, 10/20/30/40% of the damage an ally would take goes to the caster as pure damage. 8 cells |
| Bulwark | 3 | Guardian Link 3 | 30/40/50 | none | 60 s | For 4/6/8 s no Stun, Root, push or pull; frees from Root |
| Shield Charge | 5 | War Cry 3 | 26 | none | 20 s | Runs up to 6 cells in a straight line and hits on arrival: 0.4 × ATK + 0.4/0.55/0.7/0.85/1 × DEF |
| Shield Throw | 5 | Shield Charge 3 | 20 | 1 s | 15 s | 0.5 × ATK + 0.6/0.8/1/1.2/1.4 × DEF and Stun for 0.5 s. 7 cells |

- The Shield is worn in the off hand: these skills go with any main weapon that leaves room for it. "DEF" counts gear, refinement and buffs, War Cry and Provoke included.
- **Provoke** (`provoked`, a debuff on the foe; `provoke`, a buff on the caster). A provoked foe, player or monster, has only the caster as a target for attacks, foe skills and thrown items; what is for itself, its allies or the area around itself works as always. A cast already under way keeps its target. Out of reach, it walks to the caster. Held by Root, each Gambit line that cannot reach the caster from where the foe stands goes back to its own choice of target at once, and each one that does reach still has only the caster. Its Gambit lines still count, read on the caster alone. With two provokers, the last one is obeyed. It ends at once if the caster falls or can no longer be seen. Bosses do not suffer it. The Gambit skips the line when there is nobody around to provoke.
- **Guardian Link** (`guarded`, a buff on the ally). The share is taken from the final loss of HP, after DEF, barriers and every other modifier, whatever the source: blows, damage over time, damage given back, the tournament's bombs. The caster's part is never reduced, given back, or shared again, and can kill, with Last Stand and the Fairy working as usual. The attacker's Lifesteal and the kill count on the whole blow. The strongest link on an ally counts. It needs an ally that is neither the caster nor a servant, so alone the line is skipped. It ends when either of the two falls. If the caster can take no damage (Frost Heart), the ally takes it all. In the log it is the event `damage_shared`, and the blow says how much of it was `shared`.
- **Bulwark** (`bulwark`, a buff). Other debuffs still land, slows included. Being stunned, one cannot cast it, so what it frees from in practice is Root.
- **Shield Charge** arrives in the tick it is used, in the free cell beside the target. Anyone in the way, a foe's Fire Wall or Root: the line is skipped and nothing is spent. Beside the target already, it is just the blow. It is not a teleport. A target in the middle of a Whirlwind is reached, and not hurt.
- **Shield Throw** interrupts casts. Bosses are hurt and not stunned.
- What is left of the four statuses goes into the next fight; the link and Provoke only if whoever gave them is there, standing. A fall ends them.

**Rune (2026-12-24)**

| Skill | Ranks | Needs | SP | Cast | Recharge | Effect |
|---|---|---|---|---|---|---|
| Arcane Dynamo | 5 | | passive | | | (unchanged) SP back after each successful basic attack or skill |
| Magic Barrier | 5 | Arcane Dynamo 5 | (unchanged) | | | On oneself or an ally: absorbs 100 magic damage per rank. 8 cells |
| Null Rune | 3 | Magic Barrier 3 | 130 | none | 60 s | On oneself or an ally: takes every debuff off, and for 4/6/8 s no magic damage, Silence or other debuff gets in. 8 cells |
| Mana Burn | 4 | Null Rune 2 | 52 | 1 s | 20 s | Takes up to 30/60/90/120 SP from a foe and does as much magic damage. 8 cells |
| Elemental Infusion | 4 | Magic Barrier 3 | 26 | none | 5 s | The caster's weapon is Fire (rank 1), Water (2), Earth (3) or Wind (4) for 60 s |
| Overload | 4 | Elemental Infusion 3 | 40 | none | 30 s | The next skill that does damage, within 10 s, does 30/45/60/75% more; then no skills for 4 s |
| Time Rune | 5 | Magic Barrier 5 | 40 | none | 60 s | Takes 2/4/6/8/10 s off every skill recharge running on oneself, an ally or a foe. 8 cells |

- **The element of a weapon.** Elemental Infusion is the **only** source of Fire, Water, Earth and Wind on a weapon. Holy and Shadow may come from others. A weapon has one element at most, and the last one applied takes the place of the one before. The API does not start with a catalogue that breaks this (`weaponElementErrors`): no weapon, item, essence or other skill may give one of those four. The element of the body (shoes) is another thing and has no such rule.
- **Null Rune** (`null_rune`, a buff) lasts its whole time, however much is thrown at it. Magic damage of any source does nothing: skills, magic basic attacks, what lies on the ground, what is given back. Physical and pure damage, pushes, pulls, heals and buffs get through; a physical blow keeps its element. A physical skill that carries a debuff hurts and leaves none. Provoke, Hunter's Mark and Bleed are debuffs and do not land. Damage over time that was running goes away with the other debuffs. A foe's Dispel takes the rune off. The line says on whom, oneself or an ally, and is skipped while that one still has it.
- **Mana Burn** does as much damage as the SP it really took, by the ordinary magic rules: Magic Defense, Magic Barrier and the usual variance count. Monsters have SP and are burned too. The Gambit does not aim it at whoever has none left, and if the target runs out during the cast it fizzles and costs nothing. A foe left without the SP of the skill it is casting does not get to cast it.
- **Elemental Infusion** (`infused`, a buff). The line picks the element by its rank, and only learned ranks count. It is the element of the basic attacks, magic ones included and in both hands, in place of what the weapon had; skills keep their own, and so does the body. A line whose element is already on the weapon is skipped. What is left of it goes into the next fight.
- **Overload** (`overload`, a buff). Only a skill that does damage spends it, and does so even if it misses or fails (Execute on a healthy target). Everything that skill hits carries the bonus: areas, arrows, a Fire Wall, every blow of a held skill. The bonus comes after every defense. The damage over time it leaves does not grow. Then comes `overheated`, which stops skills and nothing else, so the Gambit goes on to attacks and items; for a held skill it starts when the skill ends. It cannot be dispelled. Overload before Execute is the trick of the tree. A soul the killing blow leaves (Necromastery) is still kept: it is a passive answer to that same blow, not another skill, so `overheated` does not stop it.
- **Time Rune** never touches its own recharge, those of items, skills used once per fight, or a recharge that only starts when an effect ends and that effect is still on. Recharges of passives count. On a foe it brings skills back early, as bait. Bosses do not suffer it. The line says on whom: oneself, an ally or a foe; with nothing to cut, it is skipped.
- In the lines of Magic Barrier, Null Rune and Time Rune, "an ally" is somebody else. A line saved without a target follows the side of its conditions.
- What is left of the four statuses goes into the next fight. A fall ends them, the element of the weapon excepted.

### 9.0.1 Others (2026-12-24)

A ninth entry in the weapon list, "Others", shows the active and passive skills given by worn essences: level, the numbers of that level, and the essence and piece they come from. It has no points. A granted active is an ordinary `use_skill` line in the Gambit; a line whose essence is no longer worn stays in the page and is skipped. Essences that only give stats are read in the piece's tooltip.

### 9.1 Mastery tree interaction and live progress

The Mastery workspace shows one selected category at a time, with its skill tree on the left and all eight Mastery categories on the right. Each skill node is a 64×64 icon only (no label text inside a rectangular card). Each skill stays one row below its prerequisite (`treeLayout`). Locked, available-to-learn, learned, and max-rank states must be distinguishable without making the node into a text card.

Hover/focus on a skill icon opens a readable tooltip with the skill name, kind, rank/cap, prerequisite/unlock requirement, description and authoritative mechanical details: SP cost, cast time, cooldown, damage/healing/defense/stat changes, proc chance, stack count/duration, range/position effects, as applicable. Show rank-aware values from the canonical skill definition/resolver rather than duplicating balance numbers in Angular. Every numerical value in skill tooltips is bold. Tooltips must remain keyboard-focusable and avoid clipping beyond the viewport.

Rank changes are staged in the UI. Before Apply, allocation is only a pending frontend plan and has no server/gameplay effects. Reset discards pending changes only; it never refunds ranks/points already persisted by a previous Apply. Apply submits the entire pending plan for server-side validation and atomic persistence, including point totals, category bounds, rank caps, and prerequisites. A valid Apply enters the existing `BattleService.runFutureCombatMutation()` boundary once: saved character/Mastery state changes immediately, the active battle's immutable snapshot/job is preserved, and only stale future battles are invalidated/rebuilt according to that boundary. The exact batch scope (selected category or staged allocations across categories) is resolved in the `refining-hand-equipment-mastery-skills` proposal before implementation.

After every authoritative `battle:resolved` event, the visible Mastery UI reloads the authoritative rows for all categories and updates XP, level, XP-to-next-level, available points, and ranks. The UI never estimates Mastery XP or rank promotion on the client. Reopening the Mastery tab also refreshes from the API.
## 10. Items, Equipment & Inventory

Full catalog in `items.json` (§21): 30 monster parts, 15 consumables, 51 equipment pieces.

### 10.1 Inventory & Warehouse

- Inventory: **50 initial slots**, expandable to 80. Stackable items (consumables, monster parts) stack to **20 per slot**; equipment never stacks (1 per slot). Inventory quantity/count/removal APIs are scoped strictly to `location = inventory` and aggregate all inventory stacks for an item; warehouse stock is never available to combat, Auto Feed, manual use, selling, or other inventory-only operations.
- Warehouse (town only): **15 initial slots**, expandable to 40, same stacking rules. Moving an item between inventory ⇄ warehouse is instant and free, blocked only if the destination has no room (no partial-stack splitting required for MVP — moving a full stack moves the whole stack; if the target stack has room, merge instead of consuming a new slot).
- Gold cap: **1,000,000,000,000** (`numeric(15,0)` column, application-level clamp).

#### Inventory layout, lukting and drag/drop

The same InventoryGrid component is used on /play/grind and /play/character?tab=character; the two screens must share these rules and must not implement separate inventory behavior.

- The Inventory title row uses space-between alignment and contains a Sort control.
- Sort orders catalog item types alphabetically, then each type's items by catalog display name using Brazilian Portuguese, case-insensitive and numeric-aware comparison. itemId and inventory-row ID break ties deterministically. The server persists the resulting row order in slotIndex, assigns occupied items consecutively from slot 0, and leaves all remaining cells empty; it does not merge or split item stacks.
- Dragging an inventory item over another inventory cell highlights only the cell under the pointer. A drop onto a compatible stack merges up to its cap. A drop onto a different item swaps the two rows; a drop onto an empty cell moves the dragged row there and leaves its original cell empty. Dropping outside a valid destination does not change inventory order.
- Inventory slot wrappers define the fixed grid geometry. A CDK drag placeholder must not contribute intrinsic width/height to grid tracks. Dragging over the vendor must not resize the vendor drop-list or move its stock slots.
- The `InventoryGrid` standalone component must import `CdkDragPreview` and `CdkDragPlaceholder`; merely writing their template elements without importing those directives leaves the CDK defaults active. Drag-start/end events hide and suspend all floating item tooltips; the tooltip cannot reopen until a subsequent pointer-enter after the drag ends.
- A selected Vendor shows stock and sale-selection grids side by side, each with 12 slots in four columns and three rows. The confirmation bar stays at the bottom of the panel and its button is disabled while the sale grid is empty. Dragging an eligible Inventory stack to the 12-slot sale grid stages the whole stack immediately. Staged rows remain in Inventory at 20% opacity. Players can remove staged stacks before confirming the sale.
- Ctrl+click and the Item Actions menu open the same split dialog for eligible stacks of two or more units. The default is half the current quantity rounded down. The server checks quantity, source row, crafting reservations and free space. During a fight, the split is queued and revalidated after combat consumption and drops. A failure leaves Inventory unchanged and emits a red System message.
- Inventory moves, splits and lukts are authoritative server mutations. The UI applies the returned complete Inventory and Character revision; a layout change must not mutate or rebuild the active battle snapshot or alter item quantity/equipment behavior.


### 10.2 Equipment slots

`head, body, mainHand, offHand, shoes, cape, acceslukyLeft, acceslukyRight`. Weapon/offHand legality is enforced per §5.3.

### 10.3 Equipment stat rolls

Every equipment item **template** in `items.json` defines:
- `fixedStats` — permanent, identical on every drop of that template (e.g. all "Reinforced Chestplate" always give `def: 18, statBonus: {VIT: 2, STR: 1}`). This is what makes a template a Tank piece vs. a Mage piece.
- `randomRollOnDrop` — for all slots **except shoes**: at the moment of drop, roll **one** random attribute from `[STR, AGI, DEX, VIT, INT, LUK]` and a random integer **1–6** bonus to it. This roll is generated once, server-side, using the deterministic per-character PRNG stream (§11.2, same mechanism as monster/drop selection — not a separate `Math.random()`), and stored permanently in `InventoryItem.instanceData` / `EquippedItem.instanceData` as `{ rolledAttribute, rolledValue }`. It never changes again — "eternal" as specified.
- Elemental shoes grant the corresponding defensive affinity via `fixedStats.elementalAffinity`; see the Elemental affinity contract below. Preserve their current catalogue DEF, Move Speed and roll rules.

**Requirements (2026-12-23).** `levelReq` by tier: T1 1, T2 18, T3 35, T4 50. Heavy gear also asks for STR (`strReq`): armor and shield 9 / 30 / 60 / 90, physical helmet and cape 7 / 14 / 26 / 38. Only the character's base STR counts, never the bonus of gear or buffs. `unmetEquipmentRequirement` (`packages/shared/src/equipment/requirements.ts`) is the one rule for equipping alone, in a party and in the tournament; gear already worn stays on. The Oracle respec moves the heavy pieces it would leave without STR to the bag; without room for all of them nothing happens and no Soul Tokens are charged.

Equipment tooltips show the actual stats granted by the item instance (fixed stats plus its rolled Attribute, when present). Roll-generation metadata, vendor/economic fields and stack metadata are not presented as granted stats.

### 10.3.1 Essences (2026-12-24)

Each of the 29 monsters found on maps can drop its essence (0.05% per kill, announced in the world chat). Steal never takes one.

- **Fits:** the slot the essence names (weapon, shield, rune, helmet, armor or shoes), on T2 gear or better. Capes and accessories never take one. One per piece; a two-handed weapon holds two different ones.
- **Using it:** double click or "Use essence", then a piece that is in the bag and not worn. A piece taken by a listing, a mail or a queued action is refused. During a fight the request waits for the fight to end. The essence is bound: only Dona Zefa separates them (§12.1.5).
- **What it gives:** stats, a passive skill or an active skill, always something that monster has. Skill levels are in `skill_trees.json` (`essence_*`), the item's own level in `items.json` (`essence.skill`). The same skill learned through Mastery and given by an essence uses the higher level; two equal essences do not add up.
- **Following the piece:** `instanceData.essences` survives refining, the warehouse, mail, the Market and the tournament. A piece that breaks in refining takes its essence with it.
- **Glow (2026-12-28):** thin currents in the essence's own colour climb inside the piece (portrait, town, arena, tournament), whatever its tier; between two currents the piece keeps its paint. Two essences share the piece, their colours alternating along it. The icon of the piece has a pulsing outline and sparkles in the same colour; with two essences the two colours take turns. Everyone on screen shows it, however many they are. Other players receive only the colours, never which essence it is.
- **Every essence has an icon and a colour (rule for new monsters).** A monster that enters a map or a raid brings its essence in the same change, with its icon (`tools/item-illustrations/essences/config.mjs`) and `essence.color` in `items.json` (`#rrggbb`): the hue of the icon's drop, which follows the monster's main colour, vivid enough to shine and equal to no other essence. The API does not start without the colour, and the frontend does not build without the colour and the icon.
- **Refinement (2026-12-28):** every model of gear shines in a light of its own that harmonises with it (gold for the golden shield, lavender for the purple robe), never in a colour of its tier. +10: a reflection that crosses the piece. +11: also a thin outline. +12: the outline is twice as wide, the piece glows from within, and sparks rise from it. Stars twinkle on the tips, each time on another one: every piece at +12 has its own, tier 3 and up a second one and, already at +11, a rare one. The paint of the piece always shows.
- **Every model of gear has its light (rule for new gear).** `gear-lights.ts` in the same change as the model; the frontend does not build without it.

### 10.4 Item categories

- **Monster parts** (30): 2 per monster (`common`, `rare`). Sellable to the vendor (never usable as a potion), reserved for future crafting/quest hooks (fields present in schema, unused by any system in MVP — do not build crafting/quests, just don't break the schema by omitting the fields).
- **Consumables:** the six basic HP/SP potions, Antidote, the Elixir family, status tonics and Fairy in a Bottle. HP/SP restoratives use the shared potion cooldown; tonics use the shared tonic cooldown. Alchemy outputs and their stable item IDs are defined by `alchemy_recipes.json` and `items.json`; existing persisted item IDs must not be changed by a display-name edit.
- **Potion levels (2026-12-23):** small 1, medium 13, large 30, for HP and SP. Anyone may buy or hold them; drinking one below its level is refused, and a Gambit line that asks for it is skipped (`usableInventory`).
- **Foods** (7): food items whose `effect.type` is `food_buff`. Foods are stackable inventory items and are consumed manually outside battle or automatically by Auto Feed; they are not consumables and cannot be used by Gambits.
- **Equipment**: the static catalogue is authoritative for the complete set of weapon, armor, accesluky, shoe, and Rune templates. The former fixed equipment count predates the Rod/Rune changes and must not be used as a schema constraint.

**Antidote and poison (2026-12-23).**

- Sand Scorpion uses Scorpion Sting on a target that is not poisoned (20 SP, 10 s cooldown, direct magic hit, 50% poison chance). Its poison deals 55 magic damage (MDEF reduces it) every 5 seconds for 30 seconds: 6 hits, 330 in total, the last on the expiry tick. Venom Viper poisons through Greater Poison (see Monster behaviour), which replaced Poison Sting.
- Antidote is a tonic: it shares the tonic cooldown, not the potion one (its own cooldown stays 10 s). It cures poison and grants `antidote_ward` for 3 minutes, which blocks new poison and carries between fights. It counts in the tournament tonic limit.
- One Alchemy craft (2 Herbs + 1 Venom Sac) yields 10 (`outputQuantity` in the recipe, default 1). The NPC sells one for 60g and buys it for 20g.

### 10.5 Foods (buffs) — detail

Foods are 60-minute (`durationSeconds: 3600`) buffs granting passive HP/SP regen per 10 seconds on top of the normal regeneration formula, with varying HP:SP ratios. Every food item has `type: food` and `effect.type: food_buff`. Only one food buff is active at a time in the legacy `Character.activeFoodBuff` fallback, while the Diet's food entries and simulator snapshots determine which food regen bonuses remain active.

The Diet is an ordered window of up to three **unique** food item IDs, oldest on the left and most recently consumed on the right. A food ID must never occupy two Diet slots. Digestion expiry alone does not remove an entry; expired food remains visible until a later successful food consumption changes the window. If fewer than three foods are retained, a new food fills the next slot. Re-consuming a food already retained removes its previous occurrence and moves it to the rightmost slot while preserving the relative order of other retained foods.

When the Diet already has three entries, every successful food consumption advances the window by evicting the oldest/leftmost entry, removing any retained occurrence of the selected food, and appending the selected food at the right. Compute the selected food's next level before eviction: if it was retained at the start, increment its level by one capped at 3; if it was absent, start at level 0. Each retained Diet level adds a flat +1 to every regeneration statistic the food grants: level 0 uses catalog values, levels 1/2/3 use catalog+1/+2/+3 independently for HP and SP regeneration. A food's stars are a streak, not permanent per-food mastery: when it is evicted, its level resets; if later reintroduced after digestion has finished, it starts at level 0. If a retained food is consumed again at ★★★, it remains at ★★★.

Digestion lockout is independent of Diet retention. A food cannot be consumed before its latest `lastDigestUntil` has elapsed, even if its Diet slot was evicted. `dietLevels` therefore records both the level for retained foods and the latest digestion boundary; for an item absent from Diet, its level is 0 and only a still-future digestion boundary may be retained. Legacy Diet JSON containing duplicate food IDs must be normalized to one entry per item without consuming Inventory or losing the highest observed retained star level; newest occurrence determines recency, and a safe latest digestion boundary prevents premature reuse.

**Auto Feed is earned (2026-12-23):** turning it on requires having cooked any food (`cookingXp > 0`); otherwise the server refuses with `403 AUTO_FEED_LOCKED` and the switch shows locked. A Character that already had it on keeps it, and turning it off is always allowed.

Food has exactly two gameplay consumption paths: manual use outside battle and Auto Feed at authoritative Grind progression boundaries; NPC-granted food and simulated food events must follow the same transition contract. Auto Feed normally runs during battle resolution and is also checked by the server-side expiry re-evaluation when no queued battle can legally start before food expires. Food is never a Gambit `use_item` action. Auto Feed consumes only eligible food present in Inventory and is evaluated server-side before Hungry/Town fallback. Inventory lookups used for eligibility must filter `location = inventory` and sum all matching inventory stacks; a food that exists only in Warehouse is unavailable. If inventory/digestion changes between eligibility check and consumption, an `Insufficient item quantity` or `Food is still digesting` conflict is a normal skipped candidate and must not roll back battle resolution. For combat snapshots, `hpRegenPerTenTicks` and `spRegenPerTenTicks` contain only the character's derived base regeneration; active food bonuses stay separate in `foodBuffHpRegenPerTenTicks` and `foodBuffSpRegenPerTenTicks`. BattleEngine adds each food bonus to the base rate once while that food remains active and stops adding it after expiry. Do not fold food values into the base regen fields, because the simulator independently applies the food-buff fields.

---

## 11. Maps, Encounter Queues & Drops

### 11.1 Canonical maps and map board

The canonical map catalog contains one Town entry, `id = map_town`, `type = town`, `isTown = true`. Town is a real gameplay location and participates in map presence, but it is not a grind map and never belongs in encounter pools or grind-entry requests. The current map board contains Town followed by six grind maps: `map_lv_1`, `map_lv_6`, `map_lv_11`, `map_lv_16`, `map_lv_21`, and `map_lv_26`. Coordinates are Town=(0,0), then grind maps at x=1..6/y=0. Every tile has a fixed equal width and height and remains square; the board is one horizontal row and may scroll horizontally on narrow viewports.

Each map is one global room (no instancing). All players grinding the same map share the map-population pressure on encounter search time (§11.4). Town also applies the same derived regeneration rates while the character is alive, capped at max HP/SP. A character may enter Grind without a weapon; the only character-state gate is that the character must not be Hungry (in addition to normal email-verification and map-level requirements).

The canonical map record owns its weighted monster roster and may declare `npcIds`. Every map with `type: "town"` references the same canonical Storage NPC ID; it must not duplicate the NPC definition. Map and NPC IDs are validated at boot or by the repository catalogue validator.


### Definitive world map and exploration (2026-10-18)

The canonical `maps.json` catalogue now defines the first 41-location world: Sierra-Village (`map_town`), four additional Town destinations and 36 grind maps. Root `maps.json` is authoritative and `apps/frontend/public/data/maps.json` is its mirror. Every location has `unlockLevel: 0`; `recommendedLevel` is advisory only. Grid coordinates map to zero-based world cells as `column = x + 7`, `row = 6 - y` (equivalently one-based column `x + 8`, row `7 - y`). The world is 15×13 cells, each 153px, at native 2295×1989 artwork size inside a responsive viewport sized by the gameplay layout. Cells have no gaps, and revealed clickable locations use a transparent overlay with an inset 1px near-white border.

Each Character stores `discoveredMapIds`; new characters start with Sierra-Village discovered. A discovered map reveals itself and the four cardinal neighbor cells. The fog cells and map tiles use the same zero-based coordinate conversion (`column = x + 7`, `row = 6 - y`); fog-cell coordinates must not use a different vertical origin. Arrival persists the destination ID; the reveal set is derived from canonical coordinates and never stores a per-cell bitmap. The pinpoint follows authoritative `currentMapId`. Town destinations are peaceful and use Town-type checks for access; grind entry keeps email verification and the existing hungry/food gate but has no level gate. Requests during a live battle preserve its snapshot/job and commit the requested destination only after resolution. While a Town request is pending, retain the existing Grind status/panel and show the waiting message; only the resolver's committed destination/status change may switch the panel to Town. Plain Return to Town still targets Sierra-Village.

Migration `1799200000000-DefinitiveWorldMapViewport` adds discovery and remaps legacy `map_lv_*` locations by character level. It is forward-only and must follow the existing stopped-consumer/read-only migration-history audit and queue/presence reconciliation procedure. No migration, live database mutation or deployment was performed in the implementation session. `node scripts/validate-world-map.js` validates the 41 map records, map mirror, grid bounds, zero level gates, Town Storage, roster weights/species references and asset byte integrity. Browser verification and migration integration against an audited database remain rollout checks.

### 11.2 Deterministic monster & drop selection (no giant arrays)

Rejecting the original "pre-generate an explicit array of 10,000" idea in favor of an **equivalent, storage-free** approach (confirmed as the preferred direction):

- Each `(characterId, mapId)` pair has a `MapKillCounter` row (§4.8) with an `epoch` and running kill counts.
- The "next monster to encounter" and "what it drops" are both derived **on demand**, in O(1), via a seeded PRNG function seeded by `hash(characterId + mapId + epoch)`, advanced deterministically by an index derived from the running kill count:

```
seed = mulberry32Seed(`${characterId}:${mapId}:${epoch}`)
rngForIndex(index) = mulberry32(seed, index)   // pure function: same (seed, index) always -> same stream

nextMonsterId(mapId, mapKillCount) =
  weightedPick(mapMonsterList, rngForIndex(mapKillCount))   // uniform pick across the map's 5 monsters, TUNABLE weights (default: equal weight)

nextDrops(monsterId, battleSeed) =
  for each drop entry in monster.drops (independent rolls, a kill CAN yield multiple items):
    if rngForIndex(`${battleSeed}:${monsterId}:${encounterIndex}`) < drop.chance: award it
```

- **One stream per map, followed fight by fight.** `encounterIndex` is the index of the last fight of this map (waiting, running or over: won, lost or fled) plus one, and never less than `mapKillCount`. A Gambit, equipment or attribute change simulates the next fights again, but each keeps its monster, raid, search time, dodge roll and drop rolls.

This is **mathematically identical** in outcome and reproducibility to a pre-generated 10,000-length array (same determinism, same "pre-calculated luck" feel, fully replayable for debugging), but costs two integers per `(character, map)` row in Postgres instead of megabytes of JSON per character. `mulberry32` (or `xoshiro128**`) must be implemented once in `packages/shared/battle-engine/prng.ts` and used **everywhere** randomness is needed in this game (drops, monster selection, hit/crit rolls, equipment attribute rolls) — never `Math.random()` anywhere in deterministic code paths.

- **Epoch rollover:** when `mapKillCount` (or a given monster's `perMonsterKillCount`) reaches **10,000**, increment `epoch` and reset the relevant counter(s) to 0. Because the seed incorporates `epoch`, this "feels" like a fresh 10,000-length sequence without ever materializing one, and — as originally intended — it happens for free, with zero precomputation lag, since nothing was ever stored to begin with. Two other things roll it: **death** on that map (§7.6), and the end of a won fight that sends the character out of it by itself, either to Town with no food active or through a stored deferred transition of older data. **Ordinary travel does not:** a character that walks out and comes back finds the fights that were left there. This is deliberate, because the next fights can be known ahead and a fresh draw for leaving would let a player redraw them at will.

### 11.3 Monster archetype matchups

Each monster in `monsters.json` carries a `damageTakenMultiplier: { melee, ranged, magic }` object. A value `> 1.0` means that damage type is **effective** (easier fight for that build); `< 1.0` means **resisted** (harder). Within each map, the 5 monsters are deliberately spread across: one favors melee (Warrior), one favors ranged physical (Archer), one favors magic (Mage), one is a `sustainPressure` fight that punishes low-healing builds regardless of damage type (favors Priest/Rod builds via its self-heal or poison pressure), and one is `balanced` (no clear weakness — the odd one out, and where two of the game's three "monster with an active ability" fights live: enrage/massive-damage, self-heal, and stun, one per map, never more than one ability-monster per map).

### 11.4 Encounter search time

Every real monster encounter has a server-authoritative search phase before the battle begins:

```
searchTimeSeconds = deterministicInteger(2, 6) + max(1, floor(totalActiveGrindersOnMap))
```

`totalActiveGrindersOnMap` counts every Character whose status is `grinding`, whose `currentMapId` is the target map, and whose `pendingMapTransition` is null. **It includes the Character whose queue is being generated.** The minimum one-second grinder component therefore applies even when the current Character is the only active grinder. The same calculation is used before the first encounter and between subsequent queued encounters. Search is wall-clock time, not combat ticks, and is represented by the gap before the next entry's `startAt`; it does not create a `BattleQueueEntry`. The randomized integer component and active-grinder count remain unchanged by the 500 ms combat clock.

The authoritative encounter-search count is grinder-specific: `status = grinding`, the same `currentMapId`, and `pendingMapTransition IS NULL`. Generic gameplay map presence is location-based: `currentMapId IS SET AND pendingMapTransition IS NULL`, independent of status. Realtime UI presence is a separate Redis-backed runtime cache broadcast through the `/game` Socket.IO gateway whenever map membership changes.

### 11.4.1 Raids (2026-12-22)

A second monster (the raider), never stronger than the main one, sometimes joins the main monster, in solo and party battles. `maps.json` owns the odds: `raid.candidates[].chance` of the main monster's entry on that map, exclusive and cumulative, at most 5 each, and the raider's level must not be above the main monster's (`scripts/validate-party-catalog.js`). A raider does not have to spawn on the map by itself. In a party every member's main monster rolls separately.

| Map | Raid (5% when the main monster appears) |
|---|---|
| Menace Hills 3 | Dire Wolf + another Dire Wolf |
| Wastelands 1 | Ridgebreaker + Sand Scorpion |
| Wastelands 2 | Bandit + Dire Wolf |
| Kwaiouá Forest 6 | Kwaiouá Ranger + Venom Viper |
| Caetê 0 | Moonleaf Arcanist + Giant Spider |
| Caetê 1 | Aramaian Warden + Kwaiouá Ranger; Sacred Forest Guardian + Rootbound Brute |
| Forest Ruins 3 | Broken Sentinel + Arcane Wisp |

- **Winning** gives the XP and drops of both; both count for quests. The map's encounter sequence advances once, for the main monster.
- **Fleeing** is possible at any time, also with one monster already dead: one roll against every living monster aiming at the character, and all must succeed. A successful flee gives nothing, even for a monster already killed.
- **Gathering and traveling:** the raider is known before the dodge. Every aggressive monster of the pair must be dodged, or the character fights both.
- The System feed announces it when the battle starts: "A Dire Wolf joins the Bandit!".

### 11.4.2 Route and passages (2026-12-25)

**The recommended level of a map is the level of its strongest monster**, however rare it is there. Nobody picks the number: `route-gates.test.js` checks it on all 36 grind maps.

The route is a zig-zag between north and south. A **passage** is a map whose strong monster is common enough to turn back a character of the level before, who then finds the other side open:

Menace Hills 3 (14) → God's Bridge (18) → Wastelands 0 (21) → Iporá (25) → Kwaiouá Forest 0 (27), 2 (29) and 1 (33).

`maps.json` owns levels and rosters; `route-gates.test.js` and `validate-world-map.js` pin this table.

| Map | Level | Monsters (%) | |
|---|---|---|---|
| God's Bridge | 18 | Mudflat Crocodile 60, Bandit 40 | passage |
| Wastelands 0 | 21 | Ridgebreaker 50, Needleback Stalker 50 | passage |
| Iporá Beach 0 | 25 | Sand Scorpion 35, Saltfang Crab 35, Mudflat Crocodile 30 | passage |
| Iporá Beach 1 | 25 | Saltfang Crab 55, Mudflat Crocodile 25, Sand Scorpion 20 |  |
| Wastelands 1 | 25 | Needleback Stalker 40, Venom Viper 35, Ridgebreaker 25 |  |
| Wastelands 2 | 25 | Venom Viper 55, Needleback Stalker 25, Bandit 20 |  |
| Kwaiouá Forest 0 | 27 | Giant Carapanã 45, Giant Spider 35, Venom Viper 20 | passage |
| Kwaiouá Forest 2 | 29 | Rootbound Brute 40, Giant Carapanã 30, Giant Spider 30 | passage |
| Kwaiouá Forest 1 | 33 | Rootbound Brute 40, Kwaiouá Ranger 25, Giant Carapanã 20, Venom Viper 15 |  |
| Kwaiouá Forest 5 | 36 | Rootbound Brute 35, Kwaiouá Ranger 35, Giant Mantis 30 |  |
| Iporá Beach 3 | 38 | Flaming Treant 35, Kwaiouá Ranger 35, Rootbound Brute 30 | passage (cost) |
| Caetê 3 | 41 | Moonleaf Arcanist 40, Flaming Treant 35, Kwaiouá Ranger 25 |  |
| Kwaiouá Forest 6 | 45 | Flaming Treant 35, Arcane Wisp 22.1, Kwaiouá Ranger 16.9, Venom Viper 13, Rootbound Brute 13 |  |
| Kwaiouá Forest 3 | 45 | Flaming Treant 30, Arcane Wisp 22.4, Kwaiouá Ranger 22.4, Venom Viper 11.2, Rootbound Brute 14 |  |

- The Bandit (18) takes the toll of the bridge, and is also in Wastelands 2. The Saltfang Crab (25) rules the beach and stays peaceful: it never stops who gathers or passes by.
- The Giant Carapanã lives in the forest, not in the Wastelands; the Venom Viper lives in both.
- From level 13 the medium potion ends the deaths of most weapons, so from 13 to 18 a passage costs gold instead of lives.

Any change to these maps, to the monsters on them, to gear or to potions reruns `node scripts/measure-gates.js` (does each passage still stop the lower level and let the right one through?) and `node scripts/measure-progression.js` (pace).

### 11.5 Drop rates (confirmed, apply per kill — multiple can trigger)

| Drop category | Chance per kill |
|---|---|
| Monster part (common) | 10% |
| Consumable (tier-appropriate) | 2% |
| Equipment (individual item entries; monster-level-specific rates) | See rules below |
| Monster part (rare) | 0.02% |

Consumable drops remain pool-resolved at roll time (any of the 15 consumables, including foods). Equipment drops are **monster-specific concrete item IDs** in each `monsters.json` entry; each equipment entry has its own independent deterministic roll, so a kill can award multiple pieces. Equipment eligibility is based on monster level, not map/tier pools: below level 15, each physical/magic head or cape T1 rolls at 1%, DEX ring T1 at 0.5%, and T1 boots at 0.1%; levels 15–29 use T2 head/cape at 0.1%, DEX ring at 0.05%, boots at 0.01%, body armor at 0.1%, and each hand equipment (main/off-hand) at 0.1%; level 30+ uses the same rates for T3, plus each T4 boots item at 0.005%. The resolver preserves deterministic per-entry streams and equipment-instance stat rolls. Legacy `equip_*_roll` sentinels remain supported for already queued/catalogued data, but are no longer assigned to monsters. Worn Lucky Ring (`equip_accessory_sor_t1`) is excluded from normal drops. Monsters provide **no gold reward** directly.

---

## 12. Town: Vendor NPC, Warehouse, Chat

### 12.1 Vendor NPC

Full data in `npc_vendor.json` (§21). One vendor, infinite fixed stock, sells: 3 HP potions, 3 SP potions, Antidote (fixed prices in the JSON; Antidote 60g since 2026-12-23). **Buys any item** at a flat **40%** of that item's `marketBasePrice`/`sellPriceToVendor` field (already precomputed per item in `items.json`). Selling to the vendor **destroys the item immediately** — the vendor's own sell stock is completely independent and infinite; nothing a player sells is ever resold (confirmed).

### 12.1.1 NPC framework

Town NPCs are data-driven actors composed from reusable capabilities. The shared NPC contract uses `id`, `name`, `location` and one or more capability types. The supported capabilities are `vendor`, `dialogue`, `storage`, `cooking`, and `mailbox`; capabilities are composable on the same NPC.

A `vendor` capability owns the existing vendor inventory and BUY/SELL behavior. A `dialogue` capability owns a server-authoritative NPC dialogue graph with NPC text, player choices, conditions and effects; it is not persistent quest state. Persistent quests are defined independently in canonical `quests.json` and may be offered by any Town NPC, including an NPC that also exposes other capabilities.

NPC dialogue choices are client intents only. The backend re-evaluates character/inventory conditions and applies inventory/character effects atomically in Town. Effects may add/remove inventory items or apply a transient consumable effect immediately without persisting a temporary item. Town-only NPC endpoints and interactions require the canonical physical location boundary `currentMapId = map_town` with `pendingMapTransition = null`; stale `status = town` alone is insufficient. If a Town return is still pending, NPC access remains rejected until Town is finalized.

The Town right Info Panel uses one generic NPC selector. Capability renderers (shop, sale, crafting, services) are stacked in deterministic order, in place from the moment the NPC is chosen. What the NPC says and the answers are not in the panel: see "NPC conversation box" below. Choosing an NPC in the selector walks the Character up to them, as clicking them does. This allows a future NPC to expose multiple capabilities without creating another UI or service architecture.

### 12.1.2 Father Marcelus

`father_marcelus` is a dialogue NPC. Opening dialogue: "May the light be with us, friend. How are you, fellow adventurer?" Speaking to Marcelus in Town always restores the character to the authoritative maximum HP and SP before the dialogue is returned.

Hungry branch: "I'm hungry..." → "Eat and rest, for the love of god is forever, but you are not." The second choice consumes food immediately. If the character is hungry and has no food item in inventory, the server grants Bread only transiently and consumes it in the same transaction, so Bread never remains in inventory.

Not-hungry branch: "I'm fine, prayer. Came to get blessed for battle." → "The Lord doesn't want blood to be spilled. But I pray you'll return in peace 🙏." This branch has no character or inventory mutation.

### 12.1.3 Blacksmith Loren

`blacksmith_loren` is a vendor NPC with ten visual slots. Its infinite stock contains the nine canonical T1 equipment pieces: sword, greatsword, dagger, bow, staff, rod, shield, physical body armor and magic body armor. Every T1 weapon in Loren's stock costs exactly 2,000 gold; body armor prices remain data-driven. Its greeting is data-driven from `npc_catalog.json`; vendor BUY/SELL remains authoritative.

### 12.1.4 Cecilia

`cecilia` offers the independent non-repeatable `cecilia_lucky_ring` quest from `quests.json`. The NPC action is `What can you do?`; selecting it opens the requirements dialogue directly, with `I’ll take the job.` as the acceptance button. The redundant opening offer step and quest-title action label are not used. The quest requires 20 `part_slime_common` and 20 `part_fieldbat_common`, then explicitly turns in to Cecilia for one `equip_accessory_sor_t1` (Worn Lucky Ring). The quest title is visible only in the Character → Quests menu. The ring has no normal `dropPool`; its new quest reward instance is blocked from Market listings through per-instance `instanceData.questReward` provenance, while legacy copies without that metadata remain tradable.

### 12.1.5 Dona Zefa (2026-12-24)

`dona_zefa`, the healer of Kwaiouá Taba, separates an essence from its piece. The player picks what survives: the gear (refinement intact, socket free, the essence destroyed; with two, the player names the one that goes) or the essence (back to the bag, both of them if there were two, and the gear destroyed). Price by tier: T2 40,000g, T3 100,000g, T4 200,000g. The piece must be in the bag, and the request carries it as shown: if it changed since, nothing is spent.

### 12.2 Warehouse

15–40-slot account-expanded personal storage, available only while the character is settled in a canonical `type: town` map with `status = town` and `pendingMapTransition = null`. The canonical Storage NPC has a data-driven, non-empty monologue that may be localized and edited in `npc_catalog.json`. Transfers are explicit, transactional, row-ID-based whole-stack operations. A stack merges only if its complete quantity and instanceData-compatible state fit one destination stack; otherwise it needs a free slot. On failure the source and destination remain unchanged. Drag/drop and double-click deposit/withdraw stacks; outside Storage selection, Inventory double-click retains its consumable/equipment behavior. Warehouse rows are never a generic overflow destination.

### 12.3 Chat, friends and blocked players

- Players write in three channels: **Global**, **private** (`/pm Name message`, `/r message` to answer the last one: it turns into `/pm Name` while typing, so whoever writes meanwhile does not take the answer) and **group** (Global | Group beside the field, only while in a party, AutoParty included). After a private message the next lines go to the same person: the field stays pink with "To Name:" before it. Backspace on the empty field, a click on that name or on a channel leaves, back to the channel in use before. Leaving the party goes back to Global, and a line already written for the group waits for a second Enter. Town and guild channels do not exist.
- A click on the name of whoever wrote a line puts `/pm Name ` in the field; what was already written becomes the message. On a private line of the player's own, it is the name of who got it.
- Private messages reach the two players and need the other one online: nothing is kept for later delivery. Private and group lines live only in Redis (40 lines, 7 days, `chat:whisper:<characterId>` and `chat:party:<partyId>`); a member reads the group's lines sent since they joined. One line a second in each, by account; Global keeps its own limit.
- **An item in a line:** Ctrl+click (bag or worn) or "Show in chat" puts `[Name]` in the text, up to 3. The client sends marks (`[[0]]`) and row ids; the server checks that the rows belong to the writer and stores a copy (`itemId`, `instanceData`) with the line, which later sales or refining do not change. Shift+click splits a stack.
- **Reading:** scrolled up, nothing moves the list, System errors included; "new messages ↓" shows instead, and up to 200 lines per channel stay while reading (40 otherwise).
- **Friends** (window F): up to 100, by request and acceptance; level, main weapon, map and online state. **Blocked:** up to 200, by `/block`, the window or the player's card in town. Whoever blocks no longer receives or reads what the other writes, in any channel or history; the friendship and any open invitation between the two end; AutoParty never pairs them. The blocked one is not told: invitations answer "busy", private messages "offline". Craft, essence and Market announcements are not filtered.
- **One invitation at a time on a player's screen:** group invites and friend requests share a 60 s lock (`popup:<characterId>`), freed by the answer. Anyone else reads that the player is busy. AutoParty shows no popup and does not use it.
- **Players on this map:** the button beside the map button shows how many are on the map, the player included; alone, it is off. Whoever is online and is not a friend yet also has a friend request button there, off after it is sent. It opens the list (`GET /maps/current/players`: the character's own map only, up to 100, without whoever the player blocked), online first and a group side by side, with level, weapon, a private message and an invitation. It reads again when the map's count changes and every 10 s while open. Nobody can watch another player's battle.
- **Asking to join a group:** the invitation button on somebody already in a group asks its **leader**, who has 60 s to answer (`POST /party/requests`, a `party_invites` row with `mode = 'request'`: the leader is the inviter and is who answers). Same map, leader online, at most five. If the leader changes or leaves the map, or whoever asked joins another group, the request is cancelled and they are told.
- The old floating drawer is retired; the combined Global/Idle Journal view lives below the Grind map.
- Global messages are durable in PostgreSQL (`global_chat_messages`) with a stable UUID, nullable sender-character relation (`ON DELETE SET NULL`), sender-name snapshot, plain-text message (maximum 200 characters), and server timestamp. Sending is accepted only after persistence and retention trimming; Redis pub/sub fans the accepted DTO out to all API instances. A fan-out failure is logged and history can be reloaded from PostgreSQL.
- `CHAT_HISTORY_RETENTION_LIMIT` defaults to 40 only when absent; any supplied value must be a positive safe integer. PostgreSQL inserts plus trimming are serialized by a transaction-scoped advisory lock, keeping only the newest configured rows. Redis-backed transient histories use the same retention limit. Global rate limiting uses an atomic Redis `SET NX EX` key per authenticated account (derived from its Character) and allows one accepted message every five seconds. Empty/overlong text and every non-Global send channel are rejected server-side.
- The **System** feed (internally the Idle Journal) is character-scoped transient activity history kept only in Redis, not PostgreSQL. Its bounded list and pub/sub channel include the authenticated Character ID; another Character must never be able to read or subscribe to it. Redis loss/flush can lose System history. Journal records are generated by committed server-side outcomes for actual material awards, skipped non-aggressive encounter candidates, successful pre-combat dodges, successful in-battle FLEE, committed theft, committed food consumption, and blocked Town-to-Grind attempts caused by hunger. Hunger-block messages carry error severity and render red; normal System events render green. When any incoming System row has `severity = error`, the client automatically enables System and scrolls the chat to the newest message, even if System was disabled or the user had scrolled up. Activating a channel and changing the chat text-size level with plus/minus also scrolls to the bottom. Gathering queue generation may precompute a seeded encounter decision, while Traveling resolves encounters in `MapService.advanceTravel`; both paths publish each pass-by/dodge message through a delayed `idle-journal-precombat` server job at the encounter's projected boundary, not when the decision is computed. Traveling must emit the same System message for both skipped non-aggressive monsters and successful aggressive pre-combat FLEE rolls. A due event is suppressed if the Character has changed map/activity before that time. The displayed timestamp is server-assigned when the event is published.
- The Grind chat retains up to 40 rows of each channel on the client and merges them by server timestamp. With System enabled, the visible timeline shows the latest 40 combined rows; with System disabled, it shows the latest 40 Global rows. It offers scrolling, a single-line Enter/Send composer, and three persisted local text-size levels (default fits about six rows, then five, then four); plus/minus controls cannot go beyond the smallest/largest level. It stores the System visibility and text-size preferences locally. The **System** toggle is enabled by default and hides rather than stops collection. System rows have no sender label; the message's green/red styling identifies them. Plain Angular interpolation renders all chat text as text. Global message sending uses authenticated Socket.IO `/game` `chat:send` and requires a valid server acknowledgment DTO before the client displays the message or clears the draft. History is loaded by authenticated REST endpoints; REST JWT account IDs are explicitly resolved to their Character IDs for private System history, and failure to load one history does not discard the other.
- Legacy mute/report endpoints are not functional moderation features in this release; the service rejects unsupported operations. Do not treat the older §12.3 requirements for Town chat, automatic mute, or presence counters as implemented by this change.
---

## 13. Market

The Market release is sell-only and gold-only. Buy orders, automatic cross-side matching, cash pricing, and cash wallets are not available.

### 13.1 Sell listings and fee

- A listing is created from one exact InventoryItem row. The selected stack is listed in full; equipment remains one instance and its canonical instanceData is copied from the locked server row. The client cannot supply authoritative instance data.
- The server validates positive safe-integer unit price and quantity, eligible item definition, remaining unreserved inventory quantity, active listing limit (10 per character), and the gross listing value before persistence.
- The shared MAX_MARKET_ORDER_GOLD constant is 999,999,999. It caps gross listing/purchase value and each individual attached-gold transfer. Multiplication and wallet bounds are validated before writes.
- Listing fee is max(1, ceil(gross listing value × 1%)). It is charged once from the seller when the listing is created and is never refunded on cancellation or expiry. There is no flat 100-gold fee and no 5% buyer fee.
- Sell listings expire at their persisted expiresAt (seven days after creation). Partial purchases decrement remaining escrow; initial quantity remains the original listed quantity.

### 13.2 Purchase and order lifecycle

- Purchase accepts only a listing ID and requested quantity. Stackable items can be purchased partially; non-stackable equipment is purchased as one whole instance. Own listings cannot be purchased.
- One database transaction locks and revalidates the listing and buyer, debits buyer gold, decrements listing escrow, writes one MarketDeal, and creates two Auction House mails: the item stack for the buyer and gross sale proceeds in gold for the seller. Neither item nor proceeds are delivered directly to Inventory or Character.gold.
- Cancellation and expiry mark the listing terminal and send exactly the remaining item escrow through idempotent Auction House mail. The prepaid listing fee is not refunded. The expiry/recovery loop uses persisted expiresAt and bounded batches.
- Legacy active buy orders are disabled and cannot be matched. Startup/periodic reconciliation returns their remaining escrowedGold through idempotent, capped Auction House gold mails and marks the old order terminal. Reconciliation must be audited against deployed state before rollout.
- Browse supports canonical item-name search, item type/tier/price filters, bounded pagination, deterministic price sorting, and the last-15 deal history. Inventory delivery capacity is not checked at purchase time because the item waits in Mail.

### 13.3 Market UI

Market is a child route inside the central play outlet, preserving Character Summary and Grind Info. The current UI offers Browse, My Orders, and My Deals, a full-stack sell composer with gross/fee/net preview, a suggested price (one gold below the lowest other-player offer, otherwise one below the latest completed unit price, otherwise manual entry), price/type/tier filters, pagination, purchase quantity confirmation, and cancellation confirmation. Browse listings show the remaining units as a prominent bold quantity directly above the item icon; the same quantity is omitted from the small metadata line to avoid duplication. Purchased items, sale proceeds, and returns must be collected through Mail in Town.

---

## 14. Mailbox

- Each message has sender and recipient character snapshots, sender relation when applicable, subject/body, created/expiry timestamps, optional one-stack item attachment with canonical instance data, optional gold attachment, separate read and attachment-collection flags, per-side deletion visibility, and a unique nullable source key for idempotent system delivery.
- Mail expires 30 days after creation. At expiry, uncollected item/gold attachments are removed without refund chains; repeated cleanup does not move assets again.
- Every player Mailbox operation is authenticated and scoped to the caller's sender/recipient side. Opening a message marks it read but never collects attachments. Sender-side deletion only hides the Sent copy. Recipient deletion is blocked while uncollected attachments remain.
- Sending and collection require the character to be settled in a map whose canonical type is town, with status town and no travelIntent or pendingMapTransition. Sending resolves the exact character name, rejects self-send, validates subject/body and attachment bounds, respects active Cooking reservations, and removes gold/item plus creates the message in one transaction. At most one selected item stack and one gold attachment are allowed.
- Collection locks the recipient and message, checks ownership, expiry and uncollected state, plans compatible-stack/free-slot placement for the entire item attachment, and credits attached gold in the same transaction. A full inventory does not prevent collecting gold-only mail; if the full item attachment cannot fit, nothing is transferred and the message remains claimable.
- Every canonical map with type town lists the Mailbox NPC capability in both the root and public map catalogues. Inbox, Sent, Compose, read state, unread count, collection, and deletion are exposed through the generic Town NPC panel. No postage is charged.

---
## 15. Accounts, Auth & Security

### 15.1 Registration

Fields: `username` (3–16 chars, alphanumeric, **case-sensitive**, unique — also becomes the character name, confirmed), `email` (unique, verified via emailed token before the account can grind — email confirmation is required in MVP), `password`, `cpf`.

**CPF handling (LGPD-conscious, confirmed):**
1. Validate the CPF's check digits server-side (standard modulo-11 algorithm) — reject invalid CPFs outright before hashing.
2. Compute `cpfHash = HMAC-SHA256(cpf, PEPPER)` where `PEPPER` is a server-only secret from `.env` — **the raw CPF is never persisted anywhere**, not in logs, not in the DB.
3. Reject registration if `cpfHash` already exists (this is the actual anti-multi-account mechanism).

### 15.2 Password & sessions

- Passwords hashed with **argon2id** (via `argon2` npm package, sane defaults: memory 19MB+, iterations 2+, parallelism 1 — use library defaults unless load-tested otherwise).
- JWT access token (short-lived, ~15 min) + refresh token (longer-lived, ~7 days), both delivered as regular JSON in the auth response body (no httpOnly-cookie complexity needed since the whole stack sits behind Caddy's automatic HTTPS anyway — **confirmed**: Caddy terminates TLS as a reverse proxy in front of the backend). The Angular app stores tokens in memory + a refresh-on-load flow using the refresh token kept in `localStorage` (acceptable given this is a game, not a banking app — document this as a deliberate simplicity trade-off, not an oversight).
- WebSocket handshake authenticates with the same access token passed in `socket.handshake.auth.token`; the gateway verifies it before allowing the connection to join any room.
- **Single active session per account (confirmed):** on successful login, generate a new `activeSessionId` (random UUID), store it on `User`, and embed it as a claim in the issued JWT. Every authenticated request (REST and socket) checks the JWT's `sessionId` claim against `User.activeSessionId` — mismatch means "you were logged in elsewhere", reject with 401 and a specific error code the frontend uses to show *"Your account was logged in from another device"* rather than a generic auth error.

### 15.3 Email verification & password reset

Both required in MVP (confirmed). Standard token-in-email-link flow: generate a random token, store it with an expiry (verification: 24h, reset: 1h), email a link via SMTP (credentials from `.env`, see §18.3), the linked page (frontend route) calls a backend endpoint that validates and consumes the token.

### 15.4 Rate limiting & lockout

- `@nestjs/throttler` on `POST /auth/login` and `POST /auth/register`: e.g. 5 attempts / 60s per IP (`TUNABLE`).
- Account lockout: after **5 consecutive failed logins**, lock the account for **15 minutes** (`TUNABLE`) — track via a `failedLoginCount`/`lockedUntil` pair on `User` (add these two columns to §4.1, omitted above for brevity, include them in the actual migration).

### 15.5 Anti item-duplication

Every operation that moves gold or items between two owners (market listing/purchase, mail collect, vendor buy/sell, inventory↔warehouse transfer) **must** run inside a single Postgres transaction with explicit row-level locking (`SELECT ... FOR UPDATE`) on every row being mutated, in a **consistent lock order** (e.g. always lock the lower-UUID row first) to avoid deadlocks. Never trust client-sent quantities/prices without re-validating server-side inside that same transaction. This is a hard requirement, not a nice-to-have — write integration tests specifically trying to double-spend/double-collect (§19.4).

---

## 16. WebSocket Protocol (event catalog)

Namespace: `/game`. Auth via handshake (§15.2). Suggested rooms: `char:<characterId>` (private, joined on connect), `map:<mapId>` (joined on entering a map, for presence), `chat:global`, `chat:town`.

### 16.1 Client → Server events

| Event | Payload | Notes |
|---|---|---|
| `map:enter` | `{ mapId }` | validates level requirement, builds fresh battle queue |
| `map:leave` | `{}` | returns to town, stops the grind loop (queue entries beyond the current one are cancelled) |
| `gambit:setActivePage` | `{ pageId }` | rejected if mid-battle, see §8.1 |
| `chat:send` | `{ channel: 'global', message }` | Socket.IO ack returns the server-persisted Global DTO or `{success:false,error}`; reject non-Global sends and enforce the five-second account rate limit |
| `chat:report` | `{ targetUserId, messageSnapshot }` | |

### 16.2 Server → Client events

| Event | Payload | Notes |
|---|---|---|
| `battle:queueUpdated` | `{ entries: BattleQueueEntry[], stateRevision?, characterAfter?, inventoryAfter? }` | sent on map:enter and whenever the queue is topped up; after battle resolution, carries the same authoritative Character + Inventory snapshot as `battle:resolved` |
| `battle:resolved` | `{ entryId, outcome, xpGain, goldGain, drops, stateRevision, characterAfter: CharacterDto, inventoryAfter: InventoryItem[] }` | authoritative Character + Inventory snapshot after each battle resolves server-side; `stateRevision` is the Character VersionColumn value |
| `character:died` | `{ deathLog }` | triggers town routing + "last death" affordance client-side |
| `character:leveledUp` | `{ newLevel, unspentAttributePoints }` | |
| `chat:message` | `{ channel, username, message, sentAt }` | fanned out to the relevant room |
| `map:presence` | `{ mapId, playersOnMap }` | absolute realtime population snapshot; emitted when gameplay map membership/count changes; Socket.IO disconnect does not remove a grinding character from gameplay presence |
| `mail:newItem` | `{ unreadCount }` | badge update |
| `market:orderFilled` | `{ orderId }` | so the Market UI can refresh without polling |

### Map population authority

`playersOnMap` is gameplay map presence, not online/socket presence. A character counts while its authoritative Character state has a `currentMapId` and `pendingMapTransition = null`; settled Town residents therefore count on `map_town`, while encounter-search population remains restricted to characters actually grinding on a grindable map. This remains true after Socket.IO disconnect because gameplay map membership is authoritative in persisted Character state.

Map membership changes are the normal realtime trigger: after an authoritative map-state transition is persisted, the shared MapPresenceService synchronizes the previous/new map and emits the absolute `map:presence` snapshot for each affected map. This applies to map entry, future map-to-map movement, Town return, death, food-exhaustion routing, and the deferred Town request that makes the character temporarily ineligible for map presence. Battle start/end alone is not a map-presence trigger.

Redis `map:players:{mapId}` is a timestamped self-healing runtime cache, not gameplay authority. Periodic reconciliation repairs missed writes, process restarts and disconnected grinders; it is a safety net rather than the normal realtime mechanism. The online/socket presence used by a future heartbeat/friends list is intentionally separate from gameplay map presence.

Equipment changes, food consumption, attribute point allocation, inventory/warehouse moves, and market/mail actions are plain **REST** endpoints (they are not latency-sensitive and benefit from standard HTTP semantics — status codes, idempotency, easier testing) — only genuinely realtime, push-driven data goes over the socket. Document each REST endpoint with a standard NestJS Swagger decorator; a full OpenAPI listing is intentionally not enumerated line-by-line in this document — the controllers should be organized 1:1 with the modules in §2.1, using conventional REST verbs/paths (`POST /character/attributes/allocate`, `PATCH /equipment/:slot`, `POST /inventory/move`, `POST /market/orders`, `DELETE /market/orders/:id`, `POST /mail/:id/collect`, etc).

---

## 17. Frontend Spec (Angular + RxJS + Signals)

### 17.1 Stack decisions

- **Angular 18+**, standalone components throughout, no NgModules.
- **State:** Signals for local/component state; small injectable Signal-based stores in
  `core/state/` (`CharacterStore`, `InventoryStore`, `BattleStore`, `ChatStore`,
  `MarketStore`). RxJS is reserved for Socket.IO event streams and genuinely stream-like
  sources. No NgRx.
- **Styling:** Tailwind CSS + Angular CDK (`DragDropModule` for drag/drop,
  `OverlayModule` for tooltips/modals).
- **i18n:** `@angular/localize`, pt-BR default + en scaffolded.
- **Responsive:** every view works at >=360px. `/play` and Character/Gambit screens get
  the highest responsive attention.
- **Icons/assets:** dependency-free SVG assets and/or a small local `IconComponent`.
  Angular Material is not required solely for icons.

### 17.2 Visual direction

NanoMMO is a **fantasy MMORPG game client**, not a SaaS dashboard.

Visual language:
- dark brown/black panel surfaces;
- bronze/gold frames and highlights;
- cream text;
- red HP and blue SP;
- compact numeric/data typography;
- dense but readable hierarchy;
- large framed game navigation tabs;
- map-first visual center;
- subtle inner highlights/noise and restrained shadows.

Avoid white cards, glassmorphism, giant rounded SaaS cards, screenshot-as-background
implementations, and unnecessary animation.

The implementation-level visual contract is `PLAY_WINDOW_SPEC.md`.
Concept references:
- `assets/concepts/play-window-concept.png`
- `assets/concepts/character-window-concept.png`

### 17.3 Routes

```text
/login, /register, /verify-email, /reset-password
/error                         -> recoverable error page for failed character loads/other routed errors
/play                          -> shell; redirects to town or grind by Character.status
/play/town                     -> vendor, warehouse, market, mail
/play/grind                    -> map selection + battle bar + inventory + event feed
/play/character                -> Character / Gambits / Mastery internal tabs
/play/gambits                  -> deep-link to /play/character with Gambits selected
/play/character?tab=mastery     -> weapon mastery/workbench view
```

There is one Gambit editor implementation. `/play/gambits` is a route-level entry point,
not a second editor.

Character-loading guards must distinguish a successfully completed `/characters` request that returns no Character from a failed/interrupted request. Only the former may route an account to `/create-character`. A load error routes to `/error?reason=character-load&returnUrl=...`, where the page explains the possible temporary server/communication failure, apologizes, and allows retrying the original app-local route. The retry destination must reject protocol-relative/external URLs. The error route itself must not be guarded by Character loading.

### 17.4 Global layout

At desktop widths, the shell uses:
- persistent top bar with the `assets/lords.png` logo instead of the `NANOMMO online` wordmark;
- left character summary;
- center context;
- right single Info Panel;
- collapsible chat drawer.

The compact XP bar in the top bar shows the active Gambit page title immediately above it.

The `/play/grind` center is:
- `Currently in: {mapName}`;
- one illustrated fantasy map with the selectable grind tiles;
- battle progress/status;
- the 50-slot inventory directly below the map.

There is **no duplicate map selector/list below the map**. Map tiles are represented only in the central map; removing the redundant lower map strip is intentional.

The 50 inventory cells must fit without vertical scrolling at the intended desktop layout. Use compact square slots sized only slightly larger than the item icon (roughly half the previous slot footprint, subject to responsive constraints), while preserving readable stack counts and hover/focus states.

The left panel answers who the character is, what is equipped, HP/SP, active statuses,
and derived combat stats.

The right panel is a single large **Info Panel**. In Town it shows information about the currently selected object/item/map/character context. During Grind it shows the current grind state, monster information, consumable availability, XP progress and battle timing. Mastery is not a separate Town panel.

Exact component composition, dimensions, responsive behavior, visual tokens and states
are defined in `PLAY_WINDOW_SPEC.md`.

### 17.5 Character screen

`/play/character` is the extended character-management screen.

Internal tabs:
1. **Character** — only `Attributes` and `Stats`. Do not render Paper Doll, Build Summary, Equipment, or Inventory in this tab.

The Attributes window's (C) six Attributes show the base value plus any authoritative non-base contribution in green `(+N)`. Hovering an Attribute explains which Stats it feeds. The authoritative Character DTO exposes `attributeBonuses` and all Stats, including Magic ATK.

The Stats section includes HP, SP, Attack, Magic ATK, Defense, Attack Speed, Cast Time Reduction, Evasion, Accuracy, HP Regen, SP Regen and Critical.
2. **Gambits** — the full three-page Gambit editor.
3. **Mastery** — the left side shows the selected category's icon-only skill tree (64×64 skill icons, prerequisite connector lines, hover/focus detail tooltips, staged allocation, Apply and Reset); the right side lists all eight categories (Sword, Greatsword, Dagger, Bow, Staff, Rod, Shield, Rune), each with its level and selection state. The selected category's XP, level, XP-to-next-level and available points update after each authoritative battle resolution. Do not show the old Equipment or Inventory panels on this tab.

Attribute allocation:
- shows all six attributes;
- shows unspent points;
- +/- controls;
- pending preview;
- Reset Allocation;
- Apply Changes;
- remains visible but disabled at 0 points;
- server rejection restores authoritative state and shows a specific error.

Equipment remains visible and interactive in the persistent left Character panel of the main play shell; it is not duplicated into the Character sub-tab.

Equipment item icons in Character UI must render white/light rather than black, preserving their silhouette against the dark fantasy panels.

### 17.6 Gambit editor UX

- Reorderable list using Angular CDK `cdkDropList`/`cdkDrag`, up to 20 rows per page.
- Each row is a compact two-level composition: **conditions on top, action below**, matching the visual structure in `project/image.png`. Condition labels/controls align consistently with one another; action controls align on the same grid below.
- Each node exposes its catalog-defined params inline, so a line reads visually like `[Self HP is...] [< 30%] [Use item...] [Small Potion]` rather than hiding params in a secondary editor.
- Numeric/value controls use the same compact input styling as the other Gambit controls; no raw browser-default number-input appearance.
- The enabled control is a minimal switch/toggle, not a full text button.
- Condition/action params remain editable without expanding a secondary panel.
- Condition/action selects come from `gambit_catalog.json`.
- Unavailable actions remain visible but greyed out with an explanatory tooltip.
- Disabled-by-player and unavailable-by-state are visually distinct.
- Three pages, one active page, optional title.
- Track unsaved changes independently per page by comparing the current title/lines with the last successfully saved snapshot. The Save Page button starts disabled, becomes prominently yellow with a strong glow when the current page is dirty, and disables again only after a successful save. Failed saves retain edits and the dirty state; switching editor tabs preserves each page's pending edits and marks dirty tabs.
- Switching active page is blocked while a battle is in flight.
- Server field-level validation highlights the exact failing control.
- No dry-run/simulation UI in MVP.

### 17.7 Feedback & feel

- Toasts for drops and level-ups.
- Live event feed during grind.
- Short, muteable SFX for hit, crit, level-up and death.
- Last Death modal renders `Character.lastDeathLog`.
- Battle progress is calculated only from server `startAt`/`endAt` timestamps.
- Reduced-motion mode disables nonessential movement/scroll animations.

### 17.8 Asset and Angular implementation policy

- Navbar branding uses `assets/lords.png` in place of the old `NANOMMO online` text.
- Equipment icons in Character panels use the existing item/equipment icon assets with a white/light presentation.

Use semantic DOM and CSS grid/flex. Do not recreate the reference screenshot through
absolute pixel positioning.

Preferred icons:
- SVG assets in `assets/ui/`;
- local `IconComponent` for dynamic state/color;
- CSS/Tailwind for panel surfaces, borders, bars and state styling.

Use Angular CDK for drag/drop and overlay behavior. Do not add another UI framework merely
to obtain icons.

### 17.9 Detailed screen specification

### 17.10 Grind monster artwork

The active Grind panel centers the foe name/level, current battle/tick line, and the monster's animated 3D model vertically in that order. Monsters are 3D only: the space (167×199 px) stays empty until the model is ready, never a 2D stand-in. The shared battle's small enemy portraits are pictures of the same 3D models. This is presentation only and must not alter battle state, sizing of the HP/SP bars, or encounter selection.

### 17.11 Town NPC portraits and selection reset

In the Town context of the Grind Info panel, each selected NPC is shown as its animated 3D figure in a 167×199 px portrait (no 2D image; empty until it is ready). Portraits appear centered above the NPC name/capability header and only while that NPC is selected. The NPC selector's initial option is `Choose NPC to interact`; an empty selection is valid and must not be replaced automatically by William or the first entry. Whenever the physical Town map changes (including Town→Town transitions), reset selected NPC ID, dialogue, Vendor stock, Warehouse view, modal, and error state to the default and reload that Town’s NPC catalogue. Responses from requests started on a previous Town must not overwrite the destination Town’s NPC list. Returning from Grind also starts with the default selection. Async stock/dialogue/warehouse responses must be ignored if they belong to an NPC that is no longer selected.

See `FRONTEND_SPEC.md` and `PLAY_WINDOW_SPEC.md` for the route-by-route implementation
contract, states, component boundaries and responsive behavior.

---

## 18. Infra, Docker, Redis, Caddy, CI/CD

### 18.1 `docker-compose.yml` (base) + `docker-compose.prod.yml` (overrides)

Services: `db` (Postgres 16), `redis` (Redis 7), `backend` (the NestJS app, builds from `apps/api`), `caddy` (reverse proxy + automatic HTTPS via a `Caddyfile`). The frontend is **not** in Docker — it's deployed on Vercel (confirmed) and simply points its API base URL at the backend's public domain.

```yaml
# docker-compose.yml
services:
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: ${DB_NAME}
    volumes:
      - db_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER}"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    volumes:
      - redis_data:/data

  backend:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    restart: unless-stopped
    env_file: .env
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_started
    expose:
      - "3000"

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - backend

volumes:
  db_data:
  redis_data:
  caddy_data:
  caddy_config:
```

```yaml
# docker-compose.prod.yml (overrides — e.g. no exposed db/redis ports to the host, build args, etc.)
services:
  backend:
    build:
      args:
        NODE_ENV: production
```

```
# Caddyfile
api.yourdomain.com {
  reverse_proxy backend:3000
}
```

### 18.2 `.env` (backend) — required keys

```
DB_USER=
DB_PASSWORD=
DB_NAME=
DATABASE_URL=postgres://${DB_USER}:${DB_PASSWORD}@db:5432/${DB_NAME}
REDIS_URL=redis://redis:6379
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
CPF_HASH_PEPPER=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=
FRONTEND_URL=            # used to build email verification/reset links
PORT=3000

# Deterministic combat clock and bounded Bull handler concurrency
BATTLE_TICK_DURATION_MS=500
BATTLE_RESOLVE_CONCURRENCY=4
BATTLE_QUEUE_CONCURRENCY=2
WORLD_ACTIVITY_CONCURRENCY=1
# Production deploy workflow requires true only after the guarded alpha cutover.
BATTLE_TICKRATE_500MS_CUTOVER_COMPLETE=true
```

The Compose backend `env_file: .env` forwards all of these values without additional Docker wiring. `BATTLE_TICK_DURATION_MS` is fixed at 500; the three Bull concurrency settings accept integers from 1 to 8. The production deploy workflow also requires `BATTLE_TICKRATE_500MS_CUTOVER_COMPLETE=true` after the guarded maintenance cutover. See `docs/deployment/battle-tickrate-500ms-cutover.md`.

Loaded in Nest via `@nestjs/config` (`ConfigModule.forRoot({ isGlobal: true })`) at boot; validate required keys with a Joi/zod schema on startup and **fail fast** (crash immediately with a clear message) if any are missing, rather than limping along with `undefined` secrets.

### 18.3 CI/CD

Two workflows:
- `ci.yml` (on every PR / push to any branch): install deps (pnpm), lint, run unit + e2e tests for `apps/api` and unit tests for `apps/web`, build both apps — fail the workflow on any failure.
- `deploy-backend.yml` (on push to `main` only): mirrors the pattern already in use — SSH into the private VPS via `appleboy/ssh-action`, `git fetch && git reset --hard origin/main && git clean -fd`, then `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build db backend caddy redis`. Adapt exactly as follows for this repo:

```yaml
name: Deploy Backend

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Deploy to production server via SSH
        uses: appleboy/ssh-action@v1.0.3
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          key: ${{ secrets.SSH_PRIVATE_KEY }}
          script: |
            set -e
            cd ~/nanommo
            git fetch origin main
            git reset --hard origin/main
            git clean -fd
            docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build db redis backend caddy
```

The frontend has **no deploy workflow** in this repo — Vercel's own GitHub integration handles it automatically on push (confirmed), just make sure `apps/web` is set as Vercel's project root with the correct build command (`ng build`) and output directory.

---

## 19. Testing Strategy

### 19.1 Battle engine — snapshot tests (highest priority, given determinism is the core promise)

For a fixed matrix of `(characterSnapshot, monsterId, seed)` inputs covering: each of the 15 monsters, at least 2 representative gambit pages (the catalog's `exampleGambitPage` and a minimal "just attack" page), and a few character stat presets per archetype (§9.2) — run `simulateBattle(...)` and snapshot the full `BattleResult` (Jest `toMatchSnapshot()`). Any unintentional formula change will fail these loudly; intentional balance changes require reviewing and committing new snapshots, which is the point.

### 19.2 Unit tests

- Stat formulas (§5.2): pure input→output tests for `maxHp`, `atk`, the hybrid `def` mitigation curve (flat plus relative components and the 1% floor), and hit chance clamping at its 5%/95% bounds.
- PRNG (§11.2): same `(seed, index)` always yields the same value; distribution sanity check (chi-square-ish spot check, not required to be rigorous) over a large sample.
- Gambit evaluation (§7.3/§8): a line that's condition-true-but-illegal is correctly skipped in favor of the next; a line with two conditions needs both; disabled lines are skipped.
- XP curve tables (§6): loaded table values match the documented formula for a sample of levels (guards against the JSON and the formula silently drifting apart after a manual edit).

### 19.3 Balance/simulation tests

A standalone script (not part of CI, run manually during tuning) that runs thousands of simulated battles for each monster against each of the 4 archetype presets (§9.2) at several character levels, reporting win rate and average battle duration. Use this to validate the §7.8 claim (a level-3 character with a good gambit should be able to farm level 5–6 monsters) and to catch any monster that's either trivial or unwinnable at its map's intended level band.

### 19.4 Integration / e2e tests (backend)

- Auth flow: register → verify email → login → single-session enforcement (second login invalidates the first token).
- Full grind loop: enter map → queue of 5 battles created → simulate time passing (mock the scheduler or fast-forward a test clock) → battles resolve → XP/gold/drops applied → death routes to town + death log recorded.
- Market: create a sell listing → purchase some/all units → one MarketDeal and two Auction House mails (buyer item, seller gold); verify no direct seller-wallet credit, fee is charged once, own-listing purchase is rejected, and concurrent buyers cannot acquire the same final units. Also race cancel/expiry against purchase and verify legacy buy-order escrow reconciliation is idempotent.
- Mail: expiry sweep deletes uncollected items past 30 days; collect fails cleanly when inventory is full.
- Crash recovery (§7.5): manually insert `BattleQueueEntry` rows with `endAt` in the past, restart the resolving service (or call its boot-time recovery function directly in the test), assert they resolve synchronously and in order before new connections are served.

### 19.5 Frontend tests

Component tests for the gambit editor (line add/remove/reorder, greyed-out rendering logic given mock catalog + mock character state) and the battle bar (renders correct progress purely from injected `startAt`/`endAt` + a mocked clock, including the "resume correctly after simulated page reload" case).

---

## 20. Build Plan — Ordered AI Prompts

Use these as literal, sequential prompts to your IDE's AI assistant, one at a time, each in its own session/context with this full `SPEC.md` available. Do not skip ahead — each phase assumes the previous one's code exists and compiles.

1. **Scaffold the monorepo.** Create the pnpm workspace layout from §2.1 (empty NestJS app in `apps/api`, empty Angular app in `apps/web`, empty `packages/shared` with a `tsconfig` path alias `@nanommo/shared`). Wire up root scripts (`dev`, `build`, `test`) that run both apps. Add the `docker-compose.yml`, `.env.example`, and `Caddyfile` from §18.
2. **`packages/shared`: enums, DTOs, types.** Implement every enum/type mentioned across §4–§11 (Attribute, Slot, WeaponType, DamageType, GambitConditionId/ActionId, BattleResult, GambitLine, etc.) as plain TypeScript, zero runtime deps.
3. **`packages/shared/battle-engine`.** Implement `mulberry32` PRNG (§11.2), the stat formulas (§5.2), and `simulateBattle()` (§7.1–§7.3) as pure functions. Write the §19.1 snapshot tests alongside — this package should be fully correct and tested **before** touching NestJS.
4. **Backend: data loading.** Copy the 7 JSON files (§21) into `apps/api/src/data/`, write a boot-time loader that schema-validates them (zod) and exposes them via an injectable `GameDataService`. Also port the two curve-generator scripts (xp_curve.py / weapon_xp_curve.py logic, §6) into TypeScript as `scripts/generate-xp-curves.ts` for future rebalancing, but ship the already-generated JSON tables as the runtime source of truth.
5. **Backend: entities & migrations.** Implement every entity from §4 with TypeORM decorators, generate the initial migration, verify it runs cleanly against the dockerized Postgres.
6. **Backend: auth module.** Registration (incl. CPF validation/hashing), email verification, login (incl. single-session + lockout), refresh, password reset — per §15.
7. **Backend: character module.** Character creation on first login, attribute allocation endpoint, equipment endpoints (with slot-combination validation from §5.3), eight-category Mastery tracking and skill-point allocation.
8. **Backend: gambit module.** CRUD for the 3–25 account-unlocked pages, full server-side validation (§8.4), active-page switching with the mid-battle guard (§8.1).
9. **Backend: battle module + gateway.** Wire the shared battle engine into the real flow: map:enter → build 5-deep queue → BullMQ scheduled resolution → crash recovery on boot (§7.4–§7.6). This is the most complex phase — budget real time for it, and lean on the §19.1 snapshot tests plus the new §19.4 integration tests to verify correctness.
10. **Backend: inventory, equipment drops, market, mail, warehouse, vendor.** §10, §12–§14. Pay special attention to the transactional locking rules in §15.5.
11. **Backend: chat + presence.** Redis-backed rooms, rate limiting, mute/report flow (§12.3).
12. **Frontend: shell + auth.** Routes, game-client visual shell, login/register/verify/reset screens, socket connection service, and shared SVG icon/panel primitives.
13. **Frontend: character sheet + equipment paper-doll + Gambit sub-tab/editor.** Implement `/play/character` with Character/Gambits/Equipment tabs and `/play/gambits` as a deep-link to the same Gambit implementation.
14. **Frontend: grind view + battle bar + 50-slot inventory + map tile selection + event feed + town hub + chat drawer.** Follow `FRONTEND_SPEC.md` and `PLAY_WINDOW_SPEC.md` without changing backend contracts.
15. **Polish pass.** Sound effects, toasts, i18n extraction (pt-BR/en), reduced-motion, accessibility, responsive pass, and visual consistency against the concept references.
16. **Balance pass.** Run the §19.3 simulation script, adjust `TUNABLE` constants as needed, regenerate the two XP curve JSONs if `C1`/exponents change.

---

## 21. Appendix — JSON Data Files Reference

These 7 files are the complete static game data and ship in `apps/api/src/data/`. Each is provided as a separate deliverable alongside this document:

| File | Contents |
|---|---|
| `monsters.json` | 3 maps' metadata + all 15 monster definitions (stats, archetype matchups, drops, gambits) |
| `items.json` | 30 monster parts, 15 consumables, 51 equipment pieces |
| `npc_vendor.json` | The town vendor's fixed sell stock + buy-rate config |
| `gambit_catalog.json` | The full curated condition/action catalog, page/line limits, HP/SP band thresholds, an example page |
| `skill_trees.json` | 16 current player Mastery skills (8 categories × 2 nodes) + monster-only skills and legacy attack timing metadata |
| `char_xp_curve.json` | Precomputed character level 1–98 XP table (§6.2) |
| `weapon_xp_curve.json` | Legacy proficiency table retained for migration/reference only; not the Mastery threshold source |

Load all seven at boot, validate their shape, and fail fast on mismatch (§18.2 philosophy applies here too — a malformed data file should crash the boot, not silently degrade).

### Grind synchronization follow-up
- Any request to move to a different map while a started battle remains unresolved is deferred in `Character.pendingMapTransition = { destinationMapId, reason, requestedAt }`; `reason` is `town_request` for Town and `map_request` for Grind. `currentMapId` and Grind status stay at the origin until that battle's authoritative resolution transaction commits. Detection uses unresolved rows with `startAt <= now`, even when `endAt` has passed but the resolver has not committed. Clicking another map replaces the pending destination; an older delayed request may not overwrite a newer `requestedAt`. All future precomputed encounters for the origin are deleted in the same database transaction as the pending intent. The resolver commits the latest destination before building any replacement queue; food exhaustion/death retain their existing Town fallback. Map presence is removed from the origin when the request is accepted and resynchronized at commit.
- Ordinary travel out of a Grind map keeps that map's kill-counter `epoch` and counts, so a character that comes back finds the fights left there. §11.2 lists the only cases that roll the epoch. `map_kill_counters(characterId, mapId)` creation is idempotent under concurrent access (`INSERT ... ON CONFLICT DO NOTHING` followed by re-read). Queue generation, battle resolution's authoritative transaction and map-transition intent use a shared Redis per-character encounter-chain lock, so concurrent writers cannot precompute/commit overlapping encounter sequences.
- The frontend displays `waiting for battle to end to move...` while the server-confirmed transition is pending. After a successful map request it overlays `/project/destination_pinpoint.png` on the selected destination and renders an animated dashed shortest route across cardinally adjacent canonical map nodes from the current location to that destination. The destination pin and route are cleared as soon as the authoritative Character state shows `currentMapId` equals the requested destination, regardless of ongoing combat or stale pending-transition metadata; a fallback to Town also clears the preview. A later Character snapshot must not recreate that cleared preview from the same stale legacy `pendingMapTransition`: reconcile `currentMapId` against both the locally requested destination and the server-pending destination, and suppress the settled stale intent by destination plus request timestamp until a newer successful map intent is accepted. This stale-preview suppression MUST NOT override an active server `travelIntent`; while that intent remains active and its destination has not been reached, the destination pin and remaining route are reconstructed from the authoritative `destinationMapId`, `routeMapIds`, and `segmentIndex` even if local preview state was cleared during battle-resolution updates. When a map-intent HTTP response arrives after a newer realtime location/pending intent, it must not patch the Character back to the old origin; reconcile against the freshest known Character state before applying any response patch. Arrival is always determined by `currentMapId`, not `status` or map `type`, and this preview contract applies to every supported map type. This is a visual preview only; server map transition behavior remains immediate when no started unresolved battle exists.
- Each Character may persist one explicitly saved Town waypoint in nullable `savedTownMapId`. The `Save here` action is available only while settled in a canonical Town (`status = town`, Town map type, no pending transition); it stores the current Town. The UI then shows non-clickable `Saved ✔` and the saved Town tile displays `/project/T_waypoint.png`, centered within the tile. Every character defaults to Sierra Village (`map_town`) as the saved Town, including existing characters backfilled by migration and newly created characters. The current map click behavior remains unchanged for now; the marker prepares the future saved-Town-only teleport contract.
- Frontend Character, Inventory, and Battle state loads must not allow an older HTTP response to overwrite newer authoritative state received through the realtime game channel.
- Persisted Character HP/SP and Inventory quantities remain authoritative outside an active battle. During an ACTIVE battle, the Character Summary may use a read-only display projection from the immutable queued battle log plus `startAt`/`endAt`; this projection never writes to CharacterStore, InventoryStore, or the server and is abandoned immediately when the battle is no longer ACTIVE.
- `battle:resolved` and the immediately following post-resolution `battle:queueUpdated` carry Character and complete Inventory from the same server state revision. This closes ordering races between their independent Redis pub/sub channels. Realtime snapshots with an older or equal revision are ignored, and HTTP responses that were in flight across a newer realtime update are discarded.
- `GET /inventory` returns `{ items, stateVersion }`, allowing the frontend InventoryStore to reject an older HTTP snapshot relative to the accepted realtime Character revision.


## Future combat roadmap: PvE/PvP up to 5v5

The current solo battle is one character versus one monster, or two in a raid (§11.4.1). Party formation, allied targeting, target switching, group PvP, multi-target AoE and lane-to-lane movement are not implemented by the current duel contract. Future PvE and PvP modes are planned to support up to five combatants versus five combatants. Position, movement, target-selection and multi-target rules must be specified in their own approved OpenSpec changes before implementation; this roadmap does not silently extend current one-on-one semantics.


## Battle distance and movement — implementation contract

The current simulator remains one character versus one monster, but each battle uses an eight-space lane indexed 0–7. Distance is the number of empty spaces between units: `max(0, abs(positionA - positionB) - 1)`, so adjacent means distance 0 and the endpoints mean distance 6. Melee-vs-melee starts at positions 3/4; if either unit is RANGED, they start at 0/7. Positions are local to the immutable precomputed battle and do not represent map movement or frontend-authoritative state.

**Where a fight starts from (2026-12-30).** The first legal line of the Gambit page, by priority, that is aimed at a foe decides: a basic Attack without a bow, or a charge, starts beside the front line; a ranged skill, a thrown item or a bow starts at the back. Lines below it, and lines for oneself or an ally, say nothing.

**Barriers (2026-12-30).** What keeps a combatant off a cell comes in two kinds.

- **Half barrier: a body.** Whoever falls, player or monster, keeps the cell, because they may be brought back. Walkers go around, and pushes and charges stop there. Only when no way around is left does a walker cross: in one go, over every body in the row, to the free cell behind them. Each cell costs a step, so the next step takes longer to come. Nobody ever stands on a body. When there is no free cell to fight from (a target in a corner sealed by three bodies), the walker trades places with the body in front of it. A servant that falls and a monster that got away leave nothing.
- **Full barrier: a foe's wall** (`ground_wall`; today, Fire Wall). Its foes do not get past it on foot, thrown or pulled: they stop against it. Fire Wall is walked into, burns and throws back the way they came. A wall with neither damage nor push in its data (a future Magic Wall) is solid: foes walk around it, or wait when there is no way. Its own side passes. Blink and Blink Strike are teleports and cross nothing, so a wall does not stop them.

Battles stored before this rule (`movementRulesVersion` below 3) replay with the old one.

Monsters explicitly declare `combatStyle`, `basicAttackDamageType`, `basicAttackRange`, and level-1 `moveSpeedBase` in both monster catalog copies. Character base world Move Speed is 50 + level; Character → Stats displays the server-derived effective world speed after equipment, active movement buffs and persistent status penalties. Monster effective speed is catalog base + monster level - 1. Monster Evasion has been reduced by 10% from the previously calibrated values, rounded to the nearest integer. The movement gauge starts at 0 at T0 and accrues effective Move Speed every 500 ms tick regardless of approach intent. It is not itself a movement command: each 200 banked points enables at most one adjacent space per tick only while a legal selected out-of-range action requires approach. Exactly 200 points are consumed per successful movement opportunity and all excess remains banked for later ticks; even a gauge containing several 200-point units never causes ordinary movement to skip a lane slot or move more than one space in a single tick. With Move Speed 98, the gauge is 98 at T1, 196 at T2 and crosses 200 at T3; with Move Speed 100 it crosses at T2; with >=200 and valid approach intent, movement can occur at T1 and then at most once on each subsequent tick while the intent remains valid. Explicit skill/effect movement such as Blinkstrike and Violent Shot push is separate and may move multiple spaces in its own resolution. A successful Violent Shot push also applies the monster-only `violent_shot_slow` status to the monster for 12 ticks: effective lane Move Speed is multiplied by 0.2 (80% reduction) for six seconds, with refresh-on-reapplication. It affects the target monster only. Movement resolves after actions, so current-tick range checks use positions from tick start. An out-of-range action sets movement intent but does not emit a `range_blocked` log event and does not spend SP/items or start cooldowns; it also blocks lower-priority fallback on that gauge fire. Combat-lane movement uses this same effective Move Speed; battle-local status penalties are applied separately by the battle engine.

Slow remains a reusable canonical status effect: -50 Move Speed for 20 seconds; reapplication refreshes that one status. Ice Bolt is distinct: Wailing Wraith has a melee basic attack usable only at distance 0, but stays stationary while its ranged magical Ice Bolt is legal. Ice Bolt costs 10 SP, has `baseCastTicks: 2`, `cooldownTicks: 1`, and `maxRange: 7` in `skill_trees.json`; that range includes the target's occupied position, so it reaches six empty spaces between positions 0 and 7. The canonical Wraith Gambit preserves `silence → attack` as the conditional first line and Ice Bolt as the otherwise/default monster Cast action. The engine filters each gauge's eligible action type and still validates condition, cooldown, SP and range; do not force Ice Bolt to be the first array entry. The frontend monster catalogue mirrors this Wraith Gambit order without overwriting unrelated catalogue differences. The Wraith cannot make basic attacks while Ice Bolt is legal; if silenced, the fallback approaches only while the player is not adjacent.

Each successful Ice Bolt cast has a seeded 25% chance to apply the `freeze` status to the character (never to Wailing Wraith). Ice Bolt contains `applyStatus: "freeze"` and `statusChance: 0.25`; duration, stackability, maximum stacks, Move Speed penalty, and Attack Speed penalty are defined by canonical root `status_effects.json` and mirrored at `apps/frontend/public/data/status_effects.json`. Freeze currently has five-second per-stack duration, -25 Move Speed and -25 Attack Speed per stack, and a maximum of three active stacks (-75 Move Speed / -75 Attack Speed total). Attack Speed penalties are fixed rating-point subtractions that affect only basic Attack gauge refill, with the effective rating clamped to 0–800 and Character preparation clamped to 16–0 ticks plus a fixed two-tick resolving lock; skill/action cast timing remains unchanged. Slow is a separate non-stackable, 20-second -50 Move Speed status whose reapplication refreshes its duration. Player-facing Battle History and live Grind feeds omit internal `action_suppressed` events and `range_blocked` lines, and show completed movement with the actor's name and an arrow derived from the lane-position delta (`-->` when `toPosition > fromPosition`; `<--` when `toPosition < fromPosition`), so the direction stays correct even if the character and target swap sides. Freeze application is logged as `CharacterName is freezing (N)`. When a stackable status loses a stack but remains active, the log reports `CharacterName's freeze lessens (N)` with the new count; when any status reaches zero stacks or a non-stackable status expires, it reports `CharacterName's freeze ended` (using the actual status ID). Skill log entries in both the live Grind feed and Battle History include their resolved damage. The character summary and Grind monster STATUS area show real-time icons for Freeze, Bleed, Slow, Burn, Stun, Disarm, War Cry and Magic Barrier, with stack counts and catalog-sourced hover/focus details. Freeze keeps its existing asset and frame, but replaces the “Fre” text with a centered snowflake without changing badge size, placement or live behavior. The lane has no UI visualization; group combat, multi-target AoE, cross-lane movement and PvP/5x5 execution remain future work.

## Hand equipment, Mastery, and learned skills

The semantic equipment slots are `mainHand` (primary) and `offHand` (secondary), regardless of the character's persisted `dominantHand` (`right` or `left`). The client mirrors the visual slots for left-handed characters; combat and API slot names do not change. Primary one-handed weapons are Sword, Dagger, and Rod. Greatsword, Bow, and Staff occupy both hands. Dagger is the only secondary weapon; Shield and Rune are secondary equipment. A secondary item no longer requires a primary: the primary hand may be empty while the secondary is occupied, and removing the primary keeps the secondary equipped. Double-clicking a Dagger fills an empty primary first, then an empty secondary beside a compatible one-handed primary. Sword + Sword is forbidden; two Daggers are allowed. Catalogue slot and `twoHanded` metadata are authoritative. A two-handed equip returns a conflicting off-hand item to inventory. Secondary weapon ATK contributes at half value; its other attributes and effects remain full strength.

Mastery has eight fully independent categories: Sword, Greatsword, Dagger, Bow, Staff, Rod, Shield, and Rune. Each category separately owns its Mastery XP, derived level, available skill points, spent points, and learned ranks. XP/actions earned with Bow do not increase Rod Mastery; only eligible actions/defensive rewards for the corresponding equipped category increase that category. New and migrated categories begin at level 0 and 0 XP with no allocated skill ranks. Each category caps at level 20 and earned progression survives death; the thresholds are in §6.5. `weapon_xp_curve.json` is legacy/reference data, not the Mastery threshold source. The Character UI shows level-relative progress (`total XP - current level threshold` over the next threshold gap), cumulative XP in accessible detail, and available points as `max(0, level - spentSkillPoints)`. At 3,957 Greatsword XP the display is Level 7, 120 / 1,200 XP, and one point if six are spent. Each level gained in that category grants one skill point for that category only. Trees may branch, and each skill opens at the rank its prerequisite asks for (§9.0). The system supports per-skill maximum ranks from one through ten. Mastery rewards are calculated from executed actions and landed defensive actions recorded in the immutable battle snapshot, then applied once in the BattleService battle-resolution transaction. Defaults are 2 XP per two-handed offensive action, 1 XP per occupied one-handed hand per offensive action, and 1 XP for an equipped Shield or Rune per landed incoming action. A basic-attack miss earns no offensive XP.

Current solo combat is a single character versus one monster, or two in a raid (§11.4.1). Positional Mastery abilities use the shared eight-position battle lane and its canonical distance and movement APIs. The battle engine must not introduce a second range or movement model. Current single-target effects remain single-target; party support, AoE, and executable group combat require a separate approved change. Future PvE and PvP may support up to five combatants versus five combatants, with lane, targeting, movement, and area rules specified separately.

The reserved future City respec price ladder is 100k, 200k, 300k, 400k, 500k, 1kk, 2kk, 3kk, 4kk, 5kk, 10kk, 20kk, 30kk, 40kk, and 50kk; later respecs remain capped at 50kk. No Town respec interface is part of this contract.

Precision and Evasion use `79 + floor(total DEX / 3) + modifiers` and `99 + floor(total AGI / 3) + modifiers`. Equipping any Bow multiplies the resulting Precision by 0.5 (rounded down); this is not a tier-specific flat subtraction. Fearless Focus applies to each Bow basic attack: it grants `5 × rank + 5 × empty-space distance` to both Precision and ATK, using the distance at the start of the attack. Hit chance is `clamp(100 + Precision - Evasion, 5, 95)`. The Bow penalty applies to derived Precision after attribute/equipment contributions, before Fearless Focus's per-attack bonus.

## Refining hand equipment and Mastery skills — 2026-10-13

This section records the current implementation state of `refining-hand-equipment-mastery-skills`; it does not imply the whole OpenSpec change is complete.

- The Character Mastery UI now stages category-specific target ranks locally, has Reset/Apply controls, hides deprecated skills, and submits one absolute-target-rank request to `POST /characters/mastery/apply`. The API validates the full requested rank map under a locked proficiency row and commits it through `BattleService.runFutureCombatMutation()` once. A failed request leaves the draft available for correction. Visual tree nodes are icon-first with rank/prerequisite labels, but bespoke per-skill PNG art, complete detailed rank-aware tooltips, status lifecycle UI, and realtime mastery refresh after every `battle:resolved` remain incomplete.
- Added migration `1796000000000-ResetExistingMasterySkillRanks`: it clears `skillRanks` and `spentSkillPoints` for existing proficiency rows while preserving each row's identity, `level`, and `xp`. The migration is one-time through TypeORM migration tracking and intentionally irreversible. The targeted cheat is available at `POST /reset-skilltree/:characterName`; it requires JWT authentication, is blocked in production unless the JWT user carries `role=admin`, resets all category allocations transactionally, and preserves XP/levels. Verify deployment auth claims before relying on production admin access.
- Canonical and frontend skill-tree JSON now rename the displayed `wisp_flow` skill to Light Wisp while preserving its stable ID, set War Cry to +10 DEF per rank for 30 ticks, hide/deprecate Stored Essence, introduce Arcane Dynamo as Rune node 1, and add the approved monster skill costs. The shared engine samples SP before Light Wisp's cost for its rank-scaled raw damage formula, records pure Bleed DoT, applies the player-only Disarm attack legality rule, banks movement gauge independently of movement intent, and records both combatants' SP. Monster snapshots now initialize from catalogued max SP (60 baseline; 80 for Venom Viper/Wailing Wraith) and 2 SP/20 ticks (10 seconds) regeneration; resolved monster skills pay catalogued costs. Sequential cooldown is implemented by extending the stored lockout one bookkeeping tick so the cooldown tick itself is blocked.
- Verification so far: `pnpm --filter @nanommo/shared build` passed; `pnpm --filter @nanommo/api build` passed; `pnpm --filter @nanommo/frontend build --configuration production` passed after moving new Mastery styling into component-scoped inline styles. Angular still emits existing CSS-budget and CommonJS warnings. `git diff --check` must be rerun after final edits. No database migration was executed, no browser-level desktop/mobile review was performed, and no deployment was performed.
- Remaining OpenSpec work includes unifying the two status timeline projections into one shared reducer, testing status stack durations/early removal and reset/monster-SP integration, exporting high-quality PNG variants from the now-mapped illustrated SVG skill assets, completing rank-aware tooltip/tree polish, and browser-level verification. The target-aware log formatters, battle-resolution Mastery refresh, monster SP HUD and monster skill row are implemented. Do not mark the change complete until the remaining work is tested.

## Follow-up — food snapshots, approach timing and tooltip behavior (2026-10-14)

The simulator's HP/SP regeneration contract remains: add base Character regeneration plus the sum of every food whose own Diet digestion window is still active at that tick. For the catalogued Cheese + three-star Bread case this is +23 HP and +8 SP per ten-tick boundary (8+8+7 HP; 3+1+4 SP), falling to +15 HP/+7 SP after Cheese expires. A battle already precomputed before a manual food consumption is immutable and must not be patched in place. `POST /inventory/use` now crosses `BattleService.runFutureCombatMutation()` so that, with no active battle, stale future entries are invalidated before a fresh queue can be built from the new food state; the active battle/job is preserved if one is actually in progress.

The live Grind and Battle History feeds show resource-specific regeneration amounts. Separate `regen` events for HP and MP/SP at the same tick are not duplicate HP regeneration. Movement intent is recalculated every tick independently from action-gauge fires; it only moves when a legal out-of-range target action requires approach and movement gauge reaches 100, and intent is cleared when no legal target action remains. Mastery and Character status tooltips use the shared floating tooltip directive; it supports pointer hover and keyboard focus and displays Mastery prerequisites by skill name. Illustrated per-skill SVG files are included in Angular's production build output. These corrections were built and locally tested on 2026-10-14, but not deployed or visually checked in a real browser; the deployed production bundle is unchanged until published.


## Live combat log and status-tooltip regressions — 2026-10-14

The live Grind battle feed renders a monster `sp_regen` event as `{monsterName} regenerates {amount} SP.`. This live-feed copy change does not alter the Battle History formatter. Monster status icons remain visible independently of tooltip markup: never put the global `item-tooltip` hiding class on the icon wrapper itself. The icon timeline is derived from the initial monster snapshot plus battle log events targeting `monster`, and icons must appear/stack/refresh/disappear as the current elapsed tick crosses application and expiration events. Character status icons use one shared floating-tooltip owner per icon; the nested `.status-tooltip` markup must not also instantiate `TooltipPositionDirective`, because competing host/child handlers can hide one another's overlay. Tooltips are available on hover and keyboard focus; no client-side status simulation is introduced.


## Status-event ownership and indefinite-effect timeline — 2026-10-14

For any status applied by a monster skill to the character, the event must record `actor: "monster"` and `target: "character"`; the target owns the status while actor/source identifies who applied it. The Grind monster-status timeline starts from the monster snapshot and applies only events targeting `monster`. An event with neither `expiresAtTick` nor positive `durationTicks` represents an effect with no timed expiry, not an effect expiring on its application tick. Such a status remains visible (with its stack count and an “until removed” tooltip) until an explicit end/stack-removal event or battle end. The Character and Grind status UI must not invent an expiry for a status catalogued with `statusDurationTicks: 0`.

Character and Grind status tooltips must not carry the global `.item-tooltip` class, because that class is hidden with `display:none!important`. Both STATUS rows use the floating overlay, owned only by the icon wrapper and never by nested `.status-tooltip` content. This keeps the tooltip viewport-aware and out of scroll-container clipping while avoiding competing show/hide handlers.


## Stable identity for live status tooltips — 2026-10-14

The Character summary and Grind monster-status lists are recomputed from a display clock every 250 ms, producing fresh result objects. Both `*ngFor` loops must use `trackBy` keyed by the stable canonical status ID (`status.id` for Character, `effect.id` for monster statuses). Without this, Angular destroys and recreates each icon wrapper on every clock update; that tears down `TooltipPositionDirective`, removes its floating overlay, and may leave the pointer hovering over a replacement node that never receives a new `pointerenter`. Keep the wrapper stable while allowing stack counts and tooltip content to refresh. Each icon wrapper remains the sole tooltip lifecycle owner; the nested `.status-tooltip` is content only, and the viewport-aware shared overlay remains the only visible tooltip.


## Heavy Swing, Disarm, and cast-action priority — 2026-10-14

- **Brutality** is a passive that grants only +6 STR per learned rank. It has no Disarm chance or other status proc.
- **Heavy Swing** deals physical raw damage `(ATK × 1.1) + (20 × rank)`; the normal physical defense, archetype modifier, and direct-damage variance still apply. It applies the canonical `disarm` status with 100% chance when the target survives the hit. Duration is rank 1–5: 3, 6, 9, 12, and 15 battle ticks (one tick is one second). Status ownership, refresh behavior, and expiration logging remain governed by `status_effects.json` and the shared `applyStatus` path.
- **Heavy Swing is an area attack (2026-11-26):** the same raw damage also reaches every other living foe within Chebyshev distance 1 of the caster (the 8 cells around it), each with its own defense and roll; allies are never hit; Disarm stays on the target. Each extra hit is a `splash` event, not a `use_skill` (no cooldown, SP or mastery count). Catalogue: `effect.areaRadius: 1`. See `openspec/changes/heavy-swing-area`.
- **Every skill, battle consumable and status has a visual in the 3D arena (2026-12-12):** colour by element, three beats (cast, travel, impact), auras while a status lasts; projectiles land exactly on the event, misses fly past, items used on someone else are thrown. Area skills light their cells during the last second of the cast. Freeze covers feet, waist and chest at 1, 2 and 3 stacks while the body keeps moving; Rage glows white once a second. New content ships with its recipe (`VISUAL_EFFECTS.md`).
- **Fire Blast and Ground Slam are area attacks (2026-12-12):** same rule as Heavy Swing (full raw damage, own defense and roll per foe, `splash` events, one SP cost and cooldown). `effect.areaCenter` sets the centre: Fire Blast uses `target` (the 3×3 around the target's cell when it is hit), Ground Slam and Heavy Swing the caster (default). `effect.areaStatus` sets who can get the status: Fire Blast `all` (Burn rolls 50% on each foe hit), the others only the main target (Ground Slam's 5 s Stun, Heavy Swing's Disarm). Battles already generated keep the definition stored in their own log.
- The independent Attack and Cast gauges must not let a selected, ready, in-range active skill resolve alongside a basic Attack on the same tick. When a legal character `use_skill` is selected and in range, its immediate intent takes action priority; the basic Attack gauge is held/reset during casting and through resolution. Once the skill resolves, basic Attack gauge progress resumes on the following tick. The same legal-action and lane-distance rules still drive approach movement: a melee skill establishes approach while out of range, but upon arrival the selected skill resolves first, without a same-tick basic Attack.
- Canonical `skill_trees.json` and `apps/frontend/public/data/skill_trees.json` must agree on these definitions. Heavy Swing's pre-existing local balance settings are preserved: SP cost by rank is 30/35/40/45/50 and cooldown is 25 ticks.


## Monster and map catalogue ownership (2026-10-16)

`maps.json` is the canonical source of map topology and encounter presence. Map IDs, Town/Grind type, board coordinates, clickability, border metadata, descriptions, encounter quantities and weighted monster rosters are data-driven; map catalogue validation must not assume a fixed count or a fixed seven-map horizontal layout. Board coordinates must be finite and unique, and the frontend map mirror must match the root catalogue. `monsters.json` defines species only and SHALL NOT own a map reference. Monster-to-map progression is determined by the roster/pool data in the canonical map catalogue rather than a hard-coded fixed map count.

Standard monster `xpReward` is `round(round(18 * level^1.15) * 0.75)`; the exceptions of 2026-12-23 are Thornsprout (110), Rootbound Brute (750) and Flaming Treant (975), the last two to keep the pace of levels 30 to 45 on the new route. The Slime's rare core drops at 0.2%. Field Bat and Mutant Bee are not aggressive; the first aggressive monsters are in Green Grounds 2 (Dire Wolf) and Menace Hills. Current balance override: all monster HP values are halved (rounded to the nearest integer, minimum 1), and monsters of levels 1–6 receive +30% `xpReward` (rounded to the nearest integer). This does not change the character XP curve or global `GRIND_XP_RATE`. The shared attribute is LUK/luk. Element and weapon-category damage-taken multipliers, special skill chance properties, and monster materials are catalogue data; the server validates map rosters and weights at boot.


## Storage, map board, drop-capacity and high-level monster HP corrections — 2026-10-16

- Map positions are defined by the canonical `coordinates` in `maps.json`; the catalogue can expand beyond the original Town-plus-six-Grind layout. Validation enforces unique map IDs and finite, non-duplicated coordinates, plus exact root/frontend mirror parity. Tile boxes are fixed squares and may overflow on narrow viewports.
- Map records may declare npcIds; every type: "town" map must reference the canonical storage NPC. Storage must have a non-empty, data-driven monologue; its wording is not a boot-time identity invariant. Storage is not a vendor capability. Town access requires a canonical Town-type map, character status town, and no pending map transition.
- Warehouse transfers must be explicit, transactional, whole-stack operations. A stack may merge only when the entire source quantity fits; otherwise a free destination slot is required. Failure preserves the source. Generic item grants must never silently overflow to Warehouse. A battle drop is granted only if its entire quantity fits Inventory; otherwise that drop is discarded/logged and other rewards and battle resolution continue.
- For newly generated encounters, every monster with level >=15 uses hp = max(1, round(baselineHp * 0.60)); all other monster fields and all monsters below level 15 remain unchanged. Existing simulated queue snapshots and resolved history remain immutable.
- This is the approved implementation contract. Core implementation, offline contract tests and catalogue validation are covered; browser-driven map-layout checks remain environment-dependent. Actual PostgreSQL/Redis/Bull integration and authenticated live-battle status-icon visual verification remain environment-dependent; see STATUS.md and openspec/changes/storage-map-and-combat-progression-corrections/tasks.md.

### Vendor sale confirmation
Players stage whole Inventory stacks by dragging them to the Vendor sale grid or by choosing Sell from Item Actions, which selects the first town Vendor. The preview uses the canonical pricing policy and opens confirmation locally. On confirmation, the API validates the selected Vendor, row identities, item metadata, full quantities, crafting reservations and previewed payment in one transaction. The sale destroys the selected stacks and pays the confirmed gold. Purchase stock is independent.

### Inventory stack merging
Dragging a stack onto a compatible row with the same item ID fills the target up to its catalogue cap (20 for foods) and leaves overflow in the source slot. If two otherwise compatible stacks differ only in NPC resale history, the merged units inherit the lower NPC unit price. Food prices come from the catalogue regardless of origin. Quest instance ownership and gameplay-affecting item properties must match. The target keeps its slot and the server commits the merge atomically.


## Shared status timeline projection — 2026-10-16

Character Summary and Grind monster STATUS must use the same pure `projectStatusTimeline` reducer over the immutable battle opening snapshot and persisted status events. Projection replays eligible events in their stored array order, filters by `target`, applies at the event tick, and hides an effect when `expiresAtTick <= displayTick`. It supports explicit end/expiry, refresh, untimed effects, stack count changes, and independent stack expiry; newer expiry events identify the removed stack by its expiry/application ticks. UI projection never mutates battle logs or runs combat rules. Unknown status IDs remain displayable without catalogue coupling; their icon path is still subject to the asset validator.

## Mastery level reconciliation and Town reset migrations — 2026-10-16

`1799000000000-ResetAllCharactersToCurrentTown` is a forward-only migration and must run with API/queue consumers stopped. It sets all characters to `map_town` / `town`, increments `stateVersion` when authoritative location/transition state changes, deletes unresolved future projections, and preserves the earliest unresolved entry that has already started/due, with a pending Town transition so it resolves before final settlement. Resolved battle history is never changed. `1799100000000-ReconcileMasteryLevelsForCumulativeXp` updates only the stored Mastery level derived from cumulative XP and the canonical thresholds; XP, row IDs, skill ranks, spent points, and Character state are preserved. Neither migration has a safe gameplay rollback. Queue job removal, authoritative MapPresence/Redis rebuilding, a stopped-consumer maintenance entry point and a fail-closed startup gate are implemented and covered by deterministic tests. The migration must only be run after a live schema/migration-history audit and with all API/Bull consumers stopped; the live database could not be reached in this workstation session.

UI asset paths are catalogue-derived: item IDs require framed `/assets/ui/items/svg/<folder>/<id>.svg` and normal `/assets/ui/items/svg-noframe/<folder>/<id>.svg` variants, except Bliss Stone and Divine Shard, whose normal inventory icons are animated APNG files named `<id>_alpha.png` in the `svg-noframe/materials` directory; their framed variants remain SVG. `CatalogService.itemIcon()` selects the correct extension and path. Player/monster skills require `/assets/ui/skill-icons/<id>.svg`; statuses require `/assets/ui/status/<id>.svg`. Run `pnpm --filter @nanommo/frontend validate:ui-assets` and `node scripts/validate-storage-map-catalog.js` to validate current catalogues and mirrors.


## Guarded migration history and queue maintenance — 2026-10-16

Normal API startup SHALL NOT auto-run TypeORM migrations or schema synchronization. The canonical DataSource uses `migrationsRun: false` and `synchronize: false`. Before a worker can process jobs, startup acquires a distributed Redis maintenance lease, closes the shared queue gate, globally pauses Bull and drains active jobs, then inspects migration history through read-only catalog/SELECT queries. Do not call TypeORM `DataSource.showMigrations()` for this preflight; TypeORM may create the migration-history table when missing. Startup fails closed while migration history is missing/empty with pending migrations or while any incremental migration remains pending. It only opens the Redis gate and resumes Bull after queue/job and MapPresence reconciliation completes.

`pnpm --filter @nanommo/api db:migration:show` is a read-only audit; it reports whether the TypeORM migration table exists, the recorded rows and the pending class names without creating the table. A pre-existing schema with empty migration history SHALL NOT trigger blind replay of every historical migration. After manually comparing the live schema and data to migration effects, an operator may use the guarded `db:migration:baseline` command to record a chronological prefix ending at the exact last legacy migration whose effects were independently verified. This explicit tool only writes migration-history metadata, requires all API/Bull consumers stopped plus `CONFIRM_LIVE_SCHEMA_AUDITED=1`, and refuses to baseline the new Town-reset or Mastery-reconciliation migrations. Do not guess the boundary.

Only after the baseline is known safe may an operator run `BATTLE_QUEUE_MAINTENANCE_ONLY=true CONFIRM_QUEUE_CONSUMERS_STOPPED=1 pnpm --filter @nanommo/api db:migrate`. Then run `BATTLE_QUEUE_MAINTENANCE_ONLY=true CONFIRM_QUEUE_CONSUMERS_STOPPED=1 pnpm --filter @nanommo/api reconcile:battle-queue` while all consumer processes remain stopped. That context registers no Bull processors, reconciles DB rows, delayed jobs, stale battles and Redis presence, and intentionally leaves Bull paused with the gate closed. Restart the normal API/worker service last; regular startup repeats preflight/reconciliation and only then opens the gate/resumes Bull. If the database cannot be reached or migration baseline is unknown, stop; do not migrate, baseline, start workers or deploy by guessing.

## Verification boundary — 2026-10-16

Offline validation includes shared/API builds, production frontend build, focused inventory/Storage/drop/queue/presence/status/Mastery/migration contract tests, ChromeHeadless component tests, catalogue validators, strict OpenSpec validation and a Playwright Chromium map-layout test at desktop/mobile widths. The configured database hostname `db` failed DNS resolution from the workstation before a DB connection (`EAI_AGAIN`); no live database schema/data or migration table was changed. PostgreSQL/Redis/Bull end-to-end recovery and a full authenticated status-icon battle visual smoke remain unverified until a host/container with those services is reachable. No database migration or deploy was performed.

### World map interaction refinements (2026-10-19)

Map tiles must preserve native click targeting while the viewport supports drag panning. A drag suppresses the synthetic click, and a click dispatches the selected map ID through the viewport's delegated handler. Mouse-wheel zoom is only handled while the pointer is over the viewport, is anchored to the cursor, and ranges from 100% down to 50%; panning and centering use world-space camera coordinates at the current zoom. The current map header is a transparent overlay inside the viewport; the viewport remains fixed-height and any remaining panel space below it stays reserved/empty. Map tooltips are immediate, use the shared dark/bronze visual language, render outside clipping ancestors, and show the natural-language map name prominently with Recommended level as a subtitle. Map catalogue display names use normal words/spaces rather than internal underscores/hyphens.


## World travel, Gathering, aggression and FLEE — 2026-10-20

This section is the current contract for the `world-travel-gathering-flee` change and supersedes earlier roadmap/catalog notes that FLEE is disabled or that map changes commit instantly. The canonical `maps.json` remains the source of map topology, coordinates and rosters; `apps/frontend/public/data/maps.json` is its mirror. All five Town records have `mapLength: 0`; all 36 current grind records have `mapLength: 25`. Each current monster explicitly declares `isAggressive` and a hard-coded final `moveSpd` equal to its species' `moveSpeedBase + level - 1` value. This single effective monster Move Speed is shared by battle-lane movement and every FLEE roll (pre-encounter in Gathering/Traveling and during battle while Traveling/FLEEing); it is not recalculated differently by context. Slime, Thornsprout, Saltfang Crab, Moonleaf Arcanist and Giant Mantis are non-aggressive.

A click to another location creates a persisted server-authoritative route using cardinal BFS over canonical clickable nodes. Neighbor tie-breaking is by map ID so the route preview and backend can produce the same shortest path. `currentMapId` and discovery remain at the current node until a segment commits; the location pin is a frontend-only projection moving through the current tile from entry edge to exit edge using the same progress as the Traveling gauge. Every committed intermediate node is persisted/discovered and presence is reconciled after the database commit. A change of destination keeps the current segment's normalized progress only when its next map ID is unchanged. Clicking the current node cancels the route without undoing any committed arrival. Leaving a Town for a cardinally adjacent Grind map is instantaneous. Returning from a Grind map to an adjacent Town is timed using the source Grind map’s `mapLength`; other edges are also timed, with a timed segment length floor of 25.

World Move Speed is distinct from eight-space battle-lane movement. Its base is `50 + character level`, then generic equipment/buff flat and multiplicative modifiers and applicable status penalties are applied; effective speed clamps to 0–250. For `mapLength = 25`, constant speed 51 takes 30 seconds, 100 takes 20 seconds, and 250 takes 5 seconds. Interpolate linearly over 51–100 and 100–250; below 51 use `30 × 51 / speed`; timed travel has a five-second minimum and duration scales by `mapLength / 25`. Zero effective speed pauses travel. Progress is persisted as a normalized segment gauge; client clocks are display-only. The `travelIntent` identifies the route or saved-Town teleport and makes Traveling a derived, non-clickable activity, while `lastGrindStance` retains the last selectable Hunting/Gathering stance. An intermediate Town is still in transit: Town NPC and Warehouse operations remain blocked until the route has settled in its final destination.

Clicking the saved Town is an instant teleport intent. When idle, the server commits it immediately; during battle, it activates Traveling and requests parallel FLEE. If the deterministic shortest route to a different requested destination contains the valid saved Town strictly between origin and destination, Traveling commits a one-time instant teleport to that Town before moving along a freshly computed route to the originally requested destination. The route's origin and final destination are not treated as intermediate waypoints. A started battle always blocks the waypoint teleport until that battle resolves; a successful FLEE resumes it, normal completion resumes it, and if death occurs on this saved-Town-waypoint route, the character respawns at the saved Town and the original destination route resumes. Death outside this special route still clears active travel and Gathering state. Plain Return to Town targets `map_town`; food-exhaustion fallback returns to the valid `savedTownMapId`, falling back to `map_town` only if the saved Town is missing or invalid. These rules do not mutate an already committed map arrival or the immutable combat-lane snapshot.

The frontend location pin is a visual projection only: it uses the same progress percentage and pause behavior as the Traveling gauge, animates cardinally from the map's entry edge through its center to the exit edge toward the next route node, and carries the exact edge position across segment commits. It freezes when the authoritative gauge freezes during battle or speed pause; after final arrival it remains at the entry edge. It must not write or predict server travel state.

Every monster-search interval is a seeded inclusive `randInt(2, 6) + playersOnMap` seconds. Population comes from persisted gameplay map presence and includes the current character and disconnected residents; it is not an online socket count. While the next queued encounter has a future `startAt`, the Grind Info panel shows the text `Searching for Monsters...` and clears the prior monster's battle details; it does not show a growing/progress bar. The next monster's queued row is not an active battle until `startAt` is reached. To recover from a missed/unapplied realtime queue push, while the Character is Grinding and the local BattleStore queue is empty, the frontend re-reads `GET /battles/queue` every 3 seconds and restores any unresolved entries, without replacing a non-empty realtime queue or accepting a response raced by a newer socket event. Hunting engages every selected monster. Gathering and Traveling skip non-aggressive monsters without an additional pause; an aggressive encounter receives a pre-combat FLEE roll using the same speed/LUK curve as in-battle escape. A failed pre-combat roll starts a normal battle; during Traveling it is the first failed escape attempt and the next attempt is due ten seconds later.

A committed change between Hunting and Gathering, while no encounter has started, cancels the old solo search reservation together with its disposable future projections. The next queue uses the new stance and the ordinary seeded search interval; Hunting must not inherit minutes of projected Gathering avoidance. Re-selecting the same stance preserves the reservation, and a started or overdue unresolved battle remains immutable. Gathering resource accrual and its gauge continue during non-battle time in both stances.

Pre-combat checks in Gathering maintain a persisted deterministic batch-cycle identity independent from the resolved kill/reward counter. If a bounded batch contains only non-aggressive or successfully dodged candidates and creates no BattleQueueEntry, the backend schedules a continuation at the next planned search boundary and changes the next batch's deterministic stream/roster identity; an all-skipped batch must never strand the character with an empty queue. The visible Gathering gauge estimates only non-battle elapsed time and subtracts known queued/recently resolved battle intervals; the authoritative server cycle determines whether a grant completed.

FLEE is a parallel roll, not a Gambit action, cast or action-gauge consumer; ordinary combat actions retain their normal deterministic schedule. With `r = clamp(characterMoveSpd / max(monsterMoveSpd, 1) - 1, -0.5, 0.5)`, speed chance is `1 + (r + 0.5) × 98` percent. LUK contributes 10% of weighted influence toward `clamp(50 + 2 × (total LUK - 5), 1, 99)`, tapered by `4 × t × (1 - t)` where `t = (speedChance - 1) / 98`; LUK influence is exactly zero at the 1% and 99% speed endpoints. FLEE uses a separate deterministic stream keyed by battle ID and attempt index, so a failed escape cannot advance combat RNG. Destination changes do not reset the ten-second retry deadline; selecting Hunting/Gathering cancels future retries but never rewrites an active battle.

New queued battles store their immutable starting combatant and Inventory snapshot plus the original Gambit/seed, enabling deterministic simulation to a chosen full tick. Successful FLEE is serialized through the same per-character queue lock and Character→BattleQueueEntry lock ordering as normal resolution. If the character remains alive after that tick's ordinary combat effects, the transaction applies only the partial Character/Inventory/food/digestion/status checkpoint, marks the entry resolved with cancellation reason/time, and discards obsolete future queue rows. Finite status durations carried into Character state are converted from remaining battle ticks to an absolute ISO `expiresAt`; every new battle snapshot excludes expired statuses and converts only the remaining wall-clock duration back to battle-local `expiresAtTick`. A legacy Character status with finite `expiresAtTick` but no absolute `expiresAt` has no trustworthy cross-battle clock and is discarded during queue generation; future unstarted simulations are rebuilt, while any already-started battle remains immutable. It does not alter the original battle log, outcome or snapshot and awards no XP, Mastery XP, gold, drops, kill count or death payout. A lethal character tick or an already-ended battle wins instead. Cancelled entries are retained for audit but excluded from active queues, normal win/loss history and reward projections. A legacy active entry without a starting Inventory snapshot fails closed and continues normal combat rather than guessing an unsafe partial state.

While stationary on a grind map, Gathering accrues during both Hunting and Gathering. Its base duration is `max(30, 12 × mapLength + 30 × (playersOnMap - 1) - (gatheringLevel - 1))` seconds, plus one seeded inclusive 0–5 second variance fixed for that cycle. Gathering Level starts at 1 and is derived from cumulative Gathering XP: each successfully granted resource awards +30 XP, and every 100 cumulative XP advances one level (Level 2 at 100 XP). The server commits the item, cumulative XP and derived level atomically; cycles without a pool or a successful inventory grant award no XP. The existing duration formula applies the derived level through `-(gatheringLevel - 1)`, reducing base duration by one second per level above 1. Crafting and recipes remain out of scope. Travel and active battle intervals pause the Gathering gauge. Completion makes a deterministic weighted selection when the grind map has an assigned 100%-total `gatheringPool`, then grants through normal Inventory capacity checks; maps without a pool complete/reset a cycle without an item or success journal entry; a full Inventory discards the collection and restarts the cycle, never redirecting it to Warehouse. Only maps with an explicit regional assignment have a pool; unassigned Grind maps omit `gatheringPool`. The `food_blueberry` ID/effect is preserved as Blueberry Jelly, `food_honey` as Honey; Wild Blueberries is a distinct material. Wheat, Cooking Oil, Milk, Sugar, Carrot, Cabbage, Herbs, Honeycomb and Meat are data-only material types; every Grind map has a randomized placeholder pool drawing from the nine gatherable items, while Meat remains drop-only. Meat has independent 20% drop entries only on Dire Wolf and Needleback Stalker and never appears in a gathering pool.

Implementation/rollout boundary: this contract does not authorize running migrations, mutating a live database or deploying from a coding session. The forward-only migrations include `1799600000000-WorldTravelGatheringFlee` and `1799900000000-GatheringProgression`; use the established stopped-consumer, read-only migration-history audit and queue/presence reconciliation procedure before rollout. Browser-level visual testing, live PostgreSQL/Redis/Bull concurrency, migration integration and exhaustive chronological offline catch-up remain rollout/verification requirements; do not infer them from a successful local build.


## World travel, Gathering and parallel FLEE — 2026-10-20

`maps.json` remains the canonical 41-location topology and the frontend copy is a mirror. Every grind map has `mapLength: 25`; every Town has `mapLength: 0`. The map validator requires the value and rejects Town gathering pools. World travel uses stable-ID cardinal BFS over clickable nodes and is independent from combat-lane movement. Leaving a Town for a cardinally adjacent grind map commits instantly; returning from a grind map to an adjacent Town uses the persisted timed segment gauge and the source grind map’s `mapLength`. Other edges are timed as well. For length 25, world Move Speed 51/100/250 yields 30/20/5 seconds; the approved piecewise curve applies below/within/above those calibration points, a five-second timed minimum, a zero-speed pause and linear map-length scaling. Segment progress is accrued at the previously stored rate; a speed update changes future fill, and delayed jobs carry the historical segment-completion timestamp forward so offline travel does not lose time at each leg. Speed-affecting updates routed through `BattleService.runFutureCombatMutation()` first rebase progress under the old rate and temporarily pause the route, then install the new rate after the mutation commits.

`Character.lastGrindStance` stores Hunting or Gathering. Traveling is derived from `travelIntent`, never overwrites the saved stance, and Town arrival hides stationary selection without clearing it. The PostgreSQL intent owns destination, route IDs, segment index/progress, accrual time, generation/schedule version, encounter identity and FLEE retry state. Only a segment commit changes `currentMapId`, discovery and MapPresence. Saved-Town click is the sole waypoint teleport; a live battle pauses travel and requests parallel FLEE. Death respawns at a valid saved Town or `map_town`; ordinary Return to Town targets `map_town`; food-exhaustion fallback returns to the valid `savedTownMapId`, falling back to `map_town` only if the saved Town is missing or invalid.

The monster catalogue has explicit `isAggressive` and a hard-coded final `moveSpd` for every monster, set to `moveSpeedBase + level - 1`. This same effective value drives battle-lane movement and FLEE in all contexts: pre-encounter Gathering/Traveling rolls and during-battle Traveling/FLEE rolls. There is no separate fixed world speed. Only Slime, Thornsprout, Saltfang Crab and Moonleaf Arcanist start non-aggressive. Deterministic encounter intervals are `randIntInclusive(2, 6) + playersInMap` seconds, with the current character and disconnected persisted residents included. Hunting engages all monsters; Gathering/Traveling skip non-aggressive monsters and make a seeded speed/LUK pre-combat roll against aggressive ones. FLEE is not a Gambit/action: its relative-speed chance is calibrated to 1%/50%/99%, LUK contributes a tapered 10% influence, and each attempt uses an independent stream keyed by battle ID and attempt index. A successful roll replays the immutable battle to the requested tick, applies only that complete resource/inventory/Diet/status checkpoint, marks the row cancelled for audit, and suppresses XP, Mastery XP, drops, gold, kill counts and death payout.

Gathering runs while stationary on grind maps under both stances and pauses for combat or Traveling. Duration is `max(30, 12 × mapLength + 30 × (playersOnMap − 1) − (gatheringLevel − 1))` plus one seeded 0–5 second cycle variance; Gathering Level starts at 1 and is derived from cumulative Gathering XP: every successful resource grant awards +30 XP, and each 100 cumulative XP advances one level. The item, XP and derived level are committed in the same transaction; a cycle that grants no item gives no XP. The existing duration formula uses the derived `gatheringLevel` and reduces base duration by one second per level above 1. Only Grind maps with explicit regional assignments own weighted material pools totaling 100%; the current distribution is randomized placeholder data intended for later balancing, and unassigned maps omit `gatheringPool`. Inventory capacity failures discard the selected grant and restart the cycle without Warehouse overflow. `items.json.materials` owns the ten cooking/material IDs; Blueberry Jelly and Honey preserve the existing food IDs/effects, and Meat drops independently at 20% only from Dire Wolf and Needleback Stalker. No crafting/recipe execution is added.

Migrations `1799600000000-WorldTravelGatheringFlee` and `1799900000000-GatheringProgression` are forward-only. Their migration-history audit and PostgreSQL/Redis/Bull integration must follow the guarded stopped-consumer procedure in §18/ARCHITECTURE. Do not run them, write a migration baseline or deploy as part of local coding.

### Gathering pre-combat FLEE feedback — 2026-10-20

During Gathering, each aggressive candidate uses the deterministic pre-combat FLEE roll; non-aggressive candidates are skipped without an aggressive-FLEE result. Backend logs must record aggressive candidate, map, chance, roll, and success/failure without consuming the combat simulator's PRNG. When a Gathering cycle grants a material, publish an authoritative state/inventory snapshot immediately so the UI does not wait for a later battle event to show the item or reset its gauge. Successful pre-combat avoidance persists `encounterCycle.lastFleeSuccessAt` for presentation, while the Gathering activity continues through the normal encounter-cycle scheduler. Grind Info labels the waiting interval `Gathering...` and briefly displays `You fled an aggressive enemy.` after a successful dodge. A successfully cancelled in-battle FLEE is presented as `FLED` in Battle Logs, not `DEFEAT`; its immutable original battle outcome/log remains available for audit, and the cancelled battle grants no XP, gold, or drops. Only Slime, Thornsprout, Saltfang Crab, and Moonleaf Arcanist are non-aggressive; Sacred Forest Guardian and Aramaian Warden are aggressive.


## Grind monster expansion and regional Gathering — 2026-10-21

`maps.json` owns all encounter rosters and weighted material pools; its public frontend copy mirrors the root file. `mon_mutantbee` (level 5, aggressive melee), `mon_giantmantis` (level 36, non-aggressive melee, Evasion 150), and `mon_flamingtreant` (level 38, aggressive melee, Fire affinity since 2026-12-23, with the Flaming Pound passive) are explicit catalogue records. Their combat attributes, final world Move Speed, XP rewards and drops remain data-driven. The Giant Mantis is now an additional non-aggressive species; the current passive set is Slime, Thornsprout, Saltfang Crab, Moonleaf Arcanist and Giant Mantis.

Mutant Bee's `monster_skill_sting` costs 30 SP, has a 4-tick (two-second) cast and 30-tick (15-second) cooldown, and applies Tip of Pain to itself. The next physical basic-attack attempt doubles raw ATK before normal hit resolution and mitigation, consumes the buff even on a miss, and applies 20-tick (10-second) Disarm only on a successful hit. The shared simulator records the status application, empowerment and consumption in the event timeline.

Regional Gathering pools follow the current Green Grounds numbering: Green Grounds 0 (Wheat/Milk 50/50), 1 (Cabbage/Carrot/Honeycomb 40/40/20), 2 (Cabbage/Carrot 50/50; formerly Green Grounds 3), 3 (Wheat 100; formerly Green Grounds 4), 4 (Sugar/Honeycomb 80/20; formerly Green Grounds 5), and 5 (Sugar 100; formerly Green Grounds 6); Menace Hills 0, 1 and 3 (Wild Blueberries 100 each), Menace Hills 2 and Wastelands 0, 1 and 2 (Bronze Ore 100 each); Iporá Beach 0 and 1 (Cooking Oil 100 each); Iporá Beach 2 (Herbs 64, Ironshroom 11, Cooking Oil 25), 3 (Herbs 75, Cooking Oil 25) and 4 (Herbs 67, Sapupema Leaf 8, Cooking Oil 25), which were Kwaiouá Forest 3, Caetê 5 and Caetê 7 until 2026-12-29; and every Kwaiouá Forest, Forest Ruins and Caetê map (Herbs 100 each). Maps without an approved material assignment omit `gatheringPool`; a completed cycle without a pool still advances/resets but awards nothing and does not emit a gathered-item journal line. Meat is never gathered, and Honeycomb appears only on Green Grounds 1 and 4.

## Cooking and Character Professions — 2026-10-22

Uncle Phillip (`uncle_phillip`) is a cooking-only Town NPC listed exclusively in Sierra Village (`map_town`). His exact greeting and portrait use the generic Town NPC flow (3D figure). Canonical `cooking_recipes.json` and its public frontend mirror define Bread, Blueberry Jelly, Cheese, Herbtea, Honey, Hunter's Stew, and Roasted Barbecue in deterministic order. The existing `food_roast` ID/effect/icon are preserved; only its display name is Roasted Barbecue. Existing Honey and Hunter's Stew effects are unchanged.

Cooking progression is server-authoritative and cumulative: XP thresholds are L1 0, L2 20, L3 44, L4 78, L5 128, L6 328, L7 828, L8 1578; these are the previous thresholds scaled proportionally by 0.2. Later incremental requirements grow by `floor(previousIncrement × 1.5)`. Recipe XP is Bread/Jelly 5, Cheese/Herbtea 18, Honey 20, Hunter's Stew 25, Roasted Barbecue 30. Each accepted Cooking batch reserves the full selected ingredient quantity and output capacity and persists one Character-owned session. The UI quantity selector appears only for an available/unlocked recipe, defaults to one, and is bounded by the server-provided `maxCookQuantity` (unreserved ingredients and reservable output capacity, capped at 99). The start endpoint independently validates a positive integer quantity against a freshly locked/recomputed state; the client cannot exceed the authoritative maximum. A batch prepares one food every 10 seconds, sequentially. Each due unit atomically consumes one recipe's ingredients, grants one food and that recipe's XP, updates Cooking level, advances `completedQuantity`, reduces the persisted ingredient reservation and schedules the next 10-second unit. The same session ID is retained while each step has a distinct Bull job ID derived from the completed-unit count, allowing startup reconciliation and replay-safe completion. The modal shows the current unit and total batch quantity. Closing the Cooking modal (close button or backdrop) cancels an active batch through the same authoritative cancel endpoint as the explicit Cancel button: if a unit deadline has already elapsed, that unit is completed first, then remaining units are cancelled and their reservations released; before the first/next deadline, no pending unit is consumed or rewarded. Reloading the page does not cancel the batch, and reopening the modal recovers its server timer. If the server cannot confirm cancellation, the modal stays open while the session remains active; due units complete idempotently through the `battle-queue` worker and reconciliation. Cooking start requires a settled Sierra Village Character with no active travel or pending transition. Successful output passes through `BattleService.runFutureCombatMutation()`, preserving any active battle snapshot while invalidating/rebuilding future battles.

The Professions window (P; `/play/character?tab=professions` opens it) shows Gathering, Cooking, Blacksmith, and Alchemy progress. All four profession progress values are server-authoritative. Gathering shows cumulative XP and derived level/progress; each successful resource grant gives +30 XP, with Level 2 at 100 total XP. The derived Gathering Level continues to reduce gathering duration through the existing formula.

## 14. Independent Quest System — 2026-10-24

`quests.json` is the canonical catalogue for persistent quest definitions, eligibility, offer steps, objectives, deadlines, repeatability, and rewards; NPC catalogue entries describe identity and current capabilities only. The `dialogue` capability (formerly `quest`) retains Father Marcelus's existing feeding/blessing dialogue without storing persistent quest progress. `QuestService` and `QuestInstance` own accepted quest lifecycle, server-checked objective progress, time-based expiry, abandonment cleanup, and transaction-scoped turn-in. `QUEST_ACTIVE_LIMIT` defaults to 5 and is read through Nest `ConfigService` after environment loading. The `1799930000000-QuestStandardization` migration adds per-character quest instances and durable offer-dialogue state; it is forward-only, `migrationsRun` remains false, and it has not been executed.

Quest turn-in verifies the configured Town NPC, expiry, objectives, delivered ordinary items, and capacity for all item rewards before committing item consumption, rewards, XP/level changes, and completion together. Quest-only stacks use `questOnly: true` and `instanceData.questInstanceId`. Drops are capped by the owning active quest’s required quantity. Quest-only items have no vendor sale value and cannot be discarded, split, sold, traded, mailed or deposited into Storage. Legacy Storage copies can be withdrawn for turn-in. Abandonment, expiration and turn-in remove items tagged to the affected quest instance, including surplus. Equipment reward instances carry `instanceData.questReward = { questId, marketTradable: false }`; they may likewise be sold to NPC vendors and stored, while Market and player Mail reject those specific instances. Market restrictions check per-instance metadata rather than an item ID, so legacy Worn Lucky Ring copies without provenance remain tradable. The canonical ring has no normal `dropPool`.

Successful battle resolution updates configured kill objectives and makes an independent deterministic quest-drop roll inside its existing transaction. Each authoritative Gathering cycle similarly evaluates independent configured quest bonuses before the ordinary pool is processed; it does not alter normal Gathering output. These generic objective handlers are available for future data-authored quests, but no Gathering-bonus or quest-monster-drop objective is currently enabled in `quests.json`. Current live content is Cecilia's non-repeatable 20 Slime Gel + 20 Bat Wings + 10 Thorn Barks quest. The Quests window (Q) shows them, and the existing Town NPC panel displays individual offer/action/turn-in buttons. No database migration, live data mutation, or deployment was performed during the apply.

### World map art — 2026-12-30

- One square is one place: `tools/map-art/cells.json` says what each of the 195 is and whether one can pass. The whole art was drawn from scratch over those positions, as one digital painting under one daylight. Squares nobody can enter are plain barriers: rock, sea or the wall. No region is a patch of another colour: Forest Ruins and Caetê are in daylight too, only denser, darker green and misty. What is gathered in a square shows as a small detail (wheat, sugar cane, beehives, berries).
- One river: it is born on the snowy mountain beside Caelum, crosses the city, leaves by a canal under the south wall and runs to God's Bridge. A strip of land keeps it apart from the open sea. A thin brook leaves it and passes by Kwaiouá Taba to Ancient Aramaia City.
- Caelum is a steampunk capital (copper domes, cogwheels, steam, a waving banner); its gate opens onto Wastelands 2.
- Drawn, not yet in the game: a cave shaped as a serpent's mouth (-4,0) and a sea god's temple (1,-6), both dungeons; a pirate island, fit to trade in but not to trust (0,-5); a stone circle with a stairway out of the ground (0,3), in a valley closed on every side, for whoever can walk through walls.
- Close up (the same zoom that shows the people), each square on the screen that I have already found gets a picture six times sharper (918 px). The whole map stays underneath until it loads, and if it fails.

### Other players in the arena — 2026-12-30

- Somebody who is on the same map runs by behind the fight, with their body, gear and name; a group runs together, up to 3 (1 on a machine that already lowered its resolution). Offline characters too. At most one pass every 20 to 40 s, and the same character (or group) only comes back after two minutes or so: with very few people on the map, some turns pass empty.
- Not quite half of them stop on the way, inside the picture, for 10 to 22 s: each one kneels to gather or, less often, sits on a stool; then they run on. Which one, where and for how long also come from the map and the clock.
- Who, when and from which side come from the map and the clock: two players on the same map see the same person. My own group and whoever I blocked never pass.
- Clicking somebody online opens the card (private message, group, friend, block); a fighter in front of them takes the click. Offline: nothing.
- They are scenery: always behind the fighters, no shadow, names under the fighters' bars, never in the tournament. If the fight stays under 26 frames a second for 3 s, nobody new comes for a minute. With the camera turned so far along the strip that it has no near edge, nobody runs: they never appear or vanish inside the picture. Whoever I block disappears at once.
- Settings, "Other players in the arena": on by default, kept in the browser. Off, nothing is read.

### Players on the world map — 2026-12-30

| Zoom | What shows | Click |
|---|---|---|
| All the way out (0.5) | the clean map | travels |
| From the first step in, up to 2 | on each map with people, just under its middle so that my marker stays in sight, a pin with up to 3 online faces (2 below 0.7, where a map is narrower) and "+N" for everybody else; only offline people: small dots and the number | a pin comes closer; the ground travels |
| Above 2 (a small canvas, which zooms less: from 85% of its limit) | a white dot per character, strolling, groups together; online ones with their face | a face opens the card (private message, friend, block); the ground travels |

- The map opens at zoom 1 and goes from 0.5 until one map almost fills the canvas (wheel, or two fingers).
- Only explored maps, decided by the server (`GET /world/players`). Players I blocked are neither shown nor counted; I am not on my own list. Whoever blocked me is offline to me, here and in the list of my map, as in a private message.
- Per map at most 50 faces and 150 dots; the total is always real. Offline characters are a number, without a name.
- Read on opening the map and every 15 s, only while people are showing. The server reads each map once every 10 s for everybody.
- Dot positions are decoration. No invitation here: a group still asks for the same map.

### NPC conversation box — 2026-12-29

- **Where:** over the town, centred at the bottom, above the chat (open or closed). Choosing an NPC in the side panel opens the town view from any page. The answers are a column to its right, or below it when the canvas is narrow. A long line scrolls inside the box.
- **Line:** the quest's, else the dialogue's, else the greeting. One letter every 24 ms, starting over for each NPC chosen. Item and place names are highlighted.
- **Answers:** quest actions first, then the dialogue's choices. They show dimmed while the NPC speaks and work once the line ends. Brewing, crafting, cooking and the shop stay in the side panel.
- **Keys:** a click or Space completes the line; arrows and Enter choose; Esc closes the box. No key acts while the player is writing. With nothing to answer, Enter goes to the chat.
- **Click on the box:** completes the line; it never closes it. The last line ends in a still square; the moving arrow is only for a line with another after it (no NPC has one yet).
- **Closing:** the × at the top right, Esc or a click on the scene outside the box, answers or not. The NPC and their shop stay in the side panel. That click does nothing else, on a player, a shop sign or an animal too, except on another NPC, who is chosen. The panel, the chat and the buttons close nothing. What arrives later does not open it again: clicking the NPC does. With the box closed, a click on the ground walks and returns the selector to "Choose NPC to interact".
- **Camera:** choosing an NPC, by a click or in the panel, glides the camera to the front of them, near the ground; it follows one who walks. Whoever stands between, your own character included, and any obstacle over their face are not drawn meanwhile. When the box closes, or the conversation ends, it glides back to exactly where it was. The wheel, pinching and dragging do nothing meanwhile.
- **Look:** night blue and silver, see-through, away from the brown and gold of the players' sale signs.
- **Mailbox:** it does not speak and the camera stays; only its panel opens.
- **Turning in:** only by talking to the NPC. The Quests window says "Take the items to {name}." or "Go talk to {name}.". With no room in the bag the reason shows in the box and the quest stays active.

### Quest dialogue readability and NPC action flow — 2026-10-24

Where the text and the buttons are drawn was replaced by the box above (2026-12-29).

The Town NPC panel now uses one compact dialogue/action surface for quests instead of showing quest title, description, level and objective cards inside the NPC panel. Cecilia's offer is two steps: the opening line with `What can you do?`, then the requirements line with `I’ll take the job.`; that final button accepts the quest. Acceptance immediately displays the active-quest dialogue and a single `Ok I'll be back` button, changing to `[Handle items]` when the server confirms every delivery requirement is present. `Ok I'll be back` returns to Cecilia's default greeting; reopening her resumes the active-quest line. Successful turn-in displays a brief completion line and acknowledgement action. Quest details/progress/rewards stay on the Character → Quests tab.

NPC and quest text uses normal 14px Georgia body copy, 10px dialogue labels, and 12px Arial action buttons with separate styling. The text reveals one character every 24ms; clicking while it is being revealed shows the full line immediately. All action buttons remain disabled until the line finishes, and the text cursor returns to `default` afterward. For NPCs with multiple available quest actions—or both a persistent quest action and a legacy dialogue graph—the UI provides a compact action-choice screen instead of mixing all the text together. While `GET /quests/npc/:npcId/interaction` is unresolved, the ordinary `DIALOGUE` and idle greeting surfaces remain hidden; they render only after a successful response confirms there is no quest interaction. Quest titles are never injected into NPC speech or action-button labels; quest names and progress remain in Character → Quests. If interaction loading fails, the default line stays hidden rather than flashing an unrelated greeting. No database, migration, or deployment change was performed.


## Crafting, equipment refinement, global drops and runtime localization — 2026-10-25

- Added Pajé Piatã in Kwaiouá-Taba (Alchemy, ordinary dialogue and vendor; the quest-start action is supplied by the quest framework) and Whitesmith Spitz in Caelum (Blacksmith, refinement and vendor). Pajé inherits William’s configured consumable stock and sells Greater Elixir for 1,200 Gold; Spitz inherits configured Loren stock and adds the Rune and two T1 headpieces. William and existing Town services remain in place.
- Added data-driven alchemy_recipes.json, blacksmith_recipes.json and global_item_drops.json. Alchemy begins with 5 Herbs → 1 Greater Elixir at Level 1; Blacksmith converts 10 Bronze Ore to 1 Bronze Ingot and exposes the specified T2 equipment recipes at Levels 2/3/4/5/7. Bronze Ore is the only gathering resource on Wastelands 0, Wastelands 1 and Menace Hills 2.
- Added persistent Alchemy/Blacksmith level, XP and a shared resumable crafting session via forward-only migration 1800000000000-ProfessionCraftingRefinement.ts. Completion is server-authoritative, reserves ingredients/capacity, serializes on the character queue, and applies persisted randomRollOnCraft attributes. The migration has not been run.
- Shifted six existing elemental boots up one tier and moved their IDs/drop pools/item icon references together. Added neutral Traveler’s Boots (DEF +1 and Move Speed +10). Equipment definitions now carry effective refinement stats and rolled stat modifiers through Character/equipment projections and item tooltips.
- Added independent deterministic global rolls: Bliss Stone 0.501% at monster Level 1, increasing by 0.001 percentage points per level to 0.600% at Level 100; Divine Shard 0.0501%, increasing by 0.0001 percentage points to 0.0600%. Per-item streams use monster/kill/item identity and do not consume the normal-drop RNG stream.
- Added refinement from +0 through +12 with the 100/100/100/90/80/70/60/50/40/30/20/10 success table; one Bliss Stone per valid attempt; optional Divine Shard for +6→+7 through +11→+12; the specified reset/destroy/level-loss outcomes with or without protection; +5 per-level ATK/MATK bonuses for main-hand weapons and +3 per-level for other direct refinable stats; and post-+6 rolled-stat increases. Main-hand tier-1 weapon base ATK/MATK is increased by +3, tier 2 by +10, and tier 3 by +20. The API mutation is transactional and restricted to Spitz in Caelum. Refinement uses per-instance data, preserving other item provenance.
- Added the Level 35 Forest Ancient’s Teardrops quest. The existing item ID/name/sprite remains quest-only and is granted at 35% per Flaming Treant victory only while this quest instance is active, stamped with that quest instance ID. The old ordinary 35% drop is now Charred Treant Bark. Turn-in consumes five matching quest-bound tears atomically and grants 31,630 Character XP plus Grounded Boots without an extra random roll. Quest reward provenance remains blocked from Market, vendor sale, Mail and Storage.
- Added a persisted pt-BR/en-US runtime locale choice and localized NPC/quest/item text fields; catalogue mirrors and new SVGs are synchronized through the existing frontend-data pipeline.
- Verification: canonical catalogue/formula/mirror test, legacy quest and NPC/vendor tests, shared/API/frontend builds, UI asset validation, strict OpenSpec validation and git diff --check are run as part of this change. Dedicated tests for every refinement failure branch, browser-driven locale switching and craft/drop RNG cross-contamination remain outstanding. No migration execution or deployment.

## Pajé Piatã, specialist crafting, item refinement and NPC/quest localization — 2026-10-25

- Added Pajé Piatã to Kwaiouá-Taba with William's current consumable/antidote stock and Greater Elixir at 1,200 Gold. Added Whitesmith Spitz to Caelum with Loren's stock plus T1 Rune and physical/magic headgear. Both reuse the existing NPC portraits; William remains available in his existing towns.
- Added canonical `alchemy_recipes.json`, `blacksmith_recipes.json`, and `global_item_drops.json`, mirrored through the existing frontend-data sync script. Bronze Ore is the sole gathering result on Wastelands 0, Wastelands 1 and Menace Hills 2. The Flaming Treant's ordinary 35% common drop is now Charred Treant Bark; `part_flamingtreant_common` retains its identity as Forest Ancient's Teardrop but is quest-only.
- The Level 35 Forest Ancient quest uses its existing branched offer: asking what Pajé will do with the tears leads to an explanation without automatically accepting; an explicit acceptance choice starts the quest. Existing Portuguese dialogue is the source of truth and must not be rewritten for UI work. The NPC greeting, ordinary dialogue and quest lines share one frontend conversation surface; Pajé retains his Alchemy dialogue choice, while the generic `Nada por enquanto` farewell and duplicate forest-quest dialogue option are omitted because the state-aware quest action is supplied separately. The quest framework must not create generic Talk/Quest menus or a duplicate NPC dialogue panel. The typewriter applies to greetings and all dialogue lines; clicking the speech box reveals the current line immediately, and dialogue/action controls remain hidden until typing finishes. For dialogue NPCs, the localized dialogue node is the source of truth rather than an alternate catalogue greeting. Quest-start and ready-state turn-in CTAs use a distinct gold treatment with hover lift/glow and a warm pressed state; ordinary dialogue buttons remain `#2c1e11`, while Alchemy/Blacksmith/Cooking controls use green. Closing a craft modal preserves the selected NPC and its other actions. The ineligible quest action is omitted. While the quest is active but incomplete, the action is `About the forest ancestors' tears...` and no generic `Eu voltarei`/`I will return` button is shown; once its turn-in requirements are met, the exact action label is `What will you do with those tears? [handle items]`. That button performs the atomic item turn-in/reward transaction immediately, then displays the localized completion line and final player response. Active battle victory rolls remain deterministic and scoped to that quest instance. Exactly five matching tears are consumed transactionally, the reward grants a fixed 31,630 Character XP, and Grounded Boots receives non-tradable quest provenance with no random roll. The Pajé greeting is sourced from `locales.pt-BR.greeting` / `locales.en-US.greeting`; original Portuguese dialogue text is the source of truth.
- Alchemy and Blacksmith now have persisted level/XP and a shared, server-owned crafting session with ingredient/output reservation, cancellation, deadline recovery and atomic completion. Crafted equipment uses its own `randomRollOnCraft` definition and stores its attribute roll on the item instance. Equipment stat projection supports both these attribute rolls and the existing/new `randomRollOnDrop.statsPool/rolls` format without applying either twice.
- Added neutral T1 Traveler's Boots (+1 DEF, +10 Move Speed); shifted Earth/Water boots to T2 (+15 Move Speed), Fire/Shadow to T3 (+30), and Wind/Holy to T4 (+45), updating IDs, requirements, pools and references. The existing root `maps.json` edits and user-provided `randomRollOnCraft` definitions were preserved.
- Added independent deterministic global Bliss Stone and Divine Shard drops, capped at 0.600% and 0.0600% respectively. Refinement is server-authoritative through +12, consumes a Bliss Stone per valid attempt, optionally consumes a Divine Shard from +6 to +11, stores its level with the other item-instance metadata, and applies the configured success/failure outcomes and +7-and-higher roll growth. The UI includes a current/next preview, green gains and a confirmation step for non-guaranteed attempts.
- Added a persisted pt-BR/en-US preference in Settings, locale-aware NPC/catalogue text and quest offer/log/objective/reward labels, and runtime re-rendering without reload. Added SVG item assets and expanded the item manifest/vector-symbol exports; UI asset validation passes.
- Verification completed: shared/API/frontend production builds; strict OpenSpec validation; `git diff --check`; focused tests for Pajé/Spitz/recipe/drop catalogue consistency, the branched quest and fixed reward, `randomRollOnCraft` completion/stat projection/replay safety, equipment stat roll projection, NPC additions, vendor transactions, Storage transfer, and Market/Mail contracts.
- The forward-only migration `1800000000000-ProfessionCraftingRefinement` was created but **not executed**. No deployment or live database mutation was performed. Browser-driven frontend interaction tests and regenerated PNG exports for the newly added SVG-only items remain follow-up verification gaps; translation metadata is covered by a passing completeness test and the running UI uses the validated SVG paths.


## Session loot, batch crafting and refinement workbench — 2026-10-28

- Session Loot is scoped to a single physical map visit. On confirmed arrival at any different map, clear the local session aggregation, including Town-to-Town travel. Do not clear on a failed request, a click that leaves the character on the same map, or a travel intent that has not arrived.
- Alchemy and Blacksmith may craft a batch of 1–99 recipe outputs in one session. The server is authoritative and clamps/validates quantity against unreserved ingredient availability and output inventory capacity. Reserve ingredient quantity multiplied by batch quantity, deliver batch quantity outputs, and award recipe XP multiplied by batch quantity; client quantities are only a request and must not be trusted. Existing shared crafting-session exclusivity, queue lock, transaction and delayed completion semantics remain unchanged.
- Refinement may remain in a modal, but the modal must provide a visible inventory grid of refinable equipment, support click selection and drag-and-drop selection, and present item preview, current/next refinement, chance, failure consequence, protection toggle and stat deltas in a responsive forge/workbench layout. The backend remains authoritative for attempts and inventory mutation.


## Inventory sprite art direction — 2026-10-28

Revised item icons should use clear object silhouettes, defined outlines, high-contrast saturated colors, restrained warm highlights, and only details that remain legible at small inventory sizes. Updated framed and no-frame SVG variants for Traveler's Boots (`equip_shoes_traveler_t1`), Bronze Ore, Bronze Ingot, Meat, Flaming Treant Bark, Rootbound Brute common/rare parts, Giant Mosquito common/rare wing parts, and Giant Mantis common part (purple ink droplet). Common and rare mosquito wings should remain recognizable as paired insect wings, with the rare variant distinguished by iridescent color and finer highlights rather than an unrelated silhouette. Bliss Stone and Divine Shard are explicitly out of scope for this sprite pass.

## Item names, descriptions, and visible categories — 2026-10-28

Every item in items.json must have a human-readable name, stable ID, and useful description; keep the canonical root items.json and apps/frontend/public/data/items.json synchronized. Monster-part names should identify the actual material rather than use generic labels such as “Monster Common Part”. Inventory/item tooltips must show a translated human-readable type label (Equipment, Monster Part, Material, or Consumable) and the item's description. Food items share the Consumable display category while retaining their data type for gameplay behavior. The full catalogue is documented in docs/item-catalog.md.

## Frontend game audio — 2026-10-29

The frontend gameplay audio layer is implemented in `apps/frontend/src/app/shared/game-audio.service.ts`. Region music is keyed by canonical map ID prefix, advances sequentially through named regional tracks, repeats the playlist, and uses fade-out/fade-in transitions on region changes. Short effects are driven by the battle event timeline or successful server responses: monster damage is keyed specifically to `actor === 'monster'` and `target === 'character'`; poison, weapon/skill hits, level-up, food consumption, Bliss Stone/Divine Shard drops, quest acceptance/completion, refinement result, NPC quest dialogue, and Father Marcelus healing each have their assigned effects. `Hit Sound Effect Ragnarok Online.mp3` and `hit_1.mp3` are intentionally unused. Login music must stop when gameplay mounts, and its deferred autoplay retry must not restart it after a successful transition.

### Follow-up audio behavior — 2026-10-29

Interrupted regional music transitions must resolve/cancel their fade cleanly and allow the latest region to start its playlist, including when route progress temporarily passes through the saved town. If the current region remains selected but its audio element is absent or paused, the service attempts recovery. Potion/elixir audio is triggered only after a successful consume response; flee audio is triggered only after a resolved battle confirms a flee cancellation.


## Live battle damage feedback — 2026-10-29

The live battle view renders floating damage numbers from immutable battle queue events, anchored at the Character portrait for `target: character` and the monster sprite for `target: monster`. Numbers rise in an outward parabola and fade; character damage is red, ordinary monster damage white, critical monster damage yellow with a stronger black outline and 60% larger type, general/burn DoT orange, poison dark green, and bleed a brighter distinct red. Each positive damage event gets its own number, including multiple events on one tick; misses and fully absorbed hits (zero HP damage) produce neither a number nor a hit flash. Character-targeted damage briefly flashes the portrait red. Monster-targeted damage briefly flashes the visible sprite pixels white while preserving transparent alpha. Effects are presentation-only, skip historical events on initial view mount, and never infer damage from HP differences or modify battle state.


## Soul Tokens and Oracle respec — 2026-10-29

Soul Tokens belong to the account. Migration `1801300000000-AccountEntitlements` transfers the existing Character balance to its account; a new account starts with 0 ST (since 2026-12-26; before, the first Character brought 1,000). There is no income, trading, mail, vendor or drop path in this release, with one exception: PIX donations. A player can pay by PIX through the Soul Shop and receive Soul Tokens at R$ 1 = 1,000 ST, with bonuses on the larger fixed packages (R$ 10 → 11,000, R$ 25 → 30,000, R$ 50 → 61,500, R$ 100 → 125,000, R$ 500 → 700,000). The credit is automatic, happens once, and only after the server confirms the payment with Mercado Pago; the feature is off unless the operator configures Mercado Pago credentials. ST are not refundable or exchangeable for money. The topbar shows a glowing blue-violet square-holed token icon next to Gold.

The Oracle is declared in `npc_catalog.json` and included in every `type: town` map except Outpost. The API respec endpoint verifies settled Town state and map NPC placement, then uses the BattleService future-combat mutation boundary and a pessimistic Character row lock. It charges 600 Soul Tokens and atomically resets STR/AGI/DEX/VIT/INT/LUK to 5 while refunding the sum of each base attribute above 5 into unspent points. The UI requires confirmation and plays `respec.mp3` only after success. The migration is not run automatically as part of development.


## Game notifications — 2026-10-30

The notification design is character-scoped and event-driven. The API persists discovery acknowledgements plus a single latest pending browser push in `characters.notification_state`; browser subscriptions are stored in `push_subscriptions`. The pending slot is replaced by each new event while delivery is unconfirmed. It has no expiry and there is no replay queue. A Service Worker display receipt clears the slot only when its random ID/token still matches the current pending event. Browser push uses server-side VAPID configuration. Permission is requested only after an explicit user action in Settings. The user has applied migration `1800200000000-GameNotifications` and configured the server VAPID variables; actual browser delivery still needs manual verification.

Native event producers cover transition to a full 50-slot inventory, each discarded Bliss Stone/Divine Shard, one notification per level-up event, and each Market item sale. In-game progression dots cover unspent attributes and mastery points. Gambit Action parameter options mark newly known consumables excluding food and learned active skills; selecting an option acknowledges its stable key immediately. NPC discovery dots use `npc:<npcId>` and clear when the NPC is selected. Revealed Town markers consider only each map's `npcIds`, never fog-covered maps, and exclude generic Storage/Mailbox service entries. Quest availability comes from `/quests/available`, so server level/prerequisite rules determine when a quest can be discovered; a newly eligible quest marks its giver NPC and revealed city even if that NPC was already known. `quest:<questId>` clears on the first quest-specific dialogue/action click, not on acceptance. Mail attention is per-message and derived from authoritative read/attachment state; sent copies do not show unread dots.

The map catalogue models NPC presence with each Town's `npcIds`; it has no separate per-NPC unlock-level field. Quest availability is independently level/prerequisite-gated by QuestService.


### Notification discovery and acknowledgement UI

The frontend loads the character-scoped notification acknowledgement set independently of Web Push permission. Gambit discoveries use stable `gambit:item:<itemId>` and `gambit:skill:<skillId>` keys; only known consumables excluding food and learned active skills are candidates, and selecting the corresponding Action parameter acknowledges the key immediately. NPC discovery uses `npc:<npcId>`; selecting an NPC acknowledges it. Quest discovery uses `quest:<questId>`; the first quest-specific dialogue/action click acknowledges it, not quest acceptance. Mail attention remains derived from authoritative message state: a message needs attention while unread or while an attachment remains uncollected. These acknowledgements are stored on the Character and synchronized through `/notifications/acknowledge`.

## Battle log — forced monster movement

A movement event with reason `violent_shot_push` (legacy) or `push` (V2) represents the target being displaced by the caster. The Battle Log names both: `<Caster> pushes <Target> for ( N ) spaces -->.` (or `<--` from the actual displacement, and singular `space` for one). N is the actual movement, not the final attacker-to-target distance. Other movement events retain their existing actor-based wording.

## Redis connection configuration

All API Redis consumers, including the shared ioredis client, duplicated Socket.IO subscribers and Bull queues, use the same connection configuration. `REDIS_URL` takes precedence and supports `redis://` and TLS-enabled `rediss://` URLs with optional ACL username/password and database path. Alternatively, configure `REDIS_HOST`, `REDIS_PORT`, optional `REDIS_USERNAME`, optional `REDIS_PASSWORD`, and `REDIS_TLS=true` when TLS is required. Local passwordless Redis remains supported. Production must provide credentials matching the Redis server; application code must never log connection secrets.


### Redis protocol compatibility — 2026-11-02 follow-up

The production failure was traced to the ioredis 6 RESP3 handshake: v6 sends HELLO 3 by default, while the existing Redis endpoint previously worked with the RESP2 wire protocol. The shared Redis options now explicitly set protocol: 2, restoring the pre-v6 handshake without requiring new production environment variables. This applies to the shared client, duplicated Socket.IO clients and Bull. Optional credentials/TLS support remains available, but is not required for the existing REDIS_HOST/REDIS_PORT setup.


## Regional music and interaction sound effects — 2026-11-04

GameAudioService selects a playlist by the authoritative current map ID, not by individual numbered map instances. Caetê, Forest Ruins, God's Bridge, Iporá Beach, Kwaiouá Forest, Menace Hills, Outpost, Wastelands and Ancient Aramaia City each use their matching regional track set; existing Iporá Beach, Menace Hills and Wastelands tracks remain part of their playlists. Regional transitions continue to use the existing fade and single-active-music-instance lifecycle. Music and effects are served from apps/frontend/public/assets/sounds/, sourced from project/sons/.

The new_packs/2 interaction effects are presentation-only and play only after successful server operations: Cooking unit completion (foodCooked), an actual Gathering material award (gather), NPC buy/sell, Storage deposit/withdrawal, and Market listing creation. Gathering awards carry an explicit audioCue on the authoritative battle:queueUpdated snapshot; arbitrary inventory updates must not trigger the effect. A single cue represents one server update even if that update catches up multiple completed Gathering cycles, avoiding sound overlap. All effects respect the existing volume/mute settings.


### Responsive world-map viewport and camera bounds — 2026-11-06

The world-map viewport must fill the actual space allocated by the gameplay layout; it must not depend on fixed CSS viewport dimensions or assumed monitor/browser sizes. On desktop, the map receives the remaining height after the sibling chat panel. On narrow/mobile layouts, its height is viewport-relative and remains independently scrollable within the page layout. `MapBoard` measures the rendered viewport width and height and observes element-size changes, including changes caused by layout/container resizing (not only `window.resize`). Camera clamping, initial centering, pointer dragging and wheel zoom use those measured dimensions. When the viewport changes size, preserve the previous world-space center where possible, then clamp to the new bounds. If the viewport is larger than the world at the current zoom, center the world and allow blank space around it; never crop any world edge so it becomes unreachable. The canonical 2295×1989 artwork, 153px tile grid, map coordinates, fog and tile positions remain unchanged.

### Elixir item identity compatibility

The Elixir consumable's stable item ID is `elixir_greater` for compatibility with persisted inventory rows and existing sprite assets. Its player-facing name is `Elixir` in all locales. Alchemy output and NPC vendor stock must reference `elixir_greater`; changing the display name must not change this ID without an explicit data migration covering persisted item references.


### Alchemy progression, tonics and expanded regional gathering — 2026-11-06

Alchemy is divided into two UI categories: **Potions** and **Tonics**. Potions restore only HP/SP and share a 10-second cooldown (`item:potion`). Tonics apply a temporary status and share a 30-second cooldown (`item:tonic`). Cooldowns used during battle are part of the immutable battle projection and must carry into subsequent queued battles; their absolute expiry is committed with the resolved Character. Temporary tonic statuses also carry across queued battles with absolute expiry timestamps.

Canonical potion recipes:
- Elixir: Alchemy Lv. 1, 2 Herbs, restores 300 HP and 230 SP. The existing persisted ID `elixir_greater` remains the stable Elixir ID; `elixir` is retained as a compatibility alias for rows created during the earlier rename attempt.
- Greater Elixir: Alchemy Lv. 2, 4 Herbs, restores 450 HP and 345 SP (`greater_elixir`).
- Mega Elixir: Alchemy Lv. 3, 6 Herbs, restores 600 HP and 460 SP (`mega_elixir`).

Canonical tonic recipes (all last 30 seconds): Fontoura, Lv. 4, 5 Herbs + 1 Ironshroom, +15 DEF; Kombucha, Lv. 4, 5 Herbs + 1 Ashwagandha, +25 MDEF; Haste Shot, Lv. 5, 8 Herbs + 2 Rushroom, doubles Attack Speed; Çapó, Lv. 5, 8 Herbs + 2 Guaraná, doubles CTR. Fairy in a Bottle is crafted at Alchemy Lv. 6 from 30 Herbs + 1 Mystic Dust and appears in the Tonics category, but has a special Upon Death effect rather than a timed buff. It can only be consumed by a Gambit line whose condition is `upon_death`; it restores full HP/SP, clears every current buff/debuff, and consumes one bottle. It is not usable manually outside battle.

`gambit_catalog.json` exposes the self condition `upon_death`. The battle simulator checks it immediately after every lethal character damage source, including direct attacks, status damage and reflected damage. The Fairy revival is part of the deterministic battle log/inventory consumption and must not be implemented as a post-battle rescue.

New gathering materials and exact locations: Rushroom on Kwaiouá Forest 4 and 5; Ironshroom on Kwaiouá Forest 2 and 3 and Iporá Beach 2; Guaraná on Kwaiouá Forest 4 and 6; Ashwagandha on Kwaiouá Forest 0, 1 and 3; Mystic Dust on every Forest Ruins map; Sapupema Leaf on Kwaiouá Forest 1, Iporá Beach 4 and every Caetê map. These materials are added to the relevant map gathering pools alongside Herbs; pool weights must total 100 and map coordinates/monster rosters remain untouched.

Item art is stored in both framed and no-frame SVG folders and registered in `assets/ui/items/manifest.json`. The frontend Alchemy panel filters recipes by the Potions/Tonics category; recipe unlocks, ingredient reservations, crafting completion and inventory capacity remain server-authoritative.


## Gameplay audio channel controls — 2026-11-10

The in-game Sound settings expose three channels: General (master), Effects, and Music. Each channel has an independent volume slider and speaker mute toggle. General scales both effects and music; Effects scales short sound effects; Music scales regional playlists. Each channel's volume and mute state persists independently in browser local storage. The login-screen music control remains independent. Saving a Town plays `new_packs/5/save.mp3` only after the save endpoint succeeds.

## Saved Town guidance — 2026-11-10

The Save Town button exposes localized hover/focus guidance: only one city may be saved, clicking its map tile teleports to it, battle triggers escape attempts before teleport, and death respawns at the saved city. Hovering/focusing the saved Town map tile explains that clicking it teleports there. These are explanations of the existing server-authoritative behavior; no gameplay rules change.

## Animated exploration fog — 2026-11-10

Unrevealed map cells retain their exact square 153px hitbox/grid and existing coordinate/reveal rules. Their visual layer uses slowly moving, rotating and expanding blurred gray cloud shapes that overflow the fog cell into adjacent tile areas, softening square boundaries without changing map interaction or discovery. Respect reduced-motion preferences.


### Giant Spider and Unicorn combat content — 2026-11-10

Added `mon_giantspider` (Lv. 22, aggressive melee) and `mon_unicorn` (Lv. 31, non-aggressive melee) to the canonical monster catalogue. Existing `maps.json` encounter rates and map rosters are intentionally untouched. Spider is fast (82 Move Speed, 4-tick basic interval), has slightly elevated DEF (17), below-average ATK (76), and takes 1.5× fire damage. Its passive Silk Prey rolls 10% on each landed basic attack and applies a separate 20-tick (10-second) Web Pack stack to the Character, capped at five; each stack contributes -10 Attack Speed through the shared status penalty calculation. Unicorn has 100 base MATK, uses Psychic Overload for 3× effective MATK magic damage, and has Channel: each resolved hostile Character skill targeting the Unicorn grants one 40-tick (20-second) Magic Prowess stack, capped at five, each adding +20 effective MATK. The new stackable effects are `web_pack` and `magic_prowess`; each stack owns its own expiry tick and emits the standard status stack/expiry events.

Monster passive skill IDs are declared in each monster's `passiveSkills` and shown with the existing monster skill icon UI. Added catalogue skill descriptions and status descriptions, plus 36×36 bordered SVG icons under `assets/ui/status` and `assets/ui/skill-icons`. New monster-part drop definitions use dedicated item IDs and monster ownership metadata. Unicorn was added to DataService's non-aggressive species allow-list.

Validation: shared battle-engine TypeScript build passed. Full API/frontend builds and deterministic combat scenarios are still to be run after asset integration.


Final validation — 2026-11-10: API production build and frontend production build both pass; shared battle-engine TypeScript build passes. A deterministic simulator sweep across 100 Giant Spider fights observed Web Pack in 35 fights (rolls occur only after landed basic attacks; observed stacks cap at 5). A Unicorn simulator scenario confirmed Channel stack progression 1→5 and Psychic Overload resolution; with five stacks, effective MATK is 200 from base 100, and the logged skill damage is consistent with a 3× MATK magic hit after mitigation/variance. All four new monster-part item icons are present in both framed and no-frame asset folders. Existing Angular initial-bundle and play CSS budget warnings remain (518.33 kB vs 512 kB; play CSS 110 bytes over). No deployment or live database changes.


## Refinement failure protection — 2026-11-10

For attempts from +6→+7, +7→+8 and +8→+9, a failed attempt without a Divine Shard decreases refinement by exactly one level: +6 returns to +5, +7 to +6, and +8 to +7. It must never reset these attempts to +0. When a Divine Shard is used in this band, failure preserves the current refinement level; both materials are consumed. The shared `resolveRefinementFailure()` function is authoritative for this rule, and the preview's failure text must describe the same outcome. Attempts from +9 onward retain their existing rules: without a Divine Shard the equipment is destroyed; with one it survives and loses one level.

The Whitesmith refinement modal displays the current Bliss Stone inventory quantity beside the Divine Shard toggle, using the animated `bliss_stone.apng` item artwork. The count is derived from the current Inventory snapshot; attempt eligibility and material consumption remain server-authoritative.


## Elemental affinity contract (2026-11-21)

Canonical elements are `neutral`, `earth`, `water`, `fire`, `wind`, `holy`, and `shadow`. Legacy `light` normalizes to `holy`; retired Gambit values `ice` and `lightning` normalize to `water` and `wind`. Every skill owns an explicit element; healing/support keep their existing formulas. Damage type (physical, magical, pure) is independent of element. Pure damage bypasses elemental affinity.

Rows are incoming damage elements; columns are the target's defensive affinity:

| Damage / target | Neutral | Earth | Water | Fire | Wind | Holy | Shadow |
|---|---:|---:|---:|---:|---:|---:|---:|
| Neutral | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| Earth | 1 | 0.5 | 1 | 0.75 | 1.5 | 1 | 1 |
| Water | 1 | 1 | 0.5 | 1.5 | 0.75 | 1 | 1 |
| Fire | 1 | 1.5 | 0.75 | 0.5 | 1 | 1 | 1 |
| Wind | 1 | 0.75 | 1.5 | 1 | 0.5 | 1 | 1 |
| Holy | 1 | 1 | 1 | 1 | 1 | 0.5 | 1.5 |
| Shadow | 1 | 1 | 1 | 1 | 1 | 1.5 | 0.5 |

A monster's inherent element defines its basic-attack element and defensive affinity. Player defense defaults to neutral. The six elemental boots grant `fixedStats.elementalAffinity`, replacing `elementalImmunity`; they do not add a second resistance modifier and do not prevent status application. Their other stats, item IDs and rolls retain their current catalogue values. Existing owned boots obtain their affinity from the catalogue, disregarding stale immunity metadata in instances. Legacy catalogue immunity fields are interpreted as the equivalent affinity.

Display resistance per incoming element as `(1 - affinityMultiplier) * 100`. Earth boots therefore show Earth +50%, Fire -50%, Wind +25%, and Water/Holy/Shadow 0%. The Attributes window's Stats show all six values, including zero and negative values. Item tooltips show affinity and its nonzero resistance profile. Replacement comparisons use signed percentage-point deltas for the entire profile, including removing a vulnerability when switching to neutral boots. The displayed values describe the matrix and MUST NOT be applied again as independent mitigation.

Weapon enchantment affects only basic attacks, not defense or skill elements. Resolve instance `enchantedElement` (or legacy instance `element`) before catalogue `element`, defaulting to neutral. Preserve the existing combined dual-hand strike and its one hit/crit roll: the effective secondary-hand ATK fraction uses that hand's element; base ATK and the remaining fraction use the primary element. DEF/MDEF is evaluated once for the combined strike, then the weighted affinity multiplier, then existing direct-damage variance/rounding. Skills use their own element regardless of the caster's or weapon's element. `foe_element_weak` consults the same matrix.

Approved monster affinities:
- Neutral: Slime, Field Bat, Mutant Bee, Dire Wolf, Mudflat Crocodile, Needleback Stalker, Giant Spider, Dune Raider, Venom Viper, Bandit, Giant Carapanã (`mon_giantmosquito`), Kwaiouá Ranger, Giant Mantis, Moonleaf Arcanist, Broken Sentinel.
- Earth: Thornsprout, Mudcrawler, Gravelhorn, Sand Scorpion, Ridgebreaker, Rootbound Brute, Sacred Forest Guardian, Aramaian Warden.
- Water: Saltfang Crab. Fire: Cinder Golem, Flaming Treant (Earth until 2026-12-23). Wind: Mirage Stalker.
- Holy: Unicorn, Arcane Wisp. Shadow: Ruins Guardian, Bone Knight, Wailing Wraith.

This replaces the old per-species elemental resistance/multiplier lists, including Thornsprout's former 2x fire weakness, Giant Spider's former fire weakness and Flaming Treant's fire immunity. Weapon-category and melee/ranged/magic damage-taken modifiers remain separate.

Burn is defined in `status_effects.json`: `element: fire`, `damageType: magical`, `burnDamage: source_matk_div_5`, `statusDurationTicks: 50`, `damageIntervalTicks: 10`, one stack and refresh on reapplication. At 500 ms per tick this means 25-second duration and five-second tick intervals. Expiration retains the existing before-actions ordering. Capture effective source MATK / 5 when applying Burn; each damage tick uses current target MDEF, affinity and any applicable magic barrier. Fire Ball/Fire Blast retain their own 5%/50% proc chances but no longer own Burn duration, cadence or formula. Legacy carried Burn instances with missing damage type/element resolve as magical/fire. Persist periodic damage deadlines as absolute `nextDamageAt`, converting them into battle-relative ticks on the next encounter, while retaining source and captured potency.

#### Monster behaviour (2026-12-23)

- **Reactions** are data on a passive monster skill (`reaction` in `skill_trees.json`): trigger `basic_hit` (the owner's basic attack landed), `damaged` (the owner took direct damage), `drain` (its basic attack did damage), `opening` (its first basic hit on each foe), `skill_aimed` (a foe's skill was aimed at it) or `afflicted` (a listed status landed on it), chance, cooldown, distance and damage type limits, and what happens (a status, a pull, a heal, damage returned). A worn essence brings the same kind of data in the snapshot (`essence.reactions`), so monsters and players share one path. They work while the owner is stunned. Damage ticks, reflected damage, area splash, a killing blow and another reaction never trigger one; only a `drain` also heals on the killing blow.
  - **Sticky Mud** (Mudcrawler): each basic hit, 50% for -10 Attack Speed for 10 seconds, up to 5 stacks.
  - **Silk Snare** (Giant Spider): hit from 2 or more cells away, 20% to pull the attacker beside it, at most once every 10 seconds. A pull interrupts a cast, but today that has no effect in practice: the pull answers the attacker's own blow, so their cast has already resolved when it happens. With no free cell beside the spider nothing happens and no cooldown is spent.
  - **Greater Poison** (Venom Viper): on a physical blow from the next cell, 15% to poison the attacker: 95 magic damage every 5 seconds for 30 seconds (6 hits). Bows are not safe, because the Viper walks up to them.
  - **Lifesteal** (Giant Carapanã): its basic attacks heal it for 10% of the damage they do.
  - **Spines** (Needleback Stalker): whoever lands a melee basic attack on it takes 20% of its current DEF as pure damage, once per attack.
  - **Physical Reflection** (Broken Sentinel): disarmed, silenced or blinded, it returns 30% of the physical damage it takes for 15 seconds. Returned damage is never returned again. Battles frozen before 2026-12-23 react only to Disarm.
- **Monsters that flee:** Bandit below 10% HP and Kwaiouá Ranger below 15%, once per fight. They prepare for 8 seconds (16 ticks) and do nothing else meanwhile; stun (Violent Shot's one tick included), silence or being moved cancels it. The Gambit condition `foe_casting` sees the preparation, so a line like "Foe is casting -> Throatchaser" can stop it. The roll at the end is the player's own flee formula, with the current slows of both sides. An escaped monster gives nothing: no XP, drop, quest, mastery or kill count. The other enemies keep fighting, and the battle still counts as a win.
- **Root (2026-12-24):** a debuff that holds the feet: Move Speed 0 in the fight. Its owner takes no step (approach, retreat, charge) and cannot use Blink Strike, which the Gambit skips and which fizzles with no SP if the roots come during its cast. It still attacks whoever is in reach, casts and uses items, and Root interrupts nothing. Blink, a teleport, works and the roots go with it; Shadow Step hides without the steps back. Others still push and pull it. Whoever is rooted fails to flee: a monster's escape and a player's flee have 0%, and in a party one living member held holds everyone. The System feed says why. It crosses to the next fight with the time it has left, like other timed statuses, and does not change travel time or the dodge between fights.
- **Ranks and immunities (2026-12-24):** a monster may have `rank` in `monsters.json`: `miniboss` or `boss`. None has one yet, and a raid companion is an ordinary monster. `battle-engine/ranks.ts` is the only table.
  - Mini-boss: immune to Time Rune, Necromastery, Steal, Pickpocket, push and pull.
  - Boss: all of that, plus Stun, Root, Silence, Disarm and Provoke. Slow, Heavy Slow, Freeze and Blind last half, rounded up to a tick. Execute does half damage.
  - A blow still does its damage and "Immune" shows over the target. The Gambit skips a skill or item that would do nothing else (Steal, a soul, a pure status).
- **Endless fights (2026-12-24):** a grind fight, solo or party, still going after 15 minutes (1,800 ticks) ends there: every living monster flees, whatever holds it. It follows the rule above for escaped monsters: what fled pays nothing, what died before pays as usual, a living thief keeps what it stole, and the character or party goes on in the stance it was in. The limit is `foesFleeAtTick` in the battle input, so fights frozen before replay as they were. Tournaments keep their sudden death.
- **Rootbound Brute** uses Rage when no attack line can act (`cannot_attack`), for example under Disarm; Rage removes debuffs.
- **Moonleaf Arcanist** casts Moonhush (2 seconds, range 7) on a target without Silence: 50% to silence for 5 seconds, 20 second cooldown.

Flaming Treant is Fire: Fire deals half damage to it and Water 50% more. Its `monster_skill_flaming_pound` passive, Flaming Pound, has a 30% seeded chance after each landed basic attack against a surviving target to apply canonical Burn and Heavy Slow (-70 Move Speed) together, both for 25 seconds. Heavy Slow does not add up with Slow: only the stronger one counts. It cannot proc on a miss, active skill or periodic tick; it does not consume an action, cast or Gambit. The physical/Fire basic strike and magical/Fire Burn remain distinct. Register the passive through `passiveSkills`, with its established skill icon/tooltip presentation and source attribution in status events.

New immutable encounter inputs carry `elementalRulesVersion: 1`. Replays of stored V2 inputs without this marker retain pre-change elemental rules. Solo FLEE uses the stored `v2Input` where available instead of rebuilding an encounter from current catalogues.


## Combat timer HUD — 2026-11-22

Character Status, the Grind target and each ally below HP/SP in Group share 28 × 28 px icons. Buffs have green borders and debuffs red; each shows remaining seconds rounded up, with stacks in the tooltip. Effects without an expiry remain until removed and show no invented duration. Skills use white borders; items gray. Their icons appear only while the authoritative cooldown is active, using a dark clockwise radial sweep, and disappear at zero. Potions, tonics and super tonics each use one category icon for their existing independent shared cooldowns (10, 30 and 60 seconds). Cast start/fizzle never initiates a cooldown. Visible events, effective encounter definitions and persistent absolute deadlines govern display, including Group actor identity and target changes. No combat decisions are simulated by the client.

## Violent Shot to the row boundary — 2026-11-23

New solo and group V2 encounters use the ten-column arena. Violent Shot pushes the living target away from the caster as far as reachable on the target's current row, stopping at the boundary or the first occupied square; it never changes rows or crosses another living unit. At opposite column endpoints there are eight empty slots (nine column steps including the target's final occupied slot). The displacement itself depends on the target's starting position and the caster's side; it is not a fixed eight-slot movement. An already blocked/edge target generates no fake movement or successful-push slow. Damage and the existing slow after actual displacement are unchanged.

**Mini stun (2026-12-29):** whoever takes the hit of Violent Shot is stunned for 1 tick (`effect.miniStunTicks`), pushed or not, so it loses its cast or its escape even at the edge of the row, where solo monsters start. A longer Stun already on the target stays as it is; a unit immune to Stun is not interrupted. Frozen skill definitions without the field replay as before.

The canonical skill stores `effect.pushToRowEnd: true` and maximum empty-space `targetDistance: 8`, with matching description and frontend catalogue. V2 frozen inputs without the new flag retain their original target distance and deterministic replay. The legacy eight-position executor remains unchanged for historical compatibility; live solo uses the V2 solo adapter and the same executor as group. This newer contract supersedes the old positional section for new V2 encounters.

When Violent Shot caster and target occupy the same column on different rows, new skill definitions set `sameColumnPushToNearestEdge: true`: columns 0–4 push left towards column 0; columns 5–9 push right towards column 9. The target stays on its own row and still stops before an occupied square. Frozen definitions without this flag preserve their prior equal-column direction, including earlier row-end pushes.

### Staff/Rod rebalance — 2026-12-09

Current skill catalogue supersedes earlier Light Wisp formulas: Fire Ball/Fire Blast base casts are 5/8 seconds. Rod starts with Light of Heaven (rank 1 is the prerequisite for Light Wisp since 2026-12-23). Light Wisp deals half Magic Attack plus 20 per rank with a 6-second base cast and no SP-derived damage bonus. Light of Heaven has a base cast of 2/2.5/3/3.5/4 seconds by rank (since 2026-12-26), zero cooldown at every rank, and costs 30 SP per rank. Its healing remains 50 per rank plus 1% of the target maximum HP per complete 20 caster MATK. CTR reduces effective cast duration. The one-time Rod-only allocation reset preserves all mastery levels and XP, refunds spent Rod points, and keeps saved Gambits with a missing-skill warning. Historical snapshots retain their original Light Wisp coefficients. See docs/deployment/2026-12-09-rod-balance.md for the stopped-consumer rollout.

### Comparative tooltips and Gambit skill levels — 2026-12-09

Skill cards describe effects in natural English/Portuguese, compare ranks with selected/pending highlights, and consistently show labelled SP, cooldown (including zero), base cast time and range. All floating item/status/crafting/skill overlays share responsive width and viewport height limits. Monster skills retain their own effect descriptions.

Use Skill offers `Skill name lv X` for each learned active rank. New actions persist integer `params.skillRank`; server writes and deferred intent application validate the owner mastery. Combat resolves cost and rank-dependent effects per action without changing learned passives; cooldown remains shared by skill ID. New cast/action events retain the used rank. Explicit unavailable ranks remain visible and warned, and combat skips them. Legacy actions without a selected rank keep their learned-rank behavior. Gambit JSON needs no schema migration. See docs/validation/2026-12-09-skills-tooltips-ranks.md for verification and existing test limitations.

Tooltip follow-up (2026-12-09): opening a new floating tooltip immediately closes the prior one and cancels its pending positioning/refresh work; only one overlay may be visible across item/skill/status/crafting anchors. Preserve pointer handoff to scroll the active tooltip. Healing tooltip copy explains the missing-HP cap but omits the Shadow damage interaction; combat rules remain unchanged.


## Account Cash Shop, emblems and town polish — 2026-12-11

The Cash Shop is available from the play navigation on every map. Account-owned permanent expansions cost 5,000 ST per +5 Inventory slots (50 to 80), 5,000 ST per +5 Warehouse slots (15 to 40), or 2,000 ST per +1 Gambit page (3 to 25). Name changes cost 25,000 ST and obey creation validation and the language filter; hair and hair-colour changes cost 10,000 ST and cannot modify other appearance fields. Failed, invalid, unchanged or duplicate-retried requests do not charge. Purchases are immediately effective, server-authoritative, idempotent and atomic with their debit. The Oracle still costs 600 ST from this same account wallet.

Accounts with an existing Character at migration receive the Pre-Alpha Troop emblem; that Character has it selected. Owned emblems survive Character deletion, and each Character can select an owned emblem or none. The emblem appears beside names in town and grind, with localized origin tooltips in the Character Emblems tab and selected-player card.

Manual town movement resumes wandering 30 seconds after arrival. AutoParty remains opted in but is suspended in town and during travel; pending automatic invitations are cancelled at movement boundaries, and existing automatic town parties dissolve at a safe boundary. A departing member leaves an automatic party; at least two remaining members stay together and a new leader is selected if necessary. Manual parties are unchanged. Cooking, alchemy and blacksmith progress stays visible while recipes scroll.

## Tournament: Grind Mastery and the preparation showcase — 2026-12-15

Supersedes the randomized-Mastery rule of `docs/superpowers/specs/2026-12-12-tournament-alpha-design.md`. A player fights a tournament with the Mastery they have in the Grind. For each category, level and skill ranks come from `weapon_proficiencies` (`level`, `skillRanks`), and unspent points stay unspent. Ranks follow the Grind battle snapshot rule: only skills still in the category's tree count, floored at 0. The Mastery is read at the draw and again whenever the player saves or locks the preparation, and at its close for anyone who has not locked. From then on it is frozen with the rest of the build for the whole tournament, title defenses included. Tournament Gambit alerts and default Gambits use this Mastery. BOTs have no Grind and keep a seeded random Mastery (level 10 in their weapon's category). The rule applies from the next draw. A tournament already drawn but still in preparation when the rule ships switches each unlocked player to the Grind Mastery at their next save or at the close; fighters who had already locked, and tournaments past preparation, keep their rolled Mastery.

During preparation, the showcase beside the chat shows every fighter geared. Allies show their live build. Opponents show the gear they had at the draw: their saved tournament setup or, without one, their Grind equipment. The API exposes only slot and item id for it, and changes made during preparation stay hidden until it closes. Fighters with no weapon are marked with a clenched-fist "Unarmed" icon in the same line style as the weapon-type icons. Design: `docs/superpowers/specs/2026-12-15-arena-polish-design.md`.

BOTs wear a base Scholar's Tunic (`equip_body_magic_t1`, no rolled attribute) besides their weapon. Each fighter card shows "Gear influence": the rolled equipment attributes the tournament reserves inside the 490-point pool (fixed item bonuses are cleared for tournament clones), under the same visibility rule as the gear.

New tournament battles (`tournamentRulesVersion: 2`) have 240 s of normal time, shown as a countdown on the arena; then "Sudden death" counts the extra time. Light follows the battle clock: noon until 90 s, sunset to 150 s, moonlit night with torches round the ring's edge to 210 s, dawn to 240 s, and daylight through sudden death. In sudden death, bombs thrown from the stands land on seeded random cells: the first 1 s after it starts, the next after 28, 14, 7, 4 and 2 s, then one every second. Each blinks faster and faster for 3 s, then deals 350 pure damage to every living fighter in the 3×3 area around it, allies included, and pushes each of them 2 cells straight away from its centre (a seeded direction for the centre cell), stopping at the grid's edge or another fighter; the push interrupts a cast. A bomb also blows up on an empty area, and none is thrown once the match is over. If one blast knocks out the last fighters of both teams, the tournament's mutual-defeat restart applies, as for any other simultaneous wipe. Version 1 battles keep the former rule: 300 s, then alternating lightning. The ring is exactly the 10×10 battle grid.

## Teleporter, quest guide, hunt speech and account protection — 2026-12-26

The Teleporter stands by a magic stone in Caelum, Sierra and Kwaiouá Taba. For 2,500 gold she sends a character at once along two routes, both ways: Caelum ↔ Sierra and Sierra ↔ Kwaiouá. She takes one person at a time: whoever is in a party, manual or automatic, leaves it by going. She only sends a character to a town it has already been to (`discoveredMapIds`): the first time is on foot. The panel shows the others locked. Everyone in a town hears an arrival; arrivals within 700 ms make one sound.

Over an NPC's head: a yellow "!" is a quest to take, a grey "!" one under way that cannot be handed in yet, a yellow "?" one ready to hand in. The quest guide left of the round buttons lists the quests under way with live counts. At any level, a character who never owned a main-hand weapon sees the first goal: save for a weapon by selling monster parts. From level 3, a tip sends the player to Cecilia if her quest was not taken.

In a hunt, party members and monsters say short lines at moments of the fight. People talk; beasts, insects, plants and golems make their sounds. Lines never change the battle.

Sign-up, login and password recovery ask for a Cloudflare Turnstile answer when its keys are configured. Signing out ends the session on the server.

## Bestiary, battle history and language — 2026-12-30

### Bestiary
- Page `/play/bestiary` (`/bestiary` goes there), side panels in place. It lists the monsters the character has fought, weakest first, and says how many there are to find: those that live on some map.
- Kills are counted per character and monster and stop at five. In a party every member of the winning side gets the kill; the second monster of a raid counts for itself; a monster that got away only counts as met.
- What each kill tells: **met** name, level and lore; **1** where it lives; **2** what it drops; **3** element and temper; **4** every attribute and its skills; **5** the chances to appear and to drop. The rest reads `????` with how many kills are missing.
- One search field, without accents or capitals: by the monster's name, or by an item of a monster whose drops are already known. A single result opens its page.
- A battle that ends updates the open page.
- Seasons (planned): new monsters come with a season, and a finished season Bestiary will give an emblem.

### Battle history
- 30 finished battles per character, solo and party. Older ones are deleted after a battle ends. Battles the character fled from are not listed and do not take a place.

### Language
- The whole game is in pt-BR and en-US, names included: items, monsters, maps, skills, statuses, quests, NPCs. Attribute abbreviations (ATK, MDEF…), Slime, Gambit, Soul Tokens and people's names stay. Every monster has a line of lore in both.
- The Market search accepts the name in either language.

### Windows, bag and Storage
- Game windows show only on Play (`/play/grind`) and come back where they were.
- The bag: 50/60/70/80 slots in 5/6/7/8 columns of ten; 55/65/75 in five columns, scrolling when the screen is short. Storage items can be dragged to another slot and sorted.

### Notifications by type
- Each kind of push has its switch. A new kind starts on. Party invitations and friend requests also push, only to who is online with the game out of sight, and only while the invitation is open.

### Sound and light
- A critical hit and a miss have a sound of their own. Going up a level lights a golden pillar with the new level on the portrait, in the arena and in town, for whoever is near.
