# Quebra-Quebra: reconexão, leituras duplicadas e HTTP 429 — 2026-11-27

## Conclusão e limite da investigação

O vídeo comprova uma tempestade de respostas HTTP 429 no client. Foram reproduzidas e corrigidas duas amplificações no código: recarga duplicada dos recursos em cada reconexão e repetição das quatro leituras de histórico do chat durante o bloqueio 429. **A causa da primeira queda do WebSocket durante o evento ainda não foi determinada. Estas mudanças não encerram o incidente.**

O handoff `2026-11-27-performance-e-evento.md` foi lido antes da investigação. Seus locks/pool não podem ser considerados novamente culpados sem evidência, mas o registro bem-sucedido de vasos no servidor também não comprova que todos os caminhos do backend respondiam normalmente.

## Evidência disponível

- Vídeo: `/home/thiagopereira/Videos/Screencasts/Screencast from 2026-11-27 20-33-09.webm`, duração de aproximadamente 2 min 5 s. Horário local de Manaus: 20h33–20h35 de 27/11; UTC: 00h33–00h35 de 28/11. O chat anuncia início às 20h30.
- No console aparecem `GET /chat/history/...` com `429`, corpo `ThrottlerException: Too Many Requests`, e depois muitas leituras de `/inventory`, `/equipment` e `/battles/queue` com `429`. A cena continua mudando entre os quadros; o vídeo não prova congelamento contínuo do main thread.
- Também há `WebGL context was lost`. Não há evidência suficiente para atribuir essa perda à cena da cidade, ao retrato, a descarte intencional de renderer ou a falha da GPU; não equivale ao motivo da desconexão de rede.
- Outro handoff, `2026-11-27-arena-backdrop-pass.md`, já registrava sockets caindo a cada 1–3 segundos durante o evento. O padrão de leituras duplicadas do vídeo é compatível com esse caminho de reconexão. Isso ainda é uma inferência, não uma captura de frames WebSocket desse incidente.
- `scripts/fetch-server-logs.sh` recuperou 46 arquivos para `debug-logs/2026-11-27_21-27-04/`; o mais antigo é de 00h42 UTC, posterior ao vídeo. O container atual foi criado às 01h11 UTC e seu histórico Docker não contém o intervalo do incidente. Não confundir ausência nesses arquivos com ausência de erro durante o vídeo.
- Consulta em transação `BEGIN READ ONLY` contou zero registros de `party_outbox` entre 00h29 e 00h36 UTC. Não foi confirmado um surto de notificações de party nesse intervalo.
- Inspeção posterior do host: checkout `41e7bb9`, sem overrides de processo `THROTTLE_LIMIT`/`THROTTLE_TTL`, `NODE_ENV=development`. Isso é um snapshot posterior, não prova da configuração de cada componente no instante do vídeo.

## Mecanismo reproduzido

1. `BattleStore.bindEvents()` já chama `resync(character, inventory)` após reconectar.
2. `PlayComponent` também observava `connected` e, 80 ms depois, chamava as mesmas três recargas. O teste executa os dois consumidores reais e falhava com duas chamadas, onde basta uma.
3. `InventoryStore.load()` lê inventário e equipamento; `BattleStore.load()` lê a fila. Essas duas consultas eram duplicadas; `/characters` podia compartilhar uma requisição ainda em andamento.
4. Cada conexão também dispara quatro históricos no chat. Inicialização e conexão podiam sobrepor outros quatro pedidos. Não havia compartilhamento da leitura nem espera após 429.
5. O guard global tem padrão de 60 pedidos por 60 segundos, por handler e tracker IP. Os quatro canais de histórico usam **o mesmo handler**, portanto compartilham seu orçamento. Uma reconexão a cada 2 segundos produz até 120 pedidos/minuto desse handler por navegador. Os recursos duplicados chegam a 60 pedidos/minuto por handler, antes de contar outros usos.
6. Um 429 é uma recusa HTTP anterior ao controller. Não explica, sozinho, a impossibilidade de enviar `chat:send`: envio de mensagens, movimento, quebra e sincronização da cidade já usam Socket.IO com transporte WebSocket.

Trocar requisições por WebSocket sem eliminar reconexões e recargas repetidas apenas transfere trabalho para outro transporte. Para gameplay, snapshots autoritativos versionados enviados pelo socket são uma evolução adequada; precisam substituir leituras redundantes, não acrescentar outra fonte de recarga.

