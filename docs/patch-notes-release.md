# Patch Notes e versão "Alpha vX.Y.Z" — guia manual

Como funciona: cada PR mergeada em `main` **por você** gera uma tag `vX.Y.Z` e um post escrito por IA em `patch-notes.json`. O jogo mostra o post na página **Patch Notes** e a versão no badge ao lado da logo. Push direto em `main` continua deployando, mas não gera versão nem post.

Design: `docs/superpowers/specs/2026-12-08-patch-notes-versioning-design.md`.

## Uma vez só (setup)

1. **Trocar a branch padrão do GitHub para `main`.** GitHub → repositório → Settings → General → "Default branch" → trocar `develop` por `main`. Hoje `develop` está ~660 commits atrás, e sem essa troca as PRs nascem apontando para ela.
2. **Criar as labels** em GitHub → Issues → Labels → New label:
   - `marco`: a PR que tiver essa label vira `X.(Y+1).0`, por exemplo `0.3.0` quando chegar o torneio.
   - `major`: vira `(X+1).0.0`, por exemplo `1.0.0` ao sair da Alpha.
3. **Gerar o token da sua assinatura Claude.** No terminal, rode `claude setup-token`, faça login no navegador e copie o token que ele imprime (começa com `sk-ant-oat…`).
4. **Salvar o token como secret.** GitHub → Settings → Secrets and variables → Actions → New repository secret. Nome `CLAUDE_CODE_OAUTH_TOKEN`, valor = o token.
5. **Permitir que o Actions escreva no repositório.** Settings → Actions → General → "Workflow permissions" → **Read and write permissions** → Save.
6. **Criar a tag inicial**, no commit de `main` que estiver em produção:
   ```bash
   git switch main && git pull
   git tag v0.2.45
   git push origin v0.2.45
   ```
   Sem nenhuma tag `vX.Y.Z`, o workflow falha com a mensagem "create the bootstrap tag first".
7. **Ligar o Discord.** Salve a URL do webhook do canal `#patch-notes` como secret `DISCORD_PATCH_NOTES_WEBHOOK` (mesmo lugar do passo 4). Quem tem essa URL consegue postar no canal, então ela nunca vai para o código.

## No dia a dia

```bash
git switch main && git pull
git switch -c minha-feature           # um nome curto qualquer
# ... trabalhe, teste localmente, faça commits ...
git push -u origin minha-feature
```

Depois, no GitHub:

1. Abra a PR para `main`. O GitHub mostra um botão "Compare & pull request" logo após o push.
2. **A descrição é opcional.** A IA lê o título, a descrição (se houver) e as mensagens de todos os commits da PR, e escreve o post sozinha. Os commits do jeito que você já escreve hoje bastam. Se quiser destacar algo ("como usar", números de balanceamento), escreva na descrição. A IA nunca inventa: o que não estiver nem nos commits nem na descrição não aparece.
3. Se for um marco, coloque a label `marco` antes do merge.
4. Dê **Merge**. Em 1 a 2 minutos o workflow "Patch Notes" (aba Actions):
   - cria a tag `v0.2.46`;
   - escreve o post;
   - faz um commit `chore(release): v0.2.46 patch notes` em `main`, e a Vercel publica o frontend com o post e o badge novo.
   - publica o mesmo post, em português, no canal `#patch-notes` do Discord.
5. Rode `git pull` na sua `main` local para trazer esse commit do bot.

## Quando algo dá errado

- **O post saiu ruim ou errado:** edite `patch-notes.json` (raiz), rode `node scripts/sync-frontend-data.js`, faça commit e push. O mais novo fica no topo do arquivo.
- **O workflow avisou "Patch note … was not generated"** (aviso amarelo, a versão subiu, mas sem post). Normalmente é token expirado ou limite de uso da assinatura.
  - Gere um token novo (`claude setup-token`) e atualize o secret.
  - Depois vá em Actions → Patch Notes → "Run workflow" e informe o número da PR. Ele reaproveita a mesma versão e só preenche o post.
- **O workflow avisou "was not posted to Discord":** o post saiu no jogo, mas não no Discord. Confira o secret `DISCORD_PATCH_NOTES_WEBHOOK`. Para postar à mão, depois de um `git pull` da `main`: `DISCORD_PATCH_NOTES_WEBHOOK='<url>' node scripts/release/discord.js --version X.Y.Z`. Rodar o workflow de novo não reposta uma versão que já tem post, para não duplicar. Editar o `patch-notes.json` também não muda a mensagem do Discord.
- **Mergeei 3 ou mais PRs em menos de 2 minutos e uma ficou sem versão:** o GitHub só mantém uma execução na fila por vez e descarta as do meio. Rode Actions → Patch Notes → "Run workflow" com o número da PR que faltou.
- **O job falhou no meio e eu cliquei "Re-run":** pode re-rodar. Ele reaproveita a tag que já estiver no commit e não apaga um post já publicado.
- **A versão subiu, mas não apareceu post novo:** normalmente a IA julgou que a PR não muda nada para o jogador (ferramentas de dev, deploy, refactor, docs). Foi o caso da `v0.2.47` (PR #2, ambiente local). Se tivesse sido falha, a aba Actions mostraria o aviso amarelo "Patch note … was not generated".
- **Modelo usado:** `haiku` com esforço `low` (o mais barato), definido em `.github/workflows/patch-notes.yml`. Para mais qualidade, troque por `--model sonnet`.
- **A PR não tinha nada para o jogador** (refactor, deploy): normal. A versão sobe e nenhum post aparece.
- **Quero trocar de marco sem label:** `git tag v0.3.0 && git push origin v0.3.0` no commit desejado. A próxima PR vira `v0.3.1`. O badge só muda na próxima PR mergeada.
- **Plano B, se a assinatura não funcionar no Actions:** crie uma chave em console.anthropic.com e salve como secret `ANTHROPIC_API_KEY`. Em `.github/workflows/patch-notes.yml`, troque a linha `CLAUDE_CODE_OAUTH_TOKEN: …` por `ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}`. Custa centavos por PR.
- **Se um dia proteger a `main`** (exigir PR): adicione o GitHub Actions como exceção, senão o commit do bot é recusado.

## Arquivos

- `.github/workflows/patch-notes.yml`: o workflow.
- `.github/patch-notes-prompt.md`: as regras da IA. Edite para mudar o tom ou o que entra no post.
- `scripts/release/`: o cálculo da versão e a escrita do JSON (testes: `node --test scripts/release/*.test.js`).
- `patch-notes.json` (raiz) e o mirror em `apps/frontend/public/data/`.
- Frontend: `core/patch-notes.service.ts`, `core/markdown-lite.ts`, `features/play/patch-notes.component.*` e o badge em `play.component.html`.
