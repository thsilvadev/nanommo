# Ambiente dev local em um comando — design

Data: 2026-12-08 · Status: aprovado pelo Thiago

## Intenção

Hoje o Thiago testa tudo em produção. Ele quer subir o jogo inteiro localmente com um comando, num mundo limpo e reproduzível, com contas prontas (uma GM), sem depender de email, Google ou push. Mínimo: comandos GM novos ficam para depois.

## Decisões

- **Mundo limpo com seeds** (não cópia de produção).
- **Esquema base via `pg_dump --schema-only` da produção.** As 35 migrations só alteram as tabelas base (`users`, `characters`, `inventory`…), que nasceram com `synchronize: true` e nunca tiveram migration. Gerar pelas entidades perderia as triggers e funções criadas por migrations (`record_character_map_arrival`, `check_party_deadline_at_commit`). O dump é só leitura e não traz dados de jogadores: só a estrutura e as linhas da tabela `migrations`.
- **Coleta automática** por `ssh idlelords` (o mesmo alias de `scripts/fetch-server-logs.sh`), sem `scp` manual.

## Abordagens consideradas para o esquema

| | Como | Trade-off | |
|---|---|---|---|
| A | TypeORM gera pelas entidades + script com o SQL extra das migrations | Não depende do servidor; diverge em silêncio quando alguém esquece um SQL extra | descartada |
| **B** | Foto do esquema de produção versionada + migrations novas por cima | Exato; um comando SSH, só leitura, de vez em quando | **escolhida** |
| C | Entidades + rodar todas as migrations | Impossível: as migrations recriam colunas que já existem | descartada |

## O que o comando faz: `pnpm dev:local [--reset] [--refresh-schema]`

1. Carrega `.env.development` (versionado; só valores de dev, sem segredos) no ambiente do processo. A variável `NANOMMO_ENV_FILE=.env.development` faz os três leitores de `.env` (`app.module.ts`, `database/data-source.ts`, `config/battle-runtime.config.ts`) lerem esse arquivo em vez do `.env` da raiz. Isso impede que as chaves de SMTP e Google do `.env` real vazem para o ambiente local.
2. `docker compose -f docker-compose.dev.yml up -d --wait`: Postgres 16 em `localhost:5433` e Redis 7 em `localhost:6380` (portas diferentes, para não colidir com nada local), com volume próprio e sem a rede externa da produção.
3. Se `apps/api/src/database/dev-schema.sql` não existe ou se foi passado `--refresh-schema`: executa `scripts/dev/fetch-prod-schema.sh`.
4. Se o banco local não tem a tabela `users` ou se foi passado `--reset`:
   - recria o schema `public` e restaura a foto;
   - marca o banco como "precisa de seed".
5. Builda o `shared` e roda `db:migrate` (com as flags de manutenção que o runner exige), aplicando só as migrations mais novas que a foto.
6. Sobe a API (`nest start --watch`, cwd `apps/api`, `:3000`) e o frontend (`ng serve`, `:4200`) juntos, com prefixo nos logs. O Ctrl+C derruba os dois.
7. Se precisa de seed: espera a API responder e cria as 5 contas pela API real.

**Proteção:** reset, restore e seed abortam se `DB_HOST` não for `localhost`/`127.0.0.1`.

## Seeds

Senha `dev12345` para todas, email confirmado, personagem criado com aparência padrão:

| Email | Personagem | Papel |
|---|---|---|
| gm@dev.test | GameMaster | gm |
| p1@dev.test … p4@dev.test | Player1 … Player4 | player |

Fluxo: `POST /auth/register` (o limite é 5 por minuto, exatamente 5 contas), depois SQL `UPDATE users SET "emailVerified"=true, role=…` e então `POST /characters` com o token devolvido. Usa o código real de criação, então os personagens ganham o kit inicial e a gambit always → attack.

## Não-objetivos

Comandos GM novos, cópia de dados de produção, mexer no `docker-compose.yml` de produção, Windows.

## Deixado para quem constrói

Formato do prefixo dos logs, mensagens de progresso, timeout de espera da API.