## Mudanças locais

- `PlayComponent`: somente notificações de party recarregam seus recursos; reconexão fica com `BattleStore`.
- `IdleChatComponent`: compartilha a leitura em andamento e suspende novos históricos após 429 até `Retry-After` (segundos ou data HTTP). Se o header faltar ou for inválido, espera 60 segundos. Mensagens já recebidas são preservadas; envio pelo socket segue independente.
- CORS expõe `Retry-After` para o frontend em outro domínio.
- Client registra conexão/desconexão, horário UTC, transporte, motivo e código de fechamento disponível. Não registra token ou payloads de gameplay.
- Gateway registra motivo, socketId e transporte antes de executar a limpeza de desconexão, inclusive se a limpeza falhar ou se o socket for antigo.

Não houve alteração de limites do Throttler, migração, escrita no banco de produção, início de evento em produção, push ou deploy.

## Medição exploratória dos vasos

Executado o `TownVases` real, empacotado com esbuild e three.js, em Node; 1.000 raycasts sobre 500 instâncias: p50 ~0,053 ms, p95 ~0,065 ms, máximo ~1,64 ms. Com zero vasos, p95 ~0,0004 ms. Esse microbenchmark não sustenta atribuir a tempestade HTTP ao picking. **Não mede GPU, frame time, browser, dispositivo do jogador ou a cena completa.** Nenhuma otimização especulativa de vasos foi aplicada.

Em 28/11, teste adicional no Chromium com WebGL real (backend gráfico SwiftShader): cidade com dois personagens, 500 vasos, vinte quebras com efeitos e fim do evento. `renderer.info.memory.geometries`: **236 → 239 → 236**; texturas: **118 → 118 → 118**. O teste verifica alocação em três lotes e liberação dos recursos. Passou; não reproduziu vazamento de geometrias nesse cenário. Não inclui rede/backend e não demonstra capacidade de FPS na GPU do jogador.

## Validação das mudanças locais

- Regressões RED antes das correções: duplicação das três recargas na reconexão; sobreposição dos quatro históricos; novas leituras durante Retry-After; motivo de desconexão não capturado pelo lifecycle do Nest.
- Grupo focado de frontend: 17/17 passou após correções.
- `node apps/api/test/town-roster.test.js`: 30/30 passou; `town-event-grant.test.js` passou.
- Builds da API e frontend production passaram; frontend com avisos de orçamento de CSS. `tsc -p tsconfig.spec.json --noEmit` e `git diff --check` passaram.
- Suíte completa de frontend: 772 executados, 771 passaram e `TownRuntime ... warmTownAssets fills the shared cache without throwing` excedeu 5 segundos, com erro subsequente de expectation após o timeout. Repetido sozinho, sem mudar código ou timeout: passou em ~604 ms. Não declarar que a execução integral ficou verde.
- Novo diagnóstico gráfico de 500 vasos: 1/1 passou em execução separada (os demais testes do arquivo foram filtrados).
- Revisão independente encontrou e corrigiu a perda do argumento de desconexão pelo Nest; revisão posterior sem achados acionáveis.

Logs desta validação de 28/11: `/tmp/nanommo-event-investigation/` (temporários; resultados relevantes preservados aqui).

## Próxima evidência necessária para encerrar

Reproduzir em ambiente controlado com 500 vasos e duas sessões, coletando o motivo do socket no início, durante e depois do evento, junto com Network/WS e Performance. Não reproduzir deliberadamente em produção sem autorização.

- `ping timeout`: correlacionar com long tasks do browser e atraso do event loop do servidor; identificar qual lado deixou de processar heartbeat.
- `transport close`/`transport error`: coletar código de fechamento e erros do proxy/transporte, sem deduzir timeout apenas pelo texto genérico.
- `io server disconnect`: rastrear o caminho explícito no gateway e o erro anterior.
- Perda de WebGL: identificar o canvas/renderer e verificar se precede ou sucede a queda do socket.

Aceitação: evento completo sem ciclo de reconexão; chat confirmado pelo servidor durante o evento; ausência de tempestade HTTP/429 no uso normal; uma recarga de recursos por reconexão provocada; nenhuma repetição de histórico durante Retry-After. A instrumentação adicionada permite distinguir essas hipóteses; o vídeo atual não contém o motivo que faltava.
