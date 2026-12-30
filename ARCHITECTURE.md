## Bestiário, histórico curto e nomes traduzidos — 2026-12-30

- **O Bestiário tem tabela própria** (`bestiary_entries`, uma linha por personagem e monstro, mortes até 5) e nunca lê o histórico de batalhas. Numa coluna de `characters`, a lista viajaria em todo aviso do personagem.
- **Depois da quinta morte não há consulta nenhuma:** o servidor guarda em memória os pares completos. Ao reiniciar, cada par custa uma consulta e volta para a memória. A contagem é feita dentro da transação que fecha a batalha, então uma entrega repetida não conta duas vezes.
- **A migration semeia uma única vez** a partir das batalhas que ainda existem. É a última chance: dali em diante o histórico é cortado em 30, no máximo a cada dez minutos por personagem e fora da transação.
- **O servidor continua falando inglês** e o cliente traduz. Nomes vêm de `locales["pt-BR"]` nos catálogos; frases, de `core/translations-pt.ts`: `SCREEN_PT` (telas), `SERVER_PT` (recusas) e `SENTENCES_PT` (frases com nome ou número). Só o push é escrito nos dois idiomas pelo servidor, porque chega com o jogo fechado.
- **Corpos guardam a casa, mas não fecham a passagem.** O corpo é meia barreira: sem outro caminho, quem anda o atravessa de uma vez até a casa livre atrás dele e nunca para em cima. Três corpos lacram um canto e a luta iria até o limite de tempo; ali, sem casa livre, quem anda troca de lugar com o corpo da frente. Batalhas já na fila repetem a regra antiga.
- **Parede inimiga é barreira completa** (`Barriers` em `targeting.ts`). Ninguém passa por ela andando, arremessado ou puxado. A Fire Wall reage ao toque, então o inimigo anda até ela e volta; uma parede sem dano nem empurrão nos dados é sólida e o caminho dá a volta. Uma Magic Wall futura é só dado de skill. Teleporte não atravessa casas e fica de fora.

## Luz do equipamento: refino na luz de cada peça, essência por dentro — 2026-12-28

Substitui, na decisão abaixo, onde cada luz aparece e a cor do refino por tier.

- **A luz do refino é do modelo, não do tier** (`gear-lights.ts`). Cor de tier brigava com a roupa, sobretudo a dos magos. O build do site falha se um modelo não tiver a sua.
- **O contorno é do refino (+11 e +12); a essência corre por dentro da peça.** Assim cada uma tem o seu lugar, e cores diferentes no mesmo set não formam um contorno remendado.
- **A luz nunca troca a pintura**: é somada em modo *screen* e puxa a cor da própria textura.
- **Fagulhas e estrelas são uma malha só por conjunto**, presa ao esqueleto e animada na placa de vídeo por um relógio comum. Nada roda por quadro no JavaScript. Custo no +12: duas chamadas de desenho a mais por personagem (contorno e fagulhas).

## Luz do equipamento: a essência dá a cor, o tier dá o refino — 2026-12-28

- **A cor é dado da essência** (`essence.color` em `items.json`), não uma tabela no cliente: monstro novo não pede código. A API recusa essência sem cor ao subir; o build do site também exige o ícone.
- **Quem olha recebe cores, não o id.** Troca a decisão 3 das essências (só o tier): `visibleEssence` manda até duas cores por peça. Pela cor dá para deduzir a essência, como já dava para ver a cor no jogo; o id e os efeitos continuam de fora. Durante o deploy, um servidor antigo que mande o tier só deixa a peça sem luz.
- **O contorno é alargado na tela, não ao longo da normal.** Empurrado pela normal, o lado de trás entrava na capa e a luz sumia ali.
- **A luz do refino vai pintada nos vértices** (`glintLight`), então qualquer mistura de tiers e níveis usa um material só.

## Personagem na cidade: poses próprias e ajuste medido — 2026-12-28

- **As poses de cidade são geradas por nós** (`tools/character-assets/city-poses.mjs`, cinemática inversa sobre os nossos esqueletos) e entram em `animations.glb`. Sem esses clipes, o jogo volta para `Idle` e `Walk`.
- **Arma guardada entra na mesma malha `Gear`**, presa a `spine_03` ou `pelvis`: nenhuma chamada de desenho a mais por personagem. Guardada e na mão são duas geometrias em cache.
- **Capa e arma guardada são medidas, não posicionadas à mão** (`cape-fit.ts`, `stow.ts`), com a roupa posada nos clipes reais (`cape-poses.ts`): peça, capa ou arma nova não pede números por combinação.
- **A runa é um objeto à parte** em combate e nos retratos, como o arco, porque balança. O braço é posado por cima da animação e cede quando o braço tem outra coisa a fazer (`rune-hover.ts`).

## Teleporte, guia de missões, falas da caça e segurança — 2026-12-26

- **O teleporte entre capitais é dado do NPC** (`npc_catalog.json`, `teleport: { price, routes }`); o servidor confere lugar, rota, party e ouro numa transação. Rota nova não pede código.
- **`QuestGuideStore` é a única fonte das marcas** sobre NPCs, da bolinha e do guia. O progresso de itens é contado na mochila que o cliente já tem; a lista só é relida quando as missões mudam.
- **As falas da caça usam o `SpeechDirector` do torneio** com outras falas e chances. São só apresentação, sorteadas por hash da batalha: todo membro do grupo vê a mesma.
- **O anti-robô é configurado só na API** (`GET /auth/human-check`): ligar ou trocar chave não pede build do site. Falha do Cloudflare deixa passar e alerta, porque os limites por IP e a trava de conta continuam.
- **`securityLog` é um objeto do módulo, não um provider:** guards, gateway e serviços registram sem mudar construtores. As contagens ficam na memória do processo, o que basta com uma API só.
- **`publicErrorMessage`** é a única saída de erro do socket: passam exceções nossas e códigos `MAIUSCULOS`; o resto vira uma frase genérica.

## As cinco últimas árvores: projéteis, imunidades num lugar só e dano repartido — 2026-12-24

- **O que um chefe não sofre está em `battle-engine/ranks.ts`.** Quem empurra, puxa, rouba, guarda alma ou aplica status pergunta a `isImmune`, `durationFactor` e `damageFactor`. O monstro só declara `rank`. Hoje nenhum monstro tem um: é a base para os chefes.
- **Projétil é estado da luta, não um dano agendado.** A flecha da Piercing Shot anda uma casa por tick numa linha fixada no disparo (`gridLine`), acerta quem está na casa quando ela chega e cada inimigo só uma vez. Não depende de o arqueiro ou o alvo continuarem de pé.
- **"Nenhuma skill tem efeito" é um flag de status (`skillImmune`)**, lido num portão só (`reaches`), por onde passam skill mirada, área, chão, flecha, passiva de resposta e buff de grupo. Não há comparação com o id da Whirlwind.
- **Toda perda de HP passa por `loseHp`.** É ali que o Guardian Link reparte (depois das defesas, sem reduzir a parte do guardião) e que Last Stand segura em 1 de HP. Um dano novo que mexer em `hp` direto fura as duas.
- **O mais forte conta (`strongestBy` em `status_effects.json`):** Concentration, Hunter's Mark e o elo não somam. O Gambit pula a linha que não mudaria nada.
- **Um elemento por arma:** a Infusion é a única fonte de Fire, Water, Earth e Wind em arma. A carga dos catálogos recusa outra.
- **Zerar a maestria é dado que roda uma vez:** a migration grava `mastery_twenty_reset` em `one_time_changes`, então rodar de novo não muda nada. A API nova não sobe com ela pendente. Ordem do deploy e volta atrás em `docs/deployment/mastery-twenty-cutover.md`.

## Rod: aura lida na hora e servo como ator da luta — 2026-12-24

- **Aura lida, nunca gravada nos inimigos.** Madness é um status só do conjurador; `strongestFoeAura` (`battle-engine/foe-aura.ts`) é consultada a cada leitura de MDEF. Quem entra depois já é afetado, e a aura acaba num lugar só. As telas usam a mesma função para o ícone.
- **Entre lutas, o servo é só um status do dono** (`{ type: 'servant', monsterId, hp, expiresAt }`), que usa o caminho de persistência que já existia, sem tabela nem coluna nova. Na luta ele vira mais um ator (`servantOf`), criado por `bringServant` e fora de `input.actors`: por isso nenhum código de recompensa, quest, maestria ou penalidade o enxerga.
- **Os monstros que podem virar servo são congelados com a luta** (`definitions.servants`), então um replay não depende do catálogo de hoje.
- **`servantOf` é a regra única de alvo:** condições e curas de aliado o ignoram, e a pergunta "alguém está de pé?" também. `SERVANT_STAT_SHARE` (`battle-engine/servant.ts`) é o único botão de força.
- **`endsOnKo`** marca o status que acaba na queda do dono (Madness, almas, servo), para nenhum reviver trazê-lo de volta.
- **Duas exigências numa skill:** `prerequisite` continua sendo o pai na árvore; `alsoRequires` soma outras. Quem lê os dois é `skillGates`.

## Essências: carga congelada na luta e aura que só conhece o tier — 2026-12-24

- **Contexto:** 29 essências dão atributos, passivas e ativas a uma peça de equipamento. A luta é simulada antes de acontecer e pode ser revista meses depois, quando os números do catálogo já mudaram.
- **Decisão 1, a peça guarda só os ids:** `instanceData.essences` é uma lista de ids de item. Nível, números e reações vêm do catálogo quando a luta é montada, e aí são copiados para `snapshot.essence` (atributos, skills com nível, `reactions`, flags). O motor lê só essa cópia. Campo ausente = resultado de antes.
- **Decisão 2, passivas são reações:** usam o mesmo formato das reações de monstro (`reaction` em `skill_trees.json`), com `byRank`. Nenhum id de essência aparece no motor.
- **Decisão 3, a aura recebe só o tier:** `essenceGlow` e `visibleEssence` (shared) reduzem a peça a um número de 2 a 5 antes de sair do servidor para cidade, grupo e arena. Quem olha vê que há essência, não qual. A exceção é o card público do torneio, que já publica a build inteira.
- **Decisão 4, aura é uma casca:** a malha da peça repetida, empurrada pelas normais e desenhada por trás, com mistura pré-multiplicada (a aditiva sumia em chão claro). A cor do tier vai pintada nos vértices: um material só e um desenho por pessoa. Na cidade, todo mundo na tela brilha; quem está fora dela, não. Uma casca simplificada foi testada e descartada: quase o mesmo custo e contorno com farpas.
- **Custo:** mudar um número no catálogo vale só para lutas geradas depois. E todo caminho que move um item precisa levar o `instanceData` inteiro.

## Maestria 20, Dagger e Staff: efeitos no chão, canalização e flags de status — 2026-12-23

- **Contexto:** a Fire Wall e a Blizzard deixam algo no chão, a Blizzard dura 10 s, e Shadow Step e Frost Heart mudam quem pode ser alvo, agir, tomar dano ou ser empurrado. O motor só conhecia efeitos presos a uma unidade e ações que acabam no próprio tick. E salvar o Gambit durante a luta sorteava de novo as próximas.
- **Decisão 1, o chão é uma lista de células do motor:** cada efeito (`Ground` em `group-simulator.ts`) guarda dono, time, células e fim, e avisa a arena com `ground_start` e `ground_end`. Quem entra nele por qualquer motivo (andar, ser empurrado ou puxado, reviver) passa pelo mesmo lugar, no máximo uma vez por tick. A Fire Wall usa o encontro; a Blizzard usa o dano repetido e o status de quem está em cima. O chão sobrevive à queda do dono, menos o da skill canalizada, que acaba com ela.
- **Decisão 2, canalizar é uma ação só:** `unit.channel` ocupa o personagem do começo ao fim, como um ataque ou um cast. Enquanto dura, nenhuma linha do Gambit é lida, nem a de poção acima dela. Só acaba no tempo, ou com Stun, Silence, empurrão, puxão ou morte; o SP não volta. O medidor de movimento enche como num cast. As explosões entram no log como `splash` com o `groundId`, então não contam como novo uso de skill (recarga, SP, maestria).
- **Decisão 3, o que um status faz está no dado:** `untargetable`, `blocksActions`, `immuneToDamage`, `untouchableByPush`, `revealable`, `retreat`, `statusOnEnd` e `nextBasicAttackCrit` são campos de `status_effects.json`. O motor lê as definições congeladas na entrada da batalha (`definitions.statuses`), nunca o id do status nem o catálogo atual. Um replay vê as regras do dia em que a luta foi gerada, e um status sem o campo se comporta como antes.
- **Decisão 4, o sorteio sobrevive à mudança de build:** a próxima luta solo segue a última luta do mapa (esperando, em andamento ou encerrada), lida do fim do `seedUsed`. Salvar o Gambit, trocar equipamento ou subir atributo simula de novo as próximas lutas com o mesmo monstro, raid, busca, esquiva e drops. O roubo segue a regra: a semente leva o número da tentativa, não o tick.
- **Por quê:** a fila mostra cinco lutas à frente. Qualquer sorteio que o jogador consiga mover vira um jeito de escolher o resultado. Alternativas rejeitadas: uma coluna nova para o índice (exigiria migration) e uma linha do Gambit interromper a nevasca (pagaria o SP sem nenhuma explosão).
- **Custo:** sair do mapa andando não sorteia lutas novas, só a morte (SPEC §11.2). Com a fila vazia há mais uma leitura, a da última luta do personagem no mapa, que precisa de índice em `battle_queue_entries`. Todo código que pergunta se alguém está conjurando precisa contar `channel` além de `pendingCast` (`isCasting`).

## Comportamento de monstro em dados: reações e unidades que escapam — 2026-12-23

- **Contexto:** a Silk Prey era uma checagem do id da aranha dentro do motor. Sticky Mud, Silk Snare, Greater Poison e as essências (entrega futura) pedem o mesmo formato: "quando acontece X, com tal chance, faça Y". E Bandit e Ranger passaram a fugir da luta, coisa que nenhum leitor do log conhecia.
- **Decisão 1, reação é dado:** o campo `reaction` numa skill passiva de monstro (`MonsterReaction`) diz gatilho, chance, recarga, distância e efeito; uma função só (`react()` em `group-simulator.ts`) executa todas, sem olhar o id do monstro. O sorteio usa semente própria (`reaction:<skill>:<alvo>`) e só acontece quando a reação poderia agir, então nenhum sorteio que já existia muda de lugar. Reação não dispara reação.
- **Decisão 2, quem escapa sai da luta:** a unidade deixa o simulador no fim do tick e entra em `escapedActorIds` (no log solo, `header.escaped` com `monster` ou `raid`). O resultado continua `win` quando não sobra inimigo; quem paga XP, item, quest, maestria ou contagem confere essa lista.
- **Por quê:** um terceiro resultado além de `win` e `loss` obrigaria todo leitor de `outcome` a mudar, e os que esquecessem tratariam a fuga como derrota (com perda de XP). Em troca, um leitor de `outcome` que esqueça a lista de fugas pagaria a recompensa do monstro que escapou: todo ponto que paga precisa conferi-la.
- **Compatibilidade:** campo ausente = resultado de antes; as batalhas já geradas guardam a própria cópia das skills e não mudam. A checagem antiga da Silk Prey ficou só para elas.
- **Custo:** `win` já não garante que o monstro morreu, e toda projeção SQL do log precisa pedir `escapedActorIds`.

## Fundação da progressão: condições antigas traduzidas na leitura, campos de motor opcionais — 2026-12-23

- **Contexto:** três condições de gambit aposentadas continuavam salvas em páginas de jogadores, no gambit inicial e em cinco monstros, e nunca disparavam. O começo do jogo também precisava de veneno com dano fixo, proteção temporária, craft com rendimento e Fire Ball mais fraco, sem mudar batalhas já geradas.
- **Decisão 1, tradução na leitura:** `normalizeLegacyGambitLines` (`packages/shared/src/battle-engine/legacy-gambit.ts`) converte as linhas antigas em todo caminho que lê uma página (solo, party, torneio, editor). Nada reescreve a página salva; os dados de origem (gambit inicial e `monsters.json`) foram corrigidos. A mesma regra vale para a escolha salva de torneio com Antidote mais outro tônico (`storedCourtesy`).
- **Por quê:** sem migration nem corte em produção. Alternativas rejeitadas: o avaliador aceitar os ids antigos (ressuscita o formato) e uma migration que reescreve as páginas (mesmo resultado, mais risco).
- **Decisão 2, campos opcionais no motor:** `damagePerTick` no efeito da skill (com `hitsOnExpiry` na instância do status), `blocksStatuses` no status, `grantStatus` no item, `matkMultiplier` no efeito, `outputQuantity` na receita. **Campo ausente = resultado de antes**, então batalhas e replays guardados não mudam.
- **Custo:** todo novo caminho que leia uma página de gambit precisa chamar a tradução; o executor v1 ignora `grantStatus`, `blocksStatuses` e `hitsOnExpiry` (só repete logs antigos).

## Raids solo: segundo monstro no caminho solo, rotulado `raid` no log — 2026-12-22

- **Contexto:** raids só existiam em party; a batalha solo nascia com um monstro e todo leitor do log (painel, status, animação, recompensa) assume um só.
- **Decisão:** `simulateBattleV2Solo` aceita `raidMonsterDefinition`. O log legado chama o segundo monstro de `'raid'` (não `'monster'`) e ganha `header.raidMonsterId/raidSnapshot`, `hpRemaining.raid` e `checkpoint.foes`, só quando ele existe. O sorteio (`rollRaidMonsterId`, o mesmo da party) usa semente própria e o resultado fica no `roster` de `encounter_clocks`. As regras de esquiva e fuga contra vários ficam em `modules/battle/raid.ts`.
- **Por quê:** quem lê `'monster'` continua vendo só o principal, sem mudança; lutas sem raid ficam idênticas. Alternativa rejeitada: rodar a raid solo como party de um, que trocaria de sistema de fila no meio do progresso offline.
- **Custo:** todo leitor que quer "qualquer inimigo" precisa aceitar `'raid'` também; um job Bull extra (`idle-journal-raid`) por raid gerada.

## Gambit Cards: ids estáveis de linha, `gambitLineId` no log e corte por espectador — 2026-12-21

- **Contexto:** as cartas de gambit sobre a arena precisam acender **a linha que realmente disparou** em cada decisão do personagem do jogador, sem que ninguém veja o gambit de outra pessoa. O log de batalha não dizia qual linha disparou, e as linhas não tinham identidade (só `priority`, que muda ao reordenar).
- **Decisão:** (1) toda linha ganha `id` estável, atribuído em `GambitService.canonicalizeLines` (e em `lockGambitLines` ao travar um lutador do torneio) e preenchido de forma preguiçosa na primeira leitura, sem migration SQL. (2) O simulador V2 grava `payload.gambitLineId` nos eventos que uma escolha de gambit causa (attack, use_item, cast_start, use_skill, move de aproximação) dentro de `record(...)`; é só log: não lê RNG nem muda ordem, decisões ou resultado. (3) Tudo que sai do servidor para um jogador passa por `stripGambitLineIds(events, actorDoJogador)` (`modules/battle/gambit-line-privacy.ts`): party, histórico de party e torneio (HTTP e socket; no torneio, o log é publicado sem nenhum id para todos). (4) Canal privado do torneio: quem luta na partida recebe `match.own = { actorId, lines, decisions }` no `GET /tournament` e `tournament:own-decisions` na sala `char:<id>`; o cliente mescla essas decisões nos próprios eventos por `(tick, action)`.
- **Por quê:** o id na linha sobrevive a edições, liga/desliga e reordenação, e o id no evento torna o "card certo" um fato do servidor, não um palpite do cliente (o cliente não simula). Cortar por espectador num único helper evita um vazamento por rota; o vazamento achado em `partyBattleDetail` (payload espalhado no histórico com o id de todos) mostrou o risco.
- **Custo:** alguns bytes por evento de ação no log; uma mensagem extra por fatia do torneio para cada lutador que decidiu algo; batalhas antigas, sem id, só acendem um card quando há exatamente uma linha ativa com aquela ação (senão a varredura não para em nenhum).
- **Cliente:** `GambitCardBarComponent` fica no slot `.arena-hud-slot--bottom-left` da arena (variáveis `--arena-hud-left/bottom/inset`, tamanho por `cqi` de `.arena-scene`, ordem z em variáveis `--arena-z-*`), pintado pelo `refreshHud` (~30 Hz) com escrita direta no DOM, para que uma tela maior depois (chat dentro do canvas, inventário em janela) só mova variáveis do slot.

## Animais: salas de mapa movidas pelo gateway, heartbeat de 1 s e retry com semente nova — 2026-12-18

- **Contexto:** em produção o contador "Players in map" ficava em 0 e os animais paravam ao chegar numa cidade até dar reload; a galinha e o macaco congelavam de vez.
- **Decisão:** (1) uma transição de mapa move todos os sockets do personagem (sala `char:<id>`) para a sala `map:<novo>` e lhes manda o `map:presence`; o `town:syncRoster` entra na sala antes de ler o snapshot (assinar, depois ler). (2) O dono da cidade publica, além das pernas novas, o conjunto inteiro das pernas a cada 1 s (`town:fauna:snapshot`). (3) Uma decisão sem destino tenta de novo com uma semente nova (`retryLater`). A galinha deixou de ser clicável (reage só a quem chega perto).
- **Por quê:** a entrada na sala dependia de um lookup que nunca funcionou no gateway com namespace; deltas sem reenvio deixam o cliente errado até a próxima perna; a mesma semente repete a mesma falha para sempre. É o modelo dos jogos .io: estado completo frequente e sala = presença no mundo.
- **Custo:** um publish extra por cidade ocupada por segundo (poucas centenas de bytes); um write no Redis a cada 2 s quando um animal não acha destino.

## Animais clicáveis só por intenção ao dono da cidade; araras em par numa perna — 2026-12-18

- **Contexto:** S12 trouxe o gato de Caelum, o par de araras de Kwaiouá e o macaco de Aramaia, o primeiro animal clicável.
- **Decisão:** o clique é só uma intenção (`town:faunaClick` → `{accepted}`), filtrada por personagem (1 a cada 2 s, online na cidade, só macaco) e guardada no Redis `town:fauna:clicks:<mapId>`; quem tem o lock da cidade a consome no próximo tick e o cérebro decide (fugir só no chão, 1 vez a cada 5 s). O par de araras é um animal no catálogo e no servidor (uma perna), desenhado como dois modelos no cliente.
- **Por quê:** mantém a autoridade e o determinismo do motor de S11 (um dono por cidade, cérebros puros) com várias instâncias; um par em uma perna não dobra o tráfego nem cria sincronia entre dois cérebros.
- **Custo:** o macaco reage no tick seguinte (até ~500 ms); as duas araras sempre voam juntas.

## PIX donations settle only from a Mercado Pago re-fetch — 2026-12-17

- Soul Tokens can now be bought with PIX (R$ 1 = 1,000 ST, bonus on bigger packages from `@nanommo/shared`). The only credit path is `settlePixPayment` (`modules/payments/pix-settlement.ts`): it runs after the server re-fetches `GET /v1/payments/{id}` from Mercado Pago, whatever triggered it (webhook, status poll, 5-minute sweep). The webhook body and the client never decide an outcome; the signature check (`MERCADOPAGO_WEBHOOK_SECRET`) only filters noise.
- Exactly-once is a conditional `UPDATE pix_payments ... WHERE status IN ('pending','expired','cancelled')` claim in the same transaction as `creditSoulTokens`. An approved payment credits rows we expired or cancelled (the money arrived). Transient errors leave the row unsettled; Mercado Pago's redelivery (webhook answers 500) or the sweep (session advisory lock `pix_reconcile`) retries.
- The sweep covers lost webhooks for late payments too: it polls `pending`, `expired` and `cancelled` rows that have a provider id and were created in the last 24 h, until Mercado Pago reports a final status (`last_provider_status` in `approved`, `cancelled`, `rejected`, `expired`, `refunded`, `charged_back`). A row flips from `pending` to `expired` only after a successful MP check (status poll or sweep), never on a throttled or failed one. Mercado Pago gets `expires_at` + 2 minutes as `date_of_expiration`; the player sees 30 minutes.
- `pix_payments.user_id` is `ON DELETE SET NULL` so a paid charge always leaves a trace; a paid orphan becomes `credit_failed`. Refunds mark `refunded` with no automatic clawback (manual decision).
- The feature is off when `MERCADOPAGO_ACCESS_TOKEN` is unset; the keys are not in the deploy's `require_env`. Operator guide: `docs/deployment/pix-donations.md`. Tournament wagers stay ST-denominated (accepted gateway-ToS risk, user decision).

## Partida do torneio transmitida pelo socket, 10 s adiantada — 2026-12-16

- **Por quê:** os vídeos de 15/12 mostraram a arena parando 2 a 16 s. O curl, fora do navegador, também travou nos mesmos momentos: handshake TCP de 1,1 a 4,2 s, com DNS sempre abaixo de 0,03 s. É perda de pacotes no caminho até a API, não o Node nem o banco: os jobs continuaram registrando e cada visualização levou cerca de 100 ms. O cliente só tinha cerca de 2 s de folga, porque a API revelava só até o relógio da batalha. O Grind não sofre porque recebe a luta inteira antes.
- **Janela adiantada:** a partida em `playing` é revelada até `tick decorrido + 20` (10 s, `TOURNAMENT_LOOKAHEAD_TICKS` em `apps/api/src/modules/tournament/tournament-live.ts`), sem passar do fim. Vale para a rota `GET /tournament` e para o socket. Abranda a regra do design do alpha ("não expor eventos futuros antes da hora"): o fim fica legível no DevTools no máximo 10 s antes de aparecer. As apostas já fecharam no início da luta, então nenhuma aposta depende disso. Não há criptografia: a chave estaria no cliente.
- **Socket:** `TournamentLiveFeed.step()` roda no `tick()` de 1 s do `TournamentService`, numa leitura só por segundo, qualquer que seja o público. Publica no Redis `gateway:tournament:live` e o gateway retransmite para a sala `tournament` como `tournament:live`. Há duas mensagens: `changed`, quando a fase do torneio ou da partida muda (o cliente busca a visualização de novo), e `events`, com `{ matchId, from, through, events }`. O log da partida é lido uma vez por partida. Cada fatia diz onde começa (`from`). Se o cliente perdeu uma fatia, `TournamentPlayback.append()` recusa a seguinte e o componente busca a visualização para recuperar, sem deixar buraco.
- **Cliente:** a página emite `tournament:watch` a cada conexão ou reconexão do socket e `tournament:unwatch` ao sair. Com o socket ativo, a visualização HTTP passa a ser consultada a cada 5 s (`TOURNAMENT_LIVE_POLL_MS`), só para o que é do jogador (aposta e saldo). Sem socket, volta aos 850 ms, como antes. O atraso da reprodução (cerca de 2,35 s) não mudou.
- **HTTP antes do socket:** a rota única por espectador veio do alpha e não teve decisão registrada contra o socket. Ela continua sendo a fonte do que é de cada jogador e da recuperação ao conectar.

