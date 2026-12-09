# Ambiente dev local em um comando — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `pnpm dev:local` sobe Postgres/Redis em Docker, restaura o esquema de produção (coletado por SSH quando falta), aplica migrations novas, sobe a API e o frontend e cria 5 contas seed.

**Architecture:** Um orquestrador Node (`scripts/dev/dev-local.js`) com helpers puros testáveis (`scripts/dev/dev-lib.js`), um script bash de coleta do esquema e um `docker-compose.dev.yml`. A API ganha a variável `NANOMMO_ENV_FILE` para trocar o `.env` lido pelos seus três leitores.

**Tech Stack:** Node ≥20 (`node:test`, `child_process`, `fetch`), bash + ssh, Docker Compose, Postgres 16, Redis 7.

**Spec:** `docs/superpowers/specs/2026-12-08-local-dev-environment-design.md`

## Global Constraints

- Postgres local em `localhost:5434`, Redis em `localhost:6380`; banco `nanommo_dev`, usuário `nanommo`, senha `nanommo_dev_password`.
- Contas: `gm@dev.test`/`GameMaster` (gm) e `p1..p4@dev.test`/`Player1..Player4` (player), senha `dev12345`.
- Reset, restore e seed abortam se `DB_HOST` não for `localhost` nem `127.0.0.1`.
- O dump é `--schema-only --no-owner --no-privileges`, mais `--data-only --table=migrations`. Nunca outros dados.
- O SSH usa o alias de `NANOMMO_SSH`, padrão `idlelords`. No servidor: `cd ~/nanommo && docker compose exec -T db …`.
- Não alterar `docker-compose.yml` de produção.

## Review Focus

1. **Seed rodando contra um banco que não é local** → aborta antes de qualquer escrita (teste `assertLocalDb` na Task 2).
2. **Re-rodar o seed com as contas já existentes** (409 no register) → pula a conta sem falhar (tratado na Task 3; o teste `planSeed` cobre a lista).
3. **`.env` da raiz com SMTP/Google reais** → ignorado quando `NANOMMO_ENV_FILE` está definido (teste de contrato na Task 1).
4. **Flags desconhecidas ou combinadas** (`--reset --refresh-schema`) → ambas valem; desconhecida = erro (teste `parseFlags` na Task 2).
5. **SSH indisponível na primeira execução** → mensagem clara dizendo como rodar `scripts/dev/fetch-prod-schema.sh` à mão; nada é apagado.

---

### Task 1: `NANOMMO_ENV_FILE` na API

**Files:**
- Modify: `apps/api/src/app.module.ts` (`envFilePath`), `apps/api/src/database/data-source.ts` (`envCandidates`), `apps/api/src/config/battle-runtime.config.ts` (candidatos de `.env`)
- Test: `apps/api/test/dev-env-file.test.js` (teste de contrato de fonte, estilo do repositório, executado com `node`)

- [ ] Teste: cada um dos três arquivos referencia `process.env.NANOMMO_ENV_FILE` e o usa **antes** do candidato `.env` padrão. Regex sobre a fonte, ex. `/NANOMMO_ENV_FILE/` e a ordem dos índices.
- [ ] `node apps/api/test/dev-env-file.test.js` → FAIL.
- [ ] Implementar: quando a variável está definida, ela é resolvida relativa à raiz do repositório (absoluta se já for absoluta) e é o **único** arquivo lido. Sem ela, nada muda.
- [ ] Rodar → PASS; `pnpm --filter @nanommo/api build` → OK.
- [ ] Commit `feat(dev): NANOMMO_ENV_FILE escolhe o .env lido pela API`.

### Task 2: helpers puros + `.env.development` + compose

**Files:**
- Create: `scripts/dev/dev-lib.js`, `scripts/dev/dev-lib.test.js`, `.env.development`, `docker-compose.dev.yml`
- Modify: `.gitignore` (garantir que `.env.development` **não** é ignorado; `.env` continua ignorado)

**Interfaces (CommonJS):**
- `parseFlags(argv: string[]) -> { reset: boolean, refreshSchema: boolean }`; lança erro em flag desconhecida.
- `parseEnvFile(text: string) -> Record<string,string>` (linhas `K=V`, ignora `#` e linhas vazias, remove aspas simples/duplas externas).
- `assertLocalDb(env) -> void`; lança `Error(/refusing.*DB_HOST/i)` se `env.DB_HOST` não está em `['localhost','127.0.0.1']`.
- `SEED_ACCOUNTS: Array<{ email, password, name, role: 'gm'|'player' }>` com os 5 valores das Global Constraints.

- [ ] Testes `node:test`:
  - `parseFlags(['--reset','--refresh-schema'])` deep-equals `{reset:true,refreshSchema:true}`; `parseFlags(['--x'])` lança erro.
  - `parseEnvFile('A=1\n# c\n\nB="x y"\n')` deep-equals `{A:'1',B:'x y'}`.
  - `assertLocalDb({DB_HOST:'177.53.148.235'})` lança; `assertLocalDb({DB_HOST:'localhost'})` não lança.
  - `SEED_ACCOUNTS.length === 5`, exatamente 1 `gm`, todos os nomes casam com `/^[a-zA-Z0-9]{3,16}$/`.
