# Patch Notes automáticos + versão "Alpha vX.Y.Z" — design

Data: 2026-12-08 · Status: aguardando aprovação

## Intenção

Mostrar aos jogadores, sem trabalho manual, que o jogo está evoluindo: o que chegou de novo, como usar features novas e o que mudou no balanceamento (drops, monstros etc.). Também dar ao Thiago e aos jogadores uma noção simples de versão.

Hoje o Thiago commita direto em `main`, com mensagens que são notas internas (muitas vezes pedidos colados para o agente, de até 4.000 caracteres). Por isso **a fonte não é o commit**. Ele está mudando o fluxo para: branch → testa localmente → PR → merge. A **descrição da PR** é a matéria-prima, e uma **IA reescreve** essa descrição para o jogador.

## Objetivos

1. Cada PR mergeada em `main` gera uma versão nova, sem passo manual.
2. Uma IA transforma a descrição da PR num patch note para o jogador, em pt e en, e ele é publicado sozinho, sem revisão prévia (decisão do Thiago).
3. A página **Patch Notes** no frontend mostra os posts em formato de blog.
4. A navbar mostra **"Alpha vX.Y.Z"** ao lado da logo. Clicar abre os Patch Notes.

## Não-objetivos

- Recriar notas a partir dos 750 commits antigos (sem backfill).
- Editor ou painel de GM para notas; a correção é editar o JSON e fazer push.
- Notificação ou "badge de novidade" para o jogador. Pode vir depois.
- Mexer na branch `develop` ou adotar um fluxo develop → main.

## Anti-objetivos (fracasso mesmo se "funcionar")

- Vazar detalhe interno para o jogador: nomes de arquivo, stack, locks, endpoints, logs, nomes de branch, pedidos ao agente.
- O deploy ou o merge depender da IA. Se a IA falhar, a versão sobe do mesmo jeito e o deploy segue.
- Exigir que o Thiago entenda semver ou rode comandos a cada PR.

## Restrições

- Push em `main` dispara o deploy do backend (`.github/workflows/deploy-backend.yml`), e a Vercel builda o frontend a cada push em `main`.
- IA via **assinatura Claude Pro**, não chave de API paga: `anthropics/claude-code-action` com secret `CLAUDE_CODE_OAUTH_TOKEN` (gerado com `claude setup-token`). Consome a mesma cota do uso diário e o token expira periodicamente. Antes de construir o resto, confirmar que o Action aceita esse token em modo não interativo (spike de 10 minutos). Se não aceitar, o plano B é `ANTHROPIC_API_KEY`.
- Dados do frontend: os catálogos da raiz são espelhados em `apps/frontend/public/data/` por `scripts/sync-frontend-data.js` (lista fixa `dataFiles`).
- O frontend é Angular 18 standalone, com texto localizado via `LocaleService` (en/pt).
- **`develop` é hoje a branch padrão do GitHub e está ~660 commits atrás de `main`.** PRs abertas pela interface vão mirar `develop` por padrão. Passo manual do Thiago: trocar a branch padrão do repositório para `main` (Settings → Branches), ou sempre escolher `main` como base.

## Abordagens consideradas

| | Onde o texto mora | Trade-off | |
|---|---|---|---|
| **A** | `patch-notes.json` no repositório, commitado pelo Action | Simples, sem backend; corrige editando o arquivo; o frontend builda 2× por merge e há um commit de bot por PR | **escolhida** |
| B | GitHub Releases + API do GitHub | Ilegível ao jogador se o repositório for privado; limite de 60 req/h por IP; exigiria proxy | descartada |
| C | Tabela no Postgres + endpoint na API | Entidade, migration, token e deploy de backend para algo que um arquivo resolve | descartada (talvez no futuro, com painel de GM) |

Também decidido com o Thiago: **publicação automática** em vez de rascunho revisado na PR; **descrição da PR** em vez de commits; **IA da assinatura Pro** em vez de chave de API.

## Versionamento

- Formato `vMAJOR.MINOR.PATCH`, exibido como "Alpha v0.2.46".
- MINOR é um marco escolhido à mão (0.1 mapa, 0.2 3D, 0.3 torneio, 0.4 cash shop, 0.5 dungeon/world boss). MAJOR 1 = sair da Alpha, quando o Thiago quiser.
- PATCH = +1 a cada PR mergeada em `main`.
- A fonte da verdade é a **tag git**. A cada merge, o Action:
  1. lê a maior tag `v*.*.*` existente;
  2. se a PR tem a label `major` → `X+1.0.0`; se tem a label `marco` → `X.Y+1.0`; senão → `X.Y.Z+1`;
  3. cria e dá push na tag nova, apontando para o merge commit.
- Mudar de marco à mão, sem label: `git tag v0.3.0 <commit> && git push origin v0.3.0`. A próxima PR vira `v0.3.1`.
- **Inicialização (manual, uma vez):** criar a tag `v0.2.45` (ou o número que o Thiago escolher) no commit atual de `main`. Sem nenhuma tag, o Action falha com mensagem clara em vez de inventar um número.
- PRs sem nada para o jogador (refactor, CI) também sobem o PATCH. A versão conta merges, não features.

## Fluxo do Action (`.github/workflows/patch-notes.yml`)