## Torneio v2: morte súbita aos 240 s com bombas, atrás de `tournamentRulesVersion` — 2026-12-15

- As regras novas ficam no simulador V2 (`group-simulator.ts`) e só valem com `tournamentRulesVersion: 2`, que `tournament.service` passa a gravar. Com `1`, a partida roda como antes, evento por evento (300 s e raios alternados), para os replays.
- Os números e as funções puras ficam em `packages/shared/src/battle-engine/tournament-bombs.ts` (`TOURNAMENT_SUDDEN_DEATH_SECONDS`, `TOURNAMENT_BOMB_GAPS_SECONDS`, `TOURNAMENT_BOMB`, `tournamentBombLandTicks`, `bombPushTarget`). A casa de cada bomba e a direção do empurrão de quem está no centro saem de `Mulberry32` semeado pela batalha e pelo número da bomba.
- Os eventos `tournament_bomb_land` vêm de um ator sintético `stadium` (time `none`), sem alvo. `tournament_bomb_explode` sai um por atingido, com `actorId` igual ao alvo; o cliente trata isso com o conjunto `SELF_HIT` em `arena-actions.ts`.
- Uma bomba numa área vazia não gera evento de explosão no motor. O cliente deriva o estouro, o som e a plateia do `explodesAtTick` do pouso (`dueBombBlasts`, `tournament-arena.ts`), e pula as bombas que venceriam depois do fim da batalha. O motor e os replays ficam iguais.
- Se uma explosão derruba o último lutador dos dois times, vale o reinício por derrota mútua que o torneio já tinha (agora a closure `restartTournament()`).
- O relógio da partida e a luz do estádio usam sempre 240 s: os dados da arena não trazem a versão das regras. Só as partidas sorteadas antes do deploy ainda são v1; nelas, a contagem fica errada durante a janela do deploy.
- Substitui, na entrada "Câmera dirigida e noite no estádio", o relógio da luz (agora: dia até 90 s, pôr do sol até 150 s, noite até 210 s, amanhecer até 240 s) e as 8 tochas (agora 10, na borda do ringue de 10×10). A luz direcional passa do sol ao luar em 8 degraus, e `takeShadowsDirty()` pede um redesenho da sombra estática a cada degrau.

## Maestria do torneio vinda do grind — 2026-12-15

- `grindTournamentMastery` (`tournament-loadout.ts`) usa a mesma regra do snapshot do grind (`BattleService.buildSkillAvailability`): só as skills de `getSkillsForWeapon(categoria)`, com `rank = max(0, floor(Number(x ?? 0)))`. Uma regra só para os dois modos; o design falava em filtrar skills ocultas, mas o grind não filtra.
- A maestria é lida no sorteio, em cada `saveSetup` de quem não travou e no fechamento da preparação para quem não travou. Depois disso fica congelada com o resto da build. Os bots continuam com `rollTournamentMastery` e a mesma semente.
- Torneios já sorteados e ainda em preparação no deploy trocam para a maestria do grind no próximo salvamento ou no fechamento. Quem já tinha travado antes fica com a maestria sorteada.

## `showcaseGear` e `gearInfluence` na visão pública do torneio — 2026-12-15

- `showcaseGear` é o equipamento do sorteio reduzido a `{slot, itemId}`. A API só o manda durante a preparação e só quando a build não está visível (adversários), para o desfile vestir todo mundo sem expor `instanceData` nem as trocas feitas na preparação. Substitui a regra "adversários sem armadura" da entrada "Espada de duas mãos procedural e desfile da preparação".
- `gearInfluence` são os atributos sorteados do equipamento, já reservados dentro do teto de 490 (`reservedAttributePoints`, tirado de `tournamentAttributes`). Vai junto de `gear`, com a mesma regra de visibilidade. `tournamentActor` passa a usar a mesma função; reservar duas vezes dá o mesmo resultado, então as builds antigas não mudam (fixadas em 3 sementes). Valores não inteiros ou inválidos viram 0 antes da soma.

## Som do torneio fora do laço de desenho — 2026-12-15

- Os sons das partidas do torneio saem de um timer de 100 ms fora da zona do Angular (`TournamentComponent.audioTick`), como o timer de 10 Hz do grind, e não do `requestAnimationFrame`, que o navegador para numa aba escondida. A música, a consulta da partida e o timer continuam com a aba escondida; o laço de desenho cuida só do visual.
- `TournamentAudioClock` é o único cursor: entrega cada evento uma vez, com até 1,5 s de atraso (era 1,1 s, para não perder os lotes de ~1 s do timer numa aba escondida). Numa batalha nova, o primeiro `due()` só marca o tempo, então entrar no meio da partida não toca o que já passou.
- O relógio dos sons, o relógio da partida e a luz seguem o tempo da batalha na tela (`playback.now`), não o relógio do servidor, que corre uns 2,8 s à frente.

## Balões de fala do torneio: só cliente, mesma fala para todos — 2026-12-15

- `SpeechDirector` é puro e roda em cada espectador a partir dos eventos que cruzam a tela (`playback.feedback`); o servidor não sabe de nada.
- A escolha da fala é um hash da partida, do tick, do ator e da ação, então todos veem a mesma fala.
- As mensagens do chat global chegam pelo socket (`chat:message`). O id do remetente é o id do lutador, porque o lutador do torneio é o próprio personagem.

## Plateia e sons do torneio: arquivos aprovados, gerados por ferramenta e só no cliente — 2026-12-15

- Os sons do torneio e das skills saem de uma lista fechada, aprovada pelo usuário. `tools/arena-assets/sounds/prepare-sounds.mjs` corta, normaliza e codifica tudo a partir da pasta de candidatos, que não é versionada. Para trocar um corte, roda-se a ferramenta de novo; nunca se edita à mão.
- As reações da plateia são apresentação pura:
  - `StadiumCrowdCues` lê os mesmos eventos que já disparam os sons dos golpes;
  - `crowdSwells` sorteia a torcida a partir do id da partida, como a câmera dirigida.
  O servidor não sabe nada disso.
- A cor dos torcedores e o pulo da torcida são uniforms do shader da plateia (`CrowdFans`), sem reescrever buffers a cada partida.

## Espada de duas mãos procedural e desfile da preparação — 2026-12-15

A espada de duas mãos segue o modelo do arco: `shared/character-viewer/greatsword-pose.ts` posa os braços depois do mixer (IK de dois ossos, agora em `arm-ik.ts`, compartilhado com `bow-shot.ts`). Em repouso, as duas mãos ficam no cabo, na cintura do lado oposto à mão dominante, e a lâmina cai para trás com a ponta no chão: a inclinação é recalculada a cada quadro a partir da posição real da pegada. O ataque é um golpe diagonal de baixo para cima, também procedural (o clipe Attack sai, como no arco), que cruza a frente cedo porque o golpe corpo a corpo começa no tick do dano. Vale no retrato (`CharacterRig`), na arena (`TownCharacter.drive`) e na cidade (`TownCharacter.update`).

O desfile da preparação (`tournament/prep-showcase.ts` + `TournamentShowcaseComponent`) é calculado a partir do prazo da preparação no relógio do servidor: cada caixa mostra o lutador cujo intervalo de 10 s está correndo, então todos veem o mesmo. Como a API só manda o equipamento dos aliados durante a preparação, "tem equipamento" significa aliado; adversários aparecem sem armadura, com `equip_<maestria principal>_t1`. As rotinas de pré-luta usam só clipes que já existem.

## Câmera dirigida e noite no estádio: só apresentação, semeadas pela batalha — 2026-12-15

`StadiumDirector` (`arena/stadium/stadium-director.ts`) escolhe os planos da câmera automática do torneio a partir do que a arena já projeta (mortes, críticos, início de Fire Blast/Heavy Swing e de magias de suporte): plano aberto, giro lento em momentos calmos, close em crítico/abate/suporte, ângulo baixo em magia de área. Mínimo de 3 s entre cortes e um close a cada 6 s (abates furam as duas regras e cortam seco). A escolha é semeada pelo id da batalha e pelo número do plano, então quem assiste a mesma batalha vê os mesmos planos. Só roda no estádio, em modo automático e em batalha; o modo seguir manda sempre, e mexer na câmera pausa o diretor por 10 s.

`stadiumDaylight` (`stadium-daylight.ts`) dá as cores do sol, do céu e da luz ambiente pelo tempo de batalha (`ArenaFrameInput.battleElapsedMs`, vindo de `tournamentFrame`): meio-dia até 90 s, pôr do sol até 120 s, noite depois. A posição do sol não muda, porque as sombras do estádio são desenhadas uma vez só. A partir de 120 s as 8 tochas (`stadium-torches.ts`) acendem uma a uma; 4 luzes pontuais nos cantos do ringue levam a luz quente aos lutadores. Nada disso afeta a simulação.

## Casts interrompíveis e pouso do Blink Strike atrás de `skillRulesVersion` — 2026-12-15

As duas regras ficam no simulador V2 (`group-simulator.ts`) e só valem para entradas com `skillRulesVersion: 1`, que `solo-adapter` (grind), `shared-battle.service` (party) e `tournament.service` passam a gravar. Entradas antigas, na fila ou em replays do torneio, rodam como foram geradas (fixture em `apps/api/test/fixtures/skill-rules-legacy.json`).

- **Interrupção:** stun, silence ou empurrão que de fato move o alvo cancelam o `pendingCast` e registram `cast_interrupted`. Como SP e cooldown só são cobrados na resolução, nada é gasto; o Gambit pode recomeçar o cast. Vale para personagens, bots e monstros.
- **Blink Strike:** `blinkLandingOrder` (`grid.ts`) dá a ordem atrás → esquerda → direita → frente → diagonais, com esquerda/direita do ponto de vista de quem ataca. Sem casa livre, a skill vira Miss (`hit:false`, `reason:'blink_blocked'`) e ainda gasta SP e cooldown.
- **Cliente:** `cast_interrupted` fecha a janela de cast como `cast_fizzle` (barra, CastLoop, VFX de fumaça) e mostra "Interrupted!".

## Estádio do torneio: cenário fechado e estático, câmera que conhece o chat — 2026-12-12

O torneio não usa `ArenaScenery` (uma faixa que rola com a caminhada, escolhida por região), e sim `TournamentStadium` (`arena/stadium/`), um lugar fechado e parado: `ArenaRuntimeInit.stadium` escolhe um ou outro. As peças são caixas e formas com UV em metros e cor por vértice, juntadas por material (menos de 15 chamadas de desenho); as texturas são pintadas em canvas com semente. Por nada ali se mover, o mapa de sombras é calculado uma vez só (`shadowMap.autoUpdate = false`): quem acrescentar algo que se mova e projete sombra precisa rever isso. A plateia é uma `InstancedMesh` animada no vertex shader, sem custo por quadro na CPU. `stadiumFrame` calcula a distância e o deslocamento vertical da imagem (`setViewOffset`) a partir do espaço livre acima do chat (`stadiumChatCover`, em px, ligado a `--chat-height` de `tournament.component.css`).

## Efeitos visuais de combate: receitas em dados, projeção do log, um desenho só — 2026-12-12

Cada skill, consumível, status e ataque à distância tem uma receita em dados (`arena/vfx/vfx-recipes.ts`). A projeção lê o log da batalha e o relógio do servidor e diz quais efeitos estão vivos, de quem para quem (`vfx-projection.ts`, pura); outra função pura transforma isso em quads (`vfx-quads.ts`) e uma única `InstancedMesh` desenha tudo com um atlas de 32 px gerado em canvas (alfa pré-multiplicado: brilho e matéria no mesmo desenho). Como o log é conhecido, o projétil sai antes e chega no evento do dano; abrir a arena no meio da luta mostra o estado certo. Alternativas descartadas: sistema de partículas com estado (não reconstrói o passado e depende do FPS) e efeitos por sprite baixado (licença e peso). O torneio só revela o passado, então é visto com 1,8 s de atraso, e o resultado espera a cena. `scripts/validate-visual-effects.js` roda antes do build do frontend. Guia: `VISUAL_EFFECTS.md`.

## Imagens da interface no loading; monstros e NPCs sem 2D — 2026-12-11

O loading inicial carrega também as imagens da interface (`UiImagePreload`): os endereços dos itens, skills e status vêm dos catálogos e os fixos de `STATIC_UI_IMAGES`; `apps/api/test/ui-image-preload.test.js` falha se um template usar uma imagem de `/assets/ui` fora da lista. Monstros e NPCs só existem em 3D: não há imagem de reserva; enquanto o modelo não está pronto o espaço fica vazio. Listas pequenas demais para um canvas usam `MonsterPictureService`, que fotografa o modelo 3D uma vez por espécie.

## Níveis de navegação: decks com escada, rota em passos, o mesmo `TownNav` na API e no cliente — 2026-12-11

`TownSceneDef.decks` declara faixas andáveis elevadas (`rects`, altura `y`) ligadas ao chão por **uma** escada (`stair.door` no chão, `stair.landing` no deck, `ms` fixo). O `TownNav` continua com a grade do chão intacta (`blocked`, `reachableFrom`, `nearestReachable`, `path` ignoram decks) e guarda uma grade por deck. `route(from, to)` devolve passos: andar, escada, andar; no mesmo nível é um passo só, com o caminho de `path()`. `positionAt` e `townMoveArrival` andam sobre a rota: a pose ganhou `y`, `level` e o estado `stairs` (personagem não desenhado). **Por que passos e não uma grade 3D:** há um só ponto de troca de nível, o tempo da escada é fixo e as poses das cidades sem deck ficam idênticas bit a bit (poses douradas em `apps/api/test/town-wander-golden.json`).

Protocolo: `town:move` aceita `level`; `TownMove.fromLevel`/`toLevel` e `TownWakeFrom.level` só são gravados quando uma ponta é um deck; ausente = chão, então os estados antigos do Redis valem. O servidor recusa nível desconhecido (`INVALID_TARGET`). No cliente, `walkPoint` (antes `groundPoint`) testa as muralhas antes do chão. Em Caelum o deck `caelum_wall` é o topo das duas muralhas altas e atravessa o portão por duas passagens em arco. Change: `openspec/changes/town-wall-walk`.

## Caelum: capital murada gerada em espaço de tela; muralhas dentro do quadrado; varandas aposentadas — 2026-12-11

O layout de Caelum (`map_emperial_capital_caelum`) é gerado por `scripts/town-layouts/caelum.mjs`, como o de Sierra: dados em coordenadas de tela (sx para a direita, sy para baixo) convertidos por `townScreenToWorld`. Muralhas altas (`city_wall`, 14 m, 6 m de espessura, ameias na face de fora, torres com cone de ardósia, `variant: 'gate'` no portão do canto norte) ocupam as faixas `x ∈ [0,6]` e `z ∈ [0,6]`, e o parapeito (`parapet`, ≤ 1,5 m, validado) as faixas `x, z ∈ [68,72]`, com um vão no canto sul. **As muralhas ficam dentro do quadrado 72×72**: bloqueiam no `TownNav` como qualquer retângulo e o topo (`wall-top`, a laje andável) poderá virar deck na S10 sem que a navegação nem o clamp de movimento da API (`def.size`) aceitem pontos fora do quadrado; nada mudou no protocolo nem na API. O lado da muralha "de fora" é o mais distante do centro da cidade (o `buildObstacle` recebe o centro). Novos tipos compartilhados: obstáculos `city_wall`, `parapet`, `banner` (poste fino com pano que balança pelo relógio; não oclui nem esmaece), `house.variant` `stone`/`stone_turret`, `ground.paved` (polígonos `cobble`/`herringbone`, triangulados, UV de mundo, um mesh por aparência; `ground.square` de Sierra continua com o próprio plano) e `decor.skirt.regions` (partes da saia pintadas de outra cor por vértice, com transição de 8 m; a malha da saia fica mais fina ao longo dos lados do quadrado só quando há regiões). Decor novo: `pine`, `shack`, `mudpond`. A fonte foi refeita (bacia octogonal, estátua original de cavaleiro em primitivas, canteiros em arco, gradil, água animada). As duas varandas de Caelum saíram: o kind `balcony` continua suportado pelo validador e pelo mundo, só não é usado em Caelum. O Oráculo voltou ao chão, numa tenda roxa (`tent` agora aceita `roofColor`).

## Sierra: praça pavimentada gerada em espaço de tela; a campina do Green Grounds compartilhada com a arena — 2026-12-11

O layout de Sierra (`map_town`) deixou de ser editado à mão: `scripts/town-layouts/sierra.mjs` escreve a entrada a partir de coordenadas de tela (sx para a direita, sy para baixo, metros a partir do centro) via `townScreenToWorld`, então "norte da tela" no layout é norte na câmera. O chão é o novo padrão `meadow`: o tile `green_grounds/ground.webp` da arena (um a cada 4 m) com as manchas de capim seco do Green Grounds, aplicadas pelo shader compartilhado `apps/frontend/src/app/shared/scenery/meadow-shader.ts` (`applyMeadow`, coordenadas de mundo). A arena usa o mesmo GLSL (`MEADOW_NOISE_GLSL`, `meadowMixGlsl`), extraído sem mudança (prints antes/depois com 0 px de diferença). `ground.square` é um plano próprio com textura procedural em espinha de peixe (`town-paving.ts`, 512² tileável, Mulberry32, mipmaps e anisotropia máxima do renderer) e `ground.paths` faixas com borda suave. Mobiliário (`table_set`, `bench`, `garden_bed`, `shed`, `water`) é obstáculo (bloqueia no `TownNav`, logo é protocolo); bandeirinhas, varais, ponte, moinho, trigo, galinheiro e o riacho fora da praça são decor visual. Bandeirinha e varal aceitam `to`/`heights` (um vão por prop, mesclado por kind). As pás do moinho giram pelo relógio compartilhado (`TownDecorBuilt.update`).
## Account-owned Cash Shop and emblems — 2026-12-11

Soul Tokens, expansion entitlements and owned emblems live on `users`; `characters.selected_emblem` is the current display. Migration `1801300000000-AccountEntitlements` transfers existing balances, grants the pre-alpha emblem to accounts with a Character and selects it on those Characters. Existing accounts without a Character receive neither a grant nor emblem. New accounts get a temporary 1,000 ST once at the first successful Character creation; deletion/recreation does not repeat it. The migration is forward-only and has not been run. See `docs/deployment/account-shop-migration.md` for duplicate-page/balance preflight and coordinated cutover.

Purchases lock Character then User and atomically commit a receipt, wallet debit and benefit. Retried request IDs cannot double-charge. Inventory and warehouse capacity comes from the account in each item transaction; Gambit capacity is enforced for solo and party actions. Solo and shared combat retain their Character lock, so a racing drop observes either the old or the new capacity. Paid name, hair and emblem fields and account economic fields are excluded from generic ORM updates: explicit writes prevent stale login, battle or character saves from undoing paid changes. Character revisions accompany account and profile changes; the town store reconciles profile and movement revisions independently. Party outbox refreshes profile changes.

AutoParty requires a settled grind map at invitation and acceptance. A database trigger cancels pending automatic invitations on route start or map change; old automatic parties in a town are dissolved at a safe worker boundary while opt-in is retained. When the leader leaves a group of three or more, another member leads the survivors. Manual town movement now waits 30 seconds after arrival, and the crafting recipe list scrolls independently of active progress.

## Kwaiouá Taba ao luar: preset night, a fogueira como luz principal sem sombra, `giant_tree` — 2026-12-11

Kwaiouá usa o preset `night` (paleta mais fria): o luar (`sun` `#dfe8ff`, 0,3) é a **única** luz com sombra; a fogueira de r 4,8 (4× a antiga, mesmo ponto 36,36) é uma `PointLight` sem sombra, com decaimento 1 (as outras luzes pontuais seguem 1,6) e, por ser fogueira grande (r ≥ 3), posta a 2 × r de altura: de 1,2 m ela só raspava o chão e não passava de ~10 m. Chamas, pedras (agora um mesh só por fogueira) e lenha escalam com r; r ≥ 3 ganha `TownEmbers` (40–80 pontos aditivos, posições puras do relógio, paradas junto com o loop). Novo obstáculo `giant_tree` (círculo, r padrão 1,6): o tronco sapopema da arena (30 m) sob uma copa escura de 3–8 lumps mesclados (`variant` 0–2, cores e giro pelo hash de x,z), escalado **uniformemente** por `height / 30`; entra no fade de oclusão. Novo `ground.edge`: o chão do quadrado escurece até essa cor na borda (overlay de 128 px, opaco na borda), igual à base da saia, sem emenda. Novo kind de decor `sapopema` (tronco + copa): o `trunk` nu mostra o topo cortado para a câmera da cidade, que fica acima das árvores. O Pajé Piatã fica dentro da `oca_paje` (`building` redondo r 4,2, porta a 45°): cúpula de palha em faixas, parede de postes, feixes de folhas, rede, cestos, potes e esteira; a mesa dele vem do `NPC_VISUALS`.

## Construções com interior: faixa de parede no TownNav, porta virada para a câmera, teto que abre só para você — 2026-12-11

Novo kind de obstáculo `building` em `town_scenes.json` (`id`, `shape` `rect`/`round`, `wallHeight`, `wallThickness` padrão 0,5, `door { angleDeg, width }`, `style`, `roofColor`). **Faixa de parede no `TownNav`:** só a faixa entre o contorno externo + folga e o interno − folga bloqueia, com vão na porta; o interior é chão andável comum. Como a API e o cliente usam o mesmo `TownNav`, o click-to-move até o interior (e o `nearestReachable` de um clique dentro de uma construção fechada) passa pela porta nos dois lados, sem protocolo novo. Os vasos do Quebra-Quebra nunca caem dentro de uma construção.

**Regra da porta:** a normal externa da porta fica a até 45° do sul da tela (`n · (1,1)/√2 ≥ 0,707`); o validador recusa porta virada para cima e exige uma célula interna alcançável a partir do spawn. **Interior só para quem dá quest:** NPC dentro de construção precisa de `npcSpots.<id>.interior`, e só doadores de quest (`giverNpcId` de `quests.json`, passados pelo `DataService` e pelo script de validação) podem tê-lo; o **Storage nunca fica dentro**. Hoje só o Outpost tem construção, e sem NPC dentro (lá ninguém dá quest).

**Fade das construções:** a entrada de oclusão (S5) de cada construção tem teto, paredes da frente e **paredes de trás** (clones próprios por construção, as de trás num conjunto separado), então seu personagem atrás da torre aparece pela parede pontilhada; o `TownInteriors` escreve o `uFade` final depois do `TownFader`: teto e frente = mín(revelação, oclusão), parede de trás = 1 com a construção aberta (você dentro ou na porta: o fundo continua opaco) e a oclusão fora isso. O clique para no que está desenhado: casca fechada e opaca para; casca pontilhada não; aberta, só a parede de trás para. A câmera de close-up nunca esconde uma construção aberta (antes escondia a torre inteira, piso e braseiro inclusos, com a câmera dentro da caixa de 13×90×13). **Revelação com histerese:** o `TownInteriors` abre o teto e as paredes do lado da câmera (dither da S5 até ~0,15) quando o **seu** personagem está a ≤ 4 m do centro da porta ou dentro do interior, e só fecha além de 4,5 m: parado no vão da porta não pisca. Outros personagens nunca abrem. Quem já está dentro quando a cena abre começa com o teto aberto no primeiro quadro. **Pick filtrado:** com a construção fechada, NPCs de dentro não são clicáveis na cena e o raio atravessa a casca escondida; o seletor "Talk to:" continua abrindo qualquer NPC.

**Outpost:** a torre virou `outpost_tower` (redonda, r 6,5, altura 90, porta a 45°), com casca oca em três trechos, porta em arco, piso de tábuas, escada em espiral só na parede de trás, barris, caixotes e um braseiro (`PointLight` sem sombra, 40 / alcance 11, tremulando com o relógio da fogueira). A casca continua projetando a sombra do sol (a sombra ignora o dither); o interior fica legível com o braseiro e a luz de hemisfério. Storage do lado direito da porta, Mailbox e Father Marcelus do lado esquerdo, três POIs de passeio de peso 0,5 dentro. `decor`: saia de terra batida (`extent` 64, mesmo padrão `dirt` do quadrado para não marcar a borda) indo a um campo ralo `#9fa58c`, tufos num anel de 30 m, pedras, tocos e árvores secas esparsas até 60 m, e fora do quadrado uma linha de paliçada, duas barracas e uma carroça, três kinds procedurais novos em `shared/scenery/` (`palisade`, `tent`, `cart`; altos, então só fora do quadrado). Change: `openspec/changes/town-building-interiors/`.

## Town scenes v2 foundation: decor visual e instanciado, saia de chão, fade só para você, William andarilho, limite por aparelho — 2026-12-11

Cada cidade pode ganhar `decor` em `town_scenes.json`: `skirt` (`extent` ≥ 64 m, `ground` no formato do `ground` da cidade e `fadeTo`), `zones` (polígono ou anel em volta do quadrado, espalhamento por `Mulberry32(seed)`) e `props`. O decor é **só visual**: não entra em `TownNav`, POIs nem vasos, e a API nunca o lê (o validador compartilhado `validateTownScenes` só confere o formato, `extent` ≥ 64 e recusa kinds altos dentro do quadrado 72×72). Cada kind vira um `InstancedMesh` por cidade, com as geometrias procedurais extraídas da arena para `shared/scenery/` (a arena ficou idêntica, diff 0 px). A saia é um anel de chão de `-extent` a `72 + extent`, com a cor indo até `fadeTo` nas bordas, para que o fundo liso nunca apareça no zoom máximo. **O decor nunca projeta sombra** (um passe de sombra redesenharia toda instância; um anel de árvores do arena em 0,01/m² dá ~950k triângulos); decor e saia recebem sombra. Com decor, a câmera de sombra cresce só até o quadrado + 8 m (meia-largura `(36 + 8)·√2` ≈ 62 m, contra 54 m antes); cidade sem decor renderiza exatamente como antes. Aramaia é a primeira com `decor` (só a saia, `extent` 64).

