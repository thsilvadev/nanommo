# Doações por PIX → Soul Tokens (guia do operador)

Jogadores pagam por PIX dentro do jogo (Soul Shop → "Donate and redeem STs") e recebem Soul Tokens (ST) automaticamente. O dinheiro cai na sua conta Mercado Pago (CPF). A feature fica **desligada** enquanto `MERCADOPAGO_ACCESS_TOKEN` não existir: o botão some e o deploy nunca quebra por falta de chave.

Migration: `1801600000000-PixPayments` (tabela `pix_payments`). Escrita, **não executada**; você roda no go-live (U3).

## Pacotes

R$ 1 = 1.000 ST, com bônus nos maiores. Definidos em `packages/shared/src/pix-donations.ts`; o servidor só aceita o id do pacote, nunca um valor vindo do cliente.

| Pacote | Preço | ST | Bônus |
|---|---|---|---|
| `brl_5` | R$ 5 | 5.000 | - |
| `brl_10` | R$ 10 | 11.000 | +10% |
| `brl_25` | R$ 25 | 30.000 | +20% |
| `brl_50` | R$ 50 | 61.500 | +23% |
| `brl_100` | R$ 100 | 125.000 | +25% |
| `brl_500` | R$ 500 | 700.000 | +40% |

## Checkpoint U1: conta Mercado Pago (você, pode começar já)

1. Abra/entre numa **conta Mercado Pago com o seu CPF** (mercadopago.com.br) e registre uma **chave PIX** nela (Seu perfil → Chaves Pix). Use nessa conta um e-mail diferente do da sua conta de jogo Idle Lords, ou planeje testar com outra conta de jogo (o Mercado Pago recusa pagador igual ao recebedor).
2. Vá em **Suas integrações** (mercadopago.com.br/developers/panel/app) → **Criar aplicação**. Nome "Idle Lords", tipo de solução **Pagamentos online**, integração **Checkout Transparente** (API), sem plataforma/e-commerce.
3. Na aplicação, **Credenciais de teste** → copie o **Access Token** (`TEST-…`). Depois, **Credenciais de produção** → ative-as (o MP pede o site `https://idlelords.com` e o ramo) → copie o **Access Token** de produção (`APP_USR-…`). Nunca cole tokens em chat nem em commits; eles vão só em arquivos `.env`.
4. **Webhooks** → **Configurar notificações**: URL de produção `https://api.idlelords.com/payments/mercadopago/webhook`. Em eventos, marque **somente "Pagamentos"**. Reembolsos e estornos (MED) chegam como notificações de pagamento com status `refunded`/`charged_back`; qualquer outro tipo de evento o servidor ignora (responde 204). Salve e copie a **assinatura secreta** (webhook secret).

## Variáveis de ambiente

| Chave | Onde | Valor |
|---|---|---|
| `MERCADOPAGO_ACCESS_TOKEN` | servidor e local | produção `APP_USR-…`; local `TEST-…`. Sem ela a feature fica desligada. |
| `MERCADOPAGO_WEBHOOK_SECRET` | servidor | a assinatura secreta do passo U1.4. |
| `PUBLIC_API_URL` | servidor e local | servidor `https://api.idlelords.com`; local vazio (o MP não alcança localhost; o polling cobre). |

- Servidor: `~/nanommo/.env`. Local: `apps/api/.env`, com o token `TEST-`.
- **`MERCADOPAGO_WEBHOOK_SECRET` é obrigatório em produção.** Sem ele as assinaturas do webhook não são verificadas, e a API loga na subida: `[pix] MERCADOPAGO_WEBHOOK_SECRET is not set: webhook signatures are not verified`. Mesmo assim o servidor nunca confia no corpo do webhook (veja "Como funciona"), mas não deixe sem o segredo.
- Estas chaves **não** estão no `require_env` do workflow de deploy: sem o token a feature simplesmente fica desligada (botão escondido, endpoints 404). Nunca ponha o token em logs, commits ou no frontend.

## Checkpoint U2: teste local com credenciais de teste

1. Em `apps/api/.env` (só local): `MERCADOPAGO_ACCESS_TOKEN=TEST-…` e `PUBLIC_API_URL=` (vazio).
2. `pnpm dev:local` (aplica a migration nova só no banco **local**), entre como `p1@dev.test`, abra a Soul Shop → o card aparece → escolha R$ 5 → o QR e o código copia-e-cola aparecem.
3. Esperado: as credenciais de teste do MP criam a cobrança mas nunca a aprovam; o status fica "Waiting…" e, depois de 30 min, vira expirado. Confira a linha em `pix_payments` no banco local. Um webhook forjado devolve 204 e não credita nada:
   ```bash
   curl -X POST localhost:3000/payments/mercadopago/webhook -H 'content-type: application/json' -d '{"type":"payment","data":{"id":"1"}}'
   ```
4. Remova o token → o card some.

## Checkpoint U3: go-live