- [ ] `node --test scripts/dev/*.test.js` → FAIL; implementar; → PASS.
- [ ] `.env.development`:
  - `NODE_ENV=development`, `PORT=3000`;
  - `DB_HOST=localhost`, `DB_PORT=5434`, `DB_USER`/`DB_PASSWORD`/`DB_NAME` conforme as constraints, `POSTGRES_*` iguais;
  - `REDIS_HOST=localhost`, `REDIS_PORT=6380`;
  - `JWT_SECRET=dev-only-not-secret`;
  - `BATTLE_TICK_DURATION_MS=500`, `BATTLE_RESOLVE_CONCURRENCY=4`, `BATTLE_QUEUE_CONCURRENCY=2`, `WORLD_ACTIVITY_CONCURRENCY=1`, `BATTLE_TICKRATE_500MS_CUTOVER_COMPLETE=true`, `CHARACTER_3D_CUTOVER_COMPLETE=true`;
  - `CORS_ORIGIN=http://localhost:4200`, `FRONTEND_URL=http://localhost:4200`, `API_URL=http://localhost:3000`;
  - comentário no topo: "sem SMTP/Google/VAPID de propósito".
- [ ] `docker-compose.dev.yml`: `name: nanommo-dev`; `db` postgres:16-alpine `5434:5432` com healthcheck `pg_isready` e volume `nanommo-dev-pg`; `redis` redis:7-alpine `6380:6379` com healthcheck `redis-cli ping`. Sem senha no Redis e sem rede externa.
- [ ] Commit `feat(dev): env de desenvolvimento, compose local e helpers`.

### Task 3: coleta do esquema, orquestrador e seed

**Files:**
- Create: `scripts/dev/fetch-prod-schema.sh`, `scripts/dev/dev-local.js`, `scripts/dev/seed.js`, `apps/api/src/database/dev-schema.sql` (gerado)
- Modify: `package.json` raiz (`"dev:local": "node scripts/dev/dev-local.js"`)

**Interfaces:**
- `fetch-prod-schema.sh`: escreve `apps/api/src/database/dev-schema.sql` de forma atômica (arquivo temporário, depois `mv` só em caso de sucesso). Cabeçalho comentado com a data e "schema only, no player data".
- `seed.js`, exporta `seed({ apiUrl, psql }) -> Promise<void>`. Para cada conta:
  1. `POST /auth/register`; se a resposta for 409 ou "already", pula a conta;
  2. `psql` com `UPDATE users SET "emailVerified"=true, role=$role WHERE email=$email`;
  3. `POST /characters` com `{name, dominantHand:'right', sex, heightCm:175, appearance: defaultAppearance()}` (de `packages/shared/dist`) e Bearer token.
- `dev-local.js`: segue os passos 1–7 do spec, com `psql` via `docker compose -f docker-compose.dev.yml exec -T db psql -U nanommo -d nanommo_dev`. Migrations com `BATTLE_QUEUE_MAINTENANCE_ONLY=true CONFIRM_QUEUE_CONSUMERS_STOPPED=1 pnpm --filter @nanommo/api db:migrate`. A API sobe com `pnpm --filter @nanommo/api dev` (o pnpm --filter roda no diretório do pacote) e o frontend com `pnpm --filter @nanommo/frontend start`; os logs saem prefixados com `[api]` e `[web]`. Espera a API até 180 s (`GET /` com qualquer status HTTP) antes do seed. SIGINT encerra os dois filhos.

- [ ] Rodar `scripts/dev/fetch-prod-schema.sh` (só leitura em produção). Conferir:
  - o arquivo tem `CREATE TABLE public.users`, `CREATE FUNCTION public.record_character_map_arrival` e `INSERT INTO public.migrations` / `COPY public.migrations`;
  - **não** tem `COPY public.users`.
- [ ] Docker ativo → `pnpm dev:local --reset`. Esperado:
  - migrations "No migrations are pending" ou aplicadas;
  - `[api]` e `[web]` no ar e seed "5 accounts ready".
- [ ] Verificação: `POST /auth/login {identifier:'gm@dev.test', password:'dev12345'}` → 200; `SELECT role FROM users WHERE email='gm@dev.test'` → `gm`; `SELECT count(*) FROM characters` → 5.
- [ ] Rodar `pnpm dev:local` de novo, sem `--reset`: não refaz o restore e não duplica contas.
- [ ] Docs: seção "Rodando localmente" em `docs/local-dev.md` (o que o comando faz, flags, contas, como renovar o esquema) e uma entrada em `STATUS.md`.
- [ ] Commit `feat(dev): pnpm dev:local sobe o jogo local com esquema de produção e seeds`.