Obstáculos altos (`house`, `hut`, `tower`, `pillar`, `pyramid_wall`, `balcony`, `tree`, `tall_tree`, `building`) entre a câmera e **o seu** personagem somem por *dithering* (descarte com matriz de Bayer 4×4, ~0,25 de opacidade em ~200 ms), nunca com `transparent: true`, para não repetir o bug de ordenação das arenas. Só o seu personagem dispara o fade; o teste é raio contra `Box3` dos obstáculos, sem raycast de malha. A sombra continua inteira (o patch é só no material de cor).

William (`TOWN_WANDERER_NPC_IDS`) não tem `npcSpot` nem POI `npc_william`: no cliente ele é um personagem com semente `npc:william:<mapId>` andando com `town-wander.ts`, determinístico pelo relógio, sem nada no servidor. Ele aparece numa cidade se e somente se está nos `npcIds` daquele mapa em `maps.json` (o runtime recebe `init.npcIds`). Clicar nele abre o menu na hora (`npcSelected`) e o cliente manda `town:move` com um ponto `{x, z}` 1,6 m antes da posição atual dele. O protocolo não tem forma `approach` (o gateway só lê `vaseId`, `npcId` ou `{x, z}`) e o servidor ficou inalterado; o que se perde é só a virada final para encará-lo.

Personagens desenhados têm limite por aparelho (`TOWN_DRAW_CAP`: desktop 200, celular/GPU fraca 60, por `townDeviceTier`), escolhendo você, o grupo e os mais próximos da câmera e de você; os demais ficam invisíveis, sem pose nem mixer. LOD estendido: personagem em LOD baixo (fora do frustum ou a mais de 45 m do alvo) não projeta sombra e, além de 90 m, congela o pose. Medido com o harness (`shoot-town.mjs --gpu --perf`, Intel UHD iGPU, 1600×900), não na página do app: cenário sozinho a 60 fps em todas as cidades (≤ 215k triângulos); com 200, Sierra 29,1–29,9 fps (abaixo da meta de 30) e as outras 30,6–38,1; limite 60 → ~54 fps. Em produção o componente ainda corta o roster em `TOWN_RENDER_CAP` = 100 antes do runtime, então o limite de 200 do desktop não é exercido até alguém decidir subir esse valor. Números completos: `docs/validation/2026-12-town-perf.md`. Change: `openspec/changes/town-scenes-v2-foundation/`.

## Lojinha: título no Character, balão via roster `shop`, `until` cobre expiração sem evento — 2026-12-11

O título de loja mora no Character (`shopTitle varchar(40)`), validado no servidor com o mesmo filtro de linguagem de nomes e chat. A cidade não ganha estado novo: a entrada do roster leva `shop: { title, until }` só quando há título e anúncio ativo, com `until` = maior `expiresAt` dos anúncios ativos. Assim a expiração por tempo, que não gera evento, é resolvida no cliente comparando o relógio do servidor com `until`; criação, compra, cancelamento, expiração e troca de título republicam a entrada (`TownRosterService.refresh`, best-effort depois do commit). O clique no balão usa o filtro novo `sellerCharacterId` de `GET /market/listings`.

## Release versioning and patch notes: git tags per merged PR, AI-written notes in a catalogue file — 2026-12-08

The version is the git tag `vX.Y.Z` created by `.github/workflows/patch-notes.yml` for every PR the owner merges into `main`. The patch number counts merged PRs; minor and major come from the `marco`/`major` labels or from a manual tag. Direct pushes to `main` deploy without a version. The patch note is the PR description rewritten for players by Claude Code in CI. It is published without review and stored in the root `patch-notes.json` catalogue, which is mirrored to the frontend like the other catalogues, so correcting a note is a file edit. We rejected GitHub Releases (unreadable to players on a private repo, plus API rate limits) and a Postgres table (migration and endpoint for something a file covers). The AI step is `continue-on-error`: tagging and deploys never depend on it. Spec: `docs/superpowers/specs/2026-12-08-patch-notes-versioning-design.md`.

## Skills with `target: "any"`: the gambit line's condition picks the target — 2026-11-27

A skill may declare `target: "any"` (Light of Heaven). The engine's target selection (`selectGroupGambit`) then uses the scope of the line's condition, the same rule `use_item` follows (`conditionScopeOf`): a Self condition casts on the caster, an Ally condition on the ally that met it, a Foe condition on that foe. The server validator and the editor accept it under any condition. Element-dependent outcomes live in the resolver, not in the target choice: a Holy heal on a Shadow target becomes pure damage of the same amount.

## Inventory actions, vendor sales and quest-only items — 2026-12-08

The Item Actions overlay belongs to the shared InventoryGrid. It dispatches to the same equipment, consumable and Storage handlers as existing gestures. Sale staging lives in VendorStore per selected Vendor and uses the shared NPC price policy with the local catalogues. The confirmation submits exact row IDs, item IDs, metadata, quantities and the displayed payment. TownService revalidates the current NPC, rows, reservations and price under the Character lock, then commits the whole sale and returns the resulting Inventory revision and gold.

The split dialog and shortcut send a durable character action intent containing the source row and requested quantity. Solo and shared battle settlement process splits after consumption and loot. Each intent uses a savepoint so an expected rejection can reach the red System journal without rolling back combat settlement. Splits preserve aggregate combat inventory and do not invalidate future snapshots.

Explicit stack merges compare JSON properties independent of key order. Compatible stacks may consolidate NPC resale history at the lower effective price, with overflow retaining its original metadata. For Food, the catalogue owns the NPC price across purchased and crafted origin, legacy lots and stacks collected from Mail. Market escrow and Mail keep the stored instance snapshot.

QuestService caps tagged quest-only grants by the active instance and counts legacy Storage ownership. It projects freed slots before granting turn-in rewards. Item metadata continues to identify the quest instance for turn-in, expiration and abandonment cleanup. Inventory, vendor, Market and Mail guards keep quest-only stacks out of ordinary disposal and transfer paths.


## GM commands: a registry of command classes behind one socket intent, role read from the database — 2026-11-26

GM tooling lives in `modules/gm`. Each command is a small injectable class implementing `GmCommand` (`name`, `usage`, `summary`, `run(args, ctx)`), registered by listing it in `GM_COMMAND_CLASSES`; the chat sends any non-town slash command as `gm:command { line }` and `GmService` does the shared work (tokenizing, the role check, dispatch, the `[gm]` audit line, `/gm-help`). Events a GM can start are `GmSchedulableEvent`s provided by their own modules (`GM_EVENT_CLASSES`), so `/start-event` never knows event internals. The role is `users.role`, read with a raw query on every command (revocation is immediate) and kept out of the ORM so the column can be added after the code is deployed. A future GM panel should call the same `GmService`/commands rather than add parallel endpoints; the unauthenticated `__dev_7f3a91c2` cheat URLs are no longer registered (their cheats are GM commands).

## Battle arena: a pure projection of the V2 log, drawn by a lazy three.js runtime — 2026-11-25

The arena never simulates. `features/play/arena/` computes every frame as a pure function of the battles around `now` (`arenaScene` → `projectArenaBattle` → `arenaPositions`), so late join, a sleeping tab and two views agree, and it is unit-tested without WebGL. The runtime (`arena-runtime.ts`, lazy chunk) only draws; it pulls frames through `setSource((now) => …)`, owns its rAF loop and stops it when hidden. Solo queue entries and shared party battles are normalised to one team-agnostic `ArenaBattle` (team a vs team b) so PvP can reuse it. Characters are `TownCharacter`s in arena mode (one dressed mesh each, posed by `applyAnimationState`, the same blend as the Character Summary rig); monsters are `MonsterModel`s (the grind-panel portrait uses the same class). Scenery is a tiling ground plus three pre-rendered parallax layers per region (`tools/arena-assets`), chosen by the map id prefix. Party battles are created when due, so the party view exposes `nextEncounterAt` and late battles run in over 500 ms. While the arena is visible it owns floating numbers and hit flashes (`ArenaFeedbackOwner`); the side panels show them otherwise.

## Gambit item targets come from the condition scope — 2026-11-24

`use_item` lines carry `target` (`self`/`ally`/`foe`); the one condition of a line fixes which targets are legal, and the Ally/Foe that met it is the target. The rules are one shared module (`item-target.ts`) used by the V2 engine, the server validator and the editor, so the three cannot drift. Lines without `target` keep the legacy choice for deterministic replays.

## Smashing Spree in one town, event music as a music region, monster hand items — 2026-11-24

- The event runs only in `town_events.json` `townMapId` (Sierra Village). The end phase still sweeps every town scene, so an event started under an older config always ends.
- Event music is not a separate player: `GameAudioService` resolves "what should play" every poll, and a live event in the character's town (`TownStore.eventMusic()`) is a region `event:<eventKey>` that overrides the map's playlist. Transitions, crossfades, autoplay retries and mute stay in the one existing music owner. The first track of such a region seeks to the event's elapsed server time when it actually starts.
- Character-rig monsters may hold a gear visual (manifest `weapon`). `monster-weapon.ts` grips it like a character's hand item; bows use the shared procedural shot in `bow-shot.ts` (also used by `CharacterRig`).

## Smashing Spree (Quebra-Quebra): Redis-only town event driven by a per-minute tick — 2026-11-24

The event state is ephemeral and lives only in Redis with TTLs: the public vase layout, a server-only prize hash, an `HSETNX` "broken" hash that makes first-hit-wins atomic across API instances, a prizes-left counter for the early end, and `ss:active` per town. No tables, no migration. A single Bull repeatable job (`smashing-spree-tick`, `* * * * *`, tz from `town_events.json`) derives the phase of the current minute with `phaseAt`; every phase is guarded by `SET NX`, so redelivery and multiple instances are harmless. Layout and prizes are Mulberry32-seeded per (event, town). Prize delivery is bag → idempotent system mail → Redis pending list; the claim, not the grant, is the once-only guard. Town broadcasts reuse the `kind:'town'` presence channel; clients never receive prize data before a break.

## Wearable 3D equipment: offline gear pipeline, one atlas, one fused mesh per character — 2026-11-22

Every non-accessory item (50) has its own 3D visual, worn on the Character Summary portrait, the town player card and every character in the town scene. Design: `docs/superpowers/specs/2026-11-22-wearable-equipment-3d-design.md`; plan: `docs/superpowers/plans/2026-11-22-wearable-equipment-3d.md`.

- **Offline pipeline** (`tools/character-assets/gear/`): free source models are moved onto our 65-bone skeleton — Quaternius outfit parts and rigged Sketchfab characters by retarget (bone mapping, head-to-head + direction per bone), static models by auto-skin (weights from our posed body), helmets/capes/weapons as rigid pieces on a bone. Skin is never part of gear (removed by material or texture region); shells (boot liners, leggings) close gaps and declare the skin bands they hide. Output: `gear-male.glb`, `gear-female.glb`, `gear-rigid.glb`, one `gear-atlas.webp`, `manifest.json` (item → visual, regions covered, bone transforms).
- **Runtime** (`shared/character-viewer/gear-*.ts`): the body keeps only its uncovered triangles (index subset over the shared attributes); head, body, cape, shoes (and in town both weapons) become **one SkinnedMesh with one material**, cached per (sex, set). The portrait keeps weapons separate (bow draw, hand switching); the creator shows no gear.
- **Data**: `TownRosterEntry.equipment` carries the six visible slots (one `json_object_agg`); no schema change, existing characters show their gear immediately.
- **Loading screen** before the game preloads bodies, animations and gear; gives up after 20 s.
- **Measured** (200 T3 characters, swiftshader): +0.25 draw calls per character, frame time ×1.13 vs bare.
- Item icons are generated from the same models (`preview/make-icons.mjs`).

## Durable action feedback — 2026-11-22

`CombatActionsStore` tracks client request identities independently of mounted editors. Mutations publish safe target metadata through the existing durable queue; `/party/actions` retains every pending command and a bounded terminal history. The tracker receives socket/reconnect/visibility signals and polls only while work remains. It injects neither CharacterStore nor PartyStore; Play supplies the socket and authoritative synchronization callback to avoid dependency cycles.

Sending, queued, confirming and failed are distinct UI states. An uncertain HTTP response retains its original request identity for idempotent recovery. Missing history and elapsed local time never imply success. Terminal actions retire only after fresh character/inventory snapshots satisfy their returned revision floors. Applied HTTP responses are cached as terminal so older list responses cannot resurrect the command. Equipment conflicts include both affected hands; active-page changes conflict globally. Consumables are prevalidated before enqueue and validated again at execution.

The shared 12px `ActionStateComponent` uses a static clock for queued work, motion only during sending and reduced-motion support. Existing equipment, Diet, quantities and active pages remain authoritative. Gambit drafts restore from safe queued metadata; each editor distinguishes its own requests from requests inherited after navigation and preserves later edits.

## Regional music transition ownership — 2026-11-22

`GameAudioService` owns every regional music element until it is stopped. Pending startup and resume attempts are tied to the media element, so late promises cannot unlock another track or create competing transitions. Crossfade, resume and stop share one cancellable animation owner. General/Music controls supersede the fade, stop outgoing elements and apply the current settings; teardown cancels retries and stops all owned media immediately. A retained previous track restores the current target volume if a new region interrupts its initial fade before the first frame.

## Arena scenery: from painted parallax layers to a 3D set — 2026-11-27

- **Painted planes and an orbiting camera do not mix.** The arena's `sky`/`far`/`near` layers are transparent planes turning with the camera yaw; three.js draws transparent meshes after all opaque ones, so a 3D prop behind a painted plane looks see-through, and cutting or culling props at the plane slices them while the camera is dragged. Drawing the painting in its own pass first puts distant props on top of the painting instead. Regions that keep painted layers use the whole-prop shrink guard (`nearLayerScale`).
- **Direction: regions become fully 3D.** kwaioua_forest (first, approved) has no painted layer: a background colour + fog (`arenaLight(region).background/fog`, applied by the runtime on region change), a star dome, giant procedural trunks and modelled bushes. Other regions follow one at a time (`docs/handoff/2026-11-27-arena-3d-scenery-v2.md`).
- **Every region 3D (v2, 2026-11-27).** No region draws a painted layer any more. Open-sky regions get a procedural sky dome (`ArenaLight.dome`) whose horizon colour is the fog colour, so the ground and its silhouettes melt into it with no seam; forests use a plain background + fog. Every region has the same ingredients, enforced by `arena-v2-regions.spec.ts`: fog starting before the camera reaches the grid, a dense standing undergrowth in the band behind the grid (the front band is below the frame), ankle-low cover on the battle floor (`FLAT_PROPS`), and a per-region atmosphere (`arena-atmosphere.ts`: wisps, motes, optional sun beams / snow). Depth comes from 3D silhouettes fading in the fog (trunks, hills, crags, peaks) instead of paintings; the beach's sea is a 3D plane over a terrain that drops below sea level (`arenaShore`).
- **Modelled props are baked, instanced and tinted.** Downloaded low-poly models (CC0 first) are baked offline into one `assets/arena/props.glb` (palette texture → vertex colours, `tools/arena-assets/build-arena-props.mjs`) and drawn with the same instanced, flat-shaded, per-instance-tinted material as the procedural props: one draw call per kind, no textures, no transparency. The region's map fade waits for the file.
- **Budget.** kwaioua is ~350k instanced triangles (others ~30k). Fog bounds what is worth placing (~45 m from the default camera); canopies above every framing are not drawn.

## Public combat timers and shared HUD — 2026-11-22

- `CombatTimersComponent` renders uniform status/cooldown icons for Character, Grind targets and Group allies. `CombatTimersService` selects actor-specific server state; pure projections in `shared/combat-timers.ts` use the shared `UiClockService` without additional per-icon timers.
- Successful V2 `use_skill`/`use_item` events carry optional `{key,durationTicks}` cooldown metadata. This is presentation-only and does not change action legality or cooldown semantics. Opening cooldown snapshots account for tick-zero decrement separately from timers initiated by events.
- Public party encounter snapshots expose only recognized active opening cooldowns and corresponding effective durations. Legacy persisted V2 events are enriched from their own immutable definitions. Between encounters, character/member DTOs expose active absolute deadlines and the effective timer lengths needed for radial fractions; no private inventory, Gambits or Diet is added.
- Persistent character statuses are included in CharacterDto so effects remain visible outside combat. Status rows group living stacks and show seconds, while cooldown rows hide at their deadline.

## Frontend change detection budget — 2026-11-21

- **High-frequency work runs outside the Angular zone.** Render loops (`TownRuntime`, `CharacterRig`), pointer and wheel handlers that only drive 3D or plain DOM, DOM-only polls (`battle-hit-feedback`, `tooltip-position`) and the audio poll never enter the zone. What the UI must show reaches Angular through signals (Angular 18 refreshes the views that read a signal even when it changes outside the zone).
- **One wall clock.** Countdowns and progress bars read `UiClockService.now` (4 Hz, outside the zone) instead of each component running its own `setInterval`.
- **Templates must return stable values.** Anything iterated by `*ngFor`/`@for` must keep its identity between passes (memoized or a `computed`), or be tracked (`trackBy`/`track`). Tooltip lines are memoized in `CatalogService`.
- Next steps (not done): `OnPush` everywhere and then zoneless change detection; 3D in an `OffscreenCanvas` worker before large battles.

## Town click-to-move and emotes without a movement server — 2026-11-21

- **Input becomes data in `positionAt`, not a simulation.** A click stores one `move {from, to, at, lookAt}` in the Redis `TownState` (one write, one `town:update`). Every client derives the walk (grid path, 3 u/s), the 30 s stand and the return to wandering from it. The return starts walking immediately and then rejoins the plain seed legs. Nothing is scheduled or cleared server-side, so offline and AFK characters still cost nothing. The server validates the destination (`TownNav.nearestReachable`) and throttles to one click per 200 ms.
- **Emotes are frozen poses like `/sleep`.** `emote {kind, at}` holds the pose at `at` with no time limit. Starting, switching or stopping an emote writes an anchor `move` (from here to here) so the held point never jumps.
- **`rev` orders deltas per entry.** The ack and the broadcast of the same change race. The client keeps the highest `rev` it saw.
- **Arrival and departure auras are local visuals** driven by roster joins and leaves, plus `joinedAt` for the player's own arrival. Nothing new is sent for them.
- **Town-only clips** (`Dance`, `SitDown`, `Sit`) ship in the shared `animations.glb`. The battle rig creates actions only for its own `CLIP_NAMES`.

OpenSpec `town-click-move-emotes`.

## Living Town scene, part 3: sleep only by command, selection, mounted scene — 2026-11-19

- **Offline is not asleep.** Only `/sleep` sleeps (`sleptByCommand` in the Redis `TownState`); presence changes only `online`/`lastSeenAt`. Old offline-sleep states are normalised on read into a deterministic wake where they lay — no Redis migration.
- **Selection is client state, one at a time.** `TownStore.selectedCharacterId` or `VendorStore.selectedNpcId` → one `TownPick` for the blue ring; the selected player is shown as a card in the grind panel instead of a floating menu. Hand gear travels in the roster entry (item ids) so other players' avatars can be drawn without a new endpoint.
- **The Town scene is kept mounted** while in a Town (hidden + paused in map view) and warmed on the first socket connect; this replaces part 1's "the inactive view is unmounted". Cross-visit caching is the HTTP cache (`vercel.json` headers), not a service worker.

## Living Town scene, part 2: elevated obstacles on a 2D grid, sleep by age, NPC visual registry — 2026-11-18

- **The walk grid stays 2D.** Balconies, towers, campfires, altars and wells are footprints on the same grid; nobody climbs. A balcony blocks its platform and its stairs strip; an NPC up on it (`npcSpots.*.y`) is only drawn there, and its POI sits by the stairs foot (validator rule). A tower's top is never visible because the camera never rises above `70·sin 55° ≈ 57.3`.
- **The sleep pose is a function of the sleep's age**, not of when the client saw it fall: `Dead` starts at `now − sleeping.at` (snapped without crossfade on the first frame), so every client shows the same pose.
- **Set pieces animate from the server clock** (`TownWorld.update(nowMs)`, costume animators in `TownCharacter.update`): deterministic like the movement.
- **NPC look is data in a registry** (`town-scene/npc-visuals.ts`): outfit + tint/paint + costume pieces + props per NPC id. Outfits are CC0 skinned meshes on the same 65-bone rig as our bodies, rebound by bone name at runtime (no Blender, no new rig); the body keeps only its head. Assets come from the offline pipeline `tools/npc-assets`.

## Living Town scene: shared scene + deterministic movement — 2026-11-18

Towns with a scene (`town_scenes.json`: Caelum, Sierra, Kwaiouá Taba, Aramaia City) are rendered as one shared three.js scene showing every character standing in that Town. Decisions:

- **No movement server.** A character's Town pose is the pure function `positionAt(def, nav, {seed, sleeping, wakeFrom}, serverTime)` in `@nanommo/shared` (legs of 24 s between weighted POIs over a cached flow-field walk grid). Clients only receive roster snapshots and deltas (`town:roster`, `town:join`, `town:leave`, `town:update`); nothing is sent per tick, and clients never send positions. A `time:sync` ack gives each client a server-clock offset (median of 5 RTT/2 samples).
- **Presence from Postgres, Town state in Redis.** In the roster = `currentMapId` is a Town scene, not travelling, no pending transition, online or offline. Redis holds only `{seed, sleeping, wakeFrom}`; a missing entry is derived lazily from the character id (asleep since `lastSeenAt`), so no migration. Offline = asleep; login wakes. `TownRosterService.syncCharacter()` is idempotent and called post-commit from map presence, `MapService.travel` and the party outbox publisher.
- **One renderer, light characters.** The Town scene owns a single `WebGLRenderer` (lazy chunk); up to 100 characters are SkeletonUtils clones of one prepared template body per sex sharing geometry, each with its own material, a 256 px skin per skin tone, hair and an `AnimationMixer`. `CharacterAssetCache` shares raw files with the portrait/creator viewers; mutable body instances are never shared.
- **Map | house toggle.** The map head switches between the world map (unchanged, still the travel UI) and the Town scene; the inactive one is unmounted.

Spec: `docs/superpowers/specs/2026-11-17-cidade-viva-design.md`; OpenSpec `town-living-scene`.

## Avatar animation as a pure function of time — 2026-11-17

The character's pose is computed, never accumulated from events: `characterAnimationState({ character, activeBattle, nowMs })` (`apps/frontend/src/app/shared/character-animation/`, no three.js) derives it from the character status and the pre-computed battle log alone, looking ahead where needed (interval to the next action, a cast resolving later). Opening the screen mid-battle or mid-cast, reconnecting, or two views asking at the same instant all agree. This is option A of `docs/avatar-animacao-portrait-e-arena.md`: the portrait keeps its own model and renderer, and the future arena will call the same function (plus a position function) rather than share a scene.

The battle log records `castStartedAtTick` on the character `use_skill` event that resolves a pending cast. It is purely descriptive (no PRNG draws, no extra events), keeping determinism intact; consumers must tolerate its absence in older logs.

The rig evaluates the state on every rendered frame through `setAnimation(source, clock)`. Clip times come only from the clock (base loops are phased by absolute time, so two views walk in step); the only frame-to-frame memory is the crossfade weight, and a body's first frame snaps to the pose. Weights always sum to one (a deficit would blend in the bind pose); the damage flinch is a weighted overlay capped below the action under it.

## 3D character appearance and creator — 2026-11-17

`Character` gains nullable `sex`, `height` (band 1–4), `heightCm` and `appearance` (jsonb of indices into the canonical `appearance_catalog.json`). NULL `appearance` is the single signal that a character has not been through the creator. Rules (height band, one-time STR/LUK adjustment, payload and catalogue validation, which hand shows which item) live in `packages/shared/src/appearance.ts` so the API is authoritative and the creator previews with the same code. The one-time save is a single conditional UPDATE (`... WHERE "appearance" IS NULL`) inside `runFutureCombatMutation`, so concurrent saves apply the adjustment once.

