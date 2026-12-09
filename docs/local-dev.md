# Rodando o jogo localmente

```bash
pnpm install          # uma vez
pnpm dev:local        # sobe tudo; Ctrl+C derruba API e frontend
```

Requisitos: Docker rodando (Docker Desktop) e, **só na primeira vez**, acesso a `ssh idlelords` para buscar a foto do esquema.

Quando aparecer `✔ Ready`, abra http://localhost:4200.

## Contas

Todas com senha `dev12345`, email já confirmado e personagem pronto:

| Email | Personagem | Papel |
|---|---|---|
| gm@dev.test | GameMaster | GM (comandos `/` no chat; `/gm-help` lista) |
| p1@dev.test … p4@dev.test | Player1 … Player4 | jogador |

Para testar party, mercado ou chat entre contas, use uma janela anônima ou outro navegador para a segunda conta.

## O que o comando faz

1. Lê `.env.development` (versionado, só valores de dev). A variável `NANOMMO_ENV_FILE` faz a API ignorar o seu `.env` real, então SMTP, Google e push ficam desligados localmente. Os erros "Cannot send email" no log são esperados.
2. Sobe Postgres (`localhost:5434`) e Redis (`localhost:6380`) com `docker-compose.dev.yml`, independente do compose de produção.
3. Se `apps/api/src/database/dev-schema.sql` não existe, busca a foto do esquema de produção (`scripts/dev/fetch-prod-schema.sh`). Ela traz **só a estrutura**, sem nenhum dado de jogador; é só leitura no servidor.
4. Se o banco está vazio, restaura a foto.
5. Aplica as migrations mais novas que a foto, com o mesmo runner da produção.
6. Sobe a API (`:3000`, com watch) e o frontend (`:4200`) com logs `[api]` / `[web]`.
7. Confere as 5 contas: cria as que faltam e conserta as que ficaram pela metade (sem personagem, papel ou email confirmado), sempre pela API real.

## Flags

- `pnpm dev:local --reset`: apaga o banco e o Redis locais e recria tudo com as contas. Use quando o estado local ficar bagunçado.
- `pnpm dev:local --refresh-schema`: busca uma foto nova do esquema de produção. Só é necessário se mudaram tabelas em produção por fora das migrations do repositório; normalmente as migrations novas já se aplicam sozinhas por cima da foto antiga.

## Migrations novas

Crie a migration normalmente em `apps/api/src/database/migrations/`. O próximo `pnpm dev:local` aplica a migration no banco local, sem precisar de reset. É o jeito de testar uma migration antes de ir para produção.

## Problemas comuns

- **"Port(s) 3000 already in use" / "port is already allocated":** algo já usa 3000, 4200, 5434 ou 6380 (por exemplo, uma API antiga ainda rodando). Feche o outro processo, ou mude a porta em `docker-compose.dev.yml` e em `.env.development`.
- **Falha no SSH na primeira execução:** confira `ssh idlelords` e rode `scripts/dev/fetch-prod-schema.sh` à mão.
- **Quero o banco do zero:** `pnpm dev:local --reset`.
- **Parar os bancos:** `docker compose -f docker-compose.dev.yml down`. Para apagar os dados também, acrescente `-v`.
