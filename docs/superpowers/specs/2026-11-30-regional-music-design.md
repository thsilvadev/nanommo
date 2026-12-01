# Transições musicais regionais confiáveis

## Intenção e comportamento aprovado

A trilha acompanha `character.currentMapId`, ou seja, a chegada confirmada pelo servidor. Isso vale para viagens, chegada de grind a cidade e de cidade a grind, grind a grind, teletransporte para cidade salva e teletransporte administrativo. A intenção de viajar e a espera por uma batalha não antecipam a música do destino. Mapas da mesma região preservam a faixa e sua posição.

## Abordagens

Foram apresentadas correções pontuais no serviço atual e extração de um controlador com estados explícitos. O usuário escolheu o controlador, para concentrar carregamento, reprodução, fades e cancelamento em um único responsável. Permanecem Angular e HTMLAudioElement, sem novas dependências.

## Desenho aprovado

- `GameAudioService` continua resolvendo região/playlist, evento da cidade, configurações e efeitos. Delega a reprodução musical a um controlador dedicado.
- O controlador representa explicitamente silêncio, carregamento, reprodução, transição e bloqueio por autoplay. Cada pedido identifica a geração vigente; callbacks de pedidos substituídos apenas limpam seus próprios recursos.
- Ao chegar a outra região, carrega a faixa do destino mantendo a atual até que o destino possa tocar. Faz crossfade: fade out da anterior e fade in da nova, mantendo os atuais 850 ms de transição e 900 ms de entrada inicial. A sobreposição dura somente o fade; no fim, a faixa anterior é pausada e liberada.
- Durante mudanças rápidas, somente a transição mais recente pode continuar. Nenhuma conclusão atrasada, fim de faixa ou recuperação pode promover uma região antiga ou cancelar o trabalho atual.
- Uma faixa da região anterior que termina durante o carregamento não é reiniciada. Na região atual, o término avança normalmente pela playlist.
- Somente `NotAllowedError` aguarda gesto para desbloqueio. Interrupções transitórias têm novas tentativas automáticas com limite e intervalo; falhas de mídia avançam por alternativas disponíveis sem um ciclo de tentativas a cada poll. Região nova ou recuperação do navegador permite nova tentativa após esgotamento.
- Volume e mute alteram os ganhos das faixas sob controle, preservando o andamento do fade. Não são necessários para disparar uma troca de região.
- O retorno de aba em segundo plano reconcilia o tempo decorrido do fade e encerra a faixa antiga. Destruir o serviço interrompe todas as faixas, tentativas e listeners.
- A música de evento continua substituindo a regional somente enquanto o evento se aplica à cidade atual, com entrada sincronizada ao tempo do evento.

## Escopo e validação

A mudança abrange somente o fluxo de música, sua integração e testes. Não altera regras de viagem, músicas/ordem das playlists ou efeitos de combate.

Testes determinísticos devem cobrir as falhas reproduzidas, cidade ↔ grind, grind ↔ grind entre regiões e dentro da mesma região, teletransporte, trocas rápidas A → B → C, play atrasado, autoplay, mute/volume durante fade, avanço de playlist, saída de evento, retorno à aba e destruição durante carregamento. Rodar testes de áudio, suíte frontend e build/typecheck, reportando falhas externas ao escopo.

## Evidências da investigação

- Em `game-audio.service.ts`, a rejeição de qualquer `play()` define `pendingMusicBlocked = true`; a região fica na faixa anterior até algum gesto ou configuração.
- Reprodução com `AbortError`: após 20 polls, destino com uma única tentativa, bloqueado, região anterior ainda tocando.
- Ao encerrar a faixa anterior nesse estado, o poll a retoma como música corrente. O sucesso de `tryResumeMusic()` remove o listener de recuperação, embora o destino permaneça pendente.
- Os 37 testes existentes passaram nas asserções no ChromeHeadless; o launcher reportou erro de encerramento do Chromium. A reprodução adicional usa o serviço real transpilado e uma interface de mídia controlada.
- A sobreposição permanente relatada ainda não foi reproduzida. O desenho estabelece limites e limpeza explícitos para a transição, e a validação deve exercitar cancelamentos e callbacks atrasados.