Game actions without an appearance are blocked by a **global, deny-by-default** `AppearanceRequiredInterceptor` (an interceptor, not a guard, because it must run after each route's own JWT guard has set `req.user`); routes opt out with `@AllowWithoutAppearance()`. Rollout is a planned offline cutover (`maintenance/cutover-character-3d.ts`, `docs/deployment/character-3d-cutover.md`) that parks every character in Town and clears battle queues/jobs; startup refuses without `CHARACTER_3D_CUTOVER_COMPLETE=true` or if a character without appearance is outside Town or has queued battles.

The client model is three.js, loaded on demand by `CharacterViewerComponent` (not in the initial bundle). Assets come from CC0 Quaternius packs through `tools/character-assets/` (bodies, five animation clips, hair baked into Head-bone space, weapons) plus original overlay art. Face/body overlays are 3D-projected decals baked into the skin texture through the mesh UVs; nose, mouth, face shape, chest and brows are vertex deformations; hand items go through the closed fist measured in the Idle pose. Any viewer failure (no WebGL, asset error, context loss) emits `failed` and the host falls back (portrait shows the name initial).

## Travel encounter queue snapshot — 2026-10-29

When `MapService.advanceTravel()` detects a hostile encounter, `BattleService.queueTravelEncounter()` publishes the active queue together with the authoritative Character and Inventory snapshot. Queue-only publication is insufficient here because the client is extrapolating a travel bar and may still hold a stale status/map snapshot; the stale snapshot can cause `BattleStore.active()` to hide the newly queued, legitimate fight. This is a presentation synchronization fix and does not relax the Town/map guard that prevents stale battles from showing after arrival or death.

## Monster-specific equipment drops — 2026-10-29

`monsters.json` now declares concrete equipment item IDs and independent per-kill chances on each monster; eligibility follows monster level, not map pools. Below level 15, T1 head/cape pieces roll at 1%, DEX ring at 0.5%, and T1 boots at 0.1%. Levels 15–29 use T2 head/cape/body/hand equipment at 0.1%, DEX ring at 0.05%, and boots at 0.01%. Level 30+ uses the same rates for T3 and adds each T4 boots item at 0.005%. `resolveDrops()` recognizes concrete equipment IDs and retains deterministic per-entry rolls plus `randomRollOnDrop` instance data. Legacy pool sentinels remain understood for compatibility but are no longer present on monsters. Root and frontend public `monsters.json` are synchronized.

## Worn Lucky Ring drop-source restriction — 2026-10-24

The canonical `items.json` entry for Worn Lucky Ring (`equip_accessory_sor_t1`) no longer declares `dropPool`. The shared deterministic equipment resolver selects only equipment whose `dropPool` includes the active map, so the ring is no longer obtainable from normal monster equipment drops. Root and frontend public item catalogues are synchronized. This does not impose an item-ID-wide Market restriction: existing/non-quest instances remain tradable, and future quest-reward instances must be blocked via per-instance quest-reward provenance. No InventoryItem data was rewritten; no migration or deployment was performed.

## Off-battle HP/SP regeneration and manual consumable cooldowns — 2026-10-23

`Character.regenAnchorAt` remains the common clock origin for globally aligned 10-second HP/SP regeneration; inside combat this is 20 half-second ticks. `resourceRegenAt` is a separate persisted checkpoint so unrelated writes to `lastSeenAt` (food, item use, inventory actions) cannot reset or invent regen intervals. `CharacterService.applyOffBattleRegeneration()` serializes under `BattleService.withCharacterQueueLock()` and then a pessimistic Character row lock; it computes derived stats from the current loadout and evaluates base plus each active Diet food bonus at every globally aligned 10-second boundary. It scans historical `BattleQueueEntry` intervals and credits only boundaries outside them. Any unresolved row whose `startAt` has passed blocks the writer even if its `endAt` is overdue; it must not race battle resolution. The final battle boundary is also excluded from off-battle catch-up, because the immutable simulator owned that tick and a knockout did not regenerate. `WorldActivityProcessor`'s existing 10-second reconciliation pulse performs the catch-up and publishes authoritative Character/Inventory snapshots when resources change; the `/characters` GET and manual consumable endpoint also settle the latest completed boundary. `BattleService.resolveBattle()` advances `resourceRegenAt` through the last globally aligned boundary owned by the immutable battle before committing the terminal Character state, and successful FLEE advances the cursor through its replay checkpoint. This prevents delayed-job/startup catch-up from replaying old pre-battle regen onto post-battle HP/SP. This is server authority, not a browser timer.

`InventoryService.useConsumable()` only accepts a manual action when no unresolved started `BattleQueueEntry` exists; Character `status='grinding'` alone is not evidence of battle and must not prevent item use during Traveling/Gathering/search gaps. The existing transactional `consumeFood()` remains responsible for food type, inventory quantity, Diet uniqueness/streak/digestion and cooking-reservation validation. Non-food consumables apply their canonical effect and consume inventory within the Character-locked transaction. Their absolute cooldown deadlines are saved in `Character.consumableCooldowns`: HP/SP healing potions share the simulator's `item:potion` category while duration is sourced from the selected catalog item; other cooldown-configured consumables use `item:<itemId>`. `BattleService.buildCharacterSnapshot()` converts a live deadline to remaining ticks at that future battle's projected `startAt`, and `BattleEngine` seeds its normal cooldown bookkeeping from that snapshot. Thus the cooldown continues in wall time during off-battle activities and then in combat ticks if combat starts before expiry. The frontend uses the normal double-click InventoryGrid interaction in Town and Grind, and now displays backend validation errors rather than swallowing them. Ctrl+click on a stackable inventory row opens the Split modal; `PUT /inventory/split` locks Character and inventory rows, validates the requested quantity and a free slot, then atomically reduces the source and creates a compatible stack. Validation/transaction failures roll back and publish a red System Journal error through `IdleJournalService`; the frontend closes the modal on either result and applies only the authoritative returned snapshot on success.

Forward-only migration `1799910000000-OffBattleResourcesAndConsumableCooldowns` adds the regeneration checkpoint and absolute cooldown JSONB. It has been created but **not executed**. No deployment or live database mutation is part of this change.

## Character load failure safety and world-job observability — 2026-10-23

`CharacterStore.load()` records HTTP/network failures as `state = 'error'` and resolves its Promise rather than throwing. Route guards therefore must inspect the resulting store state: a successful `state = 'loaded'` response with no Character is the only condition that means character creation is appropriate. An error or interrupted load navigates to the unguarded `/error` page with `reason=character-load` and the original local `returnUrl`. The page explains that the server/communication request may have failed temporarily, apologizes, reassures the user that this screen does not itself indicate data loss, and retries by navigating back to the requested route. The return target must be a single-slash app-local path, never an external or protocol-relative URL.

The `battle-queue` is shared by battle resolution, Travel, Gathering, FLEE and related delayed work. Its operational trace must correlate Bull `jobId`/name and retry attempt with `characterId`, `battleId`, `generation`, `scheduleVersion`, or `cycleIndex` as applicable. `MapService` emits normal-level enqueue/result/removal/recovery records; `WorldActivityProcessor` records Travel, Gathering and FLEE handler start/end/error; `BattleQueueProcessor` registers actual `@OnQueueCompleted()`/`@OnQueueFailed()` hooks for focused queue job types and logs battle-resolution attempts. `recoverPendingActivities()` logs each missing/failed activity job before re-arming it. A special `waiting-on-expired-battle` warning means the Character still has an unresolved started battle row after its stored `endAt`, so Travel is retrying while battle resolution is not reaching its transactional terminal state. Gathering stale outcomes include a reason (activity changed, cycle-index mismatch, or missing Character) and the authoritative cycle/map context. These are diagnostics, not alternate gameplay authorities; PostgreSQL Character/`BattleQueueEntry` state, locks and existing idempotency remain authoritative.

## Battle status expiry and authoritative Grind stance projection — 2026-10-20

`Character.statusEffects` is persistent world state, so finite durations must be stored as absolute ISO `expiresAt` timestamps. `appliedAtTick` and `expiresAtTick` belong only to one immutable battle snapshot. A successful in-battle FLEE converts the replay checkpoint's remaining ticks to wall-clock expiries; queue generation drops expired or legacy finite-tick-only status rows and rebuilds not-yet-started battle projections, preserving any started battle unchanged. `buildCharacterSnapshot()` converts the still-live wall-clock duration to battle-local ticks. World Move Speed only applies penalties from valid persistent statuses; browser status icons remain a projection of the current battle's snapshot and event timeline.

Grind's Hunting/Gathering indicator must initialize from an authoritative `/characters` read, never a hard-coded Hunting default. `CharacterStore.load()` may accept an equal `stateVersion` to refresh fields such as stance that may be stale in memory, but it must still discard the response if a newer realtime event arrived during that request. `applyRealtimeSnapshot()` remains strictly revision-monotonic. Full-Character `applyPatch()` rejects DTOs below the latest accepted revision and advances the local revision when accepting a DTO with `stateVersion`; attribute-mutation responses must do the same. Stance changes have an additional field-specific contract because `lastGrindStance` may change without a newer shared state revision: after `/maps/stance` succeeds, the store applies that requested stance even if the accompanying DTO is older for other Character fields, and protects it from snapshots whose `updatedAt` predates the confirmed stance response. A later snapshot with a newer `updatedAt` is trusted, allowing another tab's newer stance to synchronize.

### Monster catalogue / map ownership overhaul (2026-10-16)

Maps.json is the canonical source for map topology, map metadata, and weighted monster presence. Monsters.json contains species only; each map roster references monsterId and presenceRate. Town is map_town at (0,0); six grind maps map_lv_1 through map_lv_26 occupy (0,1) through (0,6). Root and frontend public catalogue copies must remain synchronized. Legacy character locations are migrated by character level, while active battle snapshots and historical battle logs are immutable.

The shared attribute key is LUK/luk (not SOR/sor). Data migration preserves character values and renames equipment bonus keys without changing their numeric values. Damage matchups are declarative data; skill elements are explicit. saveButtLuck is an opt-in, non-player-facing skill property that reduces a chance by up to 10 percentage points based on the target total LUK.

# NanoMMO - Architecture & Design Decisions

### Hand Equipment / Mastery application follow-up (2026-10-13)

Hand pairing compatibility comes from each primary equipment catalogue entry's `allowedOffHandTypes`. The approved matrix permits Dagger + Dagger, permits Dagger/Shield/Rune with Sword, Dagger or Rod primaries, and rejects Sword + Sword. The shared validator consumes catalogue metadata rather than maintaining a second weapon-name matrix. Current `skill_trees.json` defines exactly two entries for each of the eight Mastery categories.

`POST /characters/mastery/allocate` validates category/skill identity, available points, node prerequisites, max rank and the persisted rank-total invariant under a row lock. Persistence uses `BattleService.runFutureCombatMutation()`. Learned ranks and definitions are then filtered into the next immutable combat snapshot only when the corresponding category equipment is present. Character DTOs expose William-seeded known item IDs; Gambit controls filter item choices to known IDs and active skill choices to learned active ranks.

The shared simulator now implements the ten active skill effects and six passives with deterministic event/status logs and reuses the existing battle-lane position/distance contract for Blinkstrike, Shield Bash, Fearless Focus, and Violent Shot. Violent Shot now deals 25 ranged physical damage per rank (a 50% reduction from 50/rank); after and only after a successful monster displacement it applies `violent_shot_slow` to the displaced monster for 12 ticks (6 seconds), multiplying its combat-lane Move Speed by 0.2 (80% reduction). The canonical status is non-stackable and refreshes on reapplication. Fire Ball and Fire Blast declare `burnDamage: source_matk_div_5` in `skill_trees.json`; the shared simulator resolves that catalog rule to `floor(source Character MATK / 5)` when Burn is applied and deals the snapshot every five ticks. Mastery XP thresholds, rank-scaled costs/cooldowns, and level advancement are shared by the simulator snapshot builder and the authoritative BattleService reward transaction. The deterministic pacing harness is an action-count proxy, not live gameplay telemetry. Remaining verification includes transactional retry/idempotence integration, passive unequip/no-action boundary cases, browser-level tooltip/Gambit warnings and handedness mirroring, migration/data preservation against a disposable database, and full API/browser integration. The DEX checkpoint remains unresolved with no special case. No deployment or migration execution was performed.


### Refinement investigation — Mastery, status presentation, and monster resources (2026-10-13)

This is a code-inspection checkpoint for `refining-hand-equipment-mastery-skills`, not an implementation claim.

- Status application events already carry both an `actor`/source and a `target`. The shared engine's `applyStatus(foe, ...)` sends Swordsmanship Bleed to the monster, but both `GrindInfo.eventText()` and `BattleLogsComponent.eventText()` currently derive the displayed affected name from `event.actor` and ignore `event.target`. The periodic `status_damage` event's `actor` is the status source (`status.sourceActor`), so the current format can imply that the character gained/took the status when the monster actually did. Keep combat ownership server-authoritative; fix both formatters around target semantics and add deterministic log assertions.
- Swordsmanship's current `damagePerTick: 5 * swordsmanshipRank` is consistent with the latest approved rank scaling: chance is 1% per rank and each Bleed stack deals 5 × rank pure damage every five ticks. The refinement must source base damage/interval from the skill catalogue, mark Bleed as pure damage bypassing DEF/MDEF, and fix event/UI target ownership; periodic ticks never award Mastery action XP.
- `CharacterSummary.freezeStatus()` reconstructs only Freeze, while the planned STATUS inventory is eight IDs: `freeze`, `bleed`, `slow`, `burn`, `stun`, `disarm`, `war_cry_def` (display label War Cry), and `magic_barrier`. `GrindInfo.monsterStatusEffects()` reads only `header.monsterSnapshot.statusEffects`, so mid-battle applications/stack changes/expiry are invisible in the monster panel. Derive both sides' displayed active statuses from the initial snapshot and ordered events through `elapsedTicks`; do not create new client-side battle rules. The user-provided reference assets exist at `project/status_icons.png`, `project/skill_icons.png`, and `project/skill_tree_example.png`; the status coordinate map is recorded in the canonical SPEC.
- `character-page.component.ts` calls `loadWeaponLevels()` only from `ngOnInit`, and the `battle:resolved` event currently updates only Character/Inventory snapshots in `BattleStore`. Mastery XP/level/available-point fields therefore stay stale while the tab remains mounted. After `battle:resolved`, refresh `GET /characters/weapon-proficiency` (or provide equivalent post-commit authoritative rows); never calculate XP locally.
- Current skill allocation posts one skill point at a time to `POST /characters/mastery/allocate`, which already persists through `BattleService.runFutureCombatMutation()`. New Apply/Reset staging must send the selected category draft atomically and call that same future-combat mutation boundary once per successful Apply. Each category keeps an independent local draft; a staged edit or Reset must not change the server or queue. Apply preserves an active battle and invalidates only eligible future entries through the existing shared boundary. The user confirmed XP, level, available/spent points and learned ranks are independent per category; farming Bow never grants Rod XP/points. Apply and Reset act only on the selected category, while each category retains its own independent pending draft.
- The Mastery screen currently renders rectangular text nodes rather than a connected, icon-only tree. Its right-side category list omits Rune; `WeaponRows` in `character-page.component.ts` is the view's current category source. Current canonical skill catalogue contains 16 player skills (2×8 categories), with passive and active rank-scaling data already present; current monster-only catalogue contains four special skills. User decision: status sprites may be cleanly cropped/background-removed from `project/status_icons.png` when viable, otherwise draw matching SVGs; create original, well-rendered PNG skill icons inspired by `project/skill_icons.png`, with each icon matching the skill effect.
- **Monster mana decision resolved by the user (2026-10-13):** all currently catalogued monsters have 60 max SP, except Venom Viper and Wailing Wraith (80); each regenerates 2 SP per 10 battle ticks. Skill costs are Enraged Strike 30, Regenerate 15, Ice Bolt 10, and Ground Slam 30. Implement current/max SP as actual simulator resources (catalogue-driven), initialize each monster at max SP per encounter, consume cost on skill resolution, and allow Gambit to skip a skill when it is illegal for insufficient SP. Event records must expose monster SP so the frontend bar is an event-timeline projection, not an estimate. Existing runtime is still 0/0 until this proposal is applied.
- **Cooldown and movement timing — final approved contract:** the current implementation's parallel cooldown countdown is wrong for the requested timing. After Ice Bolt resolves at T2, T3 is blocked by `cooldownTicks = 1`; the next cast activates at T4, continues at T5 and resolves at T6, with following resolutions T10, T14, etc. A T4 damage event plus T4 Freeze application is one cast and its proc, not duplicate damage. The initial old/precomputed log may not reflect newly generated entries; queue entries remain immutable. Keep root Wailing Wraith order (`silence → attack` first, Ice Bolt second) and synchronize just that Gambit row/order in the frontend copy. The evaluator's gauge filters and legality checks still decide actual execution.
- **Movement gauge versus movement intent — final approved contract:** the gauge starts at zero at T0 and accumulates effective Move Speed every 500 ms tick regardless of `movementIntent`. Movement itself requires a legal selected out-of-range action/approach intent; with intent, at most one adjacent space is moved per tick when gauge reaches 200, exactly 200 is consumed, and all overflow remains banked for subsequent ticks. Ordinary movement never skips a lane slot, even when multiple 200-point units are banked. At Move Speed 98 the gauge reaches 98 at T1, 196 at T2 and crosses 200 at T3; at Move Speed 100 it crosses at T2; at >=200 it can move at T1 and then at most once each tick while intent remains valid. Explicit skill/effect movement (e.g. Blinkstrike and Violent Shot push) is a separate path and may move multiple spaces in its own resolution. Disarm invalidates the player character's basic Attack line and must not preserve stale approach intent when no legal line requires approaching. Keep the current monster-specific Disarm movement behavior.


### Finalized Mastery reset and cheats (2026-10-13)

The refinement includes a one-time transactional data reset of every existing `weapon_proficiencies` row: preserve character/category identity, Mastery `level` and `xp`, clear `skillRanks`, and set `spentSkillPoints = 0`. This returns all earned category points for redistribution, including points previously spent on Stored Essence; do not migrate its ranks. It is a one-time data operation, not a schema change and never runs on app startup. The targeted development/administrative cheat `POST /reset-skilltree/:characterName` applies the same idempotent reset for an exact, unambiguous character name under row locks, preserving all category XP and levels, logging its result and failing closed if unauthorized or the target is ambiguous/missing.

Light Wisp samples current SP before paying its own cost and before any Arcane Dynamo refund. Ice Bolt cooldown is sequential after resolution: T2 resolves; T3 is blocked; next cast starts T4, progresses T5 and resolves T6; later resolutions are T10, T14, etc. Movement gauge accumulates from T0 on every tick independent of intent, but actual movement remains gated by an active legal approach intent. The root Wailing Wraith Gambit order is canonical: `silence → attack` first and Ice Bolt as the default line; synchronize the frontend copy without overwriting unrelated monster catalogue differences.

## Executive Summary

A browser-based idle MMORPG built with deterministic server-authoritative architecture. All game outcomes are pure functions of character state and a deterministic PRNG seed, enabling seamless idle gameplay with pre-computed battle queues.

## Core Design Principles

### 1. **Server Authority**
- ✅ Server computes all outcomes (battles, XP, loot)
- ✅ Client provides **intents**, not predictions
- ✅ Client animates from server timestamps (`startAt`/`endAt`)
- ❌ Client never simulates game logic

**Benefit:** Prevents exploits, ensures consistency across devices, enables audit trails.

### 2. **Determinism**
- ✅ Same inputs → Same outputs (byte-for-byte)
- ✅ Uses Mulberry32 PRNG (no Math.random())
- ✅ Battle log is reproducible and replayable
- ✅ Supports forensic debugging

**Implementation:** 
```typescript
seed = `${characterId}:${monsterId}:${timestamp}`
rng = new Mulberry32(seed)
outcome = simulateBattle(character, monster, gambit, rng)
// Same seed always produces same outcome
```

### 3. **Seamless Idle**
- ✅ Pre-compute 5 battles ahead in `BattleQueueEntry` rows
- ✅ Client animates for minutes without a request
- ✅ New battles auto-generated when queue drops below 5
- ✅ Handles network interruptions gracefully

**UX Impact:** User can close browser, return in 2 hours, still see 5 queued battles with correct timestamps.

### 4. **Gambit System (FFXII-style)**
- ✅ Declarative automation (not procedural scripting)
- ✅ Server-validated (prevent client-side hacks)
- ✅ Simple & expressive: "IF condition THEN action"
- ✅ Left-to-right evaluation, first legal line wins

**Example:**
```json
{
  "title": "Auto Heal",
  "lines": [
    {
      "conditions": [
        { "id": "self-hp-below", "params": { "percent": 30 } },
        { "id": "has-item", "params": { "itemId": "potion" } }
      ],
      "combinator": "AND",
      "action": { "id": "use-item", "params": { "itemId": "potion" } }
    }
  ]
}
```

---

## Technology Choices

### Backend: NestJS + TypeORM + PostgreSQL

| Component | Choice | Rationale |
|-----------|--------|-----------|
| **Framework** | NestJS 10+ | TypeScript-first, DI, modularity, GraphQL-ready |
| **ORM** | TypeORM 0.3 | Strong TypeScript support, migrations, JSONB columns |
| **Database** | PostgreSQL 16 | ACID, JSONB for complex data, excellent JSON support |
| **Gameplay presence** | MapPresenceService + Redis | Centralized map membership, realtime snapshots, self-healing cache |
| **Online presence** | OnlinePresenceService + Redis | Separate reusable online/heartbeat boundary for future friends lists |
| **Cache/Pub-Sub** | Redis 7 | Presence tracking, job queue backbone |
| **Authentication** | Passport.js + JWT | Industry standard, stateless, CORS-friendly |
| **Validation** | class-validator | Decorators, recursive validation, DTO synergy |
| **Job Queue** | BullMQ | Redis-backed, reliable, great for timed events |

### Frontend: Angular 18+

| Component | Choice | Rationale |
|-----------|--------|-----------|
| **Framework** | Angular 18 | Signals (new), DI, RxJS, mature ecosystem |
| **State** | Signals | React-like reactivity, built-in, no Redux overhead |
| **Styling** | Tailwind CSS | Utility-first, fast prototyping, responsive |
| **Realtime** | Socket.IO | WebSocket abstraction, fallbacks, rooms |
| **UI Kit** | Angular CDK | Drag-drop, tables, overlay primitives |

### Infrastructure

| Component | Choice | Rationale |
|-----------|--------|-----------|
| **Containerization** | Docker | Dev/prod parity, easy deployment |
| **Orchestration** | Docker Compose | Local dev, simple, no Kubernetes overhead |
| **Reverse Proxy** | Caddy | Auto HTTPS, simple config, health checks |
| **Package Manager** | pnpm | Monorepo support, fast, disk efficient |

---

## Data Model & Entity Relationships

### User → Character (1:1)
```
User (username, email, passwordHash)
  ↓
Character (level, xp, gold, status, currentMapId, pendingMapTransition)
  ├→ WeaponProficiency × 7 (one per weapon type)
  ├→ InventoryItem × account capacity (50–75 inventory; 15–40 warehouse)
  ├→ EquippedItem × 8 (head, body, mainHand, offHand, etc.)
  ├→ GambitPage × account capacity (3–25)
  ├→ BattleQueueEntry × N (0-5 unresolved)
  ├→ MapKillCounter × M (one per (character, map) pair)
  ├→ Diet × up to 3 ordered food entries (JSONB on Character)
  └→ MailMessage × N (inbox)
```

### Item → InventoryItem ← Character
- Dual-purpose: Inventory (50–75 slots) and Warehouse (15–40 slots)
- Stackable items (max 20) vs. unique equipment (qty=1)
- `instanceData` stores rolled attributes for equipment

### MarketOrder → MarketDeal → MailMessage

- Market is sell-only for this release: no buy-order endpoint and no cross-side matching.
- A listing escrows one exact InventoryItem stack and records the prepaid 1% listingFeeGold audit value (minimum 1 gold, non-refundable).
- A purchase transaction debits the buyer, updates listing escrow, creates one MarketDeal, and creates two idempotent Auction House mails: buyer item and seller gold proceeds. Neither is delivered directly to Inventory or Character.gold.
- Cancellation/expiry returns remaining item escrow by one source-keyed MailMessage. A bounded startup/periodic reconciliation returns legacy active buy-order escrow as capped gold attachments before those orders are terminalized.

### MailMessage and Town Mailbox

- MailMessage snapshots senderName/recipientName, optional senderCharacterId, subject/body, one item stack and/or attachedGold, independent isRead/attachmentsCollected flags, per-side deletion flags, expiresAt, and nullable unique sourceKey.
- Player send, inbox/sent/read/delete/search, and attachment collection are authenticated and scoped to the current Character. All player Mailbox actions require settled Town; system-generated Market mail does not require the recipient to be online or in Town.
- Send and collect use one transaction with Character/InventoryItem/MailMessage locks. Collection preflights all item capacity before transferring either item or gold. Expired attachments are discarded by idempotent bounded cleanup; collected assets cannot be claimed again.
- MAX_MARKET_ORDER_GOLD is shared from @nanommo/shared and caps gross Market listing/purchase values and individual attached-gold transfers at 999,999,999.

### ChatReport → Auto-mute
- Reports stored with reporter/reported user
- Scheduled job: Count distinct reporters per user in 24h
- Auto-mute if ≥ 5 reporters → prevent toxic players

---

## Battle Flow

### 1. **Queue Generation** (When character enters map)
```
for i in range(5):
  monster = selectNextMonster()  // Deterministic via Mulberry32
  battleResult = simulateBattle(character, monster, gambit, seed)
  entry = create BattleQueueEntry {
    tickDurationMs: 500,
    searchGapSeconds = deterministicInteger(2, 6) + max(1, floor(totalActiveGrindersOnMap)) // includes this Character
  startAt: searchStartedAt + searchGapSeconds * 1000,
    endAt: startAt + max(500, battleResult.durationTicks * tickDurationMs),
    outcome: battleResult.outcome,
    log: { ...battleResult.log, header: { ...battleResult.log.header, tickDurationMs } },
    xpGain: battleResult.xpGain,
    goldGain: battleResult.goldGain,
  }
  schedule BullMQ job for entry.endAt
```

### 2. **Client Animation**
```
for each entry in battleQueue:
  animationTime = entry.endAt - now
  if animationTime > 0:
    animateBattleBar(animationTime)  // Pure CSS/duration
  else:
    entry is resolved
```

### 3. **Battle Resolution** (When BullMQ job fires)
```
reference = fetch BattleQueueEntry (immutable characterId)
BEGIN PostgreSQL transaction
  character = SELECT Character FOR UPDATE
  entry = SELECT BattleQueueEntry FOR UPDATE
  if entry.resolved:
    COMMIT; return already-resolved (no effects)

  // In this transaction: apply simulated consumptions, XP/HP/SP and level-ups,
  // Diet/Auto Feed, pending equipment changes, drops, kill counter and Town/death
  // routing. Delete future rows here when they are invalidated by those changes.
  // Every participating repository/service receives the same EntityManager.
  entry.resolved = true
COMMIT

// Only after commit: remove BullMQ jobs for deleted/completed rows; synchronize
// Redis map presence if the character left the map; rebuild/top up the queue from
// committed Character + Equipment + Inventory + Diet state; publish socket events.
```

The database transaction is the exactly-once boundary. Do not use BullMQ job state, Redis, or socket delivery as a substitute for transactional idempotency. On rollback, `resolved` remains false and all battle DB effects are undone, so BullMQ retry or boot recovery can safely reapply the whole battle.


### Transactional battle resolution invariant

`BattleService.resolveBattle()` uses one PostgreSQL transaction for the battle's authoritative database effects. Acquire locks in **Character → BattleQueueEntry** order so concurrent jobs for one character serialize. Before applying effects, verify the Character is still `status = 'grinding'` on the battle's `mapId`; a stale unresolved row after a map/activity transition is deleted without applying its old HP/SP snapshot or rewards, and the live queue snapshot is republished. Item consumption, XP/HP/SP, Diet/Auto Feed, equipment substitutions, drops, kill counter and Town/death queue cleanup are persisted together with `BattleQueueEntry.resolved = true` for eligible battles. A thrown error rolls those database writes back; retry/recovery can then safely apply the battle once. BullMQ job cleanup, Redis map-presence synchronization, queue rebuilding and socket publication stay outside the transaction and must not be treated as the idempotency guard for rewards. On the frontend, `BattleStore.active()` also requires a `grinding` Character and a queue entry for its authoritative `currentMapId`, preventing a delayed stale socket payload from projecting old battle HP, hit numbers, or audio while in Town.

### Food expiry and queue projection boundary

`BattleService.queueBattles()` projects `activeFoodBuff` across pre-simulated future entries only to decide whether it can append more encounters. A projected buff cleared because it expires during a future queued battle is not the current persisted Character state and must never itself cause an early Town transition. A battle may start only if food is valid at its actual `startAt`, including the encounter-search delay; if no battle can legally start before a still-future expiry and the queue is empty, schedule a server-side `queue-battles` recheck at that expiry. At the actual boundary, Auto Feed gets its existing authoritative `InventoryService.consumeFood()` opportunity before Town fallback. If food remains exhausted, both queue-generation fallback and battle-resolution routing send the Character to the valid `savedTownMapId`; use `map_town` only when the saved map is missing or is not a Town. Ordinary Return to Town still targets `map_town`. Never use frontend timers, socket presence or an arbitrary grace period to determine food exhaustion.

### 4. **Gambit Evaluation** (During simulateBattle)
```
for each tick:
  if attacker.attackGauge >= 100:
    gambitLine = evaluate(gambitPage, characterSnapshot, monsterSnapshot)
    if gambitLine:
      action = execute(gambitLine.action)
      apply damage/healing/buff
    attacker.attackGauge = 0

  if defender.attackGauge >= 100:
    // Same as above
```

---

## Diet food stat scaling

Diet mastery is part of the authoritative food-buff calculation. The shared `effectiveFoodStatValue(catalogValue, dietLevel)` helper is the single formula used when food is consumed manually or by Auto Feed, when the deterministic battle engine resolves `use_item`, when battle resolution reconstructs `activeFoodBuff`, and when the frontend renders the Diet tooltip. The engine receives persisted per-food Diet levels in its combat snapshot; item definitions remain raw catalog data so levels are not baked into shared definitions.

### Diet unique-window and streak ownership — `diet-unique-food-streak-rotation` (2026-10-14)

The OpenSpec change `diet-unique-food-streak-rotation` defines `Character.diet` as a three-entry, unique-`itemId` recency window. A repeated food is removed from its old slot and appended at the right without duplication. When the window is full, every successful meal evicts the oldest entry before the selected food is appended. A selected food's next level is computed before eviction so eating the oldest retained food does not erase its own streak. Eviction resets that food's level, but any future `lastDigestUntil` must survive outside the visible window to enforce the digestion lockout. The API now uses a shared deterministic normalizer/transition helper for manual consumption, Auto Feed eligibility and battle-resolution food reconciliation; queue snapshots consume the normalized `dietLevels` projection. A one-time migration repairs legacy duplicate JSON without touching inventory. NPC-granted food, if introduced as a separate gameplay path, must call the same `consumeFood` transition rather than write Diet state independently.


## Authoritative Resource Synchronization

Character HP/SP and Inventory quantities have two distinct frontend concerns:

- **Authoritative state:** `CharacterStore` and `InventoryStore` hold the latest persisted server state. Battle resolution publishes a complete Character + Inventory snapshot with the Character `stateVersion` as the monotonic revision.
- **Active-battle presentation:** while an encounter is actually ACTIVE, `CharacterSummary` may derive a temporary display value from the queued battle's immutable log events and its `startAt`/`endAt` timestamps. This is animation/presentation only; it never mutates either store or the server. As soon as the battle is no longer ACTIVE, the display falls back to the authoritative store state.

### Causal ordering

The HTTP and realtime paths are intentionally guarded independently:

1. `CharacterStore` and `InventoryStore` retain a request sequence and a realtime generation. An HTTP response that belongs to an obsolete request or was in flight when a newer realtime snapshot was accepted is discarded.
2. Both stores retain the latest accepted `stateVersion` and ignore realtime snapshots with an equal or older revision.
3. `GET /inventory` returns `{ items, stateVersion }`, so InventoryStore can compare an HTTP snapshot against the same Character revision used by battle realtime updates.
4. After battle resolution, **both** `battle:resolved` and the immediately following `battle:queueUpdated` carry the same authoritative Character + Inventory snapshot and revision. They use independent Redis pub/sub channels, so the duplicate snapshot is deliberate: Socket/Redis delivery order is not treated as a causal guarantee.

### Important boundary

`battle:queueUpdated` emitted during normal queue generation (for example on map entry) may contain only the queue. The authoritative snapshot fields are attached specifically to the post-resolution queue update. This keeps the queue contract backward-compatible for other producers while closing the resolution → encounter-search race. As a frontend resilience layer, `BattleStore` periodically re-reads the authoritative live queue every 3 seconds only when the Character is Grinding and the local queue is empty. This repairs a missed/unapplied socket queue event without replacing a non-empty realtime queue; an in-flight recovery response is discarded if a newer socket event changes the realtime generation, and locally resolved entry IDs are never re-added. The poll is not gameplay authority and does not change server battle scheduling.

---

## Security Considerations

### Authentication
- ✅ JWT tokens (Access token: 15 minutes, Refresh token: 7 days)
- ✅ Password hashed with argon2 (argon2id, memory=19456, timeCost=2, parallelism=1)
- ✅ CPF hashed with HMAC-SHA256 (never stored raw)
- ✅ Single session enforcement (User.activeSessionId + sessionId claim in JWT)
- ✅ CORS restricted to known origins

### Authorization
- ✅ Players can only access their own character
- ✅ All server logic validates ownership
- ✅ No client-side role/permission checks

### Input Validation
- ✅ DTOs validated with class-validator decorators
- ✅ Combat formulas use validated snapshots
- ✅ Gambit lines validated server-side (reject invalid references)
- ✅ Item stacking/equipment slots validated before persistence

### Rate Limiting
- ⚠️ TODO: Implement rate limiting middleware
  - Chat: 1 message/sec per user
  - API: 100 requests/min per user
  - Market orders: 5 orders/min per user

### Exploits Prevented
- ❌ Offline XP farming (battles pre-computed server-side)
- ❌ Infinite gold exploit (currency capped at 1 trillion)
- ❌ Automated valuation / price manipulation protection (Market is sell-only with user-entered prices; price suggestions are advisory)
- ❌ Duplicate item creation (inventory operations atomic)

---

## Performance Optimizations

### Database
- ✅ Indexed fields: `characterId`, `userId`, `status`, `currentMapId`, `mapId`
- ✅ JSONB columns for battle logs (queryable)
- ✅ Denormalized kill counters (fast lookup)
- ✅ Connection pooling (TypeORM default)

### Caching
- ✅ DataService loads JSON files once at startup (immutable)
- ✅ Redis for gameplay map-presence runtime cache (timestamped HASH per map)
- ✅ Redis pub/sub for cross-process realtime event fanout
- ✅ Redis for job queue (BullMQ)
- ✅ HTTP cache headers on static assets (frontend)

### Lazy Loading
- ✅ Inventory items paginated (50 items visible, more via scroll)
- ✅ Chat messages paginated (latest 50 first)
- ✅ Battle log only fetched on-demand (not in queue list)

### Real-time Efficiency
- ✅ Socket rooms minimize broadcast scope
- ✅ Map population is pushed as absolute snapshots only when membership/count changes
- ✅ PostgreSQL remains authoritative; Redis map presence is a self-healing runtime cache
- ✅ Online/socket presence is isolated from gameplay map presence
- ✅ Reconciliation repairs missed map-presence writes without turning the battle loop into a presence mechanism

---

## Map Presence, Online Presence & Future Movement

### Ownership

Map presence is a gameplay-state concern, not a Socket.IO connection concern.

The authoritative question is:

`currentMapId is set && pendingMapTransition is null` for generic map presence; `status='grinding' && currentMapId = target && pendingMapTransition is null` for encounter search

`MapPresenceService` owns this predicate, Redis map membership, absolute population publication, stale-member pruning and periodic reconciliation.

`OnlinePresenceService` owns online/socket state and is the reusable home for the future heartbeat that will support friend/online-player lists. It does not decide whether a character is on a gameplay map.

### Realtime flow

```
Authoritative Character transition
          |
          v
MapPresenceService.syncCharacter(characterId, previousMapId)
          |
          +--> Redis map hash updated
          |
          +--> population changed?
                   |
                  yes
                   |
                   v
            Redis pub/sub
           gateway:map:presence
                   |
                   v
            NanommoGateway
           Socket.IO map room
                   |
                   v
             map:presence
        { mapId, playersOnMap }
                   |
                   v
                Frontend
              replace count
```

The frontend never applies `+1/-1` deltas. It replaces its displayed count with the absolute snapshot. A later snapshot naturally corrects any missed/interleaved update.

### Canonical Town identity

`map_town` is the canonical default Town destination (Sierra-Village), new-character starting location, and plain Return-to-Town target. The world catalogue also contains additional physical Town destinations; the authoritative `currentMapId` identifies which Town the character occupies, while `status = town` is an activity/state value and never substitutes for physical location. Town NPC access and map presence must resolve the current map's catalogue type, and the Board must render each Town catalogue entry once while excluding Town entries from grind-only loops.

### Central transition boundary

Any future movement implementation should follow this sequence:

1. Capture the previous `currentMapId`.
2. Apply and persist the authoritative new Character map state.
3. Call `MapPresenceService.syncCharacter(characterId, previousMapId)`.

The same boundary covers map entry, map-to-map movement, Town routing, death and food exhaustion. A deferred map request uses `pendingMapTransition { destinationMapId, reason, requestedAt }`: presence is removed immediately while the origin `currentMapId` and Grind status remain unchanged; repeated clicks replace the requested destination, with newest `requestedAt` winning. Future queue rows are deleted atomically with the transition intent; their Bull jobs are removed after commit, and active stale jobs harmlessly observe a missing DB row. The transition is committed only after every started unresolved battle is authoritatively resolved (not merely after `endAt` elapsed), then the resolver resets the source Grind map's encounter epoch and rebuilds a queue for the destination. Queue generation, the resolver transaction and map-transition requests share a renewed distributed per-character Redis lock; kill-counter insertion is independently conflict-safe with `ON CONFLICT DO NOTHING` plus re-read. The Character DTO exposes pending intent so the frontend can resume its waiting message after reload when the character is still at the origin. The world-map route/pin is a frontend preview only: clear it when authoritative `currentMapId` reaches the locally requested or server-pending destination, or when an authoritative redirect/fallback completes elsewhere. Ignore that same completed stale `pendingMapTransition` in later Character snapshots until a newer successful map-intent response is accepted, so HP/battle updates cannot resurrect a cleared route. Before applying a map-intent HTTP patch, compare it with the newest known Character location and pending-intent timestamp; an older response must never move the client back to its origin. This preview reconciliation is independent of map `type` and Character activity `status`: a battle on the destination still counts as arrival, while a deferred move keeps the preview at the origin. Adding a new map type still requires explicit server-side entry/status/queue rules; the preview must not be hard-coded to Town or Grind.

Battle start/end is not a map-presence event. The character is still on the same map unless authoritative gameplay state says otherwise.

### Redis role

Redis is deliberately a cache/runtime layer here:

- PostgreSQL answers who should count.
- Redis makes the per-map membership and publication path fast and ephemeral.
- Timestamps allow stale members to be removed.
- A 10-second reconciliation pass repairs missed writes or process interruptions.

A Redis failure must never be interpreted as a gameplay state transition. The next reconciliation and explicit state transition restore the cache.

### Future heartbeat boundary

The future heartbeat should call `OnlinePresenceService.touch()` to keep online state fresh. It must not add/remove map membership and must not be used to infer gameplay movement.

---

## 500 ms combat clock, queue concurrency and alpha cutover

The API validates `BATTLE_TICK_DURATION_MS=500`; other values are rejected because the tick-native catalogues and engine mechanics are calibrated specifically for a half-second clock. Shared helpers convert authored seconds to ticks with ceiling semantics and convert ticks to milliseconds. Seconds-based values (food durations, potion/tonic cooldowns, encounter search, Travel, Gathering, Cooking, Crafting, flee retries, Bull backoff and off-battle regeneration) remain wall-clock values and are not globally multiplied. Tick-native base casts/cooldowns, monster `atkSpeedTicks`, status/effect durations, DoT intervals and tick-indexed buff durations are doubled; battle regeneration changes from 10 to 20 ticks while amounts remain unchanged. CTR keeps its existing rating, `CTR / 100` subtraction and ceiling behavior against doubled cast bases, intentionally halving the real-time benefit per rating point.

Every `BattleQueueEntry` and immutable `log.header` stores `tickDurationMs`. Grind, HP/SP reconstruction, status expiry, hit feedback and audio derive event ticks from that entry metadata; a missing value is invalid data, not a client fallback to 1,000 ms. Startup first verifies tracked migrations and then checks every retained battle row/log header for the exact 500 ms metadata. Any legacy/mixed-clock row keeps the readiness gate closed and Bull paused; it is never replayed or presented under the new clock.

The existing single `battle-queue` Bull queue is retained. Named handlers use validated per-handler concurrency: `BATTLE_RESOLVE_CONCURRENCY=4`, `BATTLE_QUEUE_CONCURRENCY=2`, and `WORLD_ACTIVITY_CONCURRENCY=1` (bounds 1–8). Same-Character operations remain serialized by the existing Redis lock and PostgreSQL transaction/row locks; only independent Characters may overlap. Queue logs separate Character-lock wait, queue-generation duration/depth, scheduled-versus-actual resolver lag and handler duration. These values are conservative starting limits, not measured capacity.

The maintenance utility `apps/api/src/maintenance/cutover-battle-tickrate.ts` defaults to a read-only report. Its destructive `--execute` path requires the maintenance flag, explicit stopped-consumer confirmation, and `CONFIRM_BATTLE_TICKRATE_CUTOVER=500MS`; it requires the new migration to be applied and refuses while any Bull job is active. It pauses the shared queue, clears `BattleQueueEntry` rows and only obsolete combat/encounter job names, and returns every Character to `map_town` while clearing pending transition, Travel, Gathering-cycle, encounter-cycle and flee state. It preserves Character progression, inventory, equipment, currencies, quests, Mastery, saved Town, wall-clock buffs/cooldowns, and persisted Cooking/Crafting sessions/jobs. It leaves Bull paused so the new normal startup can reconcile presence and verify metadata before resuming consumers. Never use `FLUSHDB`, delete Characters, or remove the named Cooking/Crafting jobs during this cutover. The operator runbook is `docs/deployment/battle-tickrate-500ms-cutover.md`; no cutover, migration or deployment is implied by code implementation.

## Future-combat mutation boundary

`BattleService` owns the authoritative invalidation/rebuild boundary for any successful mutation that changes a future battle simulation. `CharacterService.spendAttributePoints()` and `GambitService` active-page edits/activation call this boundary rather than deleting `BattleQueueEntry` rows or BullMQ jobs themselves.

The boundary checks the persisted unresolved queue for the authoritative active-battle window `startAt <= now < endAt`. It never rejects these combat-state mutations merely because a battle is active. During an active battle, the mutation is persisted, the active BattleQueueEntry and its BullMQ job are preserved, and only stale future entries after the active battle are discarded; the replacement future chain is intentionally deferred until that battle resolves. When no battle is active, stale unresolved entries and their jobs are discarded and `queueBattles()` rebuilds the canonical five-entry chain from the new Character + Equipment + Inventory + active Gambit state. Town and pending-transition states never fabricate a grind queue.

Inactive Gambit edits do not cross this boundary, and activating the already-active page is a no-op. The current in-progress battle is never edited or re-simulated; only future unresolved snapshots are invalidated.

The CharacterModule/BattleModule dependency is intentionally circular and uses `forwardRef`. Because BattleModule also imports InventoryModule and EquipmentModule, and both of those modules import CharacterModule (EquipmentModule also imports InventoryModule), those cycle-closing module references must also use `forwardRef` on both sides where applicable. Keep this module graph explicit when adding future cross-module dependencies; `BattleService` remains the sole owner of queue reconstruction and BullMQ cleanup.

## Testing Strategy

### Unit Tests
- Battle formulas (damage, crit, hit chance)
- PRNG determinism
- XP curves
- Stat calculations

### Integration Tests
- Character creation → Initial inventory
- Equip item → Stat recalculation
- Gambit save/validate
- Battle queue generation
- Market listing/purchase transaction and mail delivery

### E2E Tests
- Full game loop (login → map → battles → level-up)
- Death and respawn
- Market transactions
- Chat and reporting

### Load Testing
- 1000 concurrent users
- Battle queue generation (5 pre-sim per user)
- Market order throughput
- Chat broadcast latency

---

## Deployment Strategy

### Development
- Docker Compose (all services local)
- Hot reload (NestJS dev server)
- Mock data via JSON files
- Database auto-sync

### Staging
- Docker images built
- PostgreSQL (production config)
- Redis persistence (RDB)
- SSL via Caddy

### Production
- Kubernetes or Docker Swarm
- Managed PostgreSQL (RDS, Cloud SQL)
- Redis cluster (Sentinel)
- CDN for static assets
- CloudFlare for DDoS protection
- Scheduled backups (daily)

---

## Known Limitations & Future Improvements

### Current
- ✅ Single-server deployment (no horizontal scaling)
- ✅ No guilds/parties yet
- ✅ No PvP combat
- ✅ No daily quests/events
- ✅ Portuguese UI only (English scaffold ready)

### Planned
- Horizontal scaling with Redis pub/sub
- Guild system with guild wars
- Future PvE/PvP party battles up to 5 vs 5; the current simulator remains one character versus one monster, and group/target/area rules require separate approved OpenSpec changes
- PvP arena battles
- Daily dungeons with unique loot
- Multi-language support
- Mobile app (React Native)
- Analytics dashboard (Grafana)

---

## Documentation Links

- [SPEC.md](./SPEC.md) - Full game design specification
- [README.md](./README.md) - Setup and development guide
- [NEXT_STEPS.md](./NEXT_STEPS.md) - Implementation roadmap

---

**Last Updated:** October 8, 2026
**Architecture Version:** 1.2
**Status:** Active MVP implementation


## Frontend UI implementation lessons — 2026-10-05

The Grind scaling/layout pass established durable frontend rules for future Character/Gambits/Mastery UI work.

### Application-level scaling, not browser zoom

The intended enlarged readability level is part of the application CSS. Do not use browser zoom or transform scaling to imitate a larger UI. Those approaches complicate responsive layout, fixed-position overlays and hit testing. Prefer scoped CSS tokens/explicit font sizes and grid/flex dimensions.

### Fixed shell baseline

The desktop play shell treats the outer left/center/right zones as a geometry invariant: their bottom edges align at one viewport-derived baseline. Content-heavy inner panels may manage their own overflow, but they must not change the outer panel height. Character, Gambits and Mastery should consume this invariant rather than inventing content-driven heights.

### Reuse item UI

Inventory, equipment and vendor stock use the same item presentation and centralized CatalogService.itemTooltipLines() content path. Future item-bearing surfaces, including the Character Inventory, should reuse that path rather than implement separate tooltip/content logic.

### Tooltip safety boundary

The current tooltip implementation uses pointer events and a document-level floating clone positioned relative to the curluk/viewport. A previous MutationObserver-per-tooltip implementation caused severe Firefox CPU/UI freezes and had to be removed. Do not reintroduce MutationObserver-driven tooltip positioning or container-local tooltip elements that can be clipped by overflow.

### Desktop/mobile isolation

Desktop readability/layout rules must be scoped to the intended desktop breakpoint. Mobile has its own deliberate composition and must not be treated as a scaled-down desktop screenshot.

### Dense row integrity

When increasing typography in dense editors such as Gambits, layout constraints must preserve semantic groups on one line. Do not solve wrapping by shrinking the requested font size or hiding overflow. Reserve width for labels and parameters with grid/flex constraints and keep repeated rows structurally consistent.

### Verification discipline

Builds and git diff --check prove syntax/build integrity, not visual correctness. When browser smoke is unavailable, record that explicitly instead of claiming visual verification. UI changes that touch Inventory/equipment should also exercise drag/drop, tooltips and equipment edge cases where practical.

## Battle distance and movement ownership

The shared `BattleEngine` owns battle-local lane positions, empty-space distance, combat-style initialization, range checks, movement intent/gauge, Slow status timing and deterministic movement events. It remains pure and consumes immutable character/monster/Gambit/catalog snapshots; API queue generation freezes the character's entry combat style and uses the same simulator for every precomputed queue entry. Position state is not persisted as map location and the frontend does not simulate or visualize the lane in this change.

Each duel has eight positions (0–7). Melee-vs-melee begins at 3/4; any RANGED participant means 0/7. Actions evaluate at the start-of-tick positions, then movement resolves in a deterministic post-action phase. The movement gauge is independent of attack/cast gauges, starts at zero at T0, and gains effective Move Speed on every tick even when approach intent does not exist. It is a banked charge meter rather than a move command: actual movement requires a legal selected out-of-range action, consumes 200 per completed step, moves at most one space per one-second boundary, and retains overflow while idle. The server's immutable log records initial position/style/speed and completed movement (space count, from/to positions and direction), but emits no `range_blocked` event. The gauge still accumulates effective Move Speed on every 500 ms tick, but a 200-point threshold is evaluated only at one-second boundaries (every two ticks), at most one space per boundary; this preserves the former 100-point-per-second gauge and movement cap. Both Grind and Battle Logs derive the displayed arrow from the position delta: increasing position is `-->`, decreasing position is `<--`; they do not assume a fixed direction based on whether the actor is the character or target. This remains correct if they pass each other and swap sides.

Monster catalog metadata is explicit and mirrored in the frontend public catalog: `combatStyle`, `basicAttackDamageType`, `basicAttackRange`, and level-1 `moveSpeedBase`. Character base Move Speed is `50 + level` and is displayed in the Character page's derived Stats panel. Monster Evasion is tuned down 10% from its previously calibrated values. The approved basic-attack hit chance is `clamp(100 + Precision - Evasion, 5, 95)`. The canonical `status_effects.json` owns status duration, stackability/cap, Move Speed penalties and Attack Speed penalties; its frontend mirror is loaded by CatalogService, and the API passes the same definitions into BattleEngine. Slow is non-stackable and refreshes its -50 Move Speed duration for 40 ticks (20 seconds). Ice Bolt's skill definition contains only `applyStatus: "freeze"` and `statusChance: 0.25` for status application; Freeze's ten-tick duration, -25 Move Speed per stack, -25 Attack Speed per stack, and three-stack cap live in the status catalog. Attack Speed penalties subtract fixed rating points and affect basic Attack gauge refill only: effective rating 0 means 16 preparation ticks plus a two-tick lock (18 ticks / 9 seconds), while 800 means zero preparation plus the same two-tick lock (2 ticks / 1 second); skill/cast timing remains DEX-based. Wailing Wraith's Ice Bolt is a 4-tick (2-second), 10-SP, zero-cooldown ranged magic action at `maxRange: 7` inclusive of the target position; the monster mana resource uses max SP 80 and regenerates 2 SP per 20 ticks (10 seconds). Tick 0 is the initial instant, so the initial Ice Bolt resolves at T4, and subsequent resolved casts occur at T8, T12, T16, etc. Cooldown does not run down concurrently with the next cast. The first tick is not incorrectly counted as a full elapsed second. Stack expiration is explicit: `status_stack_lessened` records remaining stacks and `status_ended` records the final stack or a non-stackable status expiry. The live Grind feed and Battle History format the same immutable `use_skill.damage` value. Wraith's basic attack remains melee and only its legal Ice Bolt keeps it stationary; if Silenced, its Gambit fallback can approach and use the basic attack. The Character summary and Grind monster STATUS area are specified to show the complete real-time status icon set with stack/duration tooltips sourced from the status catalog; implementation of the full set is pending `refining-hand-equipment-mastery-skills`. This change does not implement lane UI, multi-target AoE, groups, PvP, cross-lane movement or executable 5x5 combat. The future design may represent up to five independent eight-space lanes.


## Inventory layout mutations and drag/drop stability — 2026-10-13

Inventory ordering is a persisted part of `InventoryItem.slotIndex`, not a local-only visual reorder. The shared Angular `InventoryGrid` is used by both Grind and the Character tab, so controls and drop behavior belong there rather than in route-specific copies.

The authenticated inventory API owns two layout mutations: moving a row to a target slot and lukting a complete inventory row-ID order. A move to an occupied slot swaps the two rows. A move to an empty slot leaves the source slot empty. Sorting validates that the request contains each current inventory row exactly once, then compacts occupied slots from index 0 without merging or splitting stacks. Both operations lock the Character before locking inventory rows and save the Character to advance its `stateVersion`; the client applies the returned Inventory + Character snapshot through its revision-aware stores. This prevents an older in-flight GET/realtime snapshot from casually replacing a newer accepted layout.

The database constraint `UNIQUE(characterId, location, slotIndex)` means row swaps and compaction must not assign a destination before freeing/staging the conflicting index. Use a temporary index outside the user-facing range, then persist final indexes in a second step inside the same transaction. Do not leave temporary indexes committed.

Angular CDK's drag placeholder is not the slot geometry. Inventory and vendor cells retain fixed dimensions from their slot wrappers; their source placeholders are hidden so the item's 72px preview cannot stretch grid tracks. The vendor drop-list uses a dashed CSS `outline` to signal a valid selling target; an outline (not border/padding) preserves its box geometry. The per-slot target highlight is likewise visual-only. Do not reintroduce DOM mutation observers for hover tracking; use the existing pointer/drag lifecycle and safe hit-testing.


### CDK custom placeholders and tooltip lifecycle — 2026-10-13

A template fragment named `cdkDragPreview` or `cdkDragPlaceholder` is not sufficient by itself in a standalone Angular component. The matching CDK directives must be included in that component's `imports`. If omitted, the browser can fall back to CDK's default clone, whose intrinsic dimensions can create oversized grid tracks when it is moved into a connected drop list. InventoryGrid must import both preview and placeholder directives; the vendor component already does. Keep the custom inventory/vendor placeholders hidden, while the fixed slot wrapper remains the grid geometry anchor.

Tooltip overlays are cloned into `document.body`, so pointer leave alone is not a reliable cleanup boundary during a captured drag. Every draggable surface publishes the same `nm:drag-start` / `nm:drag-end` document lifecycle. `TooltipPositionDirective` hides the floating clone and stops its content timer at drag start, refuses to show or reposition while suspended, and only re-enables hover on drag end. Do not make the tooltip follow the drag preview or add MutationObservers; hover should show it again only on a subsequent pointer-enter.

## Hand equipment and Mastery ownership

The item catalogue owns hand slot and two-handed classification. Main/off-hand identity remains semantic across handedness presentation. Secondary weapon ATK is weighted at 50%; all other secondary item properties are applied at full value. Mastery action rewards use equipment and successful actions copied into the immutable battle snapshot and are committed transactionally by `BattleService.resolveBattle`; duplicate resolver delivery is guarded by the existing locked resolved marker. Configured default reward values live in API environment configuration, never in the shared simulator.

Equipment and skill changes that affect future combat must cross `BattleService.runFutureCombatMutation()`. While a battle is active, its persisted queue entry, BullMQ job, and precomputed snapshot remain unchanged; stale later entries are invalidated and the next canonical queue is built after the active battle resolves. The battle engine remains the owner of the eight-position lane, range, and movement contract used by positional skills. Current combat is one character versus one monster. Future PvE/PvP up to five versus five remains roadmap work requiring a separate group-combat design; no group targeting or AoE behavior is implied here.

## Mastery allocation and reset boundary — 2026-10-13

Mastery UI rank clicks are local drafts. Apply submits absolute target ranks for one category to `POST /characters/mastery/apply`; the API validates the complete category allocation and persists it under a proficiency-row lock inside `BattleService.runFutureCombatMutation()`. Reset only discards the selected category's client draft. The active battle queue entry/job remain immutable under the shared future-combat mutation boundary.

Migration `1796000000000-ResetExistingMasterySkillRanks` performs the one-time global allocation reset by clearing `skillRanks` and `spentSkillPoints` while preserving proficiency rows, category XP, and levels. `POST /reset-skilltree/:characterName` is a JWT-protected development/admin cheat that resets one exact character's category allocations transactionally. In production it requires `req.user.role === 'admin'`; confirm that the authentication strategy actually includes the role claim before granting access.

Monster SP is simulator state initialized from `monsters.json`, not a UI estimate. Current defaults are 60 max SP and 2 SP per ten ticks, with Venom Viper and Wailing Wraith at 80 max SP. Monster skill costs come from the canonical `skill_trees.json` definitions and are paid only when a legal skill executes. Character and monster resource snapshots are emitted together in `spRemaining` events. Cooldown lockout is sequential: it blocks the configured number of ticks after resolution and does not overlap the next cast.

Implementation status is partial: the two panels currently use separate status projections rather than one shared reducer; status stack-duration/early-removal edge cases still need tests; per-skill illustrated SVGs are now mapped and copied by the frontend build; the originally requested high-quality PNG variants and visual/browser review remain outstanding; richer rank-aware tooltips/tree polish and reset/monster-SP integration tests remain outstanding. No deploy or migration execution is part of this coding session.

## Food mutation and immediate approach timing — 2026-10-14

Manual inventory consumption is a future-combat mutation. The Inventory controller routes `POST /inventory/use` through `BattleService.runFutureCombatMutation()` rather than directly mutating inventory/diet while leaving stale BattleQueueEntry simulations unresolved. The shared boundary preserves the active entry/job if a battle is actually running; otherwise it invalidates stale unresolved entries and lets the canonical queue be generated from persisted Diet state on the next eligible map entry. Never rewrite an active battle's immutable food snapshot.

The shared simulator's per-boundary regeneration is base Character HP/SP regen plus all food buffs still active at that tick. Each food retains its own expiry; for Cheese and three-star Bread, expected regen is +23 HP / +8 SP until Cheese expires, then +15 HP / +7 SP. UI log events are distinct HP and MP/SP events and their formatters must show resource and amount, preventing a same-tick HP+MP pair from looking like duplicated HP regen.

Approach intent is a movement decision, not an action resolution. The engine refreshes it every tick by inspecting currently legal attack/cast target actions; it starts approach without waiting for those action gauges to fire, still retains movement gauge/cooldown/range rules, and clears intent if no legal target action needs approach. Mastery and Character status icons reuse `TooltipPositionDirective`; tooltip triggers include hover and keyboard focus. Production asset copy includes `assets/ui/skill-icons` and `assets/ui/status`. The 2026-10-14 change passed local builds/focused tests but was not deployed or browser-visually verified.


## Live status presentation and SP event copy — 2026-10-14

The Grind panel owns live presentation for in-progress combat events. Monster `sp_regen` is displayed as `{monsterName} regenerates {amount} SP.` in that live feed only; the Battle History formatter remains unchanged. Monster icons are derived from the immutable initial snapshot plus `target: 'monster'` timeline events evaluated against the display clock. Keep `item-tooltip` off the icon wrapper because the global CSS hides that class's element; tooltip content belongs in a child node. For Character status tooltips, only the `.status-effect-icon` anchor should own `TooltipPositionDirective`; excluding nested `.status-tooltip` nodes from the directive selector avoids duplicate handlers fighting over the same floating overlay. The UI remains a read-only projection of battle log/timestamps, not a second combat state authority.


## Status-event ownership, no-expiry effects and tooltip ownership — 2026-10-14

When a monster skill applies a status to the player, immutable log data uses `actor: 'monster'`, `target: 'character'`. Presentation must not confuse the source with the status owner. Status effects with no `expiresAtTick` and no positive `durationTicks` are untimed effects; the live timeline must keep them active until explicit removal or battle end, rather than deriving a fake expiry at the application tick. This applies to Bleed (`statusDurationTicks: 0`).

Character and Grind status tooltip markup must omit `.item-tooltip`, because that global class is forcibly hidden. Both `.status-effect-icon` and `.status-icon` use `TooltipPositionDirective` to clone their child `.status-tooltip` into the document overlay; do not attach the same directive to the nested tooltip content. This produces one lifecycle owner, keeps placement viewport-aware, and avoids clipping and competing hide/show handlers.


## Stable status-icon DOM identity and tooltip lifecycle — 2026-10-14

Both live status projections are reevaluated on a 250 ms display-clock signal and return fresh objects. The Character STATUS `*ngFor` and Grind monster STATUS `*ngFor` therefore require ID-based `trackBy` functions. This preserves each icon element and its `TooltipPositionDirective` listeners across clock refreshes, so an active hover does not lose its overlay when Angular updates stack/duration text. Without `trackBy`, the old wrapper's destruction removes its overlay and the replacement wrapper under the pointer may not receive another pointer-enter. Keep one directive owner on each icon wrapper, keep the nested `.status-tooltip` as non-visible content, and use the existing document-level viewport-aware overlay; do not restore panel-local hover display or a MutationObserver.


## Heavy Swing / Disarm / action-gauge precedence — 2026-10-14

Brutality contributes only `strPerRank: 6`; it must not be a combat-status proc. Heavy Swing owns Disarm: its physical formula is `ATK × 1.1 + 20 × masteryRank`, and its catalog effect declares guaranteed `disarm` with duration ticks `[3, 6, 9, 12, 15]`. The engine's active-skill resolution path reads `applyStatus`, chance and rank duration from the skill definition and applies the canonical status through `applyStatus()`; it must not hardcode Heavy Swing separately or add a second status source.

Attack and Cast gauges are separate clocks, but they may not resolve a basic Attack and a selected ready in-range active skill on the same tick. Evaluate the legal Cast-gauge Gambit choice against the current combat snapshot before processing the character's Attack gauge. If a selected `use_skill` is ready and in range, suppress the Attack-gauge fire and reset its accumulated progress. Out of range, this priority does not prevent movement/approach; the existing legal target-action and lane-range code continues to move the character toward the skill's required range. Once skill execution sets its ordinary cast/cooldown lock, basic Attack refills normally and may resolve only on a later tick. Preserve deterministic seeded action ordering and do not introduce client-side combat logic.


## Storage and drop-capacity correction handoff — 2026-10-16

The canonical map catalogue now includes explicit npcIds; Town NPC discovery must be scoped to the character's canonical Town-type map and must require status === "town" with no pending map transition. Storage is a distinct storage capability, not a Vendor. Warehouse transfers must lock Character first and then the source/destination rows, moving complete stacks only; a merge is allowed only if the complete stack fits. Inventory grants never silently redirect to Warehouse. Battle drop capacity is preflighted per drop inside the payout transaction; a non-fitting drop is logged and skipped, while unrelated payout effects continue.

The core implementation and offline validations are complete. The horizontal map board and level-15+ HP reduction are implemented in canonical data and mirrors. Storage uses row-ID whole-stack transfers; the shared status projector is used by both Character Summary and Grind; Mastery uses the recursive per-level XP requirement `floor((previous + 50) × 1.5)` with a current cap of 10; forward-only Town-reset/Mastery migrations exist; and queue/presence maintenance is serialized behind a fail-closed shared gate. Live PostgreSQL/Redis/Bull integration and authenticated battle visual verification remain pending because the configured database hostname could not be resolved from this workstation. Never run migrations or baseline their history without an explicit live schema audit and all API/Bull consumers stopped.

### Vendor sell quantity ownership
The Inventory drag payload identifies the selected row and quantity. The Vendor sell modal uses that selected stack quantity as its upper bound, additionally capped by the current owned total to avoid stale UI values. The All button remains a generic selection of the active modal maximum; it must not compute aggregate item quantity itself.


## Storage, status projection, Mastery thresholds and global Town reset (2026-10-16)

- `maps.json` owns map topology, horizontal board coordinates and each map's `npcIds`. `npc_catalog.json` owns the one canonical Storage definition. Frontend mirrors must match canonical JSON. Town Storage endpoints share a guard that requires the character's current map to resolve to `type: town`, `status: town`, and no pending map transition.
- `InventoryService.transferInventoryRow()` is the shared row-ID-based transaction for Inventory↔Warehouse transfers. It locks Character first, revalidates the source row/location, locks destination rows, validates slot and stacking rules, then commits either a whole-stack merge or move into a free slot. Generic grants cannot overflow to Warehouse. Battle drop capacity is preflighted in Inventory and non-fitting drops are logged/discarded without aborting the remaining payout.
- `projectStatusTimeline()` in shared battle-engine code is the one read-only status projection used by Character Summary and Grind monster STATUS. It replays immutable snapshot/events for a specific target and display tick; frontend components only format the projected state. Status-expiry events identify the removed stack where available.
- `MASTERY_LEVEL_XP_THRESHOLDS` in shared code is canonical. `weapon_xp_curve.json` is not authoritative. `1799100000000-ReconcileMasteryLevelsForCumulativeXp` is forward-only and changes only stored levels. `1799000000000-ResetAllCharactersToCurrentTown` is also forward-only; it preserves one already-started unresolved battle per character, deletes stale unresolved projections, and requests Town after the preserved battle.
- Queue maintenance now uses `BattleQueueGateService`: a Redis lease serializes startup repair, the shared gate closes across replicas, Bull is globally paused and active jobs are drained before repair; DB rows/jobs are reconciled, MapPresence is rebuilt from authoritative Character state, missing resolver jobs are repaired, and only valid Grind characters are topped up. Any pending/missing migration baseline or reconciliation error leaves the gate closed and the queue paused. `reconcile:battle-queue` runs in a context without Bull processors and intentionally leaves the gate closed/queue paused; normal API startup opens/resumes only after it revalidates.
- Migration commands are explicit. `db:migration:show` performs a read-only audit rather than TypeORM `showMigrations()`, which may create the tracking table. `db:migrate` requires explicit stopped-consumer confirmation and refuses to replay the full history when the tracking table is absent/empty. For an already-existing schema, `db:migration:baseline` is a separate, high-risk operator-only action: it records only a manually audited chronological prefix through the named legacy migration (never the new Town/Mastery migrations), and mutates only migration-history metadata.
- Required operations when a live database is reachable: stop all API/Bull consumers → read-only migration-history audit → manually audit or establish the legacy migration baseline → guarded migrations → run stopped-consumer queue/presence reconciliation → start normal API/worker services. The current workstation could not resolve hostname `db` (`EAI_AGAIN`), so the actual database history is unknown and no migration/baseline/deploy was run.


## Migration history audit and guarded baseline (2026-10-16)

- `apps/api/src/database/data-source.ts` is the missing TypeORM CLI DataSource; it loads the root `.env` and has both synchronization and auto-migration disabled. Do not use TypeORM's CLI `migration:show` because its implementation may create the tracking table when missing; use `pnpm --filter @nanommo/api db:migration:show`, which reports history using read-only queries.
- Guarded `db:migrate` refuses if migrations are pending and the history is missing/empty, because replaying every historical migration against a schema that was previously synchronized/manually altered could corrupt state. To recover a proven legacy schema, manually audit the schema/data, stop all API/Bull consumers, then use `BATTLE_QUEUE_MAINTENANCE_ONLY=true CONFIRM_QUEUE_CONSUMERS_STOPPED=1 CONFIRM_LIVE_SCHEMA_AUDITED=1 MIGRATION_BASELINE_THROUGH='<exact verified legacy migration name>' pnpm --filter @nanommo/api db:migration:baseline`. This writes only TypeORM migration-history rows for the chronological legacy prefix, ending no later than the existing catalog migration; it never baselines the newly added `179900...` or `179910...` migration. Do not guess this boundary.
- After a safe known baseline, run `BATTLE_QUEUE_MAINTENANCE_ONLY=true CONFIRM_QUEUE_CONSUMERS_STOPPED=1 pnpm --filter @nanommo/api db:migrate`, then `BATTLE_QUEUE_MAINTENANCE_ONLY=true CONFIRM_QUEUE_CONSUMERS_STOPPED=1 pnpm --filter @nanommo/api reconcile:battle-queue`. The maintenance app does not register Bull consumers and leaves the queue paused/gate closed; normal API startup performs the final fresh reconciliation and is the only path that opens/resumes processing.
- The workstation's read-only migration audit failed before connection because hostname `db` did not resolve. No database writes/migrations or deploy were performed. Actual DB/Bull integration must be completed from the configured Docker/network context after schema history is audited.


### Definitive world map and exploration (2026-10-18)

The canonical `maps.json` catalogue now defines the first 41-location world: Sierra-Village (`map_town`), four additional Town destinations and 36 grind maps. Root `maps.json` is authoritative and `apps/frontend/public/data/maps.json` is its mirror. Every location has `unlockLevel: 0`; `recommendedLevel` is advisory only. Grid coordinates map to zero-based world cells as `column = x + 7`, `row = 6 - y` (equivalently one-based column `x + 8`, row `7 - y`). The world is 15×13 cells, each 153px, at native 2295×1989 artwork size inside a responsive viewport sized by the gameplay layout. Cells have no gaps, and revealed clickable locations use a transparent overlay with an inset 1px near-white border.

Each Character stores `discoveredMapIds`; new characters start with Sierra-Village discovered. A discovered map reveals itself and the four cardinal neighbor cells. Fog-cell positions and map tile positions both use `column = x + 7`, `row = 6 - y`, so the reveal projection aligns exactly with the canonical world grid. Arrival persists the destination ID; the reveal set is derived from canonical coordinates and never stores a per-cell bitmap. The pinpoint follows authoritative `currentMapId`. Town destinations are peaceful and use Town-type checks for access; grind entry keeps email verification and the existing hungry/food gate but has no level gate. Requests during a live battle preserve its snapshot/job and commit the requested destination only after resolution. Plain Return to Town still targets Sierra-Village; food-exhaustion routing returns to the valid saved Town, falling back to Sierra-Village only if that saved map is invalid.

Migration `1799200000000-DefinitiveWorldMapViewport` adds discovery and remaps legacy `map_lv_*` locations by character level. It is forward-only and must follow the existing stopped-consumer/read-only migration-history audit and queue/presence reconciliation procedure. No migration, live database mutation or deployment was performed in the implementation session. `node scripts/validate-world-map.js` validates the 41 map records, map mirror, grid bounds, zero level gates, Town Storage, roster weights/species references and asset byte integrity. Browser verification and migration integration against an audited database remain rollout checks.

### World map interaction refinements (2026-10-19)

The map viewport owns pointer-drag, click suppression, and wheel-zoom events. Do not capture the pointer on initial pointer-down: that can retarget the browser click and prevent a map tile from receiving activation. The viewport delegates clicks by stable `data-map-id`, suppressing only clicks following a drag. Camera coordinates remain in world pixels; rendered translation is multiplied by zoom, drag deltas are divided by zoom, and zoom updates camera origin so the world point under the cursor stays anchored (within world-edge clamping). Zoom range is 0.5–1.0. The map tooltip is mounted under `document.body` and positioned against viewport dimensions so parent `overflow:hidden` cannot clip it. The map header is an absolute transparent overlay inside the viewport. When repairing stale discovery state, preserve valid historical discoveries; only discard the known erroneous Town bootstrap when its only non-Town entry is `map_green_grounds_4`.


### Bow Precision and Fearless Focus correction — 2026-10-19

Equipping any item whose canonical `weaponType` is `bow` applies `accuracyMultiplier = 0.5` to the character's derived Precision and rounds down; do not use tier-specific absolute Accuracy modifiers. The tooltip warning is the final red line on every Bow item's shared tooltip: `Bows reduce precision by a half`. Fearless Focus affects each Bow basic attack: it adds `5 × learned rank + 5 × empty-space distance` to both Precision and ATK, reading distance at action start. The ATK bonus is added to base ATK before critical-hit and damage mitigation/variance. The passive's catalogue fields are `accuracyPerRank: 5`, `accuracyPerSpace: 5`, `atkPerRank: 5`, and `atkPerSpace: 5`.

`BattleStore` treats realtime queue events as newer than in-flight HTTP queue reads. Each queue load captures the realtime generation and its result is discarded if a socket event arrived while it was in flight. `battle:resolved` immediately removes the entry from the visible queue and remembers its ID; later queue payloads/loads must not reinsert that resolved ID. This prevents stale completed 0-HP battles from remaining the Grind panel's active encounter. It is a frontend synchronization guard, not a replacement for the server's authoritative queue/recovery flow.


### Character XP and Mastery progression balance — 2026-10-19

Character XP curve data is canonical at root `char_xp_curve.json` and mirrored to the frontend public data directory. The early thresholds are calibrated explicitly through level 13, then bridge geometrically toward the existing level-45+ curve. Grind rewards use the immutable character level from the battle snapshot: full base payout for a character up to three levels above the monster, then 70% at +4, 50% at +5, 30% at +6, and 5% at +7 or more. Mastery per-level XP requirements are generated in `mastery-rewards.ts` by `floor((previous + 50) × 1.5)`, starting at 50 XP; the current cap is 10 and the formula extends beyond it. Added forward-only migration `1799400000000-FormulaMasteryXpThresholds`; the existing recorded `1799100000000` migration was left unchanged. No migration/deployment is run during local balancing.


## Character skill intent and Cast Time Reduction — 2026-10-19

Character derived `castTimeReduction` is `floor(DEX × 2)` (no +100 baseline); API DTO and frontend Character model expose this one server-derived value. Character skills are not scheduled by the legacy Cast gauge. The simulator evaluates the canonical Cast Gambit every tick from T0, honors first-legal-line priority and legality, and starts a skill only when its target/range contract is satisfied. An out-of-range selected skill sets approach movement without spending SP or starting cooldown; movement committed at the end of tick N can first satisfy range checks at tick N+1. Self/no-target skills skip range checks.

A character pending cast stores skill ID, start tick and resolution tick. Effective duration is `max(0, ceil(baseCastTicks - CTR / 100))`, with base duration defaulting to 2; zero resolves in the intention tick, otherwise resolution occurs at `startTick + effectiveCastTicks`. One shared resolver owns all skill effects/logs/RNG. SP payment and cooldown start at resolution; no other character skill, non-skill Cast action or basic Attack resolves during a pending cast or on its resolution tick. The Attack gauge is held at zero and refills starting on the following tick. `use_item`, `defend` and `wait` retain their existing Cast-gauge schedule and Gambit precedence. Monster Cast gauge, monster cast durations and cooldown timing remain on the separate existing path.


## Hybrid DEF, deterministic monster casts, and passive status logs — 2026-10-19

Physical mitigation is now the shared hybrid `max(raw × 0.01, raw - DEF × 0.225 - raw × DEF / (DEF + 250))`, with negative raw damage/DEF clamped to zero. DEF therefore grants flat mitigation at low values and additional proportional mitigation against larger hits, with a 1% raw-damage floor. All callers of `BattleEngine.calculatePhysicalDamage()` inherit the same formula; Magic DEF is unchanged. This replaces the former `DEF/(DEF+300)` curve.

Monster `use_skill` actions now use a minimal pending-cast state `{skillId, castStartedAtTick, resolutionTick}`. A legal Cast Gambit choice starts immediately once in range; its catalog `baseCastTicks` is the elapsed duration, with absent values defaulting to twelve half-second ticks (six seconds). A pending cast holds the monster Attack gauge at zero through resolution; SP and cooldown apply when it resolves. Zero-cooldown skills can chain into a fresh pending cast at the prior resolution boundary, preserving Ice Bolt's four-tick cast cadence at T4/T8/T12/... . Cast duration is deterministic and independent of player CTR/equipment/mastery. `action_suppressed` is no longer emitted, and the UI filters old persisted events. Shield Bash status events identify `passiveProc: true`; Battle History/Grind format `sourceSkillId: shield_bash` stun as `<target> is stunned by Shield Bash.`


## Saved Town waypoint and destination-route preview — 2026-10-19

`Character.savedTownMapId` is nullable at the schema level for compatibility, but every newly created Character explicitly starts with both `currentMapId = 'map_town'` and `savedTownMapId = 'map_town'` (Sierra Village). `POST /maps/save-town` replaces that waypoint only while settled in a canonical Town (`type = town`, `status = town`, `pendingMapTransition = null`). The forward-only `1799500000000-SavedTownWaypoint` migration adds `savedTownMapId`, backfills existing null rows to `map_town`, and applies the same database default as a defensive fallback for future inserts. Character DTOs expose `savedTownMapId` and `pendingMapTransition`. Frontend Grind Info renders `Save here` or non-clickable `Saved ✔` for the current Town; the saved Town tile overlays `/project/T_waypoint.png`, centered in the tile, and its existing map click path remains unchanged until a future saved-Town-only teleport change.

After a successful map intent, the world map remembers the requested destination in the UI, overlays `/project/destination_pinpoint.png`, and draws an animated dash-offset polyline using BFS over four-way-adjacent canonical map coordinates. While a persisted `travelIntent` is active, its authoritative `destinationMapId`, remaining `routeMapIds`, and `segmentIndex` override local preview state for the destination tile and visible path. This lets the route recover if local preview signals are cleared during battle-resolution state updates while the server continues traveling. The route is a visual preview only. While the server reports pending intent, the exact message `waiting for battle to end to move...` appears; polling/Character DTO state clears the pending message, destination pin and route as soon as `currentMapId` equals the requested destination, regardless of combat or stale pending-intent metadata, including after reload and Town fallback. Public frontend copies of the two art assets are explicit `.gitignore` exceptions; the root `project/` art directory remains ignored.


### Town NPC panel refresh on physical Town changes (2026-10-19)

The Town panel remains mounted during Town→Town map transitions, so constructor-only NPC loading is insufficient. `VendorPanel` watches authoritative `currentMapId`, resets transient NPC interaction state and reloads `/town/npcs` whenever the physical Town changes. `VendorStore` sequences catalogue requests and rejects stale responses if a newer Town load has started or the Character has left the map/status captured by the request. This prevents an older Town’s NPC list from replacing the destination Town’s list.


## World travel, Gathering and parallel FLEE — 2026-10-20

`maps.json` owns the 41-node world graph, `mapLength`, weighted encounter rosters and optional `gatheringPool`; its frontend JSON is a mirror. The backend and `MapBoard` use the same shared deterministic cardinal BFS helper with map-ID tie breaks. The location pin, Character.currentMapId, discovery and Redis-backed presence remain on the source node during a segment and change only after a persisted segment commit. Town→adjacent Grind edges are instant; Grind→Town edges are timed using the source Grind map’s `mapLength`. Other edges use the world Move Speed curve. For monsters, the same hard-coded final `moveSpd` (species `moveSpeedBase + level - 1`) is used by both eight-space battle-lane movement and all FLEE calculations. Persisted Character fields `travelIntent`, `lastGrindStance`, `encounterCycle`, `gatheringCycle`, `gatheringLevel`, and FLEE attempt state are authoritative; browser clocks are only a presentation projection.

The existing Bull `battle-queue` is the durable scheduler for three job types: `advance-travel`, `advance-stationary-activity`, and `attempt-flee`. `WorldActivityProcessor` checks the shared `BattleQueueGateService` before processing and periodically reconciles missing jobs against persisted Character intent/cycle state. Each service mutation serializes through `BattleService.withCharacterQueueLock` and a pessimistic Character row lock. Route arrival commits Character/discovery state first, then updates the Redis presence projection; Redis never decides authoritative location. `pendingMapTransition` remains only for legacy API compatibility and is not the new route representation. `TownService`/`InventoryService` additionally reject any `travelIntent`, so passing through a Town does not unlock NPC or Warehouse operations.

Encounter timing uses a seed based on Character/map/cycle identity plus DB-backed `countActiveGrinders`; it counts persisted residents rather than socket connectivity. Species world aggression/move speed are canonical catalogue data. Hunting queues normal fights, whereas Gathering/Traveling perform aggression filtering and seeded pre-combat avoidance before starting an encounter. The Grind panel shows text-only `Searching for Monsters...` while the next queued entry is still in its future search interval, without displaying that future monster as a live fight or animating a search bar. Gathering gauge projection excludes known queued and recently resolved fight intervals. Pre-combat checks keep a separate persisted batch-cycle index; if a bounded all-skip batch leaves no queue entry, `BattleService` schedules a delayed continuation at the next search boundary using a different deterministic roster/FLEE stream. Material awards select from a map's weight-validated pool and call `InventoryService` in the same authoritative activity transaction; no capacity failure may spill into Warehouse. Materials remain data-only, not a crafting subsystem.

FLEE is a parallel worker action. It uses a separate Mulberry32 seed derived from battle ID and attempt index so failed rolls do not perturb the immutable combat PRNG. Every new battle stores its original combatant snapshot, initial Inventory, Gambit page, seed and world Move Speed to permit deterministic replay through a complete tick. On success, the replay checkpoint is committed under Character→BattleQueueEntry lock order, the queue entry receives cancellation metadata and `resolved=true`, Inventory differences are applied, and obsolete future rows/jobs are removed. Normal battle resolution checks that marker under the same lock; it cannot later pay the cancelled battle. Cancellation retains the original log/snapshot/outcome for audit but hides the entry from the regular queue/history/reward projection. Older active entries without a replayable starting Inventory fail closed and follow ordinary resolution instead of attempting an approximate escape.

Migration `1799600000000-WorldTravelGatheringFlee` is forward-only. It persists activity fields, marks not-yet-started stale queue projections associated with legacy deferred transitions as auditable cancellations, migrates those legacy requests to a versioned travel intent and clears `pendingMapTransition`. It has not been executed. Do not deploy this code or run the migration until the repository's normal stopped-consumer/read-only migration-history audit and queue/presence reconciliation have been completed. The current workstation checks cover catalogue contracts, deterministic formula/BFS/checkpoint unit tests and shared/API/frontend production builds; migration integration, browser review, concurrent live PostgreSQL/Redis/Bull verification, and exhaustive chronological offline catch-up remain unverified. In particular, the scheduled service accrues time across persisted battle intervals, but long offline routes do not yet have a full end-to-end chronological replay proving every segment, encounter and Gathering boundary in one catch-up pass.


## World travel, Gathering and FLEE ownership — 2026-10-20

PostgreSQL Character state is the authority for `lastGrindStance`, `travelIntent`, Gathering progress/cycle, encounter-cycle identity and FLEE retry deadlines. `travelIntent.generation` rejects stale actions; `scheduleVersion` and the persisted job ID make Bull activity jobs idempotent hints rather than authorities. World BFS and Move Speed/duration calculations live in `@nanommo/shared/world-activity.ts`; this speed is separate from the combat simulator's lane movement. Only a route-segment commit writes `currentMapId`/discovery and synchronizes map presence. Town→adjacent-grind edges are instant; Grind→Town edges are timed using the source Grind map’s `mapLength`, while saved-Town teleport is an explicit separate intent. If the deterministic BFS to a different destination contains the valid saved Town as an intermediate node, `MapService.enterMap()` stores a one-time `saved-town-route-teleport` intent and preserves the original destination; `advanceTravel()` waits for any started battle, atomically commits the waypoint, and replaces the special intent with a fresh BFS route. For this route only, death respawn at the saved Town preserves the route intent and resumes travel toward the original destination; other death/food-exhaustion paths keep their existing activity-clearing behavior. A historical segment-completion timestamp is carried into the next leg so overdue route jobs do not discard accrued time at every map edge. `BattleService.runFutureCombatMutation()` also rebases any current route under its stored old duration, sets a short-lived `speedMutationPending` guard, and recalculates the future fill rate after the authoritative equipment/stat mutation returns. The activity scheduler does not accrue while that guard is set.

The map location pin is frontend-only and projects the same `MapBoard.activityProgress()` value used by the Traveling gauge. During a valid cardinal route leg, `locationPinRenderY()` compensates the visual marker by 7 CSS pixels upward (its 88px SVG artwork is not visually centered on its viewBox anchor); the settled pin is not offset, so the stationary center remains unchanged. For each authoritative `routeMapIds/segmentIndex` it interpolates entry edge → tile center → exit edge in cardinal sections; an incoming-edge record preserves the settled pin position after the final segment and across refreshes. Since the progress comes from the gauge calculation, battle, `waitingForBattle` and zero-speed pauses freeze both indicators together. The pin does not determine, persist, or request gameplay movement.

`WorldActivityProcessor` owns delayed `advance-travel`, `advance-stationary-activity` and `attempt-flee` jobs. Startup recovery only arms these activities after `BattleRecoveryService` opens the fail-closed battle queue gate; a periodic reconciler repairs missing jobs from the saved Character intent. Both travel/stance mutation and FLEE use the per-character Redis queue lock and Character-first database row lock order. Town NPC and Warehouse guards reject any Character with an active `travelIntent`, including Town nodes passed through mid-route. It also reconciles overdue Cooking sessions and handles `complete-cooking` jobs through `TownService`; consequently, `MapModule` must import `TownModule`, and `TownModule` must export `TownService`, for Nest dependency injection to resolve in the processor context.

FLEE is a parallel seeded roll, not a normal combat event or RNG consumer. New battle entries retain their immutable starting combatant, inventory, Gambit and regeneration offset. A FLEE attempt re-simulates that seed through the selected tick to reconstruct HP/SP, inventory changes (including Pickpocket), food buff/digestion and timed status state. The cancellation transaction commits checkpoint state, pending equipment changes and an audit reason/time, then marks the queue row terminal without rewriting its original log/outcome/rewards. The normal resolver and history projections exclude a cancelled row, preventing a later queued win/loss payout from racing a successful escape.

Gathering time is persisted as normalized progress plus a single deterministic variance per cycle. Catch-up calculates non-battle intervals against the ordered battle intervals, samples map-owned weighted material pools using a deterministic cycle key and grants through InventoryService inside the same transaction; failure to fit inventory is a skipped drop, never a Warehouse overflow. Canonical `maps.json`, `monsters.json`, `items.json` plus frontend mirrors are validated for map lengths/reachability, speed/aggression, material icon completeness, explicit regional Gathering allow-lists, valid 100%-weighted pools only on assigned Grind maps, absent pools on unassigned maps, Town pool absence and Meat ownership.

The new forward-only migration is `1799600000000-WorldTravelGatheringFlee`. Do not run it in this coding session. Before rollout, stop all API/Bull consumers, complete the read-only migration-history and live-schema audit, establish only a proven legacy baseline, apply guarded migrations, reconcile Character/MapPresence/queue/activity jobs in maintenance mode, and then start normal workers. The current local validation is offline only; it is not evidence of PostgreSQL/Redis/Bull integration or production deployment.

### Gathering pre-combat FLEE observability — 2026-10-20

`BattleService.queueBattles()` owns the seeded Gathering pre-combat FLEE roll; `MapService.advanceTravel()` owns Traveling's encounter selection and roll. Both paths schedule pass-by/dodge System rows as `idle-journal-precombat` delayed Bull jobs at each projected encounter boundary. Traveling schedules the row for both skipped non-aggressive monsters and successful aggressive dodges; the worker suppresses stale events if the Character changed map or activity before the deadline. Gathering logs each aggressive candidate's map/monster, chance, roll and result, and persists the latest successful dodge's projected encounter timestamp in `Character.encounterCycle.lastFleeSuccessAt` for UI feedback. When `MapService.advanceStationaryActivity()` grants material, publish a queue event with an authoritative Character/inventory snapshot so the client immediately reflects the award and completed cycle. This timestamp is presentation metadata; the persisted encounter-cycle/job state remains authoritative for scheduling. Do not change the 99% FLEE cap without an explicit balance decision. Successful in-battle FLEE attempts likewise log attempt/result while retaining the original battle snapshot/log/outcome as audit history. Sacred Forest Guardian is aggressive; only Slime, Thornsprout, Saltfang Crab and Moonleaf Arcanist are non-aggressive.


## Grind monster expansion, regional Gathering and chat — 2026-10-21

`monsters.json` owns species stats, aggression, move-speed values, Gambits, and drop references; `maps.json` owns encounter rosters and optional weighted `gatheringPool` values. The root JSON catalogues and `apps/frontend/public/data` copies must stay in parity. The newly added Giant Mantis is explicitly non-aggressive and joins the canonical passive set. Mutant Bee's Sting uses the shared monster Cast path and a data-defined `tip_of_pain` status; the simulator applies its ×2 multiplier only to the next physical basic attack before normal hit/mitigation, consumes the status even on miss, and applies Disarm only for a landed attempt.

The 2D monster sprites were removed on 2026-12-11: monsters are 3D only (`apps/frontend/public/assets/monsters`).

`MapService.advanceStationaryActivity()` is the authoritative gathering-cycle owner. `Character.gatheringXp` is cumulative and persisted; each resource actually inserted into Inventory awards +30 XP in the same transaction, and `gatheringLevel = floor(gatheringXp / 100) + 1` (Level 2 at 100 XP). A missing map pool or failed inventory-capacity check does not grant XP. The existing shared gathering-duration formula consumes that derived `gatheringLevel`, reducing base duration by one second per level above 1; the next catch-up cycle uses the new level after a grant. It advances and resets elapsed cycles even when `gatheringPool` is absent, but only an actual capacity-approved inventory insert collected in the same transaction is returned as a `grantedJournalRows` item. Journal publication happens after the Character/inventory/cycle transaction commits. Map validators and `DataService` use per-map allow-lists and reject any pool entry outside its regional assignment; a map with no allowed material must omit the pool. Honeycomb is restricted to Green Grounds 1 and 4 and Meat is drop-only.

Chat has split persistence boundaries:

- `ChatService` validates Global-only player send requests, normalizes and length-checks text, uses a Redis atomic one-per-account-per-five-seconds key, commits history, then publishes the accepted Global DTO. `NanommoGateway` returns that persisted DTO as the `chat:send` Socket.IO acknowledgment; the frontend must not optimistically add an unacknowledged draft.
- `GlobalChatHistoryService` writes `global_chat_messages` and trims history inside a transaction guarded by a PostgreSQL advisory lock. The migration is `1799700000000-GlobalChatIdleJournal`; the sender Character FK is nullable and preserves the sender-name snapshot after deletion.
- `TransientChatHistoryService` stores bounded System/Journal rows in `chat:journal:<characterId>` Redis lists and publishes on `gateway:chat:journal:<characterId>`. `IdleJournalService` centralizes formatted gameplay messages, error severity and dedupe. Gateway subscribers forward the owner's System feed only to that authenticated socket; Global is broadcast to the `chat:global` room. REST chat history resolves the JWT's account `userId` to its Character before reading private Journal history.
- Battle food/theft/FLEE triggers and map collection emit Journal rows after the corresponding authoritative commit. Pre-combat pass-by/dodge rows use delayed `idle-journal-precombat` jobs at the projected encounter timestamp and are discarded if the player changes map/activity before they fire. A hunger-rejected Town exit adds a red error-severity System row and the UI suppresses the duplicate generic map-error text. The frontend merges Global/System by server timestamp, keeps up to 40 Global and 40 System rows independently; when System is enabled, the visible timeline shows the latest 40 combined rows, and when disabled it shows the latest 40 Global rows, displays no sender label for System rows, and stores only the System toggle preference locally. Incoming System rows with `severity = error` automatically enable System and scroll to the newest message even if the channel was hidden or the user scrolled up. Activating a channel and changing chat text size with plus/minus also scrolls to the bottom. Each REST history request is isolated so one channel can still load when the other fails.

Green Grounds identifiers were shifted to the current naming: current 2 is the former 3, current 3 the former 4, current 4 the former 5, and current 5 the former 6. Regional pools follow the renamed nodes without changing topology.

Offline checks in this apply include shared/API TypeScript builds, production Angular build, deterministic simulator/catalogue/chat-service contract tests and static validators. No database migration was executed; PostgreSQL/Redis/Bull concurrency and retained-history integration still require a disposable test database/runtime. No deployment was performed.

## Cooking session ownership and reservations — 2026-10-22

`DataService` loads and validates the canonical `cooking_recipes.json`; `apps/frontend/public/data/cooking_recipes.json` is its public mirror. TownService owns recipe eligibility, cumulative Cooking XP/level, inventory reservation snapshots, and the transaction that completes or cancels a session. Character persists `cookingLevel`, cumulative `cookingXp`, and nullable `cookingSession` JSONB. Session timestamps/generation, batch quantity/completed count and remaining ingredient/output reservation data are server-owned. The API computes `maxCookQuantity` from unreserved ingredient totals and output stack/free-slot capacity, capped at 99; start revalidates it under the Character lock. A batch retains one session ID but schedules one 10-second unit at a time, with a Bull job ID containing the completed-unit count so each step can be recovered independently. Each unit consumes one recipe's ingredients, grants one output and XP, updates progression and schedules the next unit in the same completion flow. The delayed `complete-cooking` jobs share the existing `battle-queue`; the world activity processor reconciles missing/overdue steps after the shared battle queue gate opens. Completion/Cancel serialize through `BattleService.withCharacterQueueLock()` followed by a pessimistic Character row lock. The frontend routes both the explicit Cancel button and modal close (close button/backdrop) through the same cancel endpoint; a close is only finalized once the server confirms the session is gone. Page reload is not cancellation, and the persisted server session is recovered on reopen. Completion commits inventory and progression atomically, then invokes `runFutureCombatMutation()` so an already-started battle remains immutable and future simulations use the new food. The forward-only migration is `1799800000000-CookingProgression`; it has not been executed.

The generic Town NPC renderer handles the `cooking` capability and reuses `npcPortrait(id)`. In the Cooking modal, hovering a recipe output icon or ingredient name uses the shared floating item tooltip with catalogue descriptions, effects and equipment properties. Uncle Phillip is declared only by Sierra Village's map `npcIds`. The Character Professions tab is a query-parameter tab; it reads server-owned Gathering, Cooking, Blacksmith and Alchemy progress. Alchemy recipes are presented in Potions/Tonics categories while unlocks, ingredients and completion remain server-authoritative. Cooking XP thresholds are owned by `TownService.cookingThresholds()` in `apps/api/src/modules/town/town.service.ts`: `[0, 20, 44, 78, 128, 328, 828, 1578]` for Levels 1–8, with later increments growing by `floor(previousIncrement × 1.5)`. This curve is 20% of the previous thresholds, so Level 2 requires 20 XP.



### Inventory stack merge and source-specific vendor sales — 2026-10-23

Vendor SELL carries the selected `InventoryItem.id` through the modal and request. Inside the same Character-locked transaction that credits gold, the backend locks the Character's matching Inventory rows, checks total ownership and Cooking reservations, verifies the source row is still present for the same Character/item/location and that the requested quantity fits that row, then removes only from that row. A missing/stale source rejects the transaction before gold is changed. Requests without a source row ID retain aggregate removal for non-row-specific legacy callers; future item action menus can supply the same row ID without depending on drag-and-drop.

Inventory-to-Inventory drop merges only matching stackable item IDs with compatible `instanceData`, up to catalogue `maxStack`. The target stays in its target slot; full source consumption deletes the source row, while overflow stays in the source row's original slot. A matching stack already at its cap is left in place rather than swapped. Nonmatching/incompatible rows retain the existing slot swap/move behavior. All quantities and slot changes are computed and persisted by the API transaction; no schema change is needed.

## Persistent quest ownership — 2026-10-24

`DataService` loads/validates canonical `quests.json`, mirrored by `scripts/sync-frontend-data.js`. NPCs retain only service/capability metadata; Father Marcelus is `dialogue`-only and Cecilia's former inline exchange graph has been replaced by the data-defined `cecilia_lucky_ring` quest. `QuestModule` exports `QuestService` to Town, Battle, and Map modules. `QuestInstance` stores one character's status, objective progress, acceptance, optional expiry, and completion time; Character's `questOfferProgress` records the server-side current offer step. The active-quest limit is read from `ConfigService` after `.env` loading and rejects invalid positive-integer configuration.

`BattleService` calls `QuestService.recordBattleVictory()` inside its existing successful-resolution transaction. `MapService.advanceStationaryActivity()` invokes `applyGatheringBonuses()` for the completed persisted cycle in the same transaction as the ordinary activity update; the chance roll and grant are independent of the normal Gathering pool. Both grants use a source-specific deterministic key and the enclosing battle/cycle transaction remains the idempotency boundary. `turnIn()` uses the TypeORM transaction manager to lock the Character/quest instance, validate the specific Town NPC, deadline, all objectives and delivery quantities, and simulate the resulting Inventory before removing requirements or granting any rewards. Item reward metadata is persisted to the same InventoryItem instance. Expiry and abandonment delete only quest-only stacks whose `instanceData.questInstanceId` matches the expiring/abandoned instance.

Quest-only item definitions are stackable Inventory items with `questOnly: true` and the dedicated lifecycle described above. Quest-granted equipment is marked with `instanceData.questReward = { questId, marketTradable: false }`; this per-instance provenance is likewise allowed for NPC vendor sale and personal Warehouse storage, but rejected by Market and Mail. The Market checks provenance both when listing and buying; it deliberately does not block `equip_accessory_sor_t1` by ID, preserving old copies without provenance. That ring is removed from the normal `dropPool`. The forward-only migration is `1799930000000-QuestStandardization`; it adds `questOfferProgress` and `quest_instances`, and has **not been run**. No deployment or live database mutation was performed.

The current catalogue enables Cecilia's item-delivery quest only. Kill objectives, quest-specific deterministic monster-drop objectives, Gathering bonus objectives and supported gold/Character XP/item/profession XP rewards are implemented as data-driven extension points, but no actual Gathering or monster-drop quest is enabled until its content values are explicitly approved.

### Quest dialogue readability and NPC action flow — 2026-10-24

The Town NPC panel uses one compact dialogue/action surface for quests instead of showing quest title, description, level and objective cards. Cecilia's quest action is labeled `What can you do?`, never with the quest title; selecting it immediately presents the requirements dialogue with `I’ll take the job.`, which accepts the quest. The redundant opening offer step is omitted. When data-authored dialogue steps change between releases, `getOffer()` clamps and persists the saved step index so an in-progress conversation cannot point at a removed step. Acceptance displays the active-quest dialogue and its authored return action; the action changes to `[Handle items]` when the server confirms every delivery requirement is present. The quest title and its progress/rewards appear only on the Character → Quests tab, not in NPC dialogue or action buttons. Successful turn-in displays a brief completion line and acknowledgement action.

NPC and quest text uses normal 14px Georgia body copy, 10px dialogue labels, and 12px Arial action buttons with separate styling. The text reveals one character every 24ms; clicking while it is being revealed shows the full line immediately. All action buttons remain disabled until the line finishes, and the text cursor returns to `default` afterward. For NPCs with multiple available quest actions—or both a persistent quest action and a legacy dialogue graph—the UI provides a compact action-choice screen instead of mixing all the text together. While `GET /quests/npc/:npcId/interaction` is unresolved, the ordinary `DIALOGUE` and idle greeting surfaces remain hidden; they render only after a successful response confirms there is no quest interaction. Quest titles are never injected into the NPC speech area or action-button labels; only authored dialogue/action text is shown, while quest names and progress remain in Character → Quests. If interaction loading fails, the default line stays hidden rather than flashing an unrelated greeting. No database, migration, or deployment change was performed.


## Multi-profession crafting, item-instance rolls and refinement — 2026-10-25

TownService owns Alchemy and Blacksmith recipes and exposes a single persisted craftingSession for these professions. It reserves ingredient quantities and output capacity, schedules delayed completion through WorldActivityProcessor, reconstructs missing jobs during reconciliation, and commits ingredient consumption/output creation/profession XP inside a Character transaction protected by the character-queue lock. Cooking checks the same session slot and includes these reservations so a character cannot start overlapping professions. The forward-only migration adds the two profession level/XP pairs and crafting_session; it remains intentionally unapplied.

DataService loads and validates the Alchemy, Blacksmith and independent global-drop catalogs. Battle rewards add global materials using per-item deterministic RNG derived from monster, kill index and item ID; normal monster-drop RNG is unchanged. The canonical reward resolver understands both legacy attributesPool rolls and statsPool / per-stat rolls. Equipment/Character stat projections interpret persisted rolled-stat fields and refinementLevel through shared item-instance helpers, avoiding stored definition mutation or double application.

EquipmentService is the authority for refinement. It verifies that the character is settled in Caelum with Whitesmith Spitz present, locks the Character/item/material rows, consumes materials, computes a deterministic attempt result and persists success/failure metadata atomically. A protected attempt never destroys the item; unprotected failure follows the level-band rules. Refinement data is stored in InventoryItem.instanceData, independent of item definition IDs, so a prior quest-reward provenance marker and an existing roll survive refinement. Quest reward provenance is also enforced by Market, Town vendor, Mail and Storage transaction boundaries.

LocaleService provides a runtime pt-BR/en-US signal and persistent browser preference. Canonical JSON remains locale-neutral English with field-level locale variants; frontend catalogue and server NPC/quest interaction responses carry the metadata, while the UI resolves translations at render time. The refinement UI calls server preview/attempt endpoints, and generic profession dialogs use the server-reported session/deadline rather than owning gameplay timing. Migration execution and deployment are deliberately excluded from this change.

## Specialist NPCs, professions, refinement and runtime localization — 2026-10-25

- `npc_catalog.json` and map `npcIds` remain the service-composition authority for Pajé Piatã (Kwaiouá-Taba) and Whitesmith Spitz (Caelum). Vendor inventories remain per-NPC data; William and Loren are not replaced.
- `DataService` loads and validates `alchemy_recipes.json`, `blacksmith_recipes.json`, and `global_item_drops.json`. `scripts/sync-frontend-data.js` mirrors those catalogues and the updated item/map/monster/NPC/quest sources into `apps/frontend/public/data`.
- Alchemy/Blacksmith progress and `crafting_session` are Character-owned state. `TownService` locks the Character and inventory in a transaction, reserves ingredients and output capacity, schedules a Bull job, and reconciles expired/missing jobs. `WorldActivityProcessor` owns `complete-crafting` delivery; closing a profession window calls the server cancel endpoint. Cooking and the new professions share the one-session reservation boundary.
- `QuestService.recordBattleVictory` owns quest-scoped monster-drop rolls inside the battle resolution transaction. Tear instances are stamped with `questInstanceId`; turn-in locks the active quest instance and Character, consumes exactly the required instance-owned items, calculates inventory capacity, and grants fixed XP/item rewards atomically. `questReward.marketTradable=false` is checked by Market, Vendor, Mail and Storage paths.
- The ordinary monster-drop resolver handles both legacy `randomRollOnDrop.attributesPool` and `statsPool/rolls`; craft completion reads only `randomRollOnCraft`. The global-drop resolver has its own deterministic stream per monster/kill/item so adding a global rule does not alter normal drop streams.
- Refinement is owned by `EquipmentService` and its controller endpoints. The service revalidates Town/SPitz location, equipment ownership/quantity and materials under serialized mutation plus a database transaction. `instanceData.refinementLevel`, attempts, pre-existing rolls and provenance are preserved together. `packages/shared/src/item-instance.ts` centralizes effective refined definitions, rolled-stat access and failure-state transitions, while Character/equipment stat projection applies the state once.
- World travel reads the shared `calculateWorldMoveSpeed` formula and item `fixedStats.moveSpeed`; the boot tier changes now contribute the configured flat +10/+15/+30/+45. Character projection returns the derived world speed.
- `LocaleService` stores the runtime `pt-BR`/`en-US` choice in local storage and exposes signal-based text/catalogue lookup. NPC public data, dialogue choices and quest interactions/logs carry localized fields; the typewriter renders the selected locale and responds to changes without a reload.
- The forward-only migration `1800000000000-ProfessionCraftingRefinement` adds Alchemy/Blacksmith progress and the shared crafting session. It is intentionally not run as part of coding; deployment remains a separate authorized activity.


## Session loot and crafting/refinement presentation update — 2026-10-28

The frontend BattleStore's session loot aggregation is client-local and reset by the map board only when physical map arrival is confirmed. Both immediate accepted transitions and the deferred-transition polling reconciliation apply the same per-visit rule across map types. Alchemy/Blacksmith batch size is sent by the frontend but validated in TownService against the profession-state calculation (maxCraftQuantity), which accounts for unreserved ingredient totals and output capacity. A single persisted crafting session reserves multiplied ingredient quantities and carries the batch output/XP values to the existing atomic completion path. Refinement selection remains server-preview/attempt driven; the modal's inventory workbench uses Angular CDK drag/drop while selection by click remains available as an accessible alternative.


## Item SVG art update — 2026-10-28

Item art is served from `apps/frontend/assets/ui/items/svg/` (framed) and `apps/frontend/assets/ui/items/svg-noframe/` (normal inventory icon). Keep both variants in sync for any item whose art is changed; `CatalogService.itemIcon(id, framed)` selects the directory and derives the asset filename/extension from the item ID and variant. Bliss Stone and Divine Shard now use the supplied animated RGBA APNGs (`mat_bliss_stone_alpha.png` and `mat_divine_shard_alpha.png`) for normal inventory icons; their framed variants remain SVG. The supplied GIFs are retained as source alternatives but are not used by the UI. Other current art includes boots, bronze ore/ingot, meat, Flaming Treant Bark, Rootbound Brute common/rare, Giant Mosquito common/rare wings, and Giant Mantis common purple ink.

## Item catalogue data and display — 2026-10-28

The canonical item catalogue is root items.json and the frontend loads its synchronized mirror from apps/frontend/public/data/items.json. Both files must remain synchronized. The full name/ID/description reference is docs/item-catalog.md. CatalogService.itemTypeLabel resolves an item's human-readable category from the catalogue; item tooltips show that category and description explicitly, and market listing type labels use the catalogue rather than relying on optional API row metadata.

### Frontend gameplay audio — 2026-10-29

Audio is presentation-only and does not change server authority. `GameAudioService` plays regional playlists from the authoritative current map ID and reads immutable battle queue logs by event tick so each event effect is played at most once per queue entry. Quest and refinement sounds are invoked only after successful API responses; monster incoming-damage effects are specifically keyed to monster actor/character target, leaving future PvP sound policy independent. Sound files are served from `apps/frontend/public/assets/sounds/`.

### Audio transition recovery and additional effects — 2026-10-29

GameAudioService explicitly resolves a cancelled animation-frame fade when a newer map-region transition supersedes it. This avoids stale fade promises blocking the latest region's music start. Potion/elixir consumption uses the successful /inventory/use response, while flee audio is driven by the authoritative battle:resolved event with cancellationReason === 'flee'.


## Live battle damage feedback — 2026-10-29

`apps/frontend/src/app/shared/battle-hit-feedback.ts` provides the shared event classifier and standalone `BattleHitFeedbackDirective`. The directive advances an event-index cursor against `BattleQueueEntry.log.events` and `startAt`, initializes past events as consumed when mounted mid-battle, and only renders positive damage for its exact `target`. It creates a separate transient DOM number per event with deterministic overlap offsets and removes it after animation. Styling is in global frontend styles so Character Summary and Grind Info share the presentation. The monster flash applies a brightness/invert filter to the actual `.foe-sprite` image rather than overlaying the sprite's rectangular wrapper, preserving transparent regions. No backend or battle engine behavior is involved.


## Soul Token wallet and Oracle respec — 2026-10-29

At the time of this entry, Soul Tokens were Character-owned; the account-owned wallet above supersedes that storage decision. They were excluded from earning/trading systems in the first release. A forward-only migration seeds legacy Characters with 1,000 and the Character creation path assigns the same starting balance. The Oracle is map-catalogue controlled and available on all Town maps except Outpost. Its respec is serialized through the existing future-combat mutation boundary, then performed in a row-locked database transaction so the 600-token charge, six-stat reset, and attribute-point refund are atomic.


## Gambit editor save-state feedback — 2026-10-30

The frontend Gambit editor keeps a last-successfully-saved title/lines snapshot per page. Any effective change to a page (title, line add/remove/reorder, condition/action/parameter, or enabled toggle) makes that page dirty. The Save Page button is disabled when the current page is unchanged and becomes a high-contrast yellow CTA with a strong glow while changes are pending; it returns to disabled only after the corresponding save request succeeds. Failed saves preserve local edits and validation feedback. Switching between page tabs does not discard edits; dirty tabs retain a small indicator. Save completion records the exact submitted snapshot so edits made while a request is in flight remain dirty rather than being incorrectly treated as saved.


## Shared Market-inspired visual palette — 2026-10-30

The frontend's shared base palette follows the Market page's warm near-black gradient: `#17130f` over `#0d0c0b`, with muted brown borders and preserved bronze/gold accents. The gameplay shell and navigation use the same palette family. Character Summary keeps a slightly warmer/lighter panel gradient, while Grind Info keeps a subtly distinct solid surface; these variations are intentional. Semantic colors for HP, SP, statuses, warnings and action states remain independent. This is a presentation-only change.


## Game notifications — 2026-10-30

The notification subsystem is character-scoped. `characters.notification_state` stores acknowledged discovery keys and one latest pending browser push; `push_subscriptions` stores browser endpoint/key material and locale. `/notifications` bootstraps acknowledgement state independently of Web Push permission, and `/notifications/acknowledge` persists stable discovery keys. VAPID secrets remain API-only. The Service Worker at `/sw.js` displays push payloads, confirms only after `showNotification()` resolves, and focuses/navigates an existing client or opens the game on click. A receipt is ignored unless its ID/token still matches the single pending slot.

Each new event replaces the latest-only pending slot; there is no historical backlog or expiry. Re-entering the game refreshes an existing subscription and delivers the newest pending event after downtime. Push producers cover inventory becoming 50 occupied slots, each discarded Bliss Stone/Divine Shard, one event per level-up event, and each Market item sale. Browser permission is requested only from the explicit Settings action. The user has applied migration `1800200000000-GameNotifications` and configured server VAPID variables; real-browser delivery remains a manual verification.

Attribute and mastery dots derive from authoritative Character/proficiency state. Gambit Action parameter options use `gambit:item:<itemId>` and `gambit:skill:<skillId>` for known consumables excluding food and learned active skills; selecting an option acknowledges it. NPC discovery uses `npc:<npcId>` and clears on NPC selection. Revealed Town markers use each map's `npcIds`, exclude fog-covered maps and generic Storage/Mailbox service entries. Quest candidates are fetched through `/quests/available`, so server level/prerequisite rules drive discovery; a newly eligible quest can mark an already-known giver NPC and its revealed city. `quest:<questId>` clears on the first quest-specific dialogue/action click, not acceptance. Mail indicators are per-message and derive from authoritative `isRead` and attachment-collection state; sent copies do not show unread dots.

The map catalogue models NPC presence through Town `npcIds` and has no separate per-NPC unlock-level field. Quest eligibility is independently gated by QuestService.


### Notification discovery state and frontend indicators

`BrowserNotificationsService` bootstraps the character acknowledgement set even when Web Push is unsupported, denied or not enabled. NPC/city dots use the authoritative per-character acknowledgement set plus the current map's NPC composition; quest discovery is refreshed from `/quests/available` at character load/level changes and after quest interactions. Map markers are limited to revealed Town coordinates. The map catalogue has no independent NPC unlock-level field, so its `npcIds` are the NPC-presence authority; QuestService applies level/prerequisite gates to quest availability. Mail dots are computed from per-message read and attachment collection state, with no duplicate client acknowledgement store.

## Battle log — Violent Shot push presentation

The shared battle engine records Violent Shot's physical push as a movement event with reason: violent_shot_push and the Character as the event actor (the skill initiator). The frontend Battle Log treats this reason as monster displacement and renders “<Monster> was pushed back ( N ) <direction arrow>”, using the recorded position delta/direction. This is presentation-only; the authoritative movement simulation and event payload remain unchanged.

## Redis connection configuration

`apps/api/src/config/redis.config.ts` is the single source of Redis connection options for the shared ioredis provider and Bull. `REDIS_URL` supports `redis://` and `rediss://` (ACL username/password and optional database path); otherwise host/port and optional username/password/TLS environment variables are used. `REDIS_CLIENT.duplicate()` inherits the authenticated connection settings for Socket.IO pub/sub subscribers. The Docker Compose Redis service requires `REDIS_PASSWORD`, starts Redis with `requirepass`, and authenticates its healthcheck with `REDISCLI_AUTH`; the Redis port is not published on the host, so application containers reach it only over the shared Docker network. The same `REDIS_PASSWORD` must be present in the backend deployment `.env`. Production environment credentials must match the Redis endpoint; no credentials are stored in source control or emitted in application logs.


### Redis protocol compatibility — 2026-11-02 follow-up

The production failure was traced to the ioredis 6 RESP3 handshake: v6 sends HELLO 3 by default, while the existing Redis endpoint previously worked with the RESP2 wire protocol. The shared Redis options explicitly set protocol: 2, restoring the pre-v6 handshake for the shared client, duplicated Socket.IO clients and Bull. That protocol compatibility fix itself does not require extra environment variables; the later Docker Compose hardening separately requires `REDIS_PASSWORD` for the self-managed Redis service.


## Regional music and interaction SFX — 2026-11-04

Regional music routing lives in frontend GameAudioService.regionFor(mapId). The region key remains stable while moving between numbered maps in one region, so the existing playlist index, fade cancellation and single-instance audio ownership continue across those transitions. New runtime assets are copied into apps/frontend/public/assets/sounds/; the nested new_packs/2 path is preserved by fileName().

Interaction sounds are triggered at successful frontend operation boundaries. Gathering is the exception that needs a server-originated cue: after MapService.advanceStationaryActivity commits at least one material award, it publishes battle:queueUpdated with audioCue: 'gather' and the authoritative character/inventory snapshot. The client plays one cue for that award update, never by guessing from inventory deltas. Cooking compares the previous and newly fetched persisted completedQuantity/deadline so each confirmed unit plays once; other trade/storage effects follow successful API responses only. No gameplay authority depends on audio.


### Responsive world-map viewport and camera bounds — 2026-11-06

`MapBoard` owns camera coordinates in native world pixels, but viewport dimensions come from the rendered `.viewport` element (`clientWidth`/`clientHeight`), not constants. A `ResizeObserver` tracks both dimensions because the available map area is determined by the gameplay grid/flex layout and its sibling chat panel; a window resize alone is insufficient. On a size change, retain the previous world-space viewport center and clamp it to the new visible bounds. At zoom `z`, visible world dimensions are `viewportWidth/z` and `viewportHeight/z`; camera limits are `[min(0, worldSize-visibleSize), max(0, worldSize-visibleSize)]` per axis, which both prevents unreachable world edges and centers the world when the viewport exceeds it. Desktop CSS gives the map the remaining column height after chat; mobile CSS uses a viewport-relative map height. Do not change the 2295×1989 world asset, 153px grid, map coordinates, tile/fog placement, or gameplay map data to solve viewport sizing.

### Stable consumable IDs and display names

Consumable IDs are persisted in inventory and referenced by vendor/crafting catalogues and item assets. Renaming a consumable is a display-name change, not an ID change. The Elixir's stable ID is `elixir_greater`, while its localized display name is `Elixir`; its catalogue, recipe/vendor references and SVG/sprite asset keys must remain aligned. Any future ID change requires an explicit compatibility/migration plan for persisted rows and other references.


### Alchemy status effects and battle queue continuity — 2026-11-06

`items.json` owns Elixir/potion/tonic effects and stable item IDs; `alchemy_recipes.json` owns their level-gated ingredients, outputs and Potions/Tonics presentation category. The frontend catalog is a mirror, and item image paths are registered in the framed/no-frame SVG manifest. The stable existing Elixir ID remains `elixir_greater` for saved inventory rows; `elixir` remains a compatibility alias. New Greater and Mega Elixirs use distinct IDs.

Manual tonic use persists a status instance with an absolute expiry in `Character.statusEffects`. During battle, the shared simulator applies the same status with tick expiry and resolves DEF, MDEF, Attack Speed and CTR modifiers from active status instances. `BattleQueueEntry.log` carries the final Character status projection and absolute cooldown expiries, allowing subsequent precomputed battles to start from the previous battle's remaining buff/cooldown state. On resolution, the committed Character receives that projection; no separate database migration is needed because both fields are existing JSON state.

Potions share `item:potion` for 10 seconds; Tonics share `item:tonic` for 30 seconds. The battle engine returns cooldown state with each simulation and the queue builder converts remaining ticks to absolute expiries between battles. Off-battle consumable use persists the same cooldown categories on Character.

Fairy in a Bottle is a special Alchemy output surfaced under Tonics. The Gambit catalog's `upon_death` condition is evaluated immediately after lethal character damage. If its line selects Fairy in a Bottle, the deterministic simulator consumes one item, restores full HP/SP, clears all status effects, logs the revival/cleanses, and continues the same battle. It cannot be manually used outside combat.

Regional gathering assignments are canonical in `maps.json`; the DataService allow-list explicitly validates each new material/map pairing and each map pool must total 100. Existing map coordinates, monster rosters and map lengths are unchanged.


## Native character level gains — 2026-11-09

BattleEngine.calculateDerivedStats() derives maximum resources from the Character's current level as well as attributes and equipment: every level above 1 contributes +5 Max HP and +2 Max SP. BattleService.resolveBattle() applies the same flat +5 current HP / +2 current SP per level gained after the resolved battle resources are committed, clamped to the final maxima; it does not percentage-scale the current pools. World and combat base Move Speed already use 50 + level, so the existing formula contributes +1 Move Speed at every level without another additive modifier.

## Mail arrival feedback and preloaded Mailbox indicators — 2026-11-09

The Mailbox NPC is already included in every Town map's npcIds. VendorStore.load() preloads the authenticated Character's Inbox as soon as the Town NPC catalogue is ready, so the Mailbox NPC indicator is correct before selection. Successful player-to-player mail sends and all Market-generated deliveries/returns (purchase, cancellation and expiry) publish the existing per-character mail:newItem Redis/socket event only after the mail transaction commits. The Play shell plays new_packs/4/mailInbox.mp3 for each unique arrival and shows a localized modal unless the user opts out in browser local storage. The event is presentation-only; mail contents and collection remain server-authoritative.

## Same-catalogue-ID equipment instance swaps — 2026-11-09

Equipment identity is the Inventory row plus instanceData, not only itemId. Equip requests may include inventoryItemId to select an exact instance. A same-ID replacement is a no-op only when the selected and equipped instance data are equal. Immediate swaps reuse the selected Inventory slot to store the outgoing instance, so a full Inventory does not block a same-ID refinement swap; swaps staged during a live battle compare both item ID and instance data when the pending loadout is committed.

## Weapon base attack and refinement scaling — 2026-11-09

Canonical and frontend item catalogues increase each main-hand tier-1 weapon's base ATK/MATK by +3, tier 2 by +10, and tier 3 by +20. effectiveItemDefinition() applies +5 per refinement level to main-hand weapon ATK/MATK; other direct refinable equipment stats retain +3 per refinement level. The refinement preview uses the same shared gain function as the effective stat projection.


## Character Move Speed and regional music recovery — 2026-11-09

The Character DTO's moveSpeed is the authoritative world Move Speed, calculated by calculateWorldMoveSpeed(character, equippedEffectiveDefinitions, character.activeTempBuffs, character.statusEffects). It includes level base (50 + level), equipped fixedStats.moveSpeed/moveSpd, active movement buffs and non-expired movement penalties. Map travel duration, travel accrual, and flee chance use the same server-side calculation. Character → Stats must render the DTO field rather than reconstructing the level-only base. Traveler's Boots add +10; at level 27 the expected world value is 87.

GameAudioService maps runtime file extensions exactly to the copied public assets. When a regional track's play() is rejected by browser autoplay policy, the media element remains paused. The deferred document gesture listener can miss a gesture if rejection settles after that gesture; setVolume/toggleMute therefore retry play() synchronously when invoked by a user interaction and the active regional track is paused. This is recovery only; it does not alter saved volume/mute preferences. Playlist files referenced by regionFor() must exist under frontend public assets.

- Combat lane movement uses the same effective character Move Speed as world travel: the battle snapshot carries equipment and active temporary movement modifiers, while BattleEngine applies battle-local status penalties once per tick. The movement gauge accrues on every 500 ms tick; with legal approach intent, consume 200 gauge and move exactly one adjacent lane space at most once per tick, retaining overflow for later ticks. Do not let ordinary movement skip spaces; multi-space displacement belongs only to explicit skills/effects such as Blinkstrike or Violent Shot push. A successful Violent Shot push applies a 12-tick `violent_shot_slow` status to the monster; the battle engine multiplies its lane Move Speed by 0.2 (80% reduction) while it remains active. Do not reset player movement speed to `50 + level` inside the engine.
- GameAudioService startup delegates the initial regional music transition to `updateMusic()`; avoid a parallel startup stop/fade that can race the region transition. A rejected browser `play()` promise remains subject to autoplay policy and retry behavior.
- On a region change, start the destination track while retaining the currently audible track. Promote and crossfade only after the destination `play()` promise resolves. If playback is rejected, keep the old track and retain the candidate for retry after a user gesture; do not issue retries on every map poll. Discard pending candidates from stale region generations.
- When a region change cancels an in-progress crossfade, immediately stop orphaned outgoing instances but retain the currently audible track until the destination candidate successfully starts. When a new crossfade begins, retain only its outgoing/incoming pair and stop every older instance; this prevents A→B→C transitions from leaving A playing underneath C. The regression test verifies the superseded A instance is paused while B and C remain alive.


## Character equipment paper-doll, Market item summaries and equipment comparison — 2026-11-10

The Character Summary paper-doll preserves equipment slot identity while using this physical layout around the portrait: Head / Body on the top row; Right Hand / Left Hand on row two; Cape / Boots on row three; and the two accessory slots on row four. A character faces the viewer, so their physical Right Hand is displayed on the visual left of the portrait and their physical Left Hand on the visual right. For Character.dominantHand === 'right', mainHand occupies the visual-left/right-hand position; otherwise mainHand occupies the visual-right/left-hand position. The empty hand silhouettes mirror horizontally for the opposite hand. This is presentation-only and does not alter persisted equipment slot IDs or equip validation. If character inspection is added later, the inspected Character's own dominantHand must drive this same layout rather than the viewer's handedness. The three Diet slots remain side by side below the stats/status area. The placeholders use detailed dark-steel PNG item art and a shared beveled metal PNG frame.

The shared `CatalogService` receives the current equipped-item snapshot from `InventoryStore` and appends replacement deltas to equipment tooltips everywhere they are rendered, except tooltips originating from equipped Character Summary slots. Comparison replaces the matching equipment slot and reports item-level fixed/rolled attributes and stats as green positive or red negative deltas. Refinement is applied only to direct stats explicitly present and non-zero in the item's `fixedStats`; absent MATK/DEF/MDEF fields must never receive a phantom refinement bonus. This matches `effectiveItemDefinition()` in the shared/backend item-instance contract. Equipment slot placeholder icons and the empty diet-slot plate use detailed dark-steel PNG artwork. Market browse listings keep only item name/type/expiry, price and purchase action beside the icon; detailed item information remains available through the icon hover tooltip.

## Gameplay audio channel mixing — 2026-11-10

`GameAudioService` owns independent persisted General, Effects, and Music channel settings. Effective short-effect volume is General × Effects; effective regional-music volume is General × Music. Each channel has a separately persisted volume and mute flag. General mute silences both classes; Effects mute never pauses music; Music mute never suppresses effects. Existing region transition/crossfade/autoplay recovery remains the single music lifecycle owner. The auth/login soundtrack continues to use its separate `LoginMusicService`. The successful Save Town response triggers `saveTown`, served from `/assets/sounds/new_packs/5/save.mp3` and sourced from `project/sons/new_packs/5/save.mp3`.

## Saved Town affordances — 2026-11-10

`GrindInfo` uses `LocaleService` for the Save Town hover/focus explanation and triggers the save cue only after `POST /maps/save-town` succeeds. `MapBoard` adds the localized saved-waypoint instruction to its existing floating map tooltip when the hovered Town ID matches `Character.savedTownMapId`. The existing `/maps` click action remains responsible for the authoritative teleport intent, flee handling, and respawn behavior; the new UI does not implement a second teleport path.

## World fog visual treatment — 2026-11-10

`MapBoard` continues to derive fog positions from the same 15×13 cell grid as before. `.fog-cell` remains a pointer-transparent 153px square visual overlay; its pseudo-elements draw blurred radial cloud layers with oversized bounds and slow transforms so fog appears to spill across adjacent tile edges. These layers do not participate in map hit testing, discovery, coordinates, or map catalogue state. Reduced-motion users receive static cloud layers.


Fog rendering correction — 2026-11-10: the first visual pass kept each fog cell in an isolated stacking context (`isolation:isolate` with a local z-index), which prevented cloud pseudo-elements from overlapping neighboring fog cells. Reworked the overlay to use transparent cell boxes and non-isolated, oversized pseudo-element cloud layers with stronger radial gradients. Independent cloud layers now animate slowly with overlapping bounds; reduced-motion mode slows rather than completely freezes them. No grid, coordinate, hitbox, or map-data behavior changed. Production frontend build passes.


### Giant Spider and Unicorn combat content — 2026-11-10

Added `mon_giantspider` (Lv. 22, aggressive melee) and `mon_unicorn` (Lv. 31, non-aggressive melee) to the canonical monster catalogue. Existing `maps.json` encounter rates and map rosters are intentionally untouched. Spider is fast (82 Move Speed, 4-tick basic interval), has slightly elevated DEF (17), below-average ATK (76), and takes 1.5× fire damage. Its passive Silk Prey rolls 10% on each landed basic attack and applies a separate 20-tick (10-second) Web Pack stack to the Character, capped at five; each stack contributes -10 Attack Speed through the shared status penalty calculation. Unicorn has 100 base MATK, uses Psychic Overload for 3× effective MATK magic damage, and has Channel: each resolved hostile Character skill targeting the Unicorn grants one 40-tick (20-second) Magic Prowess stack, capped at five, each adding +20 effective MATK. The new stackable effects are `web_pack` and `magic_prowess`; each stack owns its own expiry tick and emits the standard status stack/expiry events.

Monster passive skill IDs are declared in each monster's `passiveSkills` and shown with the existing monster skill icon UI. Added catalogue skill descriptions and status descriptions, plus 36×36 bordered SVG icons under `assets/ui/status` and `assets/ui/skill-icons`. New monster-part drop definitions use dedicated item IDs and monster ownership metadata. Unicorn was added to DataService's non-aggressive species allow-list.

Validation: shared battle-engine TypeScript build passed. Full API/frontend builds and deterministic combat scenarios are still to be run after asset integration.


Final validation — 2026-11-10: API production build and frontend production build both pass; shared battle-engine TypeScript build passes. A deterministic simulator sweep across 100 Giant Spider fights observed Web Pack in 35 fights (rolls occur only after landed basic attacks; observed stacks cap at 5). A Unicorn simulator scenario confirmed Channel stack progression 1→5 and Psychic Overload resolution; with five stacks, effective MATK is 200 from base 100, and the logged skill damage is consistent with a 3× MATK magic hit after mitigation/variance. All four new monster-part item icons are present in both framed and no-frame asset folders. Existing Angular initial-bundle and play CSS budget warnings remain (518.33 kB vs 512 kB; play CSS 110 bytes over). No deployment or live database changes.


## Refinement failure contract and material indicator — 2026-11-10

`packages/shared/src/item-instance.ts::resolveRefinementFailure()` owns refinement failure outcomes. For current levels 6, 7 and 8 without a Divine Shard, the resulting levels are respectively 5, 6 and 7 (one-level downgrade, never a reset to zero). With a Divine Shard, failure in this band preserves the current level while consuming both the Bliss Stone and Divine Shard. Levels 9–11 keep the existing destroy-without-shard / downgrade-one-with-shard behavior. Keep `EquipmentService.getRefinementPreview()` failure copy and its `refinementLevel` mutation aligned with the shared function.

The refinement modal's Bliss Stone quantity is a presentation of `VendorStore.totalOwned('mat_bliss_stone')`, i.e. the sum of all matching Inventory stacks. Its icon is the 60-frame APNG at `apps/frontend/assets/ui/items/svg-noframe/materials/bliss_stone.apng`; Angular copies the `assets/` tree to `/assets/`. The count must update with the Inventory store and must not be used as gameplay authority.

### Craft units and readable battle projections — 2026-11-17

Profession crafting keeps a stable batch identity and creates a fresh session id for each 10-second unit. Ingredient reservations shrink per completion; output, XP and deterministic equipment rolls commit per unit. Cancellation at a due boundary awards that unit then clears only the matching batch. Craft announcements are best-effort after commit, use an explicit output allowlist and bounded Redis history, and share gateway fanout while retaining a separate client channel filter.

V2 solo projections retain descriptive cast and status payload data so live/history logs and status timelines consume the same engine vocabulary. A shared formatter names events; live scroll following is a standalone directive tracking whether the reader remains at the bottom. Stationary job scheduling serializes on the character encounter lock and patches only gatheringCycle to avoid stale stance writes.

### Combatant portrait details — 2026-11-18

CombatantPortraitComponent owns only the portrait trigger and floating details presentation, reusing TooltipPositionDirective. Callers project details through [portraitDetails]; monster drop data stays in the grind/shared callers, so future PvP content can differ completely. The optional imageClass preserves existing hit-feedback hooks without coupling the component to monsters.

### Target stats and public combat snapshots — 2026-11-18

CombatantDetailsComponent renders the seven combat stats and an optional drop section; null drops means a player-style tooltip. Both solo and shared portraits use the same snapshot formatting. SharedBattleService.publicBattle explicitly exposes monster definitionId and these combat stats while retaining its private-state boundary. Enemy regeneration has a separate event tone; shared logs map event actor teams before applying it.

### Craft item detail presentation — 2026-11-18

Craft modals share a tooltip template backed by CatalogService.craftItemTooltipLines and the explicit craft-item-tooltip formatter. Only player-facing fields are selected; internal identifiers and arbitrary catalogue objects are never serialized. General inventory tooltip behavior stays separate. Craft popups reuse the body-mounted positioning directive with a short leave grace period to support scrolling longer content without clipping under modal containers.
# Chat notifications and Market listings — 2026-11-24

Market listing creation publishes a best-effort announcement after the order transaction commits, using a bounded Redis history and the existing chat gateway. Craft and Market live events feed upper notifications in the persistent play shell. System errors feed lower notifications. `server_announce` is a System message stored in a bounded Redis history; its upper notifications are queued for ten seconds each, and Craft/Market overlays arriving during one are suppressed while their channel histories remain available. No producer for server announcements is enabled yet. Market seller mail records the sold item and quantity in its body while retaining gold as the only attachment.

### Town animals: server-driven legs — 2026-12-18

Town animals (cidades vivas §10, OpenSpec `town-fauna`) are decided on the server and only drawn by clients, so every player sees the same animal in the same place. `TownFaunaService` (`modules/town-fauna`) ticks every 500 ms each Town that declares `fauna` and has at least one online character (`TownRosterService.onlinePoses`: online, awake, on the ground). One API instance owns a Town at a time through the Redis lock `town:fauna:lock:<mapId>` (`SET NX PX 2000`, renewed every tick); state lives in the hash `town:fauna:<mapId>`. Each species has a pure brain `(FaunaState, FaunaCtx) → FaunaState` with a Mulberry32 seeded `${animalId}:${decision}`; it returns the same object when nothing changes. A new decision is a `TownFaunaLeg` (`from`, `to`, `startAt`, `endAt`, `gait`, optional `sound` and `followId`, growing `rev`) published as `town:fauna` on the presence channel and relayed to the Town room; joiners get the current legs in the roster snapshot (`fauna`) and in `town:fauna:snapshot`. Clients pose with the shared `faunaPoseAt` and keep the highest `rev` per animal. Followers ask `FaunaHolders` for the online character carrying the most of an item (inventory only, ≤ once per 10 s per Town); only the id is ever published. Animals are never pick targets.

### Game windows — 2026-12-22

Play draws the scene over the whole centre, and tools open as windows over it (OpenSpec `game-windows`). `GameWindowsStore` (`core/`) holds open/closed, position, front order and keys, persisted per browser; `WindowLayerComponent` lives in `PlayComponent`, so windows survive page changes, and never names a specific window: `GAME_WINDOWS` (`features/play/windows/game-window-defs.ts`, provided in `app.config.ts`) lists id, title, key, icon, place, content and pages. Windows sit at z-index 900, blocking dialogs at 1000 or more; a blocking dialog carries `aria-modal` so keys stop. The chat and the selectors are siblings of `.grind-map`, never children, because `.grind-map` is the discard target and the map viewport owns wheel and drag. Delivery 2 (OpenSpec `game-windows-2`): the Character tabs are windows too and the page is only Gambits (`/play/gambits`; `characterLinkGuard` redirects the old links). `ProgressionStore` (root) holds what outlives a closed window: attribute and mastery drafts, mastery rows and the button dots. Next: Market.
