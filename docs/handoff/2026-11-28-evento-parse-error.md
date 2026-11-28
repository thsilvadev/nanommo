# Evento de 28/11: parse error confirmado no client

Vídeo: `Screencast from 2026-11-28 14-31-34.webm`, 2min42s, gravação de duas telas. Logs em `debug-logs/2026-11-28_14-35-39/`, incluindo 18h31–18h34 UTC (14h31–14h34 Manaus). Commit já integrado pelo usuário: `557d216d`.

## Evidência nova

No console do vídeo, por exemplo às 18:32:46.625Z, 18:32:48.510Z e 18:32:50.474Z, o client registra `[game-socket] disconnected` com **reason: "parse error"**, transporte WebSocket. O servidor registra transport close/error nos mesmos ciclos. Não confundir a causa registrada pelo client com o fechamento observado no servidor.

Logs com a instrumentação nova: 86 desconexões (72 transport close, 14 transport error). Thiagoarcher: 71, de 18:31:17 até 18:33:26 UTC, seguido de conexão às 18:33:27 e saída da cidade no vídeo. RaRR: 15, de 18:34:18 a 18:34:38 UTC. Há também duas linhas antigas de desconexão sem motivo no conjunto de arquivos, anteriores à instrumentação; não incluídas na contagem de 86.

A saída do personagem da cidade interrompe o ciclo enquanto o evento ainda existe. Isso estreita a investigação para os dados/fluxo do evento da cidade, em especial o roster com evento e suas respostas de sincronização. Não prova qual pacote está inválido.

## Interpretação técnica

No `socket.io-client` 4.8.4 instalado e no bundle `chunk-TMKT6O6S.js` mostrado pelo vídeo, `Manager.ondata` chama `decoder.add(data)` dentro de try/catch; o catch chama `onclose("parse error", error)`. `ondecoded` entrega callbacks de aplicação no próximo tick. Portanto a pista é a exceção do decoder, não uma conclusão genérica de FPS baixo. Os 429 seguem sendo consequência da carga de ressincronizações; eles não explicam essa exceção.

Ainda não é possível distinguir pacote inválido do servidor, alteração no transporte/proxy ou defeito no parser sem a mensagem da exceção e o frame correspondente. Não recomendar aumentar pingTimeout, limite HTTP ou maxHttpBufferSize sem essa evidência.

## Instrumentação corrigida

O logger anterior imprimia description/context, mas o erro do decoder chega como objeto Error com name/message. Adicionados `errorName` e `errorMessage` em `GameSocketService`. Sem tokens ou payloads. Typecheck do frontend e diff check passaram. Não houve deploy nesta análise.

Próxima coleta: motivo + errorMessage e o frame recebido imediatamente antes do fechamento (Network → WS → Messages), para identificar evento/tipo e reproduzir o mesmo pacote com o Encoder/Decoder instalados. Só então corrigir a origem e validar um evento completo. A hipótese de vazamento de geometrias continua não reproduzida pelo teste anterior; a nova evidência prioriza o caminho de parsing.