Gatilho: `pull_request` → `closed`, com `merged == true` e base `main`, **e somente se quem fez o merge (`merged_by`) é o dono do repositório**. Isso evita que texto de terceiros vire post sem passar pelo Thiago. Push direto em `main` (hotfix, merge local) **não** gera versão nem post (decisão do Thiago): ele continua deployando normalmente, e o badge mostra a última versão de PR. O Action deve tolerar push concorrente em `main` (fetch + rebase + retry do commit de notas). A tag aponta para o `merge_commit_sha` da PR. `concurrency` serializa as execuções (`group: patch-notes`, sem cancelar), para que dois merges seguidos não disputem a mesma versão.

1. Checkout de `main` atualizado, com as tags (`fetch-depth: 0`).
2. Calcula a versão, cria e dá push na tag.
3. Chama a IA com título + descrição da PR + o prompt de `.github/patch-notes-prompt.md` (versionado, editável pelo Thiago). A resposta é JSON:
   ```json
   { "player_facing": true,
     "title": { "pt": "...", "en": "..." },
     "body":  { "pt": "markdown curto", "en": "markdown curto" } }
   ```
   ou `{ "player_facing": false }`.
4. Adiciona a entrada em `patch-notes.json` (raiz) e roda o sync para o mirror.
5. Commit `chore(release): v0.2.46 patch notes` em `main` com `GITHUB_TOKEN` e push. Pushes feitos com `GITHUB_TOKEN` não disparam outros workflows, então não há deploy de backend duplicado. A Vercel rebuilda o frontend.
6. **Falha da IA** (cota, token expirado, JSON inválido): a tag já existe. A entrada é gravada com `"notes": null` e o job termina com aviso, sem erro que bloqueie algo. Para recuperar, o Thiago re-roda o job, que deve detectar que a tag e a entrada já existem e apenas preencher as notas, ou edita o JSON à mão.

### Regras do prompt da IA

- Público: jogador. Tom curto, amigável, em segunda pessoa.
- Incluir: features novas e **como usar** (onde clicar, o que esperar), mudanças de balanceamento com números quando a PR trouxer números, correções de bugs que o jogador percebia ("corrigido: o jogo travava ao…").
- Excluir: tudo da lista de anti-objetivos, refactors, CI/deploy, docs, testes, performance invisível.
- Nunca inventar o que não está na descrição da PR.
- Nada relevante → `player_facing: false`.
- Saída em pt-BR e en; a descrição da PR pode vir em qualquer uma das duas línguas.

## Formato de `patch-notes.json`

Array, mais recente primeiro; o arquivo guarda o histórico inteiro.

```json
[
  { "version": "0.2.46", "date": "2026-12-09T14:02:00Z", "pr": 12,
    "notes": { "title": {"pt":"…","en":"…"}, "body": {"pt":"…","en":"…"} } },
  { "version": "0.2.45", "date": "…", "pr": 11, "notes": null }
]
```

- `notes: null` = versão sem post (não relevante ao jogador ou IA falhou).
- Adicionar `patch-notes.json` à lista `dataFiles` do sync, seguindo a convenção raiz → mirror.

## Frontend

- **Badge na navbar** (`play.component.html`, ao lado de `.brand-logo`): "Alpha v{version da primeira entrada}". Clicar navega para os Patch Notes. Se o arquivo não carregar, o badge some, sem erro visível.
- **Página** `/play/patch-notes` (rota filha de `play`, mesmo padrão lazy das outras; **só para jogador logado**, por decisão do Thiago, sem página pública nem badge no login): lista de artigos com as entradas que têm `notes`, **mais recente no topo** (decisão do Claude; o pedido original dizia do mais antigo para o mais novo, e o Thiago pode inverter), as 50 últimas. Cada artigo mostra título, "v0.2.46 · 9 dez 2026" e o corpo em markdown simples (parágrafos, listas, negrito) no idioma do `LocaleService`.
- O arquivo é carregado pelo `CatalogService` ou num serviço pequeno com o mesmo padrão. Cache: o arquivo muda a cada merge, então não pode ter `immutable`. O comportamento padrão da Vercel para `/data/` já serve.

## Mudança de fluxo de trabalho (para o Thiago)

1. Trocar a branch padrão do GitHub para `main`.
2. Criar as labels `marco` e `major` no repositório.
3. Gerar o token (`claude setup-token`) e salvar como secret `CLAUDE_CODE_OAUTH_TOKEN`.
4. Criar a tag inicial `v0.2.45`.
5. Dali em diante: `git switch -c minha-feature` → testar local → push → abrir PR para `main` com uma descrição do que mudou **para o jogador** (pode ser informal) → merge.
6. Se um dia proteger `main` (exigir PR), liberar o bot do Actions para dar push nela; senão o passo 5 do Action falha.

## Deixado para quem constrói

- Formato exato do markdown aceito e o renderer (lib pequena ou parser próprio limitado).
- Estilo visual da página e do badge, seguindo o tema atual.
- Detalhes de idempotência ao re-rodar o job.
- Textos de UI (título da página etc.) em pt/en.
- Registrar a mudança em `STATUS.md` / `ARCHITECTURE.md` conforme a convenção do repositório.
