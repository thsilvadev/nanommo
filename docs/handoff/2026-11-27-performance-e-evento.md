# Handoff: performance e incidente do evento/party (2026-11-27)

## Escopo

Este documento preserva somente a investigação de performance e o erro do evento/party. Leia-o antes de continuar esse assunto em uma nova sessão.

Investigação posterior do vídeo do Quebra-Quebra de 27/11 às 20h33: [reconexão e HTTP 429](2026-11-27-quebra-quebra-reconexao-e-429.md). Foram reproduzidas amplificações de leituras no client; a causa inicial das quedas do socket continua aberta. Não confundir as mitigações desse complemento com encerramento do incidente.

## Incidente de super lag

O sintoma apareceu primeiro com poucos jogadores: quatro personagens do mesmo grupo em batalha e, pouco antes, três na cidade quebrando vasos. Isso **não demonstra** por si só que a infraestrutura ou a arquitetura tenham capacidade para apenas quatro jogadores; o gatilho era contenção/espera de locks e trabalho repetido, não um teste de carga representativo.

### Correção já integrada

Commit principal: `2cd8cff`.

- O lock por personagem no PostgreSQL deixou de segurar uma conexão do pool enquanto espera: passou de lock de sessão bloqueante para tentativas com `pg_try_advisory_lock`, liberando a conexão entre tentativas.
- Pool padrão do banco foi de 10 para 30 conexões, com timeout de aquisição de 15 s.
- A recuperação de grupo vazio no worker de party recebeu backoff de 10 s, em vez de repetir a cada 500 ms.

### O que isso significa para grupos

- Locks são por personagem. Grupos distintos de cinco não disputam os mesmos locks apenas por estarem em mapas diferentes.
- Dentro do mesmo grupo, operações continuam serializadas de propósito para manter o estado consistente.
- O worker de party percorre grupos sequencialmente; portanto ainda há uma fila global de trabalho e não há benchmark que prove a capacidade final.

### Capacidade: conclusão honesta

Depois do hotfix, **20 jogadores simultâneos é uma meta bem mais plausível** que antes, mas não está comprovada. Também não há evidência para afirmar que o servidor está pronto para 100 simultâneos.

Existe dívida técnica aberta em `technical_debts/battle-queue-performance-benchmark/README.md`: falta um benchmark com múltiplos grupos de cinco, batalhas e atividades de cidade em paralelo, medindo latência de tick, saturação do pool, espera de locks, CPU e memória. O snapshot de host disponível à época era 8 vCPU Xeon E5-2680 v3 / 15 GiB, mas não substitui medição sob a carga real.

Documentação relacionada: `STATUS.md` e `ENGINEERING_NOTES.md` (seção próxima à linha 347).

## Erro do evento/party ao usar `/teleport`

Erro em produção:

```text
null value in column "characterId" of relation "party_outbox" violates not-null constraint
```

O `/teleport` GM falhava antes de concluir a transferência. A causa não era a mudança de mapa em si: o código de cancelamento de convites lia incorretamente o retorno de `EntityManager.query()` para um `UPDATE ... RETURNING`.

No PostgreSQL/TypeORM, esse caminho retorna uma tupla `[rows, rowCount]`. O serviço tratava a tupla inteira como se fosse a lista de convites. Ao montar notificações no `party_outbox`, acabava produzindo destinatário/`characterId` indefinido — inclusive quando não havia convite pendente.

### Correção já integrada

Commit: `2243f09c` — `fix(gm): corrige destinatários do outbox ao teleportar`.

- Desestruturação explícita de `[cancelledInvites, rowCount]`.
- Inserção no outbox apenas para os convites realmente retornados, com `characterId` válido.
- Regressão testada pelo caminho real do `PostgresQueryRunner`, simulando o formato que o driver entrega; o mock anterior escondia o defeito.

O `/teleport` continua sendo modo GM: o comando alterna o modo por personagem, e somente destinos do mapa do mundo são clicáveis para teleporte — não o chão da cidade. A autorização é revalidada no servidor e o fluxo usa a serialização da party.

## Situação de código relevante

- Hotfix de locks/pool: `2cd8cff`.
- Implementação de defesa, arcos, teleporte GM e controles de mapa: `2605fba2`.
- Correção do `party_outbox`: `2243f09c`.
- Ajuste visual do botão cidade/mapa: `69435b45`.
- Todos já estavam integrados à `main` local quando este handoff foi criado.

## Próximos passos recomendados

1. Rodar um teste de carga controlado, começando com quatro grupos de cinco e misturando batalha/cidade.
2. Registrar p95/p99 de tick e de comandos, tamanho da fila por party, conexões do pool em uso/espera, CPU e memória.
3. Só então ampliar progressivamente para 40, 60 e 100 jogadores; definir limites de aceitação antes de cada etapa.
4. Em produção, verificar nos logs que o erro de `party_outbox.characterId` não reapareceu após usar `/teleport` com e sem convites pendentes.

## Prompt para a próxima sessão

```text
Leia docs/handoff/2026-11-27-performance-e-evento.md antes de responder.
Quero continuar a investigação de performance e do incidente do evento/party. Não assuma que 20 ou 100 jogadores estão validados: proponha ou implemente somente medições e testes que comprovem a capacidade.
```
