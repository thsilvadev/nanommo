# Lista de acesso ao Alpha

Com `ACCESS_ALLOWLIST_ENABLED=true`, só os e-mails da tabela `access_allowlist` criam conta e entram (senha ou Google). A lista é cuidada no painel GM (endereço em `ADMIN_PATH`, no `.env` do servidor), seção "Acesso ao Alpha".

## Publicar (uma vez)

**O jogo fica fora do ar do fim do deploy até o passo 4**, porque a API não sobe com migration pendente. Escolha um horário calmo.

1. Faça o merge na `main` e espere o workflow "Deploy Backend" terminar. O `nanommo-backend` vai ficar reiniciando: é esperado.
2. Entre no servidor e pare a API:
   ```bash
   ssh idlelords
   cd ~/nanommo
   docker compose stop backend
   ```
3. Veja o que está pendente. Tem que aparecer só `AccessAllowlist1801900000000`; se houver outro nome, pare.
   ```bash
   docker compose run --rm --no-deps --entrypoint node backend src/maintenance/show-migrations.js
   ```
4. Rode a migration e suba a API:
   ```bash
   docker compose run --rm --no-deps -e BATTLE_QUEUE_MAINTENANCE_ONLY=true -e CONFIRM_QUEUE_CONSUMERS_STOPPED=1 --entrypoint node backend src/maintenance/run-migrations.js
   docker compose up -d backend
   docker compose logs --since=2m backend | grep -E 'Application listening|Pending TypeORM'
   ```
   Espere aparecer `Application listening`. A migration põe na lista todas as contas que existem naquele momento.
5. Abra o painel GM, confira "Quem tem acesso" e tire quem não deveria estar.
6. Ligue a trava. No `.env` do servidor, ponha `ACCESS_ALLOWLIST_ENABLED=true` (uma linha só) e rode `docker compose up -d backend`.

## Desligar

`ACCESS_ALLOWLIST_ENABLED=false` no `.env` e `docker compose up -d backend`. A lista continua guardada.

## Como se comporta

- Quem está fora da lista vê o aviso e o link do formulário (`apps/frontend/src/app/core/alpha-access.ts`).
- Sessões já abertas de quem não está na lista acabam em até 15 minutos depois de ligar a trava. Remover alguém no painel encerra a sessão na hora; uma tela já aberta pode continuar recebendo atualizações até recarregar.
- Uma conta GM não pode ser removida da lista.
- O e-mail precisa ser o mesmo usado no jogo; maiúsculas e espaços não importam.