1. O agente faz merge da branch na **`develop` local** (nunca dá push). Você publica pelo seu fluxo de PR/release.
2. No `.env` do servidor: `MERCADOPAGO_ACCESS_TOKEN=APP_USR-…`, `MERCADOPAGO_WEBHOOK_SECRET=…`, `PUBLIC_API_URL=https://api.idlelords.com`.
3. Rode a migration pelo procedimento guardado de sempre (`db:migrate` com os consumidores parados).
4. Numa conta de jogo cujo e-mail seja diferente do da conta MP: doe R$ 5 → saldo +5.000 ST em segundos; linha de log `[pix] credited …`; o pagamento aparece no painel do MP. (As credenciais de teste nunca aprovam PIX, então esta doação real é o teste ponta a ponta.)
5. Se algo falhar: screenshots + saída de `scripts/fetch-server-logs.sh`.

## Como funciona (o que importa para operar)

- O crédito só acontece depois que o servidor **busca o pagamento de novo no Mercado Pago** (`GET /v1/payments/{id}`) e ele vem `approved`, com o valor, a moeda (BRL) e o id esperados. O corpo do webhook e o cliente nunca decidem nada.
- Crédito **exatamente uma vez**: um UPDATE condicional "reivindica" a linha na mesma transação que soma os ST. Webhook duplicado, polling e varredura ao mesmo tempo creditam uma vez só.
- Pagamento aprovado também credita linhas que nós já tínhamos marcado `expired` ou `cancelled` (o dinheiro chegou).
- Erro transitório (Mercado Pago fora, banco) deixa a linha sem liquidar: o MP reenvia o webhook (a API responde 500) ou a varredura de 5 minutos pega. A varredura roda sob um advisory lock de sessão (`pix_reconcile`), então só uma instância trabalha por vez, e reconcilia as linhas `pending` das últimas 24 h.
- Cobrança morta (`pending` sem id do provedor após 60 s, p. ex. o processo caiu antes de chamar o MP) é cancelada.
- Reembolso/estorno (`refunded`/`charged_back` numa linha já creditada) marca `refunded`. **Os ST não são retirados automaticamente.**
- Excluir a conta mantém as linhas (`user_id` vira NULL). Se uma cobrança órfã for paga depois, ela vira `credit_failed` e o log traz `[pix] orphan payment`.
- Limites: no máximo 3 cobranças abertas por usuário; a mesma cobrança aberta do mesmo pacote é reaproveitada; a cobrança vale 30 min; fechar o modal não cancela, pagar depois ainda credita.

## Lendo os logs `[pix]`

```bash
scripts/fetch-server-logs.sh           # todos os minutos
scripts/fetch-server-logs.sh 14-2      # só 14:20-14:29 UTC (Manaus = UTC-4)
grep '\[pix\]' debug-logs/<pasta>/*.log
```

| Linha | Significado |
|---|---|
| `[pix] credited <userId> +<st> payment <id>` | crédito feito |
| `[pix] MERCADOPAGO_WEBHOOK_SECRET is not set: …` | segredo ausente, assinatura não verificada (corrigir) |
| `[pix] orphan payment <id>` | pago após a conta ser excluída; ficou `credit_failed` |
| `[pix] amount mismatch …` / `provider id mismatch …` | o MP devolveu valor/moeda/id diferente do esperado; `credit_failed`, sem crédito |
| `[pix] credit failed payment <id> user <u>: …` | o crédito falhou (p. ex. teto de saldo); `credit_failed` |
| `[pix] refunded after credit <id> user <u> st <n>` | reembolso/estorno; nada foi retirado |
| `[pix] webhook for unknown payment <id>` | notificação de um pagamento que não é nosso; ignorada |
| `[pix] create failed … payment <id>` | o MP recusou a criação (o detalhe vem no log, nunca o token); linha `cancelled`, o jogador vê 502 |
| `[pix] reconcile failed` / `[pix] sweep failed` | erro transitório; será tentado de novo |
| `[pix] push failed character …` | crédito feito, mas o aviso em tempo real falhou (o saldo aparece ao recarregar) |

## Tratando `credit_failed`, órfãos e `refunded`

Liste as linhas:

```sql
SELECT id, user_id, package_id, status, last_provider_status, created_at
FROM pix_payments
WHERE status IN ('credit_failed','refunded')
ORDER BY created_at DESC;
```

- **`credit_failed` com `user_id` preenchido** (p. ex. teto de saldo ou divergência): confira o pagamento no painel do MP. Se for legítimo, credite à mão no chat de GM: `/give-st <valor> <charName>` (valor de 1 a 1.000.000; repita se o pacote for maior). Anote o que fez.
- **Órfão (`user_id` NULL, `credit_failed`)**: a conta não existe mais, não há a quem creditar. Reembolse no painel do Mercado Pago.
- **`refunded`**: o MP já devolveu o dinheiro; os ST ficaram com o jogador. Decida se vale retirá-los (não há comando automático) ou deixar como está.
- Reembolsos são feitos no painel do Mercado Pago (Atividade → o pagamento → Devolver dinheiro), não pelo jogo.

## Fase 2 (planejada à parte)

Painel `/admin` dentro do jogo, só para o dono, com doações (totais, lista filtrável, alertas de `credit_failed`/órfão/`refunded`) e saúde do servidor. Fora do escopo desta entrega.
