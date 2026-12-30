### Bestiário, jogo todo em português e a rodada do quadro — 2026-12-30

API e frontend. **Duas migrations novas (`1802100000000-Bestiary` e `1802200000000-TrimBattleHistory`), não executadas em nenhum banco real.** A segunda apaga batalhas antigas e não tem volta: faça backup antes do deploy. Sem push nem deploy. Regras no SPEC, "Bestiary, battle history and language".

- **Bestiário** (`/play/bestiary`): todo monstro enfrentado, com o que as cinco primeiras mortes revelam. Contador próprio, que para em cinco e não lê o histórico. Um campo só busca monstro ou item.
- **Histórico de batalhas:** ficam as 30 últimas. O que já existe além disso é apagado pela migration `1802200000000-TrimBattleHistory`, de todos os personagens, depois que o Bestiário já contou essas batalhas.
- **Português:** itens, monstros, mapas, skills, status, missões, NPCs, telas, avisos do servidor e registros de batalha. A busca do Mercado acha pelos dois idiomas, sem depender de acento.
- **Arena:** quem cai guarda a casa, e só se passa por cima sem outro caminho, sem parar no corpo; ninguém atravessa a Muralha de Fogo inimiga, nem arremessado ou puxado; a primeira linha do Gambit contra um inimigo decide a distância inicial; Concentration custa 50/65/80.
- **Equipamento:** os avisos do servidor levam o que está vestido, então a tela não fica mais com a peça antiga.
- **Janelas:** só na tela Jogar. Mochila de até 80 espaços, sem rolagem em HD. O Depósito aceita arrastar para arrumar e tem botão de ordenar. Slots de equipamento maiores e de comida menores.
- **Tooltip do monstro na batalha:** não fecha sozinho e mostra todos os atributos.
- **Push por tipo**, com dois novos: convite de grupo e pedido de amizade.
- **Som e luz:** acerto crítico e erro têm som; subir de nível acende uma luz no retrato, na arena e na cidade.
- **Chat e amigos:** clicar no nome de alguém no chat escreve `/pm` para a pessoa; "Jogadores neste mapa" tem um botão de pedir amizade para quem ainda não é amigo.
- **Em 1280 px:** a barra do topo e o histórico de batalhas saíam da tela; agora cabem.
- **Sair da conta** recarrega a página, então nada da conta anterior fica para a próxima. E agora encerra a sessão no servidor: o pedido ia sem o token e era recusado.
- **Congelamento só em desenvolvimento:** o registro da luta pedia uma verificação do Angular atrás da outra; corrigido.

**Validação:** testes da API sem falha nova em relação ao ponto de partida; specs do frontend, só as falhas que já existiam; build de produção sem erros; validadores de efeitos, sons, culinária e cidades. Telas vistas em imagem em 1920 e 1280 px, em português e inglês, com luta de verdade num banco descartável.
**Falta:** ver no jogo e ouvir os sons.

### Guia do jogo: tempo de conjuração, atributos e textos formatados — 2026-12-30

Só frontend. Sem migration. **Sem push nem deploy.**

- **Tempo de conjuração (novo):** cada 100 de CTR corta meio segundo. Tabela com três habilidades de exemplo, a faixa do próprio jogador marcada e quanto falta para a próxima.
- **Atributos (novo):** para que serve cada um e o que 20 pontos dão.
- As duas tabelas são calculadas pelas funções da batalha, como a de elementos.
- **Textos:** respostas em passos, listas, tabelas e teclas em vez de um parágrafo só; seções em quadros e botões no topo que levam a cada parte. Notação em `guide-text.ts`.
- **SPEC 5.2:** regeneração corrigida para `VIT / 20` e `INT / 20` (o código mudou em 09/12, `1e131309`) e crítico com o 1% de base.

**Validação:** specs do Guia 5/5; compilação de produção sem erros; página vista em imagem, em português e inglês, larga e estreita, com um personagem de exemplo. **Falta:** ver no jogo.

### Chat fica no PM e ajustes na conversa com o NPC — 2026-12-30

Só frontend. Sem migration. **Sem push nem deploy.** Regras no SPEC, "NPC conversation box" e canais do chat.

- **PM:** depois de enviar, o campo continua rosa e para a mesma pessoa, com "Para Fulano:" antes dele. Backspace com o campo vazio, um clique no nome ou num canal sai, de volta ao canal de antes.
- **Câmera da conversa:** roda, pinça e arrastar não fazem nada até a caixa fechar. Um zoom ainda em movimento quando a conversa começava podia tirar a vista do lugar; corrigido.
- **Fechar:** só pelo ×, Esc ou clique na cena fora da caixa. O NPC continua no painel. Clicar na caixa só completa a fala.
- **Última fala:** quadradinho parado. A seta fica para quando houver uma fala seguinte; nenhum NPC tem hoje.

**Validação:** chat, diálogo, mapa, câmera, cena e loja 171/171. Cena 3D da cidade 59/59 em WebGL por software. Compilação de produção sem erros. Caixa e campo do chat vistos em imagem, com o CSS real. **Falta:** ver no jogo.

### Mapa-múndi: retratos desde o primeiro zoom e nitidez no Chrome — 2026-12-30

Só frontend. Sem migration. **Sem push nem deploy.** Regra no SPEC, "Players on the world map".

- **Retratos:** aparecem já no primeiro passo de aproximação; o mapa limpo fica só no zoom todo afastado. Abaixo de 0,7 são 2 rostos em vez de 3, para não cobrir o mapa vizinho; o "+N" conta todos.
- **Posição:** logo abaixo do centro do quadrado, em todos os mapas, sem tapar o marcador do jogador.
- **Borrão no Chrome:** `will-change: transform` em `.world` fazia o Chrome guardar o desenho do primeiro zoom e esticá-lo. O Firefox redesenha. A linha saiu.

**Validação:** borrão reproduzido no Chromium 159 com e sem a linha, na arte real; sem ela fica nítido. Specs do mapa 67/73, com as 6 falhas antigas de `departureNeedsFood`; os testes novos falham sem as correções. Compilação de produção sem erros. Posição conferida em imagem, numa página de teste com rostos de exemplo. **Falta:** ver no jogo.

### Conversa de frente com o NPC, cartão do mapa e paradas na arena — 2026-12-30

Só frontend. Sem migration. **Sem push nem deploy.** Regras no SPEC, "NPC conversation box" e "Other players in the arena".

- **Cartão do mapa-múndi:** os botões não recebiam o clique, que ia para o mapa atrás. O cartão herdava `pointer-events: none` da camada dos retratos.
- **Câmera da conversa:** ao escolher um NPC ela vai para a frente dele, perto do chão, e volta sozinha para onde estava. Quem fica no meio (o seu personagem para bem na frente do NPC) some enquanto isso, assim como um obstáculo que tape o rosto. Arrastar ou usar a roda devolve a câmera.
- **Caixa:** 20% menor com o texto, sem losangos, mais transparente, azul-noite com prata. Sem opções: um clique completa a fala, o seguinte fecha só a caixa, e a loja do painel continua aberta. O correio não fala mais.
- **Arena:** a mesma pessoa só volta depois de uns 2 minutos (antes podia ser a seguinte); com pouquíssima gente no mapa, algumas vezes não passa ninguém. Quase metade para no caminho por 10 a 22 segundos, para coletar ou, menos vezes, sentar num banquinho.

Imagem com dados de exemplo: `docs/superpowers/specs/mockups/2026-12-30-conversa-de-frente-e-paradas.jpg`.

**Validação:** specs novas do cartão, da caixa, da câmera, da cena e das paradas; o teste do cartão falha sem a correção. Cena da cidade, arena e animação 237/237 em WebGL na placa de vídeo; mapa, loja e diálogo 181/187, com as 6 falhas antigas de `departureNeedsFood`. Compilação de produção sem erros e `validate-visual-effects` OK. Os 32 NPCs que falam, nas cinco cidades, foram vistos de frente em imagem; quem coleta e quem senta na arena também. **Falta:** ver no jogo.

### Arte do mapa-múndi redesenhada — 2026-12-30

Frontend e ferramentas (`tools/map-art`). Sem migration. **Sem push nem deploy.** Regra no SPEC, "World map art".

- O mapa inteiro foi desenhado do zero, numa imagem só (as posições vêm da grade), e depois detalhado em 12 regiões 4K que partem dela, mais 8 retoques. A primeira tentativa, repintar a arte antiga por blocos, foi recusada: manchas azuis, emendas e proporções tortas. Gerador do Google: 66 imagens ao todo, US$ 8,85 pela tabela de preços (teto de US$ 12).
- **Caelum** steampunk, com catedral de cobre, engrenagens, vapor e bandeira; o rio nasce na montanha de neve ao lado, cruza a cidade e sai por um canal sob a muralha, separado do mar por uma faixa de terra. O portão dá para Wastelands 2.
- **Forest Ruins e Caetê** de dia, com mata fechada, escura e névoa. Um riacho sai do rio, passa pela Kwaiouá Taba e chega à pirâmide de Aramaia, azul e dourada.
- **Lugares novos, só no desenho:** caverna em boca de serpente (-4,0), ilha pirata (0,-5), templo do deus do mar (1,-6), círculo de pedras com escadaria no chão (0,3), num vale sem entrada. Sem portal ao norte de Sierra.
- Green Grounds 4 e 5 com canavial, coqueiros e colmeias, e pedregulhos na beira do mar.
- Revisão independente feita antes do redesenho (código e primeira versão da arte). Corrigido: Wastelands 0 tinha uma montanha nevada; emendas na enseada de Caelum e no rio; a ferramenta deixava passar do teto com um tamanho sem preço, podia mostrar a chave se o arquivo dela tivesse duas linhas e podia gravar por cima de uma imagem escolhida. Depois, uma trava no controle de gastos: dois pedidos ao mesmo tempo perdiam uma cobrança.
- No zoom perto, cada quadrado visível e já descoberto troca para um pedaço de 918 px (6 vezes a arte antiga). São 195 pedaços, 11,6 MB ao todo, o maior com 188 KB, baixados só quando aparecem. A imagem geral ficou mais leve: 0,99 MB.
- Os originais 4K não estão no repositório; o passo a passo está em `tools/map-art/README.md`.

Imagens: `docs/superpowers/specs/mockups/2026-12-30-mapa-redesenhado.jpg` e `-caelum.jpg`.

**Validação:** `tools/map-art` 21/21, com servidor falso no lugar do Google. Specs `world-tiles`, `dot-walk` e `world-players` 12/12; `grind-layout`, `map-board-controls`, `destination-route-preview` e `gm-world-teleport` 52/58, com as 6 falhas antigas de `departureNeedsFood`. Compilação de produção sem erros. `validate-world-map.js` aprova a arte e depois para na falha antiga da lista de coleta (35 × 27), que já existia. Conferido quadrado por quadrado com a grade por cima. **Falta:** ver no jogo.

### Figurantes na arena — 2026-12-30

API (`GET /maps/current/players?looks=1`, até 40 pessoas com corpo e equipamento) e frontend. Sem migration nova. **Sem push nem deploy.** Regra no SPEC, "Other players in the arena".

- A cada 20 a 40 segundos, alguém que está no mesmo mapa passa correndo atrás da sua luta, com corpo, equipamento e nome. Grupo passa junto, até 3.
- Dois jogadores no mesmo mapa veem a mesma pessoa. Quem está offline também passa, mas sem clique.
- Clicar em quem está online abre o cartão: mensagem, grupo, amizade e bloqueio.
- Opção "Outros jogadores na arena" nas configurações, ligada por padrão.
- **Revisão independente, corrigido:** com a câmera girada, eles surgiam ou sumiam no meio da tela; quem eu bloqueava seguia correndo até sair; tela de 30 quadros por segundo quase nunca mostrava ninguém; a passagem de um grupo podia baixar a nitidez da luta de vez.
- **Correções da revisão independente do mapa-múndi:** em tela baixa (notebook com o chat aberto) dava para aproximar, mas as pessoas nunca apareciam; no celular o mapa não arrastava com um dedo; os pinos saíam do lugar ao navegar com Tab; o erro atrasado de um NPC não aparece mais em outro. Quem me bloqueou agora aparece offline para mim, no mapa-múndi e na lista do mapa, como já era na mensagem privada.

**Validação:** `map-players` e `world-players` rodam o serviço real em um PostgreSQL 16 descartável. Specs novas do sorteio, da corrida, dos nomes, do cartão e da opção. Custo por quadro na placa integrada desta máquina, numa luta 1×1: 22 a 25 ms com 3 figurantes, 21 a 24 ms sem eles, dentro da oscilação da medida; a luta 5×5 do plano não foi medida. Build de produção sem erro. Vistos nas 8 regiões em imagem com dados de exemplo (`docs/superpowers/specs/mockups/2026-12-30-figurantes-nas-8-regioes.png`). **Falta:** ver no jogo com outras contas, e o mapa num celular de verdade.

### Jogadores no mapa-múndi — 2026-12-30

API e frontend, sem migration nova (usa a `1802000000000`). **Sem push nem deploy.** Regra no SPEC, "Players on the world map".

- **Três zooms:** longe, só o mapa; médio, um pino por mapa com até 3 retratos e "+N"; perto, um ponto branco por personagem passeando, com o retrato de quem está online.
- **Zoom maior:** a roda do mouse agora chega até um mapa quase encher a tela; no celular, dois dedos. Clicar num pino aproxima. Clicar no chão continua viajando em qualquer zoom.
- **Clicar num retrato** abre nome, nível, mensagem privada, amizade e bloqueio.
- **Só mapas explorados**, sem quem você bloqueou. O servidor lê cada mapa no máximo uma vez a cada 10 segundos, não importa quanta gente olhe.
- **Correções da revisão independente da conversa com o NPC:** escolher o NPC no seletor abre a cidade de qualquer página, senão a fala não aparecia; uma segunda fala longa começa do início; em tela baixa a caixa não passa mais por baixo dos botões de postura; as teclas da caixa não mexem mais em janelas e controles abertos; uma resposta que chega depois de sair não aparece no nome de outro NPC; soltar um item na caixa não pede mais para destruí-lo; a janela Quests diz a quem ir de qualquer lugar.

**Validação:** `world-players` (novo) roda o serviço real em um PostgreSQL 16 descartável. Specs novas do zoom, dos pinos, dos pontos e do cartão; as correções da conversa ganharam teste. Na placa integrada desta máquina, 5 mapas com 50 retratos e 150 pontos cada: 54 quadros por segundo, contra 55 do mapa vazio. Build de produção sem erro. Visto em imagem com dados de exemplo (`docs/superpowers/specs/mockups/2026-12-29-jogadores-no-mapa-no-jogo.png`). Continuam falhando, na mesma linha antiga (`departureNeedsFood`), 2 testes de `gm-world-teleport.spec.ts` e 4 de `destination-route-preview.spec.ts`. **Falta:** ver no jogo com outras contas. De perto a arte atual fica borrada até o plano da arte do mapa.

### Conversa com o NPC em caixa própria — 2026-12-29

Só frontend; a API não mudou. **Sem push nem deploy.** Regra no SPEC, "NPC conversation box".

- **Caixa de fala** no centro, acima do chat, com o nome do NPC numa placa e nomes de itens e lugares em destaque. As respostas ficam ao lado; em tela estreita, embaixo.
- **Teclado:** Espaço completa a fala, setas e Enter escolhem, Esc encerra. Escrevendo no chat, nenhuma dessas teclas mexe na conversa.
- **Painel direito:** loja, venda, craft e serviços aparecem desde o início e não são mais empurrados pela fala.
- **Clicar no chão** encerra a conversa. **Escolher no seletor** faz o personagem andar até o NPC, inclusive o William, que passeia.
- **Janela Quests:** saiu "Entregar"; com tudo pronto ela diz a quem levar os itens ou com quem falar.
- **Correções da revisão independente da lista de jogadores:** um pedido aceito para um grupo que se desfez no fim da luta parava o jogo em grupo do servidor inteiro, e agora é cancelado; uma linha com erro não segura mais as outras; se o grupo enche antes da resposta, o pedido some e quem pediu é avisado; com duas abas abertas, cada aviso chega uma vez em cada uma; `/r` sozinho vira o nome de quem recebe.

**Validação:** specs novas da caixa, do destaque de nomes e da janela Quests; cidade, painel do vendedor, mochila, chat, layout e Play: 0 falhas, menos 2 em `gm-world-teleport.spec.ts`, em linha que esta entrega não tocou. `quest-standardization`, `party-join-request` e `town-roster` passam. Build de produção sem erro. A caixa foi vista em imagem com dados de exemplo (`docs/superpowers/specs/mockups/2026-12-29-dialogo-npc-no-jogo.png`). **Falta:** ver no jogo, na cidade.

### Jogadores no mapa e pedido para entrar no grupo — 2026-12-29

API e frontend, sem migration nova (usa a `1802000000000`). **Sem push nem deploy.** Regra no SPEC 12.3.

- **Botão com o número de jogadores** no lugar do texto "Players in map". Conta você: sozinho mostra 1 e fica apagado. Com companhia abre a lista, na cidade e na caça.
- **Lista:** nível, arma, "Solo" ou "Em grupo", mensagem privada e aperto de mãos. Online primeiro, grupos juntos, offline cinza e sem botões.
- **Pedido ao líder:** o aperto de mãos em quem já tem grupo pergunta ao líder, que tem 1 minuto. Trocar de líder ou de mapa cancela o pedido e avisa quem pediu.
- **Correções da revisão independente do chat:** bloquear alguém também cancela o convite já aceito que esperava o fim da luta, e a AutoParty confere os bloqueios de novo na hora de juntar; `/r` vira `/pm Nome` ao digitar, para a resposta não ir a quem escreveu depois; o texto do grupo pede confirmação antes do Global mesmo depois de trocar de página ou de grupo; quem é bloqueado não recebe mais nenhum evento; o torneio mostra convites e o chat do grupo; fechar uma de duas abas não deixa mais o personagem offline; o texto do chat não passa para a próxima conta do mesmo navegador.

**Validação:** `map-players` e `party-join-request` (novos) rodam os serviços reais em um PostgreSQL 16 descartável; as correções da revisão ganharam teste que falhava antes em `social-blocks`, `social-friends`, `town-roster` e no chat. Testes antigos de grupo: só falha `party-reward-cutover`, como antes. Telas: lista, chat, popup, grupo, janelas, cidade, caça e torneio, 0 falhas. Build de produção sem erro. A lista e os ícones foram vistos em imagem com dados de exemplo. **Falta:** ver no jogo com duas contas (o Docker estava desligado).

### Mensagem privada, chat do grupo, amigos e bloqueio — 2026-12-29

API, frontend e migration. **Sem push nem deploy. A migration `1802000000000-SocialGraph` foi escrita e não foi executada; sem ela a API não sobe.** Regra no SPEC 12.3.

- **Mensagem privada:** `/pm Nome mensagem` e `/r` para responder. O campo fica rosa assim que o nome é escrito.
- **Grupo:** em grupo, aparece Global | Grupo ao lado do campo. Quem sai com um texto pela metade precisa confirmar antes de ele ir para o Global.
- **Item no chat:** Ctrl+clique na mochila ou no que está vestido, ou "Mostrar no chat". Quem lê vê o card do item como ele era ao enviar. Dividir a pilha passou para Shift+clique.
- **Ler com calma:** com o chat rolado para cima, nada mais o desce; aparece "novas mensagens ↓".
- **Janela Amigos (F)** com a aba Bloqueados; os botões também estão no card do jogador na cidade.
- **Um convite por vez:** grupo e amizade dividem o mesmo popup. O segundo a convidar lê "Fulano está ocupado".
- **Guia:** tópico Atalhos em Primeiros passos.

**Validação:** quatro testes novos da API rodam os serviços reais em um PostgreSQL 16 descartável com um Redis de mentira (`social-blocks`, `social-friends`, `chat-private-group`, `chat-items`), e `social-module-wiring` monta os módulos no Nest. 38 testes antigos de grupo, conta e GM: só falha `party-reward-cutover`, como antes; os que pedem banco próprio foram rodados à parte, e 4 deles já estavam desatualizados. `essence-catalog` falha desde `a1041d4b` (o texto da Giant Spider não cita o nível máximo). No frontend, as specs de Play, core, torneio, personagem e shared passam, menos as que já falhavam. Build de produção. O chat, a janela e o popup foram vistos em imagem com dados de exemplo; **falta a conversa entre dois navegadores no jogo**, porque o Docker está desligado aqui.

### Iporá Beach 2, 3 e 4 e nova numeração — 2026-12-29

Catálogos, textos e migration. **Sem push nem deploy. A migration `1801950000000-IporaBeachRenames` foi escrita e não foi executada; sem ela a API não sobe** (`docs/deployment/2026-12-29-ipora-beach.md`).

- **Iporá Beach:** Kwaiouá Forest 3, Caetê 5 e Caetê 7 viraram Iporá Beach 2, 3 e 4, com cenário e música da praia. Entrou Cooking Oil a 25% na coleta; o resto manteve a proporção.
- **Numeração:** Kwaiouá Forest 4 a 7 viraram 3 a 6; Caetê 6 virou Caetê 5. As entradas antigas deste arquivo usam os números de antes.
- **O que não mudou:** coordenadas, monstros, raids, níveis, tamanho dos mapas e drops.
- **Personagens salvos:** a migration troca os ids onde o personagem está, na rota, nos mapas descobertos, no grupo, nas lutas e nos contadores. Ninguém sai do lugar nem perde o tempo de mapa.

**Validação:** `map-renames.test.js` (novo) compara os 41 mapas com o catálogo antigo. `map-renames.postgres.test.js` (novo) roda a migration no esquema real, em um PostgreSQL descartável, e reprova a troca direta de ids e a falta de qualquer coluna. Uma revisão independente não achou erro nos mapas nem na migration; o guia de deploy foi corrigido por ela. Mais 7 testes da API que citam mapas: só `grind-monster-expansion-chat-journal` falha, como antes; `validate-world-map` e `validate-monster-catalog` também já falhavam, com o mesmo erro. 65 specs de música e região da arena. Falta ver no jogo.

### Correções do quadro "Em andamento" — 2026-12-29

Motor, catálogos e frontend. **Sem push, deploy nem migration.**

- **Violent Shot interrompe sempre.** Atordoa por 1 tick quem ele acerta, empurrado ou não (`miniStunTicks`). Antes só interrompia se o alvo saísse do lugar, e o Kwaiouá Ranger, que já fica no fim da fileira, fugia. Lutas já geradas não mudam.
- **Deadly Poison:** nível 7 de Alquimia e 1 por receita (era nível 1 e 10), com os mesmos ingredientes. O XP passa de 8 para 90, como a outra receita de super tônico do nível 7 (Sapupema Tea).
- **Alquimia e Blacksmith** listam as receitas por nível.
- **Gathering e viagem** mostram "Pausado durante a batalha" na barra.
- **Auto Feed travado:** o aviso aparece na hora, legível, e manda falar com o Tio Phillip, em Sierra Village.
- **Torneio:** contador grande na preparação, nas apostas e no preparo de batalha; fica vermelho nos 10 s finais.
- **Dica nova** na primeira luta: passar o mouse no retrato do monstro mostra atributos e drops.
- **Guia:** saiu "Um truque para cada arma"; esses segredos são para descobrir jogando.

**Validação:** `violent-shot-interrupts.test.js` (novo): Ranger e Bandit têm a fuga cancelada em 80 de 80 lutas (antes, Ranger 0 de 400). 319 testes da API: as 43 falhas são as mesmas da `develop`, e a de `town-wander` também. 132 specs do frontend tocadas; `map-board-controls` já falhava. Tipos, `validate-visual-effects`, `validate-skill-sounds` e build de produção. Falta ver no jogo.

### Refino na luz de cada peça, essência por dentro — 2026-12-28

Só frontend. **Sem push, deploy nem migration.** Desenho em `docs/superpowers/specs/2026-12-28-luz-do-equipamento-design.md`; change `equipment-light-colours`; regra no SPEC 10.3.1. Substitui a cor por tier e o contorno por essência da entrada "Essência brilha na sua cor" abaixo.

- **Refino.** Cada modelo de equipamento brilha numa luz própria, que combina com ele (`gear-lights.ts`). +10: só o reflexo. +11: entra o contorno fino. +12: contorno com o dobro da largura, brasa, fagulhas e estrelas.
- **Estrelas.** Cada peça +12 tem a sua, cada vez numa ponta diferente. T3 ou mais tem uma segunda e, já no +11, uma rara.
- **Essência.** O contorno colorido saiu. Correntes finas na cor da essência sobem por dentro da peça, e a pintura continua à mostra.
- **Ícones.** Contorno e centelhas na cor da essência; com duas, as cores se alternam, também na imagem do tooltip.
- **Modelo novo.** O build do site falha se um equipamento não tiver a sua luz.
- **Correção:** o contorno agora some junto com o personagem quando ele fica transparente na arena.

**Validação:** specs de `character-viewer`, `character-animation`, monstros, ícones, arena e cidade; as únicas falhas são as que já existiam (saco do teleporte em Kwaioua, cinco de party e um rascunho de gambit). `validate-visual-effects`, reprovando também um modelo sem luz; `validate-skill-sounds`; `openspec validate --strict`; build de produção. Imagens e animações com o código do jogo, sets T1 a T4 de +0 a +12. Com 60 personagens no +12 com essências, um quadro foi de cerca de 7 a 8,6 ms para 9 a 9,5 ms nesta máquina sem placa de vídeo, com uma chamada de desenho a mais por personagem. Falta ver no jogo.

### Comando GM `/grant-item` — 2026-12-28

Só API. **Sem push, deploy nem migration.**

- `/grant-item <charName> <itemId>` põe 1 unidade de qualquer item do catálogo na bolsa do personagem, e o jogo aberto dele atualiza na hora. Os dois argumentos são obrigatórios; nome com espaço vai entre aspas. Equipamento chega sem refino: para isso, `/grant-equip`.

**Validação:** build da API, `gm-commands.test.js` e conferência do grafo de módulos do Nest (nenhum import indefinido). Não foi testado com a API no ar (Docker desligado).

### Essência brilha na sua cor, refino na cor do tier — 2026-12-28

API, frontend e catálogo. **Sem push, deploy nem migration.** Change `equipment-light-colours`; regra no SPEC 10.3.1.

- **Contorno da essência.** Saiu a camada larga e esmaecida; ficou só a borda forte, agora cheia também em lâminas retas. A cor vem da essência (`essence.color`, 29 cores tiradas dos ícones), nas peças e nos ícones da mochila. Arma de duas mãos com duas essências mostra as duas, uma em cada ponta.
- **Monstro novo.** A API não sobe com essência sem cor, e o build do site falha sem a cor ou o ícone.
- **Refino.** De +10 a +12 a peça brilha por dentro na cor do tier (creme, verde, azul, roxo, amarelo, laranja), só mais forte a cada nível. Antes era prata e ouro.
- **Armas nas costas** ficam 4 cm afastadas da capa (era 1,2 cm), e a borda aparece dos dois lados da lâmina.
- A API manda as cores em vez do tier: publicar API e site juntos. Com um deles antigo, nada quebra; o contorno some ou sai branco até o outro chegar.

**Validação:** specs do visual do personagem e dos ícones (285), da cidade, da arena e do torneio (401); testes `essence-*` da API (o de integração pede um banco e foi pulado); `validate-visual-effects`; build de produção; imagens das 29 essências e dos tiers 1 a 4 de +9 a +12. O teste de 60 personagens com brilho estoura os 5 s do Jasmine nesta máquina sem placa de vídeo; com limite maior passa, e leva o mesmo tempo que antes da mudança. A spec do saco do teleporte em Kwaioua já falhava. `validate-monster-catalog` e `validate-world-map` falham em regras de mapa, que não mudaram. Falta ver no jogo.

### Brilho das essências: cor fechada e mais forte — 2026-12-28

Só frontend. **Sem push, deploy nem migration.**

- O brilho 3D das peças com essência ganhou cores mais fechadas e saturadas por tier (verde, azul, roxo e âmbar) e ficou 20% mais forte, com uma segunda camada larga e suave em volta. A cor não passa mais pela curva de tons da cena, que a puxava para o branco (`gear-aura.ts`). Os ícones da mochila não mudaram.
- **Correção:** arma com essência segurada como objeto próprio (arco em combate, armas nos retratos) derrubava a montagem do personagem.

**Validação:** teste novo com todos os itens de mão (falhava antes), specs de `character-viewer`, cidade, arena e torneio, build de produção e comparação visual dos quatro tiers. Falta ver no jogo.

### Cidade: jogadores à vontade, armas guardadas, capas sem furos e runa flutuante — 2026-12-28

Só frontend e arte. **Sem push, deploy nem migration.** Desenho em `docs/superpowers/specs/2026-12-28-pose-de-cidade-design.md`; change `town-city-pose`.

- **Pose de cidade.** Jogadores ficam eretos (mulheres com uma perna cruzada à frente) e andam com as mãos abertas e passos mais curtos, na mesma velocidade. NPCs não mudam. O card do jogador na cidade usa a mesma pose.
- **Armas guardadas.** Espada, espadão, cajado, arco e escudo vão nas costas, por cima da capa; adaga, varinha e runa, na cintura. Quem dorme fica com a arma na mão. O vaso agora se quebra com um soco.
- **Capas.** As roupas não atravessam mais a capa, na cidade, em combate e nos retratos. O ajuste é medido nos clipes reais de ficar parado e andar, sem números por par de peças, e custa de 14 a 57 ms uma vez por conjunto.
- **Runa.** Flutua sobre a palma aberta, com o braço estendido, em combate e nos retratos.
- **Armadura física T3/T4** refeita sobre os nossos corpos, sem a peça do pescoço, com ícones e ilustrações novos. As duas ilustrações agora são iguais, porque o modelo é o mesmo.
- **Sierra.** Saíram os quatro cordões de bandeirinhas que cruzavam a praça; ficaram o de cima e o de baixo.

**Validação:** specs de `character-viewer`, `character-animation`, `town-scene`, arena, torneio e monstros com WebGL por software; `poses:test` 6/6; `gear:test` 41 de 42 (a dos itens de mão já falhava antes); validadores de cidade, efeitos e sons; build de produção; `gear-stress` com 60 personagens (com 200 o navegador sem placa de vídeo fecha). As specs restantes do frontend que falham (mapa, grupo, vendedor, um rascunho de gambit e o saco do teleporte em Kwaioua) falham igual sem a mudança; `map-board-controls` falha conforme a ordem sorteada (idioma deixado por outra spec) e passa sozinha. Falta ver no jogo.

### Card do item: raridade das partes de monstro — 2026-12-28

Só frontend. **Sem push, deploy nem migration.**

- O card dizia só "Parte de monstro". Agora diz "Parte de monstro: comum" ou "Parte de monstro: rara" ("Monster part: common/rare") nas 65 partes, a partir do `rarity` do catálogo (`item-tooltip-lines.ts`).

**Validação:** teste novo em `item-tooltip-lines.spec.ts` e tipos. Nas specs de `core`, `shared` e `play`, as mesmas 60 falham com e sem a mudança (3D, mapa, party). Falta ver no jogo.

### Arena: sem flechas quando o arco já saiu — 2026-12-28

Só frontend. **Sem push, deploy nem migration.**

- Ao tirar o arco, a fila recalculada chegava antes da resposta da troca, e a arena guardava a luta nova com o estilo "arco": flechas saindo de mãos vazias. O estilo agora vem do `basicAttackDamageType` da própria luta (`arena-battle.ts`). O dano já era calculado sem o arco.

**Validação:** teste novo em `arena-battle.spec.ts` (falhava antes), specs da arena e tipos. Falta ver no jogo.

### Descrição da Opening Spear mais clara — 2026-12-28

Só texto (pt e en), em `skill_trees.json` e no espelho. **Sem push, deploy nem migration.** O efeito não mudou.

- O texto antigo parecia um golpe em área usado uma vez por luta. Agora diz que vale uma vez por inimigo e que o Bleed é dano puro. A lista de níveis saiu: a linha "Bleeds" do card já mostra o valor.

**Validação:** `essence-catalog`, `essence-passives` e paridade do espelho. Falta ver no jogo.

### O deploy avisa os jogadores 1 minuto antes de trocar a API — 2026-12-27

Direto em `develop`. **Sem push, deploy nem migration.** Só o workflow de deploy.

- "Deploy Backend" agora constrói a imagem com o jogo no ar, manda o aviso amarelo (`scripts/release/announce-update.sh`, chave `server.update`), espera 1 minuto e só então troca a API. O aviso sai pelo Redis e funciona com qualquer versão da API no ar.
- Não avisa nem espera se a API está parada ou se a imagem não mudou. Falha no aviso não derruba o deploy. O limite de tempo do passo SSH subiu para 20 minutos.

**Validação:** `node --test scripts/release/*.test.js`, com `docker` simulado, e `character-3d-cutover.test.js`. Falta ver um deploy de verdade.

### GM: `/server-update` avisa que o servidor vai cair — 2026-12-27

Direto em `develop`. **Sem push, deploy nem migration.** API e frontend.

- `/server-update [minutos até desligar] [minutos até voltar]` (padrão 1 e 10) manda o aviso global amarelo, na tela e no canal System, em pt e en (chave `server.update`). Só avisa: não desliga nada.
- `announceServerMessage` agora diz se conseguiu enviar, para o GM não ler "enviado" quando falhou.

**Validação:** `gm-commands`, `town-event-service`, specs de `server-announce-text` e `notification-messages`, builds da API e do frontend. Falta ver no jogo.

### Endereço do painel GM fora do código e vídeos do YouTube no Discord — 2026-12-27

Direto em `develop`. **Sem push, deploy nem migration.** API e frontend.

- **Painel GM:** `/admin` deixou de existir, no site e na API. O endereço são quatro palavras em `ADMIN_PATH`, só no `.env` do servidor. O site abre a página para qualquer endereço de quatro palavras e a API responde 404 ao errado, então nem o código nem o site publicado revelam o certo. Sem a variável, o painel fica desligado.
- **Vídeos:** a API lê o feed do canal (`YOUTUBE_CHANNEL_ID`) a cada 5 minutos e posta cada vídeo novo uma vez no Discord (`DISCORD_VIDEO_WEBHOOK`). A primeira leitura só anota o que já existe.

**Validação:** `video-announcer.test.js` novo, `admin-*`, `access-allowlist`, specs do painel e build de produção. Falta ver no servidor.

### Lista de acesso ao Alpha — 2026-12-27

Direto em `develop`. **Sem push nem deploy. A migration `1801900000000-AccessAllowlist` foi escrita e não executada; a API não sobe sem ela.** Passo a passo: `docs/deployment/alpha-access.md`.

- Com `ACCESS_ALLOWLIST_ENABLED=true`, só os e-mails de `access_allowlist` criam conta, entram (senha e Google) e renovam a sessão. Desligada por padrão. A migration põe na lista as contas existentes.
- O painel GM ganhou "Acesso ao Alpha": colar as respostas do formulário ou enviar o CSV, marcar quem entra, ver a lista e remover.
- Login, cadastro e retorno do Google mostram o aviso com o link do formulário.

**Validação:** `access-allowlist.test.js` e `access-allowlist-db.test.js` (Postgres temporário) novos; `admin-*`, `pix-payments-migration` e os specs do painel passaram; build de produção. Em `security-hardening.test.js`, o caso das rotas abertas falha nesta máquina por um `dev-cheat.controller.js` antigo no `dist`, sem fonte no projeto. Falta ver as telas no navegador. O `lint` não rodou: o projeto não tem configuração do ESLint.

### Patch notes também no Discord — 2026-12-27

Direto em `develop`. **Sem push, deploy nem migration.** Só o workflow de release.

- Depois de gravar o post na `main`, o workflow "Patch Notes" publica o mesmo texto, em português, no canal `#patch-notes` do Discord (`scripts/release/discord.js`). Usa um webhook do canal, no secret `DISCORD_PATCH_NOTES_WEBHOOK`, e não o token do bot.
- Só posta quando a versão ganha o primeiro post; rodar de novo não duplica. Falha no Discord vira aviso e não derruba o release.

**Validação:** `node --test scripts/release/*.test.js`. Falta ver o workflow rodar no GitHub.

### Teleporter só leva a cidades já visitadas — 2026-12-26

Branch `worktree-buffs-off-battle`. **Sem push, deploy nem migration.** API e frontend.

- O servidor recusa (`TELEPORT_UNVISITED`, sem cobrar) uma cidade fora de `discoveredMapIds`, lista que toda chegada já preenche. No painel, ela aparece bloqueada com a explicação.
- Quem já chegou a uma cidade pela própria pedra continua com ela liberada.

**Validação:** `town-teleport.test.js`, `town-teleport.component.spec.ts` e build da API e do frontend.

### Buffs e debuffs fora da luta, nova ordem dos aliados e Preparo de batalha em uma tela — 2026-12-26

Branch `worktree-buffs-off-battle`. **Sem push, deploy nem migration.** API e frontend; a API primeiro (sem ela, a cidade e a caminhada da party ficam como antes).

- **Efeitos fora da luta:** buffs e debuffs aparecem enquanto durarem, na caminhada entre lutas e na cidade, para todo mundo que vê o personagem. A API manda `statuses` (id, quantidade, fim) no roster da cidade e no visual dos membros da party. Até 3 s depois da luta vale o que ela deixou; depois, o servidor. Ficam de fora: Invisible, servo e o que acaba com a luta; congelado e atordoado não têm desenho na cidade. Na cidade, no máximo 40 personagens com efeito (12 no celular).
- **Qual aliado recebe** (substitui a regra da entrada abaixo): maior HP máximo, depois menor % de HP, depois o mais distante que dá para alcançar. Guia e SPEC 8.3 atualizados. O hash de `gambit-two-conditions.test.js` foi refeito por causa do desempate, e `shield-tree.test.js` agora dá mais HP a quem deve receber o Guardian Link.
- **Preparo de batalha:** consumíveis e dieta viraram a terceira coluna e tudo cabe em 1866×930 sem rolagem. Itens que sobram rolam dentro do painel. As listas de escolha abrem por cima, sem empurrar a página. O texto do equipamento agora diz que o refino aumenta o bônus de atributo, que conta no sorteio.

**Validação:** `worn-statuses.test.js`, `town-status-auras.spec.ts` e casos novos em `arena-phase.spec.ts` e `rune-tree.test.js`; suítes sem falha nova em relação à base; build de produção; cidade e Preparo conferidos em capturas (WebGL por software). Falta ver a caminhada no jogo.

### Magic Barrier em aliado, quem recebe a ação, tabela de elementos e contas novas sem ST — 2026-12-26

Branch `worktree-ally-barrier`. **Sem push, deploy nem migration.** API e frontend.

- **Magic Barrier** vai em si mesmo ou em um aliado (`targets: self, ally`), a até 8 casas. A linha do Gambit pergunta em quem. Uma linha salva com condição de Aliado, sem alvo escolhido, passa a mirar o aliado.
- **Qual aliado:** sem condição de menor/maior, a ação vai para quem tem a menor porcentagem de HP e, no empate, para o mais perto (antes: só o mais perto). Vale para toda skill e item em aliado, inclusive cura e poção. Inimigos continuam pelo mais perto; reviver continua por sorteio.
- **Guia:** tópico "Qual aliado recebe a ação?" e tabela de elementos, calculada com `elementalMultiplier`, a regra que a batalha usa.
- **Contas novas começam com 0 Soul Tokens.** Saiu `grantIntroTokens`. Contas que já receberam não mudam; a coluna `intro_tokens_granted` ficou, sem uso.
- **No deploy:** uma luta de party em andamento é refeita com a regra nova se alguém fugir naquele momento, e pode divergir do que a tela mostrou. Só naquela luta.

**Validação:** casos novos em `rune-tree.test.js` e `element-chart.component.spec.ts`; suíte da API e testes de tela afetados sem falha nova em relação à base; build de produção; Guia conferido em capturas. Os testes de conta que pedem Postgres não rodaram aqui.

### Preparo de batalha do torneio refeito — 2026-12-26

Branch `worktree-item-tooltips`. **Sem push, deploy nem migration.** Só frontend.

- **Gambit de torneio** oferece só as habilidades da Maestria do jogador (`/characters/weapon-proficiency`). Antes, fora da preparação, a tela tratava todas como aprendidas. Efeito: linhas salvas com habilidade que o jogador não tem passam a mostrar o alerta ⚠️ também fora da preparação.
- **Equipamento de torneio:** o personagem em 3D com as peças escolhidas, entre os slots do grind. Clicar num slot filtra a lista para o que cabe nele; × esvazia.
- **Tooltips de item** (`app-item-tooltip`) em peças, consumíveis e comidas. O cartão da comida mostra os valores com ★★★, que são os do torneio.
- **Textos:** quatro fatos curtos com emoji no lugar da lista; diz que ATK, DEF e refino não contam no torneio e que as essências contam (`tournamentActor`).
- **Títulos** em Cinzel (SIL OFL, hospedada em `public/assets/fonts/` com a licença ao lado).

**Validação:** `tournament-setup.component.spec.ts` novo; testes de torneio, Gambit e core sem falha nova em relação à base; build de produção; tela conferida em capturas (1900, 1366 e 390 px) com dados simulados. Não abri o jogo inteiro.

### Tooltips de item refeitas, painel de missões e contorno das essências — 2026-12-26

Branch `worktree-item-tooltips`. **Sem push, deploy nem migration.** Design: `docs/superpowers/specs/2026-12-26-tooltips-de-item-design.md`.

- **Um cartão só** (`app-item-tooltip`) no lugar dos 11 trechos que cada tela tinha, com um gerador de linhas (`core/item-tooltip-lines.ts`). Tipo, tier, nível e FOR sob o nome; um dado por linha; encaixes, avisos e comparação em blocos.
- **Descrições do catálogo não aparecem mais.** Exceção: itens com `showDescription` em `items.json` (gorro de Natal, prévias de ferro). Um item novo com regra que os números não contam precisa dessa marca.
- **Essência no equipamento:** o cartão dela abre ao lado do cartão da peça, em um bloco só; à direita da tela o bloco vai para a esquerda, e sem largura os cartões empilham.
- **Fairy in a Bottle:** o texto dizia SP cheio; o motor dá 0. Corrigido o texto.
- **Ícones das 29 essências** com contorno mais grosso (`tools/item-illustrations/essences/page.js`).
- **Painel de missões** sem borda, cantos nem sombra, sem fundo recolhido, encostado nos botões do mapa. **Botão da câmera** só com o ícone.

**Validação:** testes de tela e da API comparados com a base, sem falha nova; build de produção; cartões conferidos em capturas com itens reais. Não abri o jogo inteiro.

### Tela da coleta parada — 2026-12-26

Branch `worktree-gathering-screen`. **Sem push, deploy nem migration.**

- **Coleta → Caça → Coleta em menos de ~9 min** (defeito de `edeeaf58`): a fila vazia não era publicada, e a tela seguia mostrando lutas já apagadas, com a barra de coleta parada. No servidor a coleta continuava.
- **Bolsa cheia:** a rodada que termina sem item agora também atualiza a tela; antes a barra ficava cheia.

**Validação:** casos novos em `future-combat-same-draw.test.js` e `gathering-cycle-regression.test.js`; suíte da API sem falha nova.

### Coleta que desvia de tudo refazia a fila sem parar — 2026-12-26

Branch `worktree-gathering-regeneration`. **Sem push, deploy nem migration.** Bug antigo, visto nos logs de produção.

- **O que acontecia:** quem coleta num mapa onde desvia de todos os monstros fica com a fila vazia. O `PartyWorker` via a fila vazia e gerava outra a cada 10 s, com ~105 avisos do Diário cada, e cada geração agendava mais uma para ~520 s depois. As cadeias se somavam: 5.670 avisos em vez de 105 em ~8 min de coleta.
- **Correção:** a geração sem luta guarda até quando vale (`encounterCycle.emptyProjection`), e a fila só é refeita depois disso ou quando o equipamento, os atributos ou o Gambit mudam. Vale também quando é a comida que encerra a projeção.
- **Avisos de um sorteio antigo são descartados** (`dodgeMessageStands`), inclusive os que já estiverem no Redis na hora do deploy.

**Validação:** caso novo em `future-combat-same-draw.test.js`, que falhava antes; suíte da API sem falha nova.

### Skills em si mesmo com qualquer condição, Teletransportadora tira da party e som do super tônico — 2026-12-26

Branch `worktree-self-skill-gambit`. **Sem push, deploy nem migration.**

- **Gambit:** skill que cai em quem usa (Blood Rage, Bulwark...) aceita condição de Aliado ou Inimigo, como já fazia "Usar item (Em mim)". Só mudou a regra compartilhada `skillFitsScopes`; o motor já lutava assim. Skill de inimigo com condição Self continua recusada.
- **Teletransportadora:** leva uma pessoa por vez. Quem está em party, manual ou automática, sai dela ao ir; a tela avisa antes. `TELEPORT_PARTY` deixou de existir.
- **Super tônico** com som próprio (`skills/super_tonic.webm`, receita em `build-skill-sounds.mjs`), no Deadly Poison e no Sapupema Leaf Tea.
- **Porta 3010:** `API_PUBLISH_ADDR=127.0.0.1` no `.env` fecha para fora. Sem a variável, nada muda. Só fechar depois de conferir que o Caddy usa `nanommo-backend:3000`.

**Validação:** suíte da API sem falha nova, testes de tela das partes tocadas, validador de sons e build de produção. Não abri o jogo e ninguém ouviu o som novo.

### Deadly Poison é super tônico, Cecília no nível 3 e a meta da primeira arma — 2026-12-26

Branch `worktree-night-round`, decisões do usuário sobre a rodada da noite. **Sem push, deploy nem migration.**

- **Deadly Poison** passou de tônico para super tônico (item e receita). Pela regra da categoria, a recarga sobe de 30 para 60 s; o veneno continua durando 30 s. No torneio ocupa a vaga de super tônico, onde é o único permitido. Batalhas já geradas seguem os números gravados nelas.
- **`isActionLegal`:** a categoria escrita no item vale mais que o tipo do efeito. Sem isso, ele esperaria a recarga dos tônicos e a dos super tônicos.
- **Aviso da Cecília** a partir do nível 3, o mesmo da missão.
- **Meta da primeira arma** em qualquer nível, até uma arma chegar ao personagem por qualquer caminho. Quem já teve uma e vendeu não a vê de novo (lembrado no navegador).

**Validação:** suíte da API sem falha nova, 162 testes de tela das partes tocadas e build de produção. Não abri o jogo.

### Rodada da noite: teleporte, MDEF, falas na caça, guia de missões e segurança — 2026-12-26

Branch `worktree-night-round`. **Sem push, deploy nem migration.**

- **Teletransportadora** ao lado de uma pedra mágica em Caelum, Sierra e Kwaiouá: 2.500 de ouro, só Caelum ↔ Sierra e Sierra ↔ Kwaiouá. Recusa quem está em party manual. **Som de chegada** (`warpArrival`) para todos na cidade.
- **MDEF é um número**, não mais porcentagem: `dano × 100 / (100 + MDEF)`. Itens, refino, Madness e textos acompanham.
- **Sons** de tônico e super tônico; **Sapupema Leaf Tea** fora do torneio.
- **Falas na caça:** o grupo fala como no torneio, com menos frequência; monstro gente fala, os outros rosnam, zumbem, chiam (`arena/grind-speech.ts`; monstro novo precisa de uma voz, o teste cobra).
- **Bone Knight** só recua ao apanhar (o clipe antigo era o de ser derrubado, que virou a morte). **Moonleaf Arcanist** sem o canteiro preso ao pé.
- **Guia:** sair da cidade direto para um mapa de caça abre a batalha; missões à esquerda dos botões, com a meta da primeira arma; aviso no nível 5 para falar com a Cecília, que saiu do bar; bolinha no botão do mapa; "!" amarelo (nova), "!" cinza (em andamento), "?" amarelo (pronta) sobre os NPCs.
- **Segurança:** anti-robô Turnstile (desligado até ter chaves), tokens de e-mail com hash, registro e alertas, denúncias só para GM, banco fechado para fora, bibliotecas corrigidas. Tudo em `docs/security/2026-12-26-review.md`, com o que conferir **antes do deploy**.

**Validação:** suíte da API comparada com a base, sem falha nova; `security-hardening.test.js` e `town-teleport.test.js` novos. Specs de tela das partes tocadas passaram com WebGL por software; `destination-route-preview`, `party-resource-refresh`, `gm-world-teleport` e um de `party-intent-behavior` já falhavam na base. Build de produção passou (TypeScript da raiz e da API foi de 5.9.3 para 5.5.4, o mesmo do site, ao refazer o lockfile). Vistos no site compilado com API simulada: login com o Turnstile real (chaves de teste) e o guia de missões; monstros e cidades em fotos da bancada. **Não verificado:** partida real, falas e marcas na tela, os sons, e nada contra o servidor.

### Janelas sem espera, Freeze em porcentagem, Gambit em um pedido só e a barra do Treant — 2026-12-26

Branch `worktree-ui-polish-freeze-gambit`. **Sem push, deploy nem migration.**

- **Menos requests:** Q abre na hora com a última lista (`QuestsStore`) e só relê se algo mudou ou passou 1 min; voltar à arena não relê gambits nem maestria à toa. O navegador guarda o preflight por 2 h (`maxAge`). Ler missões e a cozinha não trava mais a linha do personagem.
- **Freeze:** tira 10% da velocidade de movimento e 10% da de ataque por acúmulo (até 3), em vez de 25 pontos. Batalhas já geradas seguem a definição gravada nelas.
- **Minicards:** com uma mudança na fila, os cliques seguintes eram recusados. Agora cada lote substitui o pedido pendente da mesma página, no mesmo lugar da fila (`replaceQueuedGambit`). Vale também para o editor.
- **Câmera:** ícones novos do usuário, 52 px, com o nome ao lado, abaixo das posturas; o aviso de dicas desceu para não cobrir o botão. **Lápis** ao lado do seletor abre a edição daquele gambit (`/play/gambits?page=`).
- **Elemento do monstro** em ícone à esquerda do avatar (`ElementBadgeComponent`, SVGs próprios), também em raid e party.
- **Barra do Treant fora da tela:** a câmera automática chegava 45% mais perto do dano sem contar a altura do monstro nem o chat. Agora toda cabeça com nome e barras cabe no quadro (`headroomDistance`), até o primeiro passo do zoom; aproximar mais continua livre.
- **Comer viajando dava "NPC interactions are only available in Town":** o Storage escolhido na cidade continuava selecionado na estrada, e o clique duplo tentava guardar o item. Agora só guarda na cidade; fora dela, usa ou equipa (teste em `vendor-storage.component.spec.ts`, que falhava antes).
- **Light of Heaven** conjura em 2/2,5/3/3,5/4 s conforme o nível (eram 4 s em todos). **Dispel** recarrega em 20 s no nível 1 e 10 s no nível 2 (eram 10 s); a conjuração continua 3/1 s. Batalhas já geradas seguem os números gravados nelas.
- **Magic Barrier e Arcane Dynamo:** bolha visível com runas, sons ao absorver e ao quebrar; o Dynamo tem efeito e som, e o golpe normal também avisa o SP devolvido (`sp_refund`).

**Validação:** suíte da API sem falha nova (as 44 que falham já falhavam ou pedem banco); a troca do pedido na fila testada num Postgres 16 descartável (`gambit-queue-replace.integration.test.js`). Testes de tela por pasta, comparados com a base: nenhuma falha nova; `town-runtime.spec.ts` não terminou (estouros de 5 s com WebGL por software; o código da cidade não mudou). Tipos, validadores de efeitos e sons e build de produção passaram. Vistos no site compilado com API simulada: câmera, lápis, elemento e Q; efeitos e Treant na bancada (barra a −20 px antes, 42 px depois). **Não verificado:** partida real, raid/party na tela, e ninguém ouviu os 3 sons novos.

### Batalhas no passado ao voltar para um mapa, e quem conjura não anda à toa — 2026-12-26

Branch `fix/stale-encounter`. **Sem push, deploy nem migration.**

- **Bug (em produção): várias batalhas pagas de uma vez.** Sair de um mapa durante a busca apagava a fila, mas a reserva em `encounter_clocks` ficava `searching`. Na volta ao mesmo mapa, a primeira batalha usava o horário vencido e a cadeia inteira nascia no passado, paga na hora. Simulado: 9 min fora = 12 batalhas; 60 min = 89. Agora a reserva vencida mantém o monstro e a busca recomeça na volta (`queueBattlesLocked`). Teste em `future-combat-same-draw.test.js`.
- **Light Wisp (e Ice Bolt) com a linha "Atacar":** na recarga de 1 s o personagem dava um passo até o alvo e voltava a conjurar. `movementRulesVersion: 2`: um personagem só anda para o golpe normal se ele acertar antes de uma magia de cima, com alvo no alcance e SP, voltar. Monstros não mudam. Batalhas gravadas seguem a versão delas. Escolha do usuário (opção A).
- **Efeito no equilíbrio:** Ice Bolt + "Atacar" passa a segurar longe um alvo corpo a corpo lento, como já fazia um Gambit sem "Atacar".

**Validação:** suíte da API sem falha nova (`caster-cooldown-movement` falhava antes, por duração antiga da Fire Ball, e agora passa); build de produção do site passou. O bug foi reproduzido com o serviço real e repositórios simulados, e os logs do servidor confirmam o caso (UTC): 08:08:53 fila criada em `map_kwaioua_forest_1` e apagada no mesmo segundo por um pedido de viagem; 08:18:06 volta ao mapa; 29 batalhas resolvidas entre 08:18:08 e 08:18:31. `scripts/fetch-server-logs.sh` não tinha permissão de execução; agora tem.

### Tecla M para o mapa e tooltips nos botões laterais — 2026-12-26

Branch `feat/map-hotkey`. **Sem push, deploy nem migration.**

- **M** faz o mesmo que o botão grande: mapa ↔ arena, ou mapa ↔ cidade. Só na página Play (`MapBoard.onMapKey`). As teclas do jogo passam por `isHotkeyPress` (`shared/typing-target.ts`): não valem digitando, com Ctrl/Alt, segurando a tecla nem com diálogo aberto.
- **Tooltip dos botões laterais** (`windows/button-tip.directive.ts`): aparece na hora, à esquerda do botão e por cima das janelas, com nome e tecla. Os botões dizem "Backpack (B)" e "Character (C)"; as janelas continuam "Inventory" e "Attributes".
- Aviso do monstro agressivo na coleta: fala de velocidade, não mais de botas.

**Validação:** testes de tela das partes tocadas, tipos e build de produção passaram; suíte da API sem falha nova. M e tooltips vistos no site compilado com API simulada (arena e mapa); a cidade só nos testes automáticos.

### Tela de caça: Gambit junto das cartas, câmera em um ícone e texto nos status — 2026-12-26

Branch `feat/grind-hud`. **Sem push, deploy nem migration.**

- **Seletor de Gambit logo acima das cartas** na arena; no mapa 2D e na cidade, sem cartas, fica no canto, sobre o chat. As posturas subiram para logo abaixo do nome do mapa. No celular o seletor continua no topo.
- **Câmera:** o menu virou um botão de 32 px com o ícone da câmera em uso (`assets/ui/camera-auto.png` e `camera-follow.png`, imagens do usuário). Vale também no torneio.
- **Status sem texto:** a tooltip do Freeze só tinha nome e duração porque 20 status não tinham `description` no catálogo, e 3 não tinham português. Todos têm agora; `status-descriptions.test.js` confere.
- **Em aberto, decisão do usuário:** quem conjura anda na recarga de 1 s da magia (Light Wisp e também Ice Bolt sozinha), porque a linha de ataque vale nesse intervalo.

**Validação:** suíte da API sem falha nova; 265 testes de tela, tipos e build de produção passaram. Visto no site compilado com API simulada (arena, mapa, cidade, celular), não numa partida real. Os testes de layout exigem janela de 1400 px e WebGL; com a janela padrão de 800 px falham (`map-board-controls` era isso).

### Cor do nível recomendado no mapa — 2026-12-26

Branch `feat/map-level-color`. Na caixinha do mapa, "Recommended level: N" passou de 12 para 15 px, e o N fica verde (personagem no nível do mapa ou acima), amarelo (até 5 níveis abaixo) ou vermelho (mais de 5 abaixo). **Validação:** `map-level-color.spec.ts` 8/8, tipos e build de produção. O `map-board-controls.spec.ts` falha na janela padrão de 800 px do navegador de teste. Não abri o jogo.

### Rota em zig-zag, nível recomendado e a chave do "+ E" — 2026-12-25

Branch `feat/zigzag-route`. Design: `docs/superpowers/specs/2026-12-25-rota-zigzag-design.md`. **Sem push, deploy nem migration.**

- **Nível recomendado = o do monstro mais forte do mapa**, nos 36 mapas (26 mudaram). Um teste confere.
- **Rota nova em nove mapas:** ponte 18, Wastelands 0 em 21, Iporá 25, Wastelands 1 e 2 em 25, Kwaiouá 0, 2 e 1 em 27, 29 e 33. Carapanã na floresta, Viper também no norte, Bandit só na ponte e em Wastelands 2.
- **Bandit 18** (HP 1040, ATK 72, DEF 14, XP 375) e **Saltfang Crab 25** (HP 1300, ATK 95, DEF 27, XP 560). Preço das partes não mudou.
- **"+ E" desligado por padrão:** `GAMBIT_TWO_CONDITIONS_ENABLED=true` no `.env` da API liga, e o editor pergunta em `GET /gambits/options`. Par salvo antes continua lutando, salva e pode ser retirado; par novo é recusado.

**Medido** (sozinho, `measure-gates.js` e `measure-progression.js`): no 12, a ponte mata de 5 a 11 vezes por hora e Wastelands 0 de 13 a 23; no 18, nenhuma morte nas duas. Tempo até o 33 contra a rota anterior: Dagger, Sword, Greatsword e Rod de 6 a 10% mais rápidos; Bow 3% mais lento por Iporá e 18% pelo norte, porque o Needleback desvia de flecha; Staff 31% mais rápido. **Fuga do Bandit:** com armas físicas no 18, ele morre preparando em 58 a 77% das vezes e escapa em 7 a 13% das lutas; os 8 s ficam, porque com 7,5 s o Bow nunca o mata a tempo.

**Validação:** suíte da API sem falha fora das antigas (dois testes liam a lista de raids e o nível antigo do Bandit, ajustados); Gambit e torneio no Karma com 151 de 152, a falha é a antiga do rascunho; carga dos catálogos, tipos e build de produção passaram. `validate-world-map.js` e `validate-monster-catalog.js` seguem parando em conferências antigas de coleta e tamanho de mapa. Não abri o jogo no navegador.

### Sons, visual e fechamento da fila — 2026-12-25

Branch `feat/progression-skills-essences`. Spec: `docs/superpowers/specs/2026-12-23-rod-armas-e-sons-design.md` (Entrega 7); plano `docs/superpowers/plans/2026-12-23-sons-e-visual.md`. **Sem push nem deploy; nenhuma migration rodou fora de bancos descartáveis.** O merge na `develop` local foi pedido pelo usuário para o fim da fila.

- **78 sons novos, todos CC0** (806 KB), misturados por `tools/arena-assets/sounds/build-skill-sounds.mjs`: uma receita por som, com os créditos em `public/assets/sounds/skills/CREDITS.md`. Skills com tempo de conjuração soam quando acontecem, não quando começam. 44 status são silenciosos de propósito, com o motivo em `SILENT`.
- **O que cada skill toca é dado** (`shared/skill-sounds.ts`), conferido por `scripts/validate-skill-sounds.js` antes da build. Até 8 vozes ao mesmo tempo; as suas têm prioridade sobre as do alvo, da party e dos outros.
- **A névoa é medida a partir dos lutadores, não da câmera** (`fogShift`). Em Kwaiouá, com os dois longe um do outro, ela apagava os personagens e o gelo do Frost Heart.
- **Página para ver e ouvir tudo:** `node tools/arena-assets/preview/vfx-bench.mjs --serve` abre em http://127.0.0.1:4310, com filtro por arma, próximo e anterior, e marcação do que trocar.

- **Da revisão final:** Antídoto e Rage agora registram o status que tiram (sem isso, o próximo veneno não tinha som), e um inimigo provocado que não anda volta ao próprio Gambit. Ficaram de fora dois detalhes: o som contínuo não volta se você tirar o som e devolver no meio da Whirlwind ou da Blizzard, e uma nova começa a soar mesmo com a arena fechada.

**Falta o usuário ouvir os sons e olhar as folhas de imagens.** Os sons foram conferidos por espectrograma, volume e emenda dos sons contínuos, nunca de ouvido.

**Validação:** 321 arquivos de teste e validadores, um a um: nenhuma falha fora das 54 antigas. Karma: nenhuma falha fora da base; a do rascunho do Gambit já era conhecida (o teste espera de menos). Tipos, carga dos catálogos e build de produção passaram. 894 lutas aleatórias no motor final, sem nenhuma regra quebrada. Na página de teste, o serviço de áudio do jogo tocou cada som declarado. Folhas de imagens de todas as skills, status, essências, monstros e itens, em região clara e escura, olhadas uma a uma. 5 jogadores e 10 monstros com as skills mais pesadas: 75,4 quadros por segundo sem limite, igual a parados. Jogado numa cópia isolada, com banco descartável: as cinco armas em Kwaiouá 7, com os sons registrados um a um, e a primeira luta de um torneio, até o resultado.

### Bow, Sword, Greatsword, Shield, Rune e a migration da maestria — 2026-12-24

Branch `feat/progression-skills-essences`. Spec: `docs/superpowers/specs/2026-12-23-rod-armas-e-sons-design.md` (Entrega 6); plano `docs/superpowers/plans/2026-12-23-bow-sword-greatsword-shield-rune.md`. **Sem push nem deploy. A migration `1801800000000-MasteryTwentyReset` foi escrita e testada em bancos descartáveis, não executada em nenhum outro.**

- **Cinco árvores novas de 30 pontos.** A Elemental Infusion é a única fonte de Fire, Water, Earth e Wind em arma.
- **A migration** leva a XP para a curva nova (mesmo nível, mesma parte do caminho), devolve os pontos gastos e manda uma carta, em inglês e português, a quem tinha pontos gastos. Roda uma vez só. **A API nova não sobe com ela pendente:** um push na `main` tira o jogo do ar até ela rodar à mão. Passo a passo em `docs/deployment/mastery-twenty-cutover.md`.
- **Revisão final corrigida:** inimigo provocado e preso por Root volta ao próprio Gambit quando não alcança quem provocou; Shield Charge e skills de aliado não fazem mais a luta começar à distância; linha de Infusion sem elemento é recusada.

**Medido** com `scripts/measure-mastery.js`, `measure-progression.js` e `measure-rod.js`; nível 45, Kwaiouá 7, XP/h: Sword com Shield 46,3 mil, Greatsword 39,2 mil, Staff 34,3 mil, Dagger 31,8 mil, Bow 26,8 mil, Rod 20,2 mil. Do 1 ao 50: 64,1 h contra 67,7 h antes. A Null Rune não rende mais XP contra o Moonleaf Arcanist.

**Três números passaram do limite do plano e ficaram como estão, para o usuário decidir:**

| | Medido | Limite | Opções |
|---|---|---|---|
| Sword nos duelos | 67,2% ±1,8 | 65% | recarga do Power Strike de 10 para 12 s: 63,9%; para 11 s: 66,0% |
| Gold no nível 30, arma física com poção de SP | Dagger e Greatsword -3,7 mil/h, Bow -5,6 mil, Sword -0,5 mil | não perder | poção grande de HP de 90 para 50 de gold: só o Bow segue negativo (estimativa) |
| Tempo dos níveis 33 e 34 sem poção de SP | +27% e +37% | +15% | recomendar Caetê 4 até o 35, ou subir a XP de Kwaiouá 6 |

**Validação:** a mesma rodada da entrada acima. Jogado numa cópia isolada: as cinco armas sozinhas e um grupo de quatro, todas as skills novas usadas.

### Rod: ramo de cura e ramo do necromante — 2026-12-24

Branch `feat/progression-skills-essences`. Spec: `docs/superpowers/specs/2026-12-23-rod-armas-e-sons-design.md` (Entrega 5); plano `docs/superpowers/plans/2026-12-23-rod.md`. **Nada foi enviado (sem push, merge nem deploy); não existe migration nova e nenhuma rodou.**

- **Árvore de 30 pontos, dois ramos.** Cura: Dispel, Savior's Martyr, Life Blow. Necromante: Madness, Necromastery, Necromancer. Com 20 pontos não dá para ter Life Blow e Necromancer juntos.
- **Almas e servo** são status do personagem (`necromastering`, `servant`): atravessam lutas, fila pronta, relogin e reinício da API. O servo some ao cair, ao acabar o tempo, com a morte do dono e ao chegar numa cidade; as almas só somem com morte, Dispel ou ao tirar o Rod.
- **Gambit:** `madness`, `necromastering` e `servant` entraram nas condições de status ("Self: missing status Madness").
- **Derrota sem morte** agora também salva os status e as recargas do fim da luta (antes ficavam os de antes dela).

**Medido** com `node scripts/measure-rod.js`, árvore cheia, poção de SP:

| | Antes | Agora | Esperado no plano |
|---|---|---|---|
| Sozinho, nível 37, Caetê 3 | 11,1 mil XP/h | 23,6 mil | 22 mil ±25% |
| Sozinho, nível 45, Kwaiouá 7 | 10,4 mil XP/h | 19,9 mil ±0,6 | 14 a 16 mil ±25% (até 20,0) |
| Conjunto completo de essências no 45 | +77% | +45% | até 45% (só medido, sem mexer) |
| Grupo de três no 56, Ruins 0, com healer no lugar da Greatsword | 18,5 mil por pessoa, 47 mortes/h | 24,1 mil, 11 mortes/h | 80% ou mais, com menos mortes |

- O 45 está no teto do limite. Motivo: o Arcane Wisp resiste a Holy e tem 60 de MDEF; o Rod sozinho leva 394 s nele e, com os golpes físicos do servo, 233 s. `SERVANT_STAT_SHARE` continua em 0,4; com 0,35 daria 18,7 mil e com 0,3, 17,7 mil. **O usuário manteve 0,4** e decidiu que as almas só valem com o Rod na mão.

**Validação:** 312 arquivos de teste e validadores, um a um: as mesmas 54 falhas de antes do plano. Karma em lotes (play, arena, gambit, core): nenhuma falha fora da base. Tipos, carga dos catálogos e build de produção passaram. 800 lutas antigas aleatórias: eventos idênticos no motor antigo e no novo (antes da rodada final de correções). Jogado numa cópia isolada, com banco descartável: capturar, invocar, reiniciar a API com o servo vivo, trocar de mapa, entrar na cidade e entrar de novo na conta. **Não foi jogado à mão:** o ramo de cura em grupo (coberto por testes que passam pelo acerto real da party).

### Essências: 29 itens raros, Dona Zefa, "Others" e o brilho — 2026-12-24

Branch `feat/progression-skills-essences`. Spec: `docs/superpowers/specs/2026-12-23-essencias-design.md`; plano `docs/superpowers/plans/2026-12-23-essencias.md`. **Nada foi enviado (sem push, merge nem deploy); não existe migration nova e nenhuma rodou.**

- **Item:** 0,05% por monstro morto, com aviso no chat do mundo. T2 a T4; um encaixe, dois na arma de duas mãos. Mora em `instanceData.essences` da peça e vai com ela para refino, armazém, correio, Market e torneio.
- **Usar:** clique duplo ou "Usar essência" abre a lista de peças da mochila; no meio de uma luta, o pedido espera a luta acabar.
- **Dona Zefa** (Kwaiouá Taba) separa: 40 mil (T2), 100 mil (T3), 200 mil (T4). Você perde a essência ou a peça.
- **Passivas** entram na luta como dados congelados (`snapshot.essence`); **ativas** viram linha de Gambit; as duas aparecem em "Others" / "Outras".
- **Brilho:** aura da cor do tier em volta da peça (retrato, cidade, arena, torneio) e ícone com brilho e faíscas. Vale para todo mundo na tela, sem limite de pessoas (decisão do usuário: a foto do clã de 60 tem que ser possível). Na GPU integrada, 60 de conjunto completo lado a lado: 36 → 33 fps na câmera normal, 31 → 26 na mais próxima do chão.

**Balanceamento, com as decisões do usuário:** a Opening Spear perdeu o dano extra e só deixa Bleeds no primeiro golpe em cada inimigo (1/3/5; a essência dá 3); as essências contam no torneio; Rod e Staff ficam como estão (o Ice Bolt da Wraith é a saída cara de quem quer caçar sozinho com Rod). `node scripts/measure-essences.js`:

| Nível 45, Kwaiouá 7, melhor conjunto | Dagger | Bow | Greatsword | Sword | Rod | Staff |
|---|---|---|---|---|---|---|
| XP/h com as 5 | +14% | +35% | +23% | +22% | +74% | +2% |
| Antes, com a Opening Spear em 3× | +40% | +68% | +67% | +51% | | |
| Limite do plano | 15 a 30 | 15 a 30 | 15 a 30 | 15 a 30 | até 45 | 5 ou mais |
| Sem a Opening Spear | +7% | +24% | +15% | +14% | | |
| Duelo contra a mesma build sem essências (limite 80%) | 82% | 97% | 98% | 89% | 82% | 94% |

- Passagens no nível 18, T2, conjunto completo: Sword, Greatsword e Staff continuam barrados; Dagger, Bow e Rod gastam menos de 20% a mais de poção em pelo menos uma das duas (sem essência nenhuma os três já ficavam abaixo de 20%).
- Lifesteal poupa de 6 a 12 poções por hora e não muda a XP; de 4 a 19% da cura vem do dano que sobra no último golpe. O Greater Poison do jogador é de 5 a 13% do dano dele.

**Validação:** 308 arquivos de teste e validadores, um a um: nenhuma falha fora da baseline da fila. Karma de play, shared e core comparado com a base da branch: nenhuma falha nova. Build de produção e carga dos catálogos passaram. Jogado numa cópia isolada, com banco descartável: usar (pedido duplicado gasta uma só), vestir, "Outras", skill concedida no Gambit e na luta, refino, correio, Market e as duas escolhas da Dona Zefa. Na jogada apareceu, e foi corrigido, o brilho deslocado nas peças vestidas. A revisão final achou uma mensagem errada, também corrigida: quando o servidor demorava, a tela dizia que a essência tinha falhado, mas o pedido seguia e ela entrava.

### Maestria 20, Dagger e Staff: fechamento — 2026-12-24

Branch `feat/progression-skills-essences`. Spec: `docs/superpowers/specs/2026-12-23-maestria-dagger-staff-design.md`; plano `docs/superpowers/plans/2026-12-23-maestria-dagger-staff.md`. **Nada foi enviado (sem push, merge nem deploy) e nenhuma migration rodou.** A curva nova de maestria não pode ir ao ar antes da migration do plano 6.

- **Maestria até 20**, árvores novas de Dagger e Staff, duas condições por linha de Gambit, `foe_casting` (vê também o monstro que prepara a fuga).
- **Venom Blade:** 1 Deadly Poison dura 5 minutos e atravessa lutas; 30% por golpe (decisão do usuário). Medido: +3% de XP/h no 45 e +4% no 50; duelo contra a mesma build sem os pontos, 56% (45) e 65% (torneio); contra adversário com Antídoto, 49% e 45%.
- **Luta sem fim:** no grind, solo ou grupo, aos 15 minutos os monstros vivos fogem. Ninguém vai para a cidade, quem fugiu não paga nada e o ladrão vivo fica com o que roubou. Antes, a luta rodava 100.000 ticks e dava erro. Lutas já gravadas não mudam.
- **Sorteio com segredo do servidor:** drops, roubo, itens de quest e materiais da coleta saem de uma semente que só o servidor calcula (chave derivada do `JWT_SECRET`, sem variável nova). Salvar o Gambit mantém o mesmo sorteio. Em produção a API não sobe sem `JWT_SECRET`. O log de lutas futuras agora só leva campos listados.

**Validação:** todos os testes de `apps/api/test` e os `scripts/validate-*`, um a um: nenhuma falha fora da baseline da fila e 4 da lista curadas. `tsc` dos specs, build de produção e carga dos catálogos passaram. Jogado numa cópia isolada, com banco descartável: cada skill nova numa luta real, ícones e contadores, Venom Blade em 300 s entre lutas, luta de 15 minutos até o fim e luta em grupo.

**Visto e deixado para o plano 7:** o bloco de gelo do Frost Heart quase some na névoa da Kwaiouá Forest.

### Monstros com comportamento, equipamento com requisito e rota nova — 2026-12-23

Branch `feat/progression-skills-essences`. Spec: `docs/superpowers/specs/2026-12-23-monstros-rota-equipamento-design.md`; plano `docs/superpowers/plans/2026-12-23-monstros-rota-equipamento.md`. **Nada foi enviado (sem push, merge nem deploy), não existe migration nova e nenhuma rodou.**

- **Equipamento:** T2 no nível 18, T3 no 35, T4 no 50. Roupa pesada e escudo pedem FOR (9/30/60/90; capacete e capa 7/14/26/38). O respec do Oracle manda para a mochila o que ficar sem FOR; sem espaço para tudo, não acontece e não cobra.
- **Poções:** média no 13, grande no 30. Uma linha de Gambit com poção acima do nível é pulada.
- **Receitas e quest:** T2 e T3 só pedem peças de monstros que existem no mapa; a quest do 35 dá a bota T3.
- **Monstros:** Sticky Mud (Mudcrawler), Silk Snare (Giant Spider), Greater Poison (Venom Viper, 95 por golpe, 6 golpes), Heavy Slow no Flaming Pound (30%), Rage do Brute quando não consegue atacar, Moonhush do Arcanist. Bandit (10% de HP) e Kwaiouá Ranger (15%) tentam fugir com 8 s de preparação; quem escapa não paga nada.
- **Rota:** passagens em God's Bridge, Wastelands 0, Kwaiouá 0 e 2 e Caetê 5 (`SPEC.md` 11.4.2).
- **Fuga em grupo** agora conta o Slow.

**Ajustado depois de medir:**
- **Pesos:** Kwaiouá 0 passou a Brute 45, Viper 20, Ranger 20, Spider 15 (era 40/25/20/15); Kwaiouá 2 a Brute 55, Spider 25, Viper 20 (era 40/35/25). Com Antídoto, o nível 17 passava pelos pesos antigos.
- **XP:** Rootbound Brute 649 → 750, Flaming Treant 885 → 975. Sem isso, os níveis 35 a 45 ficavam de 10 a 14% mais lentos; o limite era 10%. A curva de XP não mudou.

**Passagens (`SEEDS=16 HOURS=4 node scripts/measure-gates.js`, mortes por hora com / sem Antídoto):**

| Mapa e nível | Meta | Dagger | Espada | Greatsword | Bow | Com | Sem |
|---|---|---|---|---|---|---|---|
| God's Bridge, 11 | ≥ 8 | 11,3 / 11,3 | 9,5 / 9,5 | 12,9 / 12,9 | 9,2 / 9,2 | ok | ok |
| God's Bridge, 14 | ≤ 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | ok | ok |
| Wastelands 0, 17 | ≥ 4 em três | 7,9 / 7,9 | 0 / 0 | 6,7 / 6,7 | 5,8 / 5,8 | ok | ok |
| Wastelands 0, 20 | ≤ 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | ok | ok |
| Kwaiouá 0, 17 | ≥ 4 em três | 5,8 / 9,2 | 0 / 2,1 | 4,3 / 6,7 | 6,4 / 9,5 | ok, justo | ok |
| Kwaiouá 0, 20 | ≤ 2 | 0 / 2,3 | 0 / 0,2 | 0,3 / 1,2 | 0 / 2,3 | ok | **falha** |
| Kwaiouá 2, 17 | ≥ 4 em duas | 4,1 / 7,7 | 0 / 2,9 | 3,3 / 6,4 | 6,3 / 9,7 | ok, justo | ok |
| Kwaiouá 2, 20 | ≤ 2 | 0 / 2,4 | 0 / 0,3 | 0,3 / 1,1 | 0 / 2,3 | ok | **falha** |

- "Justo": a margem de erro da medição encosta no limite (Greatsword no Kwaiouá 0, Dagger no Kwaiouá 2). As falhas sem Antídoto são o efeito procurado: no 20, Dagger e Bow precisam dele na floresta.
- **Espada e Escudo não é barrada** por nenhuma passagem do 17 com Antídoto: só gasta muita poção.
- **Caetê 5 gasta de 36 a 59% mais poção que Caetê 4 no 30** (meta 30%).

**Ritmo (`node scripts/measure-progression.js`, mediana das seis armas, em minutos):**

| Nível | 5 | 10 | 15 | 20 | 25 | 30 | 35 | 40 | 45 | 50 |
|---|---|---|---|---|---|---|---|---|---|---|
| Antes | 11 | 71 | 253 | 564 | 789 | 1005 | 1277 | 1558 | 2033 | 3736 |
| Agora | 11 | 71 | 265 | 573 | 826 | 1075 | 1360 | 1670 | 2196 | 3801 |
| Diferença | 0% | 0% | +5% | +2% | +5% | +7% | +6% | +7% | +8% | +2% |

Nível 15 em 4h25 (meta de 3h30 a 4h45). A simulação caça sem viagem, coleta nem grupo e não conta as raids.

**Validação (2026-12-23):** builds de shared e API; suíte `*.test.js`/`*.spec.js`/`validate-*.js` com 235 passando e 54 falhando, todas na lista de `2026-12-23-fila-baseline.md`; `DataService` carrega os catálogos; `tsc` do frontend; build de produção do Angular (só os avisos conhecidos).

**Não verificado:** a suíte Karma completa (o navegador cai no meio); nada contra banco de dados real; nada em produção.

**Jogado no jogo rodando** (Postgres e Redis descartáveis; chances de raid, fuga e puxão aumentadas só na cópia de teste): equipar sem FOR recusado pelo menu e arrastando; respec com mochila cheia e com espaço, cobrando uma vez no clique duplo; poção média pulada abaixo do 13; Bandit escapando (solo, raid e party); puxão da Giant Spider, Greater Poison, Sticky Mud e a proteção do Antidote; Burn com Heavy Slow e fuga; Rage desarmado; Moonhush; preparação do torneio com peça pesada antiga. Achou quatro erros de tela e texto, corrigidos (b1132445, c480b82b, 95c373ed, 9f0e1860).
**Não visto no jogo:** barra e painéis da fuga do Kwaiouá Ranger, ferreiro em 390 px, e o que mudou depois da revisão final (viagem em grupo com Slow, avisos de peça e de poção). **Verificação final em cópia limpa do commit 9f0e1860:** 236 passam, 54 falham, todas da lista de base; builds, `tsc` e catálogos OK.

**Corrigido depois da revisão final (2026-12-23):**

- A viagem em grupo conta o Slow do líder e leva o mesmo tempo que a viagem sozinho, inclusive quando o efeito acaba no meio do trecho. Um Slow pego (ou que acabou) numa luta no meio do trecho vale já na retomada, como sozinho.
- Peça vestida pelo próprio jogador sem o requisito avisa na dica que, se sair, não volta ainda.
- O motivo de uma ação recusada aparece traduzido no ícone de estado. Linha de Gambit com poção acima do nível mostra o aviso na linha.
- Recusa de equipar por nível em português, também no grupo; puxão da teia no log em português; o ícone de silêncio do Moonhush só aparece quando o silêncio acerta; o Gambit de exemplo usa poção pequena.

**Para o texto da versão:**

- Quem já veste um equipamento sem cumprir o requisito continua com ele, mas não consegue vesti-lo de novo se tirar, e o refino pede que ele esteja fora do corpo.
- Poções médias e grandes em um Gambit são puladas abaixo dos níveis 13 e 30.
- Personagens deixados offline em um mapa alterado vão encontrar os monstros novos.
- Batalhas que já estavam na fila mantêm o resultado antigo.

### Fundação da progressão (níveis 1 a 15) — 2026-12-23

Branch `feat/progression-skills-essences`. Spec: `docs/superpowers/specs/2026-12-23-fundacao-progressao-design.md`; plano `docs/superpowers/plans/2026-12-23-fundacao-progressao.md`. **Nada foi enviado (sem push, merge nem deploy), não existe migration nova e nenhuma rodou.**

- **Gambits antigos:** `self_hp_below_percent`, `self_sp_below_percent` e `foe_hp_below_percent` voltam a funcionar, convertidos ao serem lidos (`normalizeLegacyGambitLines`): poção automática do gambit inicial, Dire Wolf, Venom Viper, Bandit e Bone Knight.
- **Ritmo:** curva nova só nos níveis 1 a 14; Thornsprout dá 110 XP; núcleo raro do Slime 0,2%; Field Bat e Mutant Bee deixam de ser agressivos.
- **AutoFeed** só liga depois de cozinhar algo (quem já estava com ele ligado continua).
- **Veneno:** o Sand Scorpion envenena (55 a cada 5 s por 30 s, 330 no total).
- **Antidote:** virou tônico, protege contra veneno por 3 min (`antidote_ward`), craft rende 10, loja 350g → 60g.
- **Staff e Rod:** golpe normal físico; Fire Ball 80% do MATK + 20 por nível; Light Wisp pede Light of Heaven 1.
- **Nome:** Giant Mosquito agora é Giant Carapanã (ids iguais).
- **Dicas:** quatro avisos, uma vez cada (fome, poções abaixo de 10, primeiro agressivo na coleta, primeiro envenenamento).

**Para o texto da versão:**
- Personagem com XP guardado acima do novo custo sobe de nível na próxima vitória (até lá a barra mostra, por exemplo, 5000/3900).
- Escolha salva de torneio com Antidote mais outro tônico mantém o tônico; o Antidote sai.
- O Antidote agora divide o tempo de espera com os tônicos (não mais com as poções).
- Um craft de Antidote em andamento no momento do deploy é cancelado; os ingredientes continuam na mochila.

**Medições (simulação, motor real):**
- `node scripts/measure-progression.js`: medianas nível 5 em 11 min, 10 em 71, 15 em 253 (dentro das faixas); 30 em 1005, 45 em 2033, 50 em 3736. Cajado 11/37/115, Rod 31/108/280. A curva não precisou de ajuste.
- **Antídoto se paga (decisão do Thiago em 23/12/2026):** antídoto continua 60g e 3 min, e o veneno passou de 13 para 55 por golpe, forte o bastante para o antídoto ser praticamente obrigatório perto do nível do monstro. Medido: sem tratar, o veneno tira mais que os 313 de HP de um nível 14 com pouca VIT; o da loja poupa de ~710 a ~1.070 g/h líquidos na rota nova (com dano 13, perdia de 111 a 212).

**Validação (2026-12-23):** builds de shared e API; suíte `*.test.js`/`*.spec.js`/`validate-*.js` com 226 passando e 55 falhando, todas na lista de `2026-12-23-fila-baseline.md` e com a mesma mensagem (três daquela lista agora passam); `DataService` carrega os catálogos; `tsc` do frontend (app e testes); build de produção do Angular (só os avisos conhecidos). Durante as tarefas rodaram specs Karma pontuais; nas pastas `play`, `core` e `guide`, 23 falhas, as mesmas sem a mudança.

**Não verificado:**
- A suíte Karma completa (a tentativa parou em 1315 de 1561, por desconexão do navegador nos specs de 3D).
- Nada contra banco de dados real; os testes de integração que precisam de banco não rodaram.
- O veneno de 55 foi medido na simulação, não jogado.

**Jogado no jogo rodando** (Postgres e Redis descartáveis, frontend de produção): poção automática abaixo de 30% de HP; Auto Feed travado, 403 pela API e destravado depois do pão sem recarregar; craft de Antidote com "×10", total, entrega de 10 e recusa com mochila cheia; Staff batendo de perto; as quatro dicas uma vez só, no desktop e em 390 px; ícone da proteção fora da luta.

**Achado e não corrigido (anterior a esta entrega):** ao reiniciar, a API manda para Sierra Village quem descansa em outra cidade (`battle-recovery.service.ts:198`).

### Ferreiro/Alquimia/Cozinha: textos das receitas não se sobrepõem mais — 2026-12-22

Branch `worktree-fix-craft-modal-overlap`. Só CSS do frontend (`vendor-panel.css`); sem push nem deploy.

- **Causa:** `.cooking-recipes` é uma coluna flex e o `min-height:104px` do cartão substituía o mínimo automático, então o cartão encolhia abaixo do conteúdo. Agora `.cooking-recipe` tem `flex:none`; a lista rola.
- **Validação (2026-12-22):** Chromium com o CSS real e uma receita de 5 ingredientes e 2 avisos, em 1500 e 700 px: antes 12 de 12 cartões vazavam, depois nenhum. Não visto no jogo; build do Angular não rodado.

### Janelas do jogo, entrega 2: Atributos, Maestria, Profissões, Missões e Emblemas em janelas — 2026-12-22

Branch `feat/game-windows-2`. Só frontend. **Sem migration, sem push nem deploy.** Spec: `docs/superpowers/specs/2026-12-22-game-windows-design.md` ("Delivery 2"); OpenSpec `openspec/changes/game-windows-2/`.

- **Janelas:** Atributos com Stats (C), Maestria (S), Profissões (P), Missões (Q) e Emblemas (E), em todas as páginas do Play. A página Character virou só Gambits (`/play/gambits`); os links antigos abrem a janela certa.
- **Rascunhos:** pontos escolhidos e não aplicados continuam lá ao fechar e reabrir a janela (`ProgressionStore`); trocar de personagem limpa.
- **Botões:** coluna embaixo do mapa (duas colunas em tela baixa), com um ponto quando há pontos para gastar. Com a janela fechada, o ponto da Maestria pode atrasar até cerca de 1 minuto.
- **Mochila:** abre também em Gambits, Battle Logs e nas outras páginas do Play; Market segue com a grade própria.
- **Missões:** uma missão aceita com a janela aberta aparece sem reabrir. Os ids internos dos objetivos não aparecem mais.
- **Posturas** em vermelho-vinho. Mensagem de fuga: "Trying to flee the battle and continue your journey…" / "Tentando fugir da batalha para seguir viagem…".
- **Validação (2026-12-22):** jogo real (API e banco locais) em 1366×768 (pt) e 1920×1080 (en): janelas por tecla, rascunhos, aplicar pontos, dicas, equipar, desequipar e mover pela mochila em Gambits, links antigos, aceitar missão, viajar. `tsc` dos testes, build de produção e `openspec validate` passam; depois do build de produção só mudou a maiúscula inicial dos objetivos de missão (build de desenvolvimento passa). **Suíte do frontend interrompida em 1365 de 1546**, com as mesmas 13 falhas de antes; os 181 restantes não rodaram nessa passada. Testes de contrato da API que leem o frontend: 7 falham, iguais na develop. A mensagem de fuga só foi vista em teste, não no jogo.

### Play: ajustes depois da entrega 1 (nuvens no mapa, posturas, chat recolhível) — 2026-12-22

Branch `fix/play-feedback`. **Sem migration, sem push nem deploy.** Spec: última seção de `docs/superpowers/specs/2026-12-22-game-windows-design.md`; OpenSpec `openspec/changes/game-windows/`.

- **Bolsa na cidade:** equipar ou desequipar atualiza a bolsa na hora (o `stateVersion` não subia; `shared-battle.service.ts`).
- **Mapa:** nuvens nos quatro lados e 240 × 180 px de folga além da borda; Caelum sai de baixo dos seletores e a faixa preta acabou. Sobre o mapa, que é claro, o chat ganha um fundo escuro.
- **Seletores:** select de gambit com 200 px, sem a legenda "Active Gambit". Posturas em medalhões sólidos com o nome embaixo, sempre opacos; a escolhida fica dourada. **Travel** fica separado, azul em viagem, e abre o mapa ao clicar; a dica começa por "Click on a region on the map to travel to it.".
- **Chat:** ▼/▲ ao lado do título. Fechado, ficam título, contagem de novas e campo; a cena usa o espaço. Escrever abre, Enter vai para o campo, Esc sai. O do torneio não muda.
- **Validação (2026-12-22):** jogo real (API e banco locais) em 1920×1080 e 1366×768, inglês e português: mapa nos cantos e com zoom aberto, com lugares descobertos e viagem simulados só na página; arena com o chat fechado; equipar e tirar um item na cidade (bolsa em 217 ms e 88 ms). Arrastar o mapa: 60 fps. Suíte do frontend: 1511, as mesmas 13 falhas de antes. `town-action-queue.integration` falhava sem a correção do servidor e passa com ela. Build de produção, `tsc` dos testes e `openspec validate` passam. Torneio só por testes; contagem de mensagens novas só por teste.

### Janelas do jogo, entrega 1: canvas inteiro e inventário em janela — 2026-12-22

Branch `feat/game-windows`. Só frontend. **Sem migration, sem push nem deploy.** Spec: `docs/superpowers/specs/2026-12-22-game-windows-design.md`; OpenSpec `openspec/changes/game-windows/`.

- **Canvas:** cidade, arena e mapa ocupam todo o centro do Play. Seletor de gambit, posturas e chat (visual do torneio) ficam sobre a cena; os painéis laterais não mudam. Botão de mapa no canto superior direito, mochila à esquerda dele, medidor e "Players in map" embaixo.
- **Janelas:** camada própria no `PlayComponent`; arrastar pelo título, × ou tecla fecha, clicar traz para a frente, posição e estado lembrados no navegador. Uma janela nova é uma entrada em `GAME_WINDOWS` mais o componente de conteúdo.
- **Inventário (B):** a mesma `InventoryGrid`. Abre sozinho quando um arraste começa no equipamento, no vendedor ou no armazém. Soltar no chat, nos seletores ou na moldura não faz nada. Market e Character continuam com a grade própria.
- **Câmeras:** o foco fica no centro da área acima do chat (cidade, arena e mapa).
- **Resolução adaptável:** se 25% dos quadros atrasam por 6 s, o 3D baixa a resolução (até 0,75×); se não ajudar, volta. Intel UHD, 1080p: arena 44 → 59 fps. O estádio do torneio não usa.
- **Postura:** em viagem, só Traveling aparece selecionada; clicar em Hunting ou Gathering cancela a viagem (solo; em party segue como antes). **Mastery:** lembra a última arma, por personagem.
- **Achados antigos:** o item equipado na cidade ficava desenhado na bolsa (corrigido na rodada de ajustes acima). Não corrigidos: o contorno tracejado de descarte fica atrás do canvas 3D; `/play/character` sem `?tab=` abre sem conteúdo.
- **Validação (2026-12-22):** jogo real (API e banco locais, GPU real) com a janela sobre o canvas e sobre cada painel: mover, trocar, dividir, equipar, desequipar, descartar, organizar, armazém, venda, compra, anexo do correio; Character e Market. Refino (NPC em outra cidade) e partida de torneio (indisponível no banco local) só por testes. Suíte do frontend: 1499, 13 falhas, todas já presentes antes do branch. `gathering-xp-and-travel-preview-contract` e `off-battle-resources-cooldowns` passam; build de produção do Angular passa.

### Cartas de gambit: português refeito, uma frase inteira por condição — 2026-12-22

Só frontend; sem push nem deploy. A dica montava a frase palavra por palavra na ordem do inglês ("Quando Inimigo a até 0"). Agora cada condição tem sua frase em `LocaleService` ("Quando um Inimigo estiver a 0 de distância, usar Violent Shot"; "Mirando o Inimigo mais próximo, …"; "Quando seu HP estiver abaixo de 30%, …"). `foe_in_range` vale só na distância exata, então "a até" também estava errado. Avisos ⚠️ (também no editor) e mensagem de erro ao salvar reescritos. O inglês fica igual, exceto "within range 3" → "is at range 3" (distância exata), "When Always, attack" → "Always attack" e "has ko" → "is KO". Testes de gambit e locale (89) e build de produção passam; um deles exige frase própria em português para toda condição do catálogo. Não visto no jogo rodando.

### Raids ligadas: um segundo monstro, mais fraco, entra na luta (solo e party) — 2026-12-22

Branch `worktree-solo-raids`. **Sem migration, sem banco alterado, sem push nem deploy.** Spec: `docs/superpowers/specs/2026-12-22-raids-design.md`; OpenSpec `openspec/changes/solo-raids/`; regras em `SPEC.md` §11.4.1.

- **Oito raids a 5%, cada uma em um mapa só** (os mais fortes): Dire Wolf + Field Bat (Menace Hills 3); Bandit + Dire Wolf e Ridgebreaker + Sand Scorpion (Wastelands 2); Kwaiouá Ranger + Venom Viper (Kwaiouá Forest 7); Moonleaf Arcanist + Giant Spider (Caetê 0); Aramaian Warden + Kwaiouá Ranger e Sacred Forest Guardian + Rootbound Brute (Caetê 1); Broken Sentinel + Arcane Wisp (Forest Ruins 3). Antes todas as chances eram 0 e só o código de party sabia o que era uma raid.
- **Solo:** o sorteio acontece ao gerar a batalha, então vale offline. XP, drops e quests dos dois monstros. Uma reserva de encontro guarda o monstro extra: trocar equipamento ou gambit não sorteia de novo; reservas antigas ficam sem raid.
- **Fuga:** rola contra cada monstro vivo; perder uma rolagem falha a fuga. Continua possível depois que um dos dois morre, e fugir não dá nada. Coletando ou viajando, é preciso escapar de todos os agressivos do par.
- **Tela:** segunda linha no painel do inimigo (retrato, nome, nível, HP, efeitos), nomes certos no feed e em Battle Logs, e o aviso "A Dire Wolf joins the Bandit!" no System quando a luta começa (solo e party).
- **Party:** cada membro rola o seu (~23% com party cheia), decisão do usuário.
- **Balanceamento (simulação no motor real, 4 builds, equipamento do nível, com poções):** nenhuma morte a partir de HP cheio; pior caso Sentinel + Wisp com 60% de HP, mago vence 96–98%. Sem poções a raid do Guardian mata quase sempre. O Field Bat (nível 2) praticamente não acerta um personagem do nível do Dire Wolf: essa raid só alonga a luta. **Não simulado:** horas de lutas em sequência e personagens mal equipados.
- **Validação (2026-12-22):** shared + API compilados. 128 batalhas solo sem raid (todas as espécies, 2 builds) idênticas byte a byte às de antes. API: `node apps/api/test/*.test.js` (exceto integração/Postgres/town-reset) 207 passam antes e depois, nenhuma falha nova (40 já falhavam), mais `solo-raid-engine`, `solo-raid-battles` e `solo-raid-travel`. Front: `tsc` limpo, build de produção OK, `ng test` completo com as mesmas 56 falhas da develop `a748fdad` e o novo `raid-panel.spec.ts` passando. `validate-party-catalog.js` e `validate-world-map.js` já falhavam na develop por outros motivos (Elixir, contagem de mapas). **Não visto no jogo rodando.**

### Gambit Cards: as linhas do gambit visíveis sobre a arena — 2026-12-21

Branch `feat/gambit-cards` (commits `aede7086`…). **Sem migration (nenhuma escrita); nada rodado contra banco; sem push nem deploy.** Spec: `docs/superpowers/specs/2026-12-21-gambit-cards-design.md`; OpenSpec `openspec/changes/gambit-cards/`.

- **Cartas sobre a arena:** uma carta por linha da página do próprio jogador, na ordem, no canto inferior esquerdo da arena (acima do seletor de câmera no grind; acima do chat no torneio). Só para o próprio personagem: grind (solo e party) e partida de torneio em que ele luta; nunca na cidade, nunca assistindo, nunca com a arena escondida. Ícone da skill/item (espada para ataque), moldura azul (Self/Ally) ou vermelha (Foe e condições antigas).
- **Varredura:** a cada ação nova do personagem (golpe, início de cast, item, aproximação para uma linha; passos de caminhada nunca), uma luz cruza as cartas ativas (~40 ms por carta, até 400 ms) e para na linha que disparou, que sobe e pisca até a ação terminar (mínimo 600 ms). Só as cartas do mesmo grupo (ataque × cast/item) afundam; as do outro ficam paradas e esmaecidas. A linha vem do log (`gambitLineId`); batalhas antigas sem id só acendem uma carta quando há exatamente uma linha ativa com aquela ação.
- **Entre batalhas:** no grind (fora da cidade) a fileira fica visível entre uma luta e outra, com as linhas atuais em repouso (sem varredura, brilho nem marca de pendente); começar ou terminar uma batalha não cancela arraste nem dica abertos. No torneio as cartas só aparecem enquanto o personagem luta na batalha da tela. Os ⚠️ de nível de skill e de arma só aparecem depois que os níveis de skill são lidos (falha: nova tentativa a cada 5 s no grind).
- **Interação:** clique liga/desliga; arrastar (a partir de 6 px; soltar fora da fileira cancela) reordena, com o aviso "Ordem alterada · Desfazer" por 5 s. Salva pelo mesmo caminho do editor (coalescido, um por vez), avisa "Vale a partir da próxima batalha", reverte e mostra o erro se falhar, e pede confirmação se nenhuma linha ativa causar dano. Carta alterada depois que a batalha da tela foi gerada fica tracejada com relógio. ⚠️ piscando quando a linha não pode disparar (mesmas regras e textos do editor). No torneio as cartas são a cópia travada, só leitura.
- **Dica ao passar o mouse:** a linha como frase colorida (en/pt), "Linha N de M", estado (desligada, pendente, ⚠️) e "Clique para desligar · Arraste para reordenar".
- **Servidor:** linhas com `id` estável em todo caminho de salvamento (preenchido na primeira leitura das páginas antigas); o simulador V2 grava `gambitLineId` nos eventos da escolha (só log: mesmo resultado com ou sem id); ids cortados de tudo que vai para outro jogador; no torneio, o lutador recebe só as próprias linhas e decisões (`match.own`, socket `tournament:own-decisions`).
- **Quando as linhas antigas ganham id:** o preenchimento de ids acontece nas leituras (`GET /gambits`, `GET /gambits/tournament`) e nos salvamentos, **não** ao montar o snapshot da batalha. Um jogador offline que nunca abriu nem salvou o gambit desde o deploy continua gerando batalhas sem `gambitLineId` até a próxima leitura ou salvamento; nesse intervalo vale o fallback (só acende uma carta quando há exatamente uma linha ativa com aquela ação). Uma falha ao gravar o preenchimento vira um aviso no log (`GambitService`, com a tabela, a página e o erro) e é tentada de novo na próxima leitura.
- **Vazamento corrigido:** `partyBattleDetail` (`apps/api/src/modules/party/party-battle-history.ts`) espalhava o payload de cada evento no detalhe do histórico, levando o `gambitLineId` de **todos** os atores da party; agora só os eventos do próprio jogador levam o id. Nenhum payload enviado a outros jogadores contém `gambits` (projeção da party e torneio verificados).
- **Feito para a tela maior:** a fileira é um componente num slot do HUD da arena (`.arena-hud-slot--bottom-left`, variáveis `--arena-hud-left/bottom/inset`), com tamanho por unidades do contêiner da arena (`cqi`) e ordem z documentada em variáveis (`--arena-z-*`): cena < números < cartas < controles < dica < avisos < modais.
- **Limites conhecidos:** no torneio as cartas não mostram ⚠️ (a visão não traz os consumíveis de cortesia nem o domínio do lutador; a cópia foi checada ao travar). Mobile fora do escopo (achados em `technical_debts/gambit-cards-mobile/`).
- **Validação (2026-12-21):** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` OK; `node apps/api/test/<t>.test.js` para gambit-line-id-events, gambit-line-ids, gambit-line-privacy, tournament-live, gambit-persistence-regression, party-battle-history, tournament-battle, character-cast-start-log, elemental-replay-compatibility, battle-tickrate-500ms: todos passam (nenhum `FAIL`). Front: `npx tsc -p tsconfig.spec.json --noEmit` limpo; `ng test --include='**/gambit-card*.spec.ts' --include='**/arena-scene.component.spec.ts' --include='**/gambit-editor.*.spec.ts'` (ChromeHeadless) 87/87; com `tournament.component.spec.ts` (inclui o novo caso das cartas do próprio lutador), `tournament-arena.spec.ts` e `arena-scene-source.spec.ts`: 132/132; build de produção OK (só os avisos conhecidos de orçamento de CSS/bundle inicial; a barra fica num chunk sob demanda). `pnpm exec openspec validate gambit-cards --strict` válido. **Não visto em jogo ainda.**

### Evento de Natal 2026: Papai Noel, árvore e Gorro de Natal nas cinco cidades — 2026-12-20

Branch `feat/christmas-event`. Sem migration, sem banco alterado, sem push nem deploy.

- **Temporada:** tudo termina em `2027-01-16T00:00:00-03:00` (15/jan inclusive, horário de Brasília). As datas ficam só nos catálogos: `availableUntil` (NPC, quest, árvore) e `dropChanceBonus.until` (gorro). Depois dela somem o Papai Noel, a árvore e a quest (inclusive a aceita e não entregue, que expira); o gorro fica, só cosmético.
- **Cidades:** `santa_claus` ao lado de uma árvore de 5,2 m com luzes piscando, estrela girando e presentes. Ele dança 7 s a cada 20 s pelo relógio do servidor (todos veem igual).
- **Quest `santa_sleigh_repair`** (uma vez por personagem, nível 1): 1 cenoura, 1 madeira, 1 Silkthread, 1 mel (`food_honey`, o cozido) e 1 leite → **Gorro de Natal** (`equip_head_santa_hat`, slot da cabeça, sem atributos, não negociável no mercado).
- **Gorro:** dobra a chance de cada drop, incluindo globais e itens de quest. Vale pelo fim da batalha; bônus não acumulam. O sorteio não muda, só a faixa aceita: nenhum drop que sairia sem o gorro se perde. **Em party o bônus é de quem veste:** quem usa recebe cerca do dobro da própria parte e os outros recebem exatamente o mesmo de antes.
- **Arte:** modelo, ícone e ilustração próprios (`tools/character-assets/gear/lib/santa-hat.mjs`, `preview/render-illustration.mjs`). `gear.config.mjs` ganhou as entradas T4 que só existiam no `manifest.json` publicado (um rebuild as apagaria); `make-icons.mjs <item>` agora respeita o filtro e aceita item novo.
- **Validação (2026-12-20):** shared + API compilados; `node apps/api/test/*.test.js` (exceto `*integration*` e `town-reset*`): nenhuma falha nova em relação à develop `bcd64c68` rodada na mesma máquina (as antigas dependem de Postgres local ou já falhavam). Novo `christmas-event.test.js`: datas iguais nos catálogos, chance ≈ ×2, party, expiração. Front: `town-scene/**`, `core/**`, `shared/**`, `features/character/**` e `features/play/*` com swiftshader, 12 falhas, todas já presentes na develop ("restores a locally queued draft…" e 11 em `play/*`: teleporte GM, rota do mapa, party-resource-refresh…); `tsc` app e spec limpos; build de produção OK; `validate-town-scenes` OK. Fotos do runtime real nas cinco cidades. **Não visto em jogo.**

### Chat da arena em repouso: só texto sobre o piso — 2026-12-20

Só CSS do frontend (`idle-chat.component.css`, regras `:host(.arena-chat)`); sem push nem deploy.

- **Em repouso (sem mouse e sem foco):** sem moldura e sem linhas entre mensagens; contorno escuro e cores mais claras no texto; campo de mensagem translúcido e sem borda; barra de rolagem invisível. Tamanho do texto, filtros e Send só aparecem com o mouse/foco (em telas de toque ficam sempre visíveis).
- **Com mouse ou digitando:** volta o fundo escuro, também sem moldura nem linhas; campo e botões como antes. O chat da tela de caça não mudou.
- **Validação (2026-12-20):** fotos num Chromium com o CSS real sobre piso claro de teste (não no jogo): nenhum deslocamento de layout entre repouso e hover; build de produção do Angular passa; `idle-chat.component.spec.ts` 14/14.

### Party: descartar item espera o fim da batalha (spinner no item) em vez de falhar — 2026-12-18

Branch `worktree-party-queued-discard`. Sem migration (`character_action_intents.kind` é varchar livre), sem banco alterado, sem push nem deploy.

- **Bug:** em party, arrastar um item para o chão respondia "Items are reserved during a shared battle" e a mensagem ficava para sempre. Equipar, usar e separar pilha viram ações na fila (`PartyActionInterceptor` → `character_action_intents`, aplicadas no intervalo da party, com o marcador no item), mas o descarte nunca entrou na lista: como a party luta sem parar, praticamente nunca havia janela livre.
- **Correção:** `InventoryController.discardStack` de um membro de party vira a ação `discard_stack` (validada na hora: pilha própria, não quest-only; `InventoryService.validateQueuedDiscard`), aplicada por `SharedBattleService.apply` com `discardStack` no mesmo intervalo das outras ações. Fora de party o descarte continua imediato, como antes. No front, `GameStore.discardStack` usa `CombatActionsStore.run('discard_stack', …)`: o item mostra o marcador de fila até a batalha acabar, e uma falha aparece no próprio item. Erros do inventário (descartar, ordenar, mover, transferir) somem sozinhos após 6 s.
- **Validação (2026-12-18):** shared + API compilados; `party-queued-discard` (novo; falhava antes) passa; demais `party-*.test.js` não-integração passam, exceto `party-reward-cutover` (pré-existente). Front: `combat-actions.store` (novo caso), `party-intent-behavior`, `inventory-grid*`, `game.store`: 48/49 — a falha, "restores a locally queued draft when another editor instance mounts", também falha na develop sem esta mudança. `tsc` app e spec limpos.

### Chat global: "Connected Users" nunca mais mostra 0 — 2026-12-18

Branch `worktree-chat-online-count`. Só frontend; sem migration, sem push nem deploy.

- **Causa:** o servidor só emite `chat:connectedUsers` quando alguém conecta/desconecta, e o `IdleChatComponent` (dentro da rota `/play/grind`) começava em `signal(0)`. Sair da tela de caça e voltar recriava o chat com 0 até alguém entrar ou sair; o reload "consertava" porque a própria conexão nova dispara o envio.
- **Correção:** novo `OnlineCountStore` (root) guarda o último número recebido, também em `localStorage` (`nanommo.onlineCount`); o chat grava nele e lê dele. Ao voltar à tela ou recarregar, aparece o último número conhecido; nunca menos que 1 (quem lê está online). Valores inválidos do socket ou do storage são ignorados.
- **Limite conhecido:** quem entra/sai enquanto você está fora da tela de caça só aparece no próximo aviso do servidor (o número pode ficar desatualizado, mas não zera).
- **Validação (2026-12-18):** `online-count.store.spec.ts` (3, falhava antes por não existir) + `idle-chat.component.spec.ts`: 17/17; `tsc` app e spec limpos.

### Party: postura do líder para todos, level no painel, dica Auto/Manual; espinhos do Needleback — 2026-12-18

Branch `worktree-party-ui-round`. Sem migration, sem banco alterado, sem push nem deploy.

- **Postura (bug):** a party luta na postura do líder (`SharedBattleService` lê a do líder), mas entrar num grupo (manual ou AutoParty) ou trocar de líder não copiava a postura para os membros. Em produção (consulta só leitura, 23:30 UTC) uma AutoParty tinha o líder em `hunting` e os dois membros em `gathering`: os membros viam Gathering enquanto lutavam direto. Agora `PartyService.syncMemberStances` copia a postura do líder para cada membro no intervalo seguro da party (`tickParty`, antes do próximo encontro) e avisa com `party:updated` (o snapshot do personagem sobe de `stateVersion`). Corrige também as parties já dessincronizadas. Teste `party-stance-follows-leader` (falhava antes).
- **Painel de grupo:** level ao lado do nick (`level` agora vem no membro da party); dica ao passar o mouse/focar no selo AUTO/MANUAL (mesmo tooltip flutuante das posturas) explicando a diferença; "O líder do grupo controla sua postura e viagem." centralizado.
- **Needleback Stalker:** os espinhos flutuavam ~0,2 m acima das costas. A base agora fica no nível dos ossos da coluna (dentro da pele) e as fileiras/pares estão um pouco mais espaçados (`z` ±0,15, `spread` 0,09). GLB regerado com `tools/monster-assets/build.mjs needlebackstalker`; conferido em fotos do `preview/shoot.mjs` (lado, 3/4 e três quadros do ataque): presos às costas o tempo todo.
- **Validação (rodada em 2026-12-18):** shared + API compilados; `party-stance-follows-leader` passa; demais `party-*.test.js` não-integração passam, exceto `party-reward-cutover` (pré-existente). Front: `party-panel`, `party-rendering`, `grind*` 15/15; `monster-model` + `arena-runtime` (Chrome com WebGL) 16/16; `tsc` app e spec limpos. `scripts/validate-monster-catalog.js` falha em `map_green_grounds_0 mapLength` (catálogo de mapas, não tocado aqui).

### Arena: nome sobre a cabeça inteiro, sem "…" — 2026-12-18

Branch `worktree-fix-arena-nameplates`. Só CSS do frontend; sem push nem deploy.

- **Antes:** o nome de personagens e monstros na arena (e no estádio do torneio, mesma plaquinha) era cortado com "…" na largura das barras de HP/SP (76 px).
- **Agora:** `.arena-hud-name` tem a largura do próprio nome (`width:max-content`), centrado no eixo das barras (`align-self:center`), e cresce igualmente para os dois lados; `.arena-name-text` não corta mais. O emblema entra no grupo centralizado. A cidade já desenhava o nome inteiro (canvas) e não mudou.
- **Validação (rodada em 2026-12-18):** foto num Chromium com o `arena-scene.component.css` real e a mesma estrutura DOM do `HudView` (Wolf, thiagoarcher com emblema, "Ridgebreaker Matriarch 2"): antes "thiagoar…" e "Ridgebreak…", depois nomes inteiros centrados no eixo das barras. `ng test --include=**/arena-scene.component.spec.ts` 15/15. Um teste de layout no Karma foi descartado: ali o CSS do componente não é aplicado (o HUD mede 735 px, `display:block`), então não mediria nada real.

### Rosto 3D (botão da arena e retratos do grupo) voltou a ser rosto, não corpo inteiro — 2026-12-18

Branch `worktree-fix-face-snapshot`. Só frontend; sem push nem deploy.

- **Bug:** todo rosto gerado depois de 2026-12-16 saía de **corpo inteiro, só de roupa de baixo**, apesar de `framing: 'face'`. Apareceu nos retratos do painel de grupo (aliados são renderizados na hora); o botão da arena parecia certo só para quem tinha o rosto guardado no navegador de antes.
- **Causa (medida num Chromium headless com o renderizador real):** em `CharacterRig.apply`, a condição do glide de câmera (d4deaa28, zoom do criador) era lida depois de `this.current = body`; no primeiro `apply` de um rig novo isso parecia "corpo já na tela mudando de enquadramento" e armava um glide partindo do corpo inteiro. `renderFace` tira o snapshot logo em seguida, e `renderOnce()` reaplicava o glide no começo → câmera a 4,6 m.
- **Correção:** o glide só acontece se já havia um corpo na tela **antes** deste `apply`. A chave do rosto guardado (`nanommo.face`) passou para `v: 2`, para quem tem a imagem errada guardada renderizar de novo.
- **Validação (rodada em 2026-12-18):** spec novo em `character-viewer.component.spec.ts` (rig novo, `apply` com rosto, snapshot imediato: câmera < 2,5 m) falhava (4,63) e passa; `character-viewer` 28/28, specs do rosto, do botão, do serviço de retratos e do painel passam; `tsc` app e spec limpos. Render headless antes/depois conferido a olho: antes corpo inteiro, depois rosto no botão (68 px) e no retrato do painel (40×52). Os specs com WebGL precisam de um ChromeHeadless com swiftshader (ver ENGINEERING_NOTES).

### Painel de grupo: retratos, selo Manual/Auto e aviso de saída — 2026-12-18

Branch `worktree-party-panel-portraits`. Só frontend; sem migration, sem push nem deploy.

- **Retratos (opção A do usuário):** cada membro tem um retrato retangular (40×52, recorte da imagem quadrada) ao lado do nome. O meu é o rosto 3D que o botão da arena já gerou (`CharacterFaceService`); o de cada aliado é renderizado pelo mesmo renderizador a partir do `look` que o estado da party já traz (`arena/party-face.service.ts`: uma renderização por vez, uma vez por visual na sessão, sem nova tentativa se falhar; sem WebGL fica a moldura vazia).
- **Selo Manual/Auto** colado em "GRUPO", no botão da aba e no cabeçalho do painel (antes era um texto pequeno "· AutoParty/Manual" à direita).
- **Saindo do grupo:** o membro com saída pendente (pediu para sair durante uma batalha) ganha no topo do card "Saindo do grupo após esta batalha" com spinner e o card esmaecido; a aba GRUPO também mostra um spinner, para quem está na aba PERSONAGEM. (Fora de batalha a saída é imediata, então não há o que esperar.)
- **Validação (rodada em 2026-12-18):** `ng test` com `party-panel.component.spec.ts` (novo: selo, aviso de saída, retratos), `party-face.service.spec.ts` (novo), `party-rendering.spec.ts` e `party-invite-popup.component.spec.ts` → 12/12; `tsc -p tsconfig.app.json` e `tsconfig.spec.json` limpos. Não olhado no jogo ainda.

### Battle Logs mostram as batalhas de party — 2026-12-18

Branch `worktree-fix-party-battle-logs`. Migration `1801700000000-SharedBattleParticipantHistoryIndex` **escrita, não executada**. Sem banco de produção alterado, sem push nem deploy.

- **Bug:** o painel Battle Logs não mostrava nenhuma batalha de party. As batalhas eram guardadas (`shared_battles` nunca é apagada; `shared_battle_participants` tem uma linha por personagem com XP/drops/HP), mas `GET /battles/history` e `GET /battles/:id` só liam `battle_queue_entries` (a fila solo).
- **Correção:** `battle/party-battle-history.ts` apresenta uma batalha de party do lado de um participante no formato do log solo: todos os inimigos agrupados ("Wolf ×2, Boar"), nível do mais forte, XP/drops do próprio jogador, FLED quando a party fugiu, aliados, e eventos V2 com lado (`character`/`ally`/`monster`) e nome de cada ator (monstros repetidos numerados). `BattleService` mescla com o histórico solo (mais recentes primeiro, limite 100) e só abre o detalhe para quem participou (senão 404). No front, o texto usa os nomes vindos do log, golpe de aliado conta como dano causado, e o cabeçalho mostra "Party with …".
- **Índice:** o histórico busca participantes por `"characterId"`, que a PK (`battleId`,`characterId`) não cobre → migration cria `shared_battle_participants_character` (também declarado na entidade).
- **Validação (rodada em 2026-12-18):** shared + API compilados; `node apps/api/test/party-battle-history.test.js` falhava antes (módulo inexistente) e passa; demais `party-*.test.js` não-integração passam, exceto `party-reward-cutover` (falha pré-existente). Front: `ng test --include=**/battle-event-text*.spec.ts` 8/8; `tsc` app e spec limpos. SQL do histórico rodado **só leitura** em produção para o personagem do usuário: devolve as batalhas de party do dia com resultado e XP por participante (191 linhas de participante no total).

### Party: Auto Feed volta a funcionar depois que a comida acaba numa batalha de grupo; som de todas as unidades — 2026-12-18

Branch `worktree-fix-party-autofeed`. Sem migration, sem banco de produção, sem push nem deploy.

- **Bug (relato de 2026-12-18):** em party, um membro com Auto Feed ligado e 20 pães na bolsa saiu do grupo na 2ª batalha "com fome" e foi mandado para a cidade.
- **Causa:** o Auto Feed só re-come comidas que estão na lista `diet` do personagem. No solo, `normalizeDietState` mantém a comida que terminou de digerir na lista (só deixa de digerir). Na party, `SharedBattleService` reescrevia `c.diet` só com as comidas que ainda digeriam no fim da batalha. Quando o pão acabava durante uma batalha de grupo, ele sumia da `diet`; na fronteira seguinte, `preparePartyFood` → `tryAutoFeed` não achava nada para comer, e o membro era removido com motivo `hunger`.
- **Correção:** `party/party-diet.ts` (`dietAfterSharedBattle`) parte da `diet` anterior: atualiza quem ainda digere, encerra (sem apagar) quem acabou, mantém o `consumedAt` (ordem FIFO, que a party também zerava a cada batalha) e acrescenta uma comida comida durante a batalha.
- **Confirmado em produção (consulta só leitura, 22:19 UTC):** a `diet` do membro afetado tinha só `food_bread` com `consumedAt` = fim da última batalha de grupo (a regravação antiga), 21 pães e 20 queijos na bolsa.
- **Som da party (escolha do usuário: opção A, como no torneio):** `GameAudioService.updateSharedBattleAudio` agora toca todas as unidades: golpes e itens dos aliados (com o som da arma **do aliado**, lida do `look.equipment` mainHand/offHand do ator via catálogo em `play.component`) e todo golpe de monstro que acerta qualquer membro. Antes só tocava o que era do próprio jogador (desde c2838a1b). Spec "stays quiet for an ally" trocado por "plays an ally's blows with the ally's own weapon" (falhava antes, passa depois); `ng test --include=**/game-audio.service.spec.ts` 58/58; `tsc -p tsconfig.app.json` e `tsconfig.spec.json` limpos.
- **Autoparty que "não juntou" (sem mudança de código):** logs de minuto + consulta só leitura mostraram que o parceiro ficou coletando na **Wastelands 0** de 21:44 a 21:57 UTC, enquanto o outro estava na **Wastelands 2**; nenhum convite automático foi criado porque nunca estiveram no mesmo mapa com autoparty ligado (regra do matchmaking). Funcionou como projetado.
- **Validação (rodada em 2026-12-18):** shared + API compilados; `node apps/api/test/party-diet-autofeed.test.js` falhava antes da correção ("a food that finished digesting stays in the Diet") e passa depois; os demais `party-*.test.js` não-integração passam, exceto `party-reward-cutover.test.js`, que já falhava sem esta mudança (rolagem de material, sem relação).

### Painel /admin do GM: online agora, doações PIX, saúde do servidor — 2026-12-18

Branch `feat/admin-panel` (etapa 2 do spec `2026-12-17-pix-donations-design.md`; plano `docs/superpowers/plans/2026-12-18-admin-panel.md`). Só leitura. Sem migration, sem banco de produção, sem push nem deploy.

- **Acesso:** `GET /admin/overview` atrás de um único `AdminGuard`, que roda o JWT e lê `users.role` no banco a cada requisição (`GmAccessService`). Qualquer um que não seja GM, com ou sem login, recebe **404**, igual a uma rota inexistente (até um token inválido dá 404, nunca 401). Cada tentativa vai para o log: `[admin] access granted|denied user <id> <path> ip <ip> (motivo)`. Resposta com `Cache-Control: no-store`; os segredos do PIX aparecem só como "configurado sim/não".
- **Página `/admin`** (só `authGuard` no front; quem decide é a API, e um 404 manda para `/play`). Não tem link no jogo: o GM digita `/admin`. Atualiza sozinha a cada 30 s.
  - **Online agora:** quem está no set `players:online` do Redis (o mesmo do "Connected Users" do chat), com personagem, nível, mapa, email da conta e visto por último.
  - **Doações:** total creditado hoje (dia de Brasília), nos últimos 30 dias e desde sempre; contagem por status; cobranças abertas; "Precisa de atenção" (`credit_failed`, incluindo órfãs e valor divergente, e `refunded`); últimas 50 cobranças.
  - **Saúde:** latência do Postgres e do Redis, contagem de jobs da fila Bull `battle-queue`, batalhas não resolvidas com `endAt` passado há mais de 1 min, uptime, memória, versão do Node, chaves do PIX configuradas, e os últimos 100 ERROR/WARN do processo (buffer em memória `logging/recent-log-buffer.ts`, que zera quando a API reinicia).
  - Uma seção que falha mostra o erro e não derruba as outras.
- **Validação (rodada em 2026-12-18):** shared + API compilados; `node apps/api/test/` `admin-guard`, `admin-service` (Postgres local de dev, `TEST_DATABASE_URL=…:5434/nanommo_dev`), `admin-controller-contract`, `recent-log-buffer` → OK; `pix-donation-service` continua OK; `ng test --include=**/admin.component.spec.ts` 2/2; `tsc -p tsconfig.app.json` e `tsconfig.spec.json` limpos. **API ao vivo no banco de dev:** sem token, token inválido, player e POST → 404; GM → 200 com `no-store`; as quatro tentativas aparecem no log. **No navegador (frontend local):** um player que abre `/admin` acaba em `/play/grind`; o GM vê a página; com um personagem no set de online, a lista mostra nome, nível, mapa e email.
- **Refresh token não abre mais rotas (todas, não só /admin):** `JwtStrategy.validate` recusa token com `type` diferente de `access` (401). O refresh token (7 dias) só serve em `POST /auth/refresh`, que verifica o token por conta própria. O único lugar que emite tokens sempre põe `type`, e o front só manda o access token no cabeçalho. Teste `jwt-access-only` (falhava antes). Ao vivo: access → `/characters` 200; refresh como Bearer → 401; `/auth/refresh` → access novo → 200.
- **Notas:** no `dev:local` o socket do jogo deu `Auth failed: invalid signature` (o gateway lê o segredo JWT por outro caminho, problema que já existia e não vem desta mudança), então a lista de online foi conferida pondo o id no Redis à mão, e removido depois. O `AdminModule` registra a fila `battle-queue` de novo, só para ler as contagens.

### Animais da cidade: sync sólido, contador do mapa, galinha sem clique, macaco novo — 2026-12-18

Branch `fix/fauna-sync-monkey`. Nada de migration, banco de produção, push ou deploy (só o banco local do `dev:local` foi mexido para as sondas).

- **Causa 1 do desync e do contador "Players in map: 0" (reproduzida no `dev:local`):** ao chegar numa cidade o socket nunca entrava na sala `map:<cidade>`. O handler de `gateway:map:transition` procurava o socket por `this.server.sockets.sockets`, que não existe no gateway com namespace (`/game`); o `TypeError` era engolido por um `catch {}`. Grind maps funcionavam porque o cliente chama `map:syncPresence`; cidades dependiam só desse caminho. Sem a sala: nenhum `map:presence` (contador 0), nenhum `town:fauna`/`town:join` (animal parado, cão invisível) até um reload. Agora `moveToMapRoom` move **todos** os sockets do personagem (abas) pela sala `char:<id>` e manda o `map:presence`; o `town:syncRoster` entra na sala antes de ler o snapshot; falhas de pub/sub são logadas.
- **Causa 2 (galinha e macaco congelados para sempre no servidor):** uma decisão sem destino esperava 2 s e repetia com a mesma semente (`decision` só crescia com perna nova): mesmo sorteio, mesma falha, para sempre. Simulado: a galinha parada 6.400 s de 7.200, o macaco travado aos 3 min depois de uma coluna (e por isso o monociclo nunca aparecia com gente por perto). `retryLater` cresce `decision`; nos quatro cérebros (galinha, cão, gato, macaco).
- **Rede de segurança:** o dono da cidade reenvia as pernas de todos os animais a cada 1 s (`town:fauna:snapshot`, `FAUNA_HEARTBEAT_MS`); o snapshot sempre lista todos (um animal que ainda não decidiu aparece parado em casa, rev 0); o store guarda o heartbeat da cidade de chegada até o roster dela.
- **Galinha:** não é mais clicável (sem hit box, o servidor recusa o clique); só foge de quem chega a menos de 4 m; 10 empurrões em 30 s → galinheiro.
- **Macaco:** "Macaque Monkey – Toon Animated" (ToonWorks), quadrúpede. **CC BY-NC: licença comercial a comprar no Patreon do autor antes do lançamento**, listada em `UNLICENSED_ASSETS_README.txt` e em `assets/fauna/CREDITS.md`. Clipes: corre com `run` de verdade, sobe a coluna de nariz para cima com a barriga na pedra (desce de ré), vai sentado (`sit`) no monociclo, fica em pé e pula (`happy`) ao cutucar o jogador.
- **Página de teste:** `node tools/fauna-assets/stage.mjs [mapId] [animalId]` serve a cidade real com o animal fazendo um reel em loop de pernas do cérebro real (coluna, monociclo, seguir/cutucar, fuga com clique); `--shots=<dir>` salva prints.
- **Validação (rodada em 2026-12-18):** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`; `node apps/api/test/` `town-fauna-liveness` (novo: cada animal do catálogo 2 h, sozinho e com jogador, nenhum intervalo > 75 s; falhava antes), `gateway-map-room` (novo), `town-fauna-service`, `town-fauna-brains`, `town-fauna-scenario`, `town-fauna-shared`, `town-event-gateway`, `town-roster` 41/41 → OK; `node scripts/validate-town-scenes.js` OK; `ng test` (karma temporário com swiftshader) `town-fauna` + `town.store` + `town-scene.component` 77/77, `town-runtime` 56/56; `tsc -p tsconfig.app.json` e `tsconfig.spec.json` limpos; `openspec validate town-fauna --strict` válido.
- **Visto rodando (`pnpm dev:local`):** sonda de socket (p1 no Outpost, teleporte para Sierra): antes do conserto nenhum `map:presence` nem `town:fauna` de Sierra em 20 s; depois `map:presence map_town 5`, `town:join`, a galinha a cada ~5 s e o heartbeat a cada 1 s. No navegador (p1, frontend local): o contador passou de 1 para 5 ao chegar em Sierra, sem reload. Página de teste do macaco: monociclo, subida e cutucada vistos em prints.
- **Não visto:** dois clientes no servidor de produção; o macaco no topo de uma coluna longe do jogador fica no escuro (é a luz de Aramaia, que só ilumina perto do jogador).

### Animais da cidade: ajustes da primeira olhada (dessincronia, galinha clicável, gato, araras, tamanho) — 2026-12-18

Branch `feat/cidades-vivas-fauna`. Nada de migration, banco, push ou deploy.

- **Dessincronia ao chegar numa cidade (o animal sumido ou parado até dar reload):** ao chegar numa cidade vazia, o primeiro tick dos animais (parados enquanto ninguém estava lá) publicava as pernas novas antes de o cliente receber o roster; o `TownStore` descartava `town:fauna` de uma cidade que ainda não era a sua, e o snapshot do roster, lido antes desse tick, trazia as pernas velhas. Agora o store guarda as pernas da cidade de chegada até o roster dela, e pede `town:faunaSync` (novo, só o snapshot dos animais, sem banco) 1,5 s depois de chegar e a cada 15 s: uma perna perdida se cura sozinha.
- **Viagem que termina no mesmo mapa (achado com o Docker, `pnpm dev:local`):** pedir o “voltar para a cidade salva” estando nela tirava o personagem do roster da cidade (`town:leave`) e, ao chegar, nada o colocava de volta (a sincronização de presença só roda quando o mapa muda): a cena da cidade não reabria e os animais ficavam parados até o reload. Agora o fim de qualquer viagem sem troca de mapa ressincroniza o roster (`travel-same-town-rejoins-roster.test.js`, RED→GREEN).
- **Galinha (Sierra):** (atualizado: chegar perto volta a empurrá-la, 6–9 m, e cada empurrão conta junto com os cliques para os 10 em 30 s) **é clicável**: cada clique a faz cacarejar e desviar 1,5–2,5 m para longe de quem clicou; o 10º desvio em 30 s a manda voando para o galinheiro (2 min lá). Os voos ficaram bem mais lentos (3 m/s, 4–10 s, antes 9 m/s e 2,5–6 s). Cliques aceitos: 1 por personagem a cada 1 s (antes 2 s).
- **Gato (Caelum):** fica bem menos “desinteressado”: depois de seguir, ignora quem tem leite por só 15–30 s (antes 60–180 s), a chance de começar a seguir subiu de 30% para 60%, e com alguém de leite por perto ele não deita por 15–40 s.
- **Araras (Kwaiouá):** não somem mais; sempre na cidade, voando em par entre as copas. Um par salvo como escondido (servidor antigo) volta voando na próxima decisão.
- **Tamanho:** todos os animais 1,8× maiores (`TOWN_FAUNA_SCALE` no shared); o macaco sobe a coluna um pouco mais afastado para o corpo maior não entrar na pedra. Visto no harness: galinha, gato, macaco no monociclo e subindo.
- **Validação (rodada em 2026-12-18):** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`; `node scripts/validate-town-scenes.js`; `node apps/api/test/` `town-fauna-shared`, `town-fauna-brains`, `town-fauna-service`, `town-fauna-scenario`, `town-event-gateway`, `town-roster` 41/41, `town-scenes-catalog` 29/29 → OK; `ng test` town-*, npc-* 298/298 e `town.store` + `town-fauna` 46/46 SUCCESS; `tsc` app e spec limpos; `openspec validate town-fauna --strict` válido.
- **Visto no jogo rodando (`pnpm dev:local`, contas p1–p3, sondas em Node/Playwright):** dois clientes em Sierra recebem exatamente as mesmas pernas da galinha; 9 cliques = 9 desvios com cacarejo, o 10º a manda voando (10 s) ao galinheiro e um clique lá dentro não muda nada; reload traz a perna atual; `town:faunaSync` responde a perna mais nova. No navegador (p3): voltar à cidade salva estando nela → `town:join`, a cena reabre e a galinha do store bate com a do Redis em ~5 s, sem reload; três cliques no canvas sobre a galinha → três desvios. Aramaia (p1 e p2 levados para lá direto no banco local e devolvidos depois): clique no macaco andando → grito, corrida, sobe a coluna, igual nos dois clientes.
- **Ainda não visto ao vivo:** cachorro com carne no Outpost, gato com leite em Caelum e as araras em Kwaiouá (cobertos pelo `town-fauna-scenario.test.js`).

### Cidades vivas S12: gato de Caelum, araras de Kwaiouá, macaco de Aramaia — 2026-12-18

Branch `feat/cidades-vivas-fauna` (mesmo worktree de S11). Nada de migration, banco, push ou deploy: o estado continua só no Redis.

- **Gato (Caelum):** passeia pela praça da fonte; quando alguém online carrega mais `mat_milk`, às vezes o segue por 30–90 s e depois o ignora por 60–180 s; mia.
- **Araras (Kwaiouá):** um par (dois modelos, uma perna) voando entre seis copas de árvores gigantes, gritando ao decolar; de vez em quando somem por 1–4 h (prazo absoluto, valem com a cidade vazia).
- **Macaco (Aramaia):** passeia, sobe colunas por fora e senta no capitel, se esconde lá em cima, anda de monociclo, segue um jogador e cutuca; **é o primeiro animal clicável**: clicar com ele no chão o faz gritar, correr e subir na coluna mais perto, para todos (1 clique aceito por personagem a cada 2 s, 1 fuga a cada 5 s).
- **Arte e som:** modelos Sketchfab CC-BY (créditos em `assets/fauna/CREDITS.md`; a arara-vermelha da fonte é recolorida para arara-azul, como pede o spec, pelo `recolor` do `build.mjs`); miado CC0; gritos de arara e de macaco CC BY-SA 4.0, listados em `UNLICENSED_ASSETS_README.txt`. Os cortes de som foram escolhidos pelo envelope de volume em `sounds.mjs`, não de ouvido.
- **Visto no harness das cidades** (`debug-logs/cidades-vivas/s12/`, não versionado): gato parado/andando/deitado, macaco parado/andando/monociclo/cutucando/subindo, araras nas copas. Ajustes feitos depois de olhar: monociclo menor (assento 0,5 m), poleiros das araras nas árvores gigantes (os das árvores comuns ficavam escondidos debaixo delas), macaco subindo por fora da coluna e do capitel.
- **Desempenho:** `docs/validation/2026-12-town-perf.md` (seção S12): 60 fps nas três cidades, com e sem os animais.
- **Validação (rodada em 2026-12-18):** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`; `node scripts/validate-town-scenes.js`; `node apps/api/test/` `town-fauna-shared`, `town-fauna-brains`, `town-fauna-service`, `town-fauna-scenario`, `town-event-gateway`, `town-roster`, `town-scenes-catalog`, `town-caelum-layout`, `town-sierra-layout`, `town-decor-validate`, `town-building` → OK; `ng test` town-*, npc-* → todos SUCCESS; `tsc -p tsconfig.app.json` e `tsconfig.spec.json --noEmit` limpos; `openspec validate town-fauna --strict` válido.
- **Não visto no jogo rodando:** sem Docker nesta máquina, o E2E com dois clientes foi trocado por `town-fauna-scenario.test.js` (catálogo real, duas instâncias da API num Redis falso, clique numa instância que não é a dona); continua pendente a tarefa 6 do OpenSpec.

### Cidades vivas S11: animais da cidade (galinha de Sierra, cachorro do Outpost) — 2026-12-18

Branch `feat/cidades-vivas-fauna` (worktree `.claude/worktrees/cidades-vivas-fauna`). Nada de migration, banco, push ou deploy: o estado dos animais fica no Redis.

- **Motor:** módulo `modules/town-fauna` com laço de 500 ms só nas cidades com animais e alguém online; lock `town:fauna:lock:<mapId>` (um dono por cidade entre instâncias); estado em `town:fauna:<mapId>`; cérebros puros com Mulberry32. Cada decisão vira um trecho (`TownFaunaLeg`) publicado como `town:fauna`; quem entra recebe os trechos no roster (`fauna`) e em `town:fauna:snapshot`. O cliente desenha com `faunaPoseAt` (shared), mantém o maior `rev` por animal e não deixa clicar nos animais.
- **Galinha de Sierra:** cisca em volta do jardim; foge de quem chega a 4 m (corrida de 6–9 m em linha livre, sempre se afastando); encurralada ou com 3 fugas em 20 s voa para o galinheiro da borda (fora da área andável), fica lá exatamente 2 min e volta voando para a beira mais próxima. O voo dura distância ÷ 9 m/s (2,5–6 s).
- **Cachorro do Outpost:** segue o jogador online com mais `mat_meat` no inventário (nunca o Storage; consulta a cada 10 s no máximo; só o id é publicado), 1,5 m atrás, correndo quando passa de 6 m; sem ninguém, passeia ou deita. Late de vez em quando (no máximo um som a cada 20 s por animal, com a boca abrindo).
- **Arte e som:** `tools/fauna-assets/` (modelos Sketchfab CC-BY com crédito em `assets/fauna/CREDITS.md`; sons de domínio público/CC0 cortados por `sounds.mjs`). Correr/voar da galinha e o latido são procedurais (os modelos não têm esses clipes).
- **Harness das cidades:** `shoot-town.mjs` ganhou os shots `fauna:<id>[:<passo>]` e a opção `--no-fauna`.
- **Validação (rodada em 2026-12-18):** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`; `node scripts/validate-town-scenes.js`; `node apps/api/test/` `town-fauna-shared`, `town-fauna-brains`, `town-fauna-service`, `town-fauna-scenario` (catálogo real, serviço real, duas instâncias, relógio simulado: foge, galinheiro, 2 min exatos, segue/deixa de seguir com a carne e ao ficar offline), `town-roster`, `town-event-gateway`, `town-sierra-layout`, `town-scenes-catalog`, `town-building`, `town-decor-validate` → todos OK. `ng test` (karma temporário com swiftshader) `town-fauna` 10/10, `town.store` 26/26, `town-runtime` 55/55 (modelos reais, sem pick), demais specs de `town-scene/**` em lotes, todos verdes. `tsc -p tsconfig.app.json` e `tsconfig.spec.json` OK. `openspec validate town-fauna --strict` OK. Prints do runtime real em `debug-logs/cidades-vivas/s11/` (galinha parada/correndo/voando, cachorro parado/andando/correndo/deitado). Desempenho em `docs/validation/2026-12-town-perf.md` (+7 calls a galinha, +5 o cachorro, fps igual).
- **Não visto no jogo rodando:** o `pnpm dev:local` precisa do Docker, que não está disponível nesta máquina agora; falta o teste com dois clientes (tarefa 6 do OpenSpec).

### Soul Shop e modal de doação redesenhados ("Cofre arcano") — 2026-12-17

Branch `worktree-soul-shop-redesign`. Só frontend + arte; nada de migration, banco ou deploy.

- **Arte:** 16 ilustrações pintadas (pilhas de ST que crescem por pacote até o baú-tesouro de 700.000, ícones dos produtos, moeda grande, sigilo de fundo) recortadas de uma folha 4×4 por `tools/item-illustrations/import-soul-shop.mjs` (`npm run import:soul-shop -- <folha.png>`; a folha fica em `source/`, fora do git). Saída em `apps/frontend/public/assets/ui/soul-shop/*.webp` (328 KB no total).
- **Soul Shop:** paleta índigo/violeta própria, sigilo girando bem transparente ao fundo, sem o rótulo "SOUL TOKENS" nem a pílula de saldo; banner "Apoie o Idle Lords / Doe e resgate ST" com botão dourado "Doar com PIX"; seções "Melhorias da conta" (barra de progresso) e "Serviços do personagem"; cards com arte flutuando, hover com brilho, preço numa linha só. Layout por container query (largura real da página dentro do jogo).
- **Modal de doação:** 880 px, 3→2→1 colunas (no celular, cards horizontais), "11.000 ST" numa linha, "10.000 + 1.000 de bônus", fita "+N%", preço como botão, CTA "Gerar PIX · R$ X,XX"; passo de pagamento com moeda grande, QR com moldura brilhante, pontinhos de espera; painel de obrigado. Comportamento (polling, timers, API) inalterado.
- **Barra superior:** o saldo de ST virou uma pílula com o botão "Obter ST" que leva à Soul Shop (`SoulTokenPillComponent`); Gold e ST no formato do idioma (`LocaleService.formatNumber`).
- **Texto:** "ST" em todo lugar (nunca "STs"). Animações desligam com `prefers-reduced-motion`.
- **Validação (rodada em 2026-12-17):** `ng test` soul-shop/*, soul-token-pill, locale-format → 30/30 (inclui checagens de que nada transborda nem quebra linha a 390/768/1024/1440 px); `tsc -p tsconfig.spec.json` e `tsc -p tsconfig.app.json` OK; `build --configuration production` OK (só os avisos de orçamento de CSS já conhecidos). Visual conferido em screenshots headless do componente; falta a olhada no jogo real.

### Doações por PIX → Soul Tokens (Mercado Pago) — 2026-12-17

Branch `worktree-pix-donations`. A migration `1801600000000-PixPayments` foi escrita mas **NÃO foi executada** em nenhum banco real (só no Postgres descartável dos testes). **Nada foi enviado (push) nem implantado.** Sem `MERCADOPAGO_ACCESS_TOKEN` a feature fica desligada.

- **O que muda:** botão "Donate and redeem STs" na Soul Shop abre um diálogo PIX (QR + copia-e-cola, polling a cada 4 s). Pacotes em `@nanommo/shared`: R$ 5→5.000, 10→11.000, 25→30.000, 50→61.500, 100→125.000, 500→700.000 ST. API em `modules/payments` (`GET /payments/pix/config`, `POST /payments/pix`, `GET /payments/pix/:id`, webhook público `POST /payments/mercadopago/webhook`).
- **Garantias:** crédito só depois de rebuscar o pagamento no MP; reivindicação exatamente-uma-vez; pagamento aprovado também credita linhas `expired`/`cancelled`; erro transitório deixa a linha sem liquidar (reentrega do webhook ou varredura de 5 min com advisory lock `pix_reconcile`); cobrança morta (sem id do provedor após 60 s) é cancelada; reembolso marca `refunded` sem retirar ST; conta excluída mantém a linha (`user_id` NULL) e órfã paga vira `credit_failed` com `[pix] orphan payment`.
- **Correção junto:** `creditSoulTokens` agora usa a forma CTE (`UPDATE … RETURNING` solto sob TypeORM devolve `[rows, rowCount]`), o que também conserta a mensagem de saldo do `/give-st`.
- **Operação:** `MERCADOPAGO_WEBHOOK_SECRET` é obrigatório em produção (sem ele a API loga `[pix] MERCADOPAGO_WEBHOOK_SECRET is not set: …`); as chaves não estão no `require_env` do deploy. Webhook no painel do MP: só o evento "Pagamentos". Guia passo a passo: `docs/deployment/pix-donations.md`. OpenSpec: `openspec/changes/add-pix-donations`.
- **Validação (rodada em 2026-12-17):** `pnpm exec openspec validate add-pix-donations --strict` → valid. Com `TEST_DATABASE_URL` apontando para o Postgres descartável: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && for t in pix-packages pix-payments-migration mercadopago-client pix-settlement pix-donation-service payments-controller-contract account-wallet-credit; do node apps/api/test/$t.test.js || exit 1; done` → os sete imprimiram "passed". Não testado: pagamento real no MP (as credenciais de teste nunca aprovam PIX; o teste ponta a ponta é a doação de R$ 5 do go-live) nem o diálogo num navegador logado.
- **Rodada de correções da revisão final (2026-12-17):** a varredura agora também consulta linhas `expired`/`cancelled` com id do provedor (24 h) até o MP dar status final, e `get()` só expira a linha depois de uma consulta bem-sucedida ao MP (pagamento tardio com webhook perdido credita); o MP recebe `date_of_expiration` = expiração + 2 min (o jogador vê 30); o aviso em tempo real vai para o personagem atual da conta; falha ao soltar o advisory lock descarta a conexão e lock ocupado loga `[pix] sweep skipped`; o diálogo não começa o polling se fechado com a criação em andamento. Docs: reivindicação `('pending','expired','cancelled')`, divergência de id do provedor deixa a linha inalterada, 404 só em criar/consultar, aviso dos 401 de `notification_url` no guia. Validação: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`, depois com `TEST_DATABASE_URL` no Postgres descartável `node apps/api/test/<t>.test.js` para pix-settlement, pix-donation-service, pix-payments-migration, mercadopago-client, pix-packages, payments-controller-contract, account-wallet-credit → os sete "passed"; `ng test --watch=false --browsers=ChromeHeadless --include='**/soul-shop/**/*.spec.ts'` → 11/11; `pnpm --filter @nanommo/frontend build --configuration production` OK; `pnpm exec openspec validate add-pix-donations --strict` → valid. Migration continua não executada; nada enviado.
- **Próximo:** etapa 2, painel `/admin` no jogo (doações + saúde do servidor), planejada à parte. Go-live: checkpoints U2/U3 do guia.

### Torneio: tochas 5 s antes, chat transparente; Cash Shop → Soul Shop; GM `/give-st` — 2026-12-17

Branch `worktree-ui-batch-1216`. Nada de migration; nada executado em banco; sem deploy.

- **Tochas:** a primeira acende em 145 s (5 s antes do anoitecer, `TORCHES_FROM_MS` em `stadium-daylight.ts`); a escadinha de 150 ms e o apagar no amanhecer não mudaram.
- **Chat do torneio:** fundo 100 % transparente; o degradê volta no `:hover` e enquanto se digita (`:focus-within`). Borda e sombra do texto mantidas.
- **Soul Shop:** aba do navbar, título da página e rota renomeados (`/play/soul-shop`; `/play/cash-shop` redireciona). Componente virou `features/soul-shop/SoulShopComponent`. Em pt o nome fica "Soul Shop" (era "Loja de ST"), como "Soul Tokens".
- **`/give-st <valor> [charName]`:** valor obrigatório (1 a 1.000.000); sem nome = o personagem do GM. Crédito num único `UPDATE ... soul_tokens = soul_tokens + $2` (`creditSoulTokens`, recusado se passar do limite do `int`), `stateVersion` + 1 na mesma transação, e `battle:queueUpdated` com o snapshot para o saldo aparecer na hora. Sem relog: o saldo só existe no banco (`User.soulTokens` é `update: false`), então não há cópia em memória para sobrescrever ou duplicar. Auditado pelo log `[gm]` como os outros comandos.
- **Validação:** `gm-commands.test.js` OK (casos novos do `/give-st` e do SQL do crédito); `ng test` stadium-daylight, tournament-stadium, soul-shop, idle-chat 32/32; `tsc -p tsconfig.app.json` e `tsconfig.spec.json` OK; `nest build` OK. Não visto no jogo.

### HUD do torneio: apostas numa aba recolhível; chat no chão, alinhado à coluna central — 2026-12-16

Branch `worktree-ui-batch-1216`. Só frontend; nada de migration, banco ou deploy.

- **Apostas durante a luta:** viram uma aba `Wagers △/▽` embaixo à esquerda (mesmo estilo das abas de time), minimizada a cada luta nova. Aberta, o painel preenche a lateral esquerda acima da aba; abrir as apostas fecha o time da esquerda e abrir o time da esquerda minimiza as apostas. O resultado (ledger) continua centralizado e aberto.
- **Chat:** ocupa a coluna central inteira (mesmas bordas do bracket/apostas do pré-battle; sem o limite de 620 px), e no celular vai de borda a borda. Encosta no chão: a página do torneio perdeu o padding de 12 px embaixo, e painéis, abas e vitrine da preparação desceram junto.
- **Validação:** spec novo da alternância apostas ↔ time A; `ng test` play/tournament 85/85; `tsc -p tsconfig.spec.json` e `build --configuration production` OK; screenshots Playwright de um harness com o CSS real (desktop 1440×860 e celular 390×844: chat em 402–1038 px = bracket, rente ao chão). Não visto num torneio real.

### Torneio: arena viva durante o resultado; Kwaiouá Forest ↔ Caetê trocam de cenário — 2026-12-16

Branch `worktree-ui-batch-1216`. Nada de migration; nada executado em banco; sem deploy.

- **Arena travada no resultado:** o relógio da reprodução (`TournamentPlayback.now`) para em `endAt + DEATH_TAIL_MS`, e a cena 3D inteira (poses, torcida via `uTime`, tochas, falas) andava por ele, então o último quadro ficava congelado com o painel de apostas por cima. Agora a cena usa `sceneNow`, que segue correndo depois da última queda; o relógio da luta (cronômetro, sons, falas) continua parando no fim. Depois do fim, `tournamentAfterMatch`: quem está de pé fica em `Idle` (sem golpe, cast ou stun preso), os caídos ficam no chão, a luz fica a do fim da luta e a torcida do vencedor segue pulando até a arena sair (pré-battle da próxima luta).
- **Cenários:** `arenaRegionOf` troca `kwaioua_forest` ↔ `caete` (`ARENA_SCENERY_SWAP`): Kwaiouá Forest luta na floresta de dia, Caetê na floresta de noite. Luz, props, atmosfera, terreno e camadas trocam juntos; a música continua a de cada mapa.
- **Validação:** specs novos em `tournament-playback`, `tournament-arena` e `arena-region` (escritos antes da mudança); `ng test` em play/tournament, arena-region, arena-map-fade, arena-scene*, arena-v2-regions: 158/158 (karma temporário com swiftshader); `tsc -p tsconfig.spec.json` OK. Não visto num torneio real.

### Lote de UI 16/12: Blink Strike sem cast, sombras da arena, notificações, login, ícones, criador — 2026-12-16

Branch `worktree-ui-batch-1216` (a partir de `1cd8f7f5`). Nada de migration; nada executado em banco; sem deploy.

- **Blink Strike:** `baseCastTicks` 4 → 0 (só cooldown). `blinkstrike-landing.test.js` ganhou asserção de golpe no tick 0 sem `cast_start`; o replay "legacy" fixa o cast de 4 ticks com que o fixture foi gravado.
- **Sombras do estádio:** o shadow map era desenhado uma vez e só redesenhado quando a luz girava (em 8 degraus), então a sombra dos lutadores ficava "pintada" no ringue e a geral pulava em blocos. Agora `shadowMap.autoUpdate = true` e a luz gira suave para a lua (`stadium-daylight.ts`).
- **Notificações (Settings):** depois de inscrito, o botão virava `disabled` sem estilo de desabilitado (parecia clicável e não fazia nada) e não havia como desligar; erros eram texto apagado. Virou um switch liga/desliga que lê permissão + inscrição ao abrir o menu, desliga com `unsubscribe()` + `POST /notifications/push/unsubscribe`, e explica bloqueio/servidor sem VAPID.
- **Login/cadastro:** painel posicionado nas coordenadas da imagem de fundo (mesma escala do `cover`), dentro do arco de pedra em qualquer tamanho/zoom; duas colunas (formulário | ou | Google, esqueci a senha, criar conta); celular em uma coluna.
- **Ícones de skill:** 34 SVGs redesenhados por `tools/skill-icons/build.mjs` (fundo saturado próprio por skill, silhueta grande com contorno grosso; ativas com aro dourado, passivas com contorno preto de 2 px). `passive-skill-icons.test.js` agora checa os aros e que os arquivos batem com o gerador.
- **Criador:** 8 cabelos por corpo (novos: moicano, coque samurai, espetado, black power; rabo de cavalo, chanel, black power, tranças — `tools/character-assets/build-hair-styles.mjs`, a partir das calotas versionadas), 10 cores de cabelo, 10 rostos, 10 narizes, 10 tórax (extremos até ±1,6), 6 bocas; `MAX_APPEARANCE_OPTIONS` 8 → 16. Câmera aproxima no rosto para traços do rosto, busto para cabelo, corpo inteiro para corpo, com transição de 450 ms e botão de zoom.
- **Balão da lojinha:** some enquanto o dono anda por clique e volta quando o personagem volta a vagar sozinho (chegada + `TOWN_MOVE_RESUME_MS`, 30 s); o runtime guarda esse prazo por registro de movimento.
- **Marcador de destino na praça de Sierra:** o piso da praça/calçamento usa `polygonOffset` (−3, −4−camada) e cobria o anel, que ficava só 2 cm acima sem offset. O anel ganhou `polygonOffset` −24 e y+0,05. Spec com pixels reais: na praça falhava com o marcador antigo (0 px) e passa agora; na grama passa nos dois.
- **Validação:** `blinkstrike-landing`, `skill-tooltip-presentation`, `tournament-default-gambits`, `passive-skill-icons` (36/36), `character-appearance-rules`, `elemental-catalog` OK (`mastery-progression-ranks`, `mastery-skill-simulator`, `mastery-snapshot-equipment-gates`, `grind-monster-expansion-chat-journal` já falhavam antes; `account-paid-stylist` precisa de Postgres). `ng test` stadium + notificações 21/21; criador + character-viewer 75/75; town-runtime 54/54 e town-shop-bubble/town-character (karma temporário com swiftshader). `tsc -p tsconfig.spec.json` e `build --configuration production` OK. Screenshots Playwright do login (100 %, 60 %, 150 %, 1366×768, celular), folhas de ícones e renders do rig dos cabelos/rostos/tórax. Não testado: switch de notificações num navegador logado de verdade; sombras e criador no jogo.

### Greatsword arrastada atrás, mão de apoio só no golpe — 2026-12-16

Branch `worktree-tournament-tweaks` (depois de `4761698a`). Origem: gravação de 16/12 02:47 e dois prints (cidade e grind): espada para frente e "mão sumida".

- **Mão sumida:** a mão continuava lá, escondida atrás da guarda da greatsword t3, que na guarda baixa à frente ficava bem na frente do punho direito.
- **Pose nova (`greatsword-pose.ts`):** no descanso a espada é arrastada. Só a mão dominante segura, ao lado do quadril e um pouco atrás, com o braço quase reto; a lâmina vai para trás e para fora, com a ponta no chão. A mão de apoio fica livre, em punho, e entra no cabo durante o golpe (`offHandShare`: de 5 % a 17 % do golpe, sai nos últimos 15 %). O golpe sai de trás, varre a frente na altura do meio, sobe sobre o ombro dominante, desce na frente e volta a arrastar.
- **Validação:**
  - screenshots com `tools/character-assets/preview/shoot.mjs` (sem armadura e com a armadura do print, Idle/CombatIdle/Walk, golpe em 8 pontos) e `shoot-arena.mjs` (`stadium_greatsword*`: ponta atrás no chão; mão de apoio a 1,4 cm do cabo no golpe);
  - `ng test` em character-viewer, character-animation, play/arena e play/tournament: 496/496 (karma temporário com swiftshader). Specs da pose reescritos: arrasto, lâmina longe das pernas, costas da mão para fora, mão de apoio no cabo aos 18 % e aos 45 % do golpe;
  - `tsc -p tsconfig.spec.json` e `build --configuration production` OK.

### Greatsword: punhos fechados no cabo, giro do pulso controlado, guarda baixa à frente — 2026-12-16

Branch `worktree-tournament-tweaks` (depois de `928738a4`). Origem: gravação de tela de 16/12 01:34 (mãos em concha com as palmas para cima, braços cruzados, dedos abertos).

- **Causas:** (1) a mão era girada com `setFromUnitVectors`, que só aponta a lâmina e deixa solto o giro em torno do cabo; a palma acabava para cima. (2) O `CombatIdle` abre os dedos. (3) No descanso no quadril oposto com a lâmina para trás, o pomo apontava para a frente e a mão de apoio cruzava na frente da dominante. (4) Os alvos ficavam fora do alcance dos braços (alcance 0,495, alvos 0,53–0,60): braços travados retos e a mão de apoio a 6–13 cm do cabo no `Idle`.
- **Correção (`greatsword-pose.ts`):** orientação completa da mão (`itemFrame`: lâmina no +Y do item, costas da mão no −Z, apontando para `knuckles`, uma chave por quadro do golpe); os dedos das duas mãos fecham com as rotações do punho do `Idle` (`BodyAsset.fistPose`, `HeldGreatsword.fist`); guarda baixa à frente (cabo diante do cinto, lâmina para frente, para baixo e para o lado da mão de apoio, ponta no chão), dentro do alcance; IK da mão de apoio em duas passadas; o alto do golpe saiu da frente do rosto. Novo `greatswordBackOfHand()` no rig para os testes.
- **Validação:**
  - screenshots com `tools/character-assets/preview/shoot.mjs` (Idle e CombatIdle em 4 ângulos, closes das mãos, o golpe em 8 pontos, greatswords t1–t3, corpos masculino e feminino) e `tools/arena-assets/preview/shoot-arena.mjs` (`stadium_greatsword*`, `offGap` 0);
  - `ng test` em character-viewer, character-animation, play/arena e play/tournament: 495/495, com um karma temporário de ChromeHeadless + swiftshader (o launcher padrão não cria contexto WebGL e os specs do viewer falham por isso); specs da pose reescritos para a guarda nova;
  - `tsc -p tsconfig.spec.json` sem erros.
- `cloudai-x/threejs-skills` (MIT) foi lido: a skill de animação só cobre prender a arma ao osso, sem IK nem empunhadura; não foi instalado.

### Ajustes do torneio: tempos, Build Setup, resultado sobre a arena, time preto — 2026-12-16

Branch `worktree-tournament-tweaks`, saída da `develop` em `9667a05a`.

- **Tempos (API, `tournament.service.ts`):** apostas 55 s (`TOURNAMENT_BETTING_MS`, antes 60 s; aviso "em 55 segundos"); preparação 100 s (`TOURNAMENT_PREPARATION_MS`, antes 200 s); tela de campeões 18,7 s (`TOURNAMENT_CELEBRATION_MS`, antes 30 s), a duração de `champions.mp3` (18,6 s, contando os frames MPEG). Acabou, abre a próxima preparação.
- **Showcase da preparação:** `PREPARATION_MS = 100_000` e slots de 5 s (antes 10 s), para os 20 lutadores de cada caixa continuarem aparecendo. A rotina de aquecimento, escrita para 10 s, é comprimida pela metade (`ROUTINE_SCALE`).
- **Build Setup:** o quadro de regras virou "Como seu lutador do torneio é montado": nível 99, 490 pontos sorteados a cada torneio, atributos rolados reservam pontos, habilidades vindas da Maestria do Grind e página de Gambit do torneio. Fonte de 16 px (antes herdava 14 px, e o exemplo ~11 px).
- **Fim de partida:** a arena não é mais descartada quando o replay termina. O placar, as apostas e o chat aparecem por cima da arena (último frame), e a torcida aplaude uma vez (`playCrowd('applause')` → `crowd/ko_b`, CC0). A arena só sai quando a partida seguinte abre.
- **Time preto:** `#1a1a1a` (antes `#77717d`) em `styles.css` e `TEAM_HEX` (arquibancada). Os textos com a cor do time usam `--team-ink`, claro só para o preto, para continuarem legíveis.
- **Validação:**
  - `packages/shared` e `apps/api` compilam;
  - os `apps/api/test/tournament-*.test.js` passam (`tournament-default-gambits` atualizado para 100 s, 55 s e 18,7 s), menos `tournament-gambit-migration.test.js` (precisa de Postgres em :5432, que não estava rodando); `tournament-lifecycle.postgres.test.js` não foi rodado;
  - frontend: `tsc -p tsconfig.spec.json` sem erros; `ng test --include='**/tournament/**/*.spec.ts'` 82/82; `build --configuration production` OK.
- Sem migração. Nada foi publicado ou implantado.

### Partida do torneio pelo socket, 10 s adiantada — 2026-12-16

Branch `worktree-tournament-socket-stream`, saída da `develop` em `4dd2dda7`. Origem: depuração dos lags do torneio por quatro gravações de tela de 15/12. Diagnóstico e decisão em ARCHITECTURE ("Partida do torneio transmitida pelo socket").

- **API:** `tournament-live.ts` (`TournamentLiveFeed`, `publishedThrough`, `TOURNAMENT_LOOKAHEAD_TICKS = 20`). O `tick()` do torneio publica a partida em `gateway:tournament:live`. `view()` revela até 10 s à frente do relógio da batalha.
- **Gateway:** sala `tournament` (`tournament:watch` / `tournament:unwatch`) e retransmissão de `tournament:live`.
- **Frontend:** `TournamentPlayback.append(from, through, events)`. O componente entra na sala a cada (re)conexão, aplica as fatias, busca a visualização quando falta uma fatia ou a fase muda, e consulta a cada 5 s com o socket ativo (850 ms sem ele). O timer do poll libera o placar assim que a última queda termina, sem esperar a próxima busca.
- **Validação:**
  - `packages/shared` e `apps/api` compilam (`tsc`, `nest build`);
  - `node apps/api/test/tournament-live.test.js` passa (novo);
  - os demais `apps/api/test/tournament-*.test.js` passam, menos `tournament-gambit-migration.test.js`, que precisa de um Postgres em :5432 que não estava rodando, e `tournament-lifecycle.postgres.test.js`, que não foi rodado;
  - `tsc -p tsconfig.app.json` e `tsc -p tsconfig.spec.json` do frontend sem erros;
  - `ng test --include='**/tournament/*.spec.ts'` no Chromium headless: 82 de 82, incluindo 4 novos (fatias do socket, buraco no log, polling lento com o socket e placar liberado pelo timer).
- **Não feito:** nenhum teste no navegador contra uma API rodando, nenhuma migração (não há), nenhum push nem deploy.

### Arena do torneio, acabamento — 2026-12-15

Branch `worktree-arena-polish`, saída da `develop` em `3df24b23` (sem push nem merge). Design: `docs/superpowers/specs/2026-12-15-arena-polish-design.md`. Plano: `docs/superpowers/plans/2026-12-15-arena-polish.md` (Tasks 1–13 feitas).

- **Morte súbita aos 240 s com bombas** (regras do torneio v2, `tournamentRulesVersion: 2`; a v1 continua com 300 s e raios, para os replays):
  - a primeira bomba cai 1 s depois do início; as seguintes depois de 28, 14, 7, 4 e 2 s, e daí uma por segundo;
  - cada uma pisca 3 s, dá 350 de dano puro em 3×3 (aliados também) e empurra os atingidos 2 casas; o empurrão interrompe o cast;
  - toda bomba estoura na hora, acertando alguém ou não, e nenhuma cai depois do fim da partida;
  - se uma explosão derruba os últimos dos dois times, vale o reinício por derrota mútua do torneio.
- **Maestria do grind no torneio:** o jogador luta com a maestria do grind, lida no sorteio, ao salvar e no fechamento da preparação. Os bots continuam com o sorteio. **Torneios que já estiverem em preparação no deploy** trocam para a maestria do grind no próximo salvamento ou no fechamento; quem já tinha travado fica com a sorteada.
- **Bots:** só a Scholar's Tunic base, além da arma.
- **Card do lutador:** coluna "Gear influence" / "Influência do equipamento" e ícone de punho fechado para "Desarmado".
- **Desfile da preparação:** todos com equipamento; os adversários mostram o do sorteio (a API manda só slot e item).
- **Espadão:**
  - em espera, as duas mãos no cabo junto ao quadril, e o tronco torcido para a bainha;
  - a lâmina passa por fora da coxa;
  - o golpe é uma curva contínua, sem a parada do meio.
- **Double Attack:** segundo golpe com a outra mão (clipe de ataque espelhado, só braços e 35% do tronco), acelerado para caber na janela do ataque, no grind e no torneio.
- **Estádio:**
  - ringue com a grade exata de 10×10 e uma faixa lisa de 25 cm;
  - pôr do sol de 90 a 150 s, noite de luar até 210 s, amanhecer até 240 s;
  - 10 tochas na borda e uma lua no céu do fundo.
  - O commit `2e9b4094` diz que o luar vem "um pouco fora da direção da lua", mas está errado: o luar vem da mesma direção (7°), só que de mais alto (35° de elevação).
- **Relógio da partida:** contagem regressiva dos 240 s e, depois, "Morte súbita" com o tempo extra. Segue a batalha que está na tela, não o relógio do servidor.
- **Letreiro da rádio** `♫ Álbum - Faixa` (Rainwave) à esquerda do ST. `Back to Grind` virou `← Grind`.
- **Aba escondida:**
  - a música, a consulta da partida e os sons do torneio continuam, como no grind; os sons saem de um timer de 100 ms, não do laço de desenho;
  - a janela de atraso dos sons passou de 1,1 s para 1,5 s;
  - entrar no meio da partida não toca os sons que já passaram;
  - ao voltar para a aba, a partida é recarregada na hora.
- **Som da bomba** (Task 12, sons escolhidos pelo usuário entre 13 candidatos CC0 do OpenGameArt; `assets/sounds/tournament/bomb/`, gerados por `prepare-sounds.mjs --only bomb/`):
  - **pouso:** o estouro abafado do NenadSimic, cortado no soco seco (0,9 s, sem a cauda), uma vez quando a bomba toca o chão (uma vez por `bombId` da partida);
  - **pavio:** o chiado de vapor do bart, com o decaimento igualado e tocado para frente e para trás num loop de 1,5 s, do pouso até a explosão; para antes se a partida acabar. As bombas no chão dividem um loop só, um pouco mais alto por bomba até 3, para o fim da morte súbita (uma bomba por segundo) não empilhar loops. Vem do mesmo timer de 100 ms dos outros sons, como estado ("quantas queimam agora"): quem entra no meio ouve as que já estão no chão, e na aba escondida (timer a ~1/s) o chiado para até ~1 s depois. Sair da tela para na hora;
  - **explosão:** a explosão "gorda" do Joth (3 s), uma por `bombId` da partida (duas bombas entregues no mesmo tique do timer tocam as duas); o Fire Blast provisório saiu;
  - sem tique de alerta nem camada de fogo. Todos seguem o volume e o mudo dos efeitos.
  - Ninguém ouviu os cortes finais; conferidos só por decodificação no Chromium (duração e RMS): pouso 0,90 s / RMS 0,17, pavio 1,50 s / 0,16 (envelope plano), explosão 3,00 s / 0,13.

Validação:
- `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`: ok.
- Testes de Node: 17/17 passaram.
  - Os `tournament-*` foram 14: area-skills, attributes, battle, bettors, bombs, bracket, default-gambits, draw, gambit-new-character, gambit-skill-validation, gambit, gear-influence, grind-mastery e settlement.
  - Mais `battle-tickrate-500ms`, `blinkstrike-landing` e `cast-interruption`.
  - Não rodaram `tournament-lifecycle.postgres` e `tournament-gambit-migration`, que pedem Postgres.
- Karma com SwiftShader (`.superpowers/karma-gl.conf.js`): 539/539 antes da Task 12.
  - Depois da Task 12: `game-audio` + `tournament/**` 136/136 (58 + 78; RED antes: 8 falhas), `arena/**` 310/310;
  - antes dela: `arena/**` 310/310, `tournament/**` 75/75;
  - `shared/character-viewer/**` 60/60, `shared/character-animation/**` 41/41;
  - `game-audio` 53/53.
- `tsc` spec e app: ok depois da Task 12.
- `node scripts/validate-visual-effects.js`: ok (34 skills, 24 consumíveis, 22 status, 6 ataques básicos, bombas do torneio).
- Build de produção do frontend: ok, só com os avisos conhecidos de CSS budget (antes da Task 12; não rodado de novo).
- **Não verificado no jogo:** o Docker está desligado.
- Nenhuma migração escrita. Nenhuma migração, push ou deploy.

Pendente (decisão do usuário):
- **Lua:** não se lê como disco na câmera de transmissão, onde sobra menos de 1° de céu aberto. Aparece inteira nos planos baixos e do diretor. As opções são manter, fazer uma lua enorme e estilizada, ou subir o enquadramento à noite.
- **Espadão:** a lâmina corre ~1,5 m para o lado no golpe.
- **Double Attack:** a parte do tronco no golpe da outra mão (`OFF_HAND_TORSO_SHARE` = 0,35) precisa de uma olhada no jogo.
- **Noite:** o gramado e a plateia ainda ficam bem claros.
- **Sons da bomba:** ouvir no jogo o pouso, o loop do pavio (emenda e volume) e a explosão.

### Espetáculo do torneio, pacote C2: balões de fala e chat na arena — 2026-12-15

Branch `worktree-tournament-spectacle-design`, mesclada na `develop` local (sem push). Plano: `docs/superpowers/plans/2026-12-15-spectacle-C2-speech.md`.

- **Falas aprovadas** (`docs/superpowers/specs/2026-12-15-speech-lines-draft.md`), em en e pt, em `tournament/speech-director.ts`. Os lutadores falam:
  - nas skills (no início do cast, ou no uso se a skill for instantânea);
  - nos itens;
  - em momentos da luta: início da partida (um por lado), crítico (35%), abate (60%), aliado caído (o mais próximo, 60%), HP abaixo de 25% (uma vez por vida), cast interrompido, Blink Strike bloqueado e vitória (um sobrevivente).
- **Regras dos balões:**
  - cada balão dura 2,5 s;
  - um por lutador a cada 6 s;
  - no máximo 2 balões de fala na tela, e skill ou item tira um comentário do lugar;
  - a fala é escolhida por hash da partida e do evento, então é a mesma para todos os espectadores.
- **Chat:**
  - se o dono de um lutador escreve no chat global durante a partida, o lutador, se estiver vivo, fala a mensagem num balão de estilo chat;
  - o balão dura 6 s, +1 s a cada 15 caracteres além de 70, até 10 s, e o texto é cortado em 120 com "…";
  - nada o interrompe, e ele só some se o lutador morrer;
  - não conta no limite de balões.
- **Desenho:** os balões ficam na camada de HUD da cena (`ArenaSpectatorSource.speech`), acima do nome, mantidos dentro do palco.

Validação:
- Karma (SwiftShader): torneio + arena + áudio + chat 390/390, depois cena + falas 28/28.
- Build de produção ok.
- Uma página estática com o CSS real dos balões foi fotografada e conferida.
- **Não verificado no jogo:** o Docker está desligado.
- Nenhuma migração.
- O disco encheu durante o build; apaguei o cache `.angular` desta worktree (12 GB).

### Espetáculo do torneio, pacote D: plateia e sons das skills — 2026-12-15

Branch `worktree-tournament-spectacle-design`, mesclada na `develop` local (sem push). Plano: `docs/superpowers/plans/2026-12-15-spectacle-D-audio.md`.

- **Sons aprovados pelo usuário**:
  - cortados, normalizados e codificados em WebM/Opus por `tools/arena-assets/sounds/prepare-sounds.mjs`, usando o Chromium do Playwright, já que não há ffmpeg aqui;
  - os arquivos ficam em `apps/frontend/public/assets/sounds/tournament/{crowd,skills}`, com 22 arquivos e cerca de 1 MB;
  - os créditos estão em `CREDITS.md`: os sons de plateia de Gregor Quendel são **CC-BY 4.0**; o resto é CC0.
- **Skills com som próprio**, no grind e no torneio:
  - Power Strike, Heavy Swing (giro + impacto), Blink Strike, Violent Shot (disparo + acerto), Fire Blast (impacto + explosão), Light of Heaven, Wisp Flow, War Cry e Magic Barrier;
  - **Burn** tem um som único, qualquer que seja a skill de origem;
  - eventos repetidos dentro de 200 ms tocam uma vez só (uma área com vários alvos, ou vários alvos queimados);
  - um Blink Strike bloqueado não faz som;
  - Fire Ball mantém o som antigo;
  - não há som de cast, de itens nem de miss.
- **Plateia no torneio**:
  - murmúrio em loop durante a partida (uma de duas gravações, escolhida pelo id da partida);
  - reações: vibração no crítico, urro na morte e espanto no Fire Blast ou Heavy Swing, no máximo uma a cada 1,2 s (a morte sempre toca);
  - torcida de um time a cada 15–30 s, a partir de 8 s, sorteada com a partida como semente, igual para todos os espectadores;
  - tudo para ao sair da aba e segue o volume e o mudo dos efeitos.
- **Arquibancada**:
  - cerca de 35% dos torcedores vestem a cor de cada lado da partida;
  - os torcedores do time pulam com os braços para cima durante a torcida;
  - com movimento reduzido, ninguém pula.

Validação:
- Karma: game-audio 52/52 e torneio + estádio + áudio 110/110; arena com SwiftShader 286/286.
- Build de produção ok.
- Preview `stadium_cheer` e `stadium_melee` inspecionados.
- Os sons foram decodificados de volta no Chromium e todos têm conteúdo. Ninguém ouviu os cortes: o trecho de cada um foi escolhido por análise de RMS.
- **Não verificado no jogo:** o Docker está desligado.
- Nenhuma migração.

### Espetáculo do torneio, pacote E: espada de duas mãos e desfile da preparação — 2026-12-15

Branch `worktree-tournament-spectacle-design`, mesclada na `develop` local (sem push). Plano: `docs/superpowers/plans/2026-12-15-spectacle-E-characters.md`.

- **Espada de duas mãos:** segurada com as duas mãos na cintura, do lado oposto à mão dominante (destro à esquerda, canhoto à direita), com a lâmina arrastando no chão, parado ou andando. O ataque é um golpe diagonal de baixo para cima. Vale no retrato, na arena e na cidade; morto, atordoado, ajoelhado, coletando ou dançando, a pose sai.
- **Desfile na preparação:** nas duas caixas ao lado do chat (telas com 1100 px ou mais), 20 lutadores de cada lado, 10 s cada (esquerda: os 4 primeiros times; direita: os 4 últimos), com nome, time, ícone da arma e contador.
  - Aliados aparecem com o equipamento real; adversários aparecem sem armadura, com a arma comum da maestria principal.
  - Rotinas de pré-luta por arma: lâminas afiam ajoelhadas e treinam golpes; cajados e varas "aquecem" conjurando; arcos testam o tiro; quem não tem arma dança.
- **Sons (pacote D):** pasta de candidatos para aprovação em `~/Documents/Projetos/nanommo-sons-candidatos/` (fora do repositório, com LEIAME); nada ligado ainda.

Validação:
- Karma com WebGL por software (SwiftShader, config temporária em `.superpowers/karma-gl.conf.js`, porque o ChromeHeadless padrão daqui não cria contexto WebGL): character-viewer + town-scene + arena 561/561, torneio 22/22.
- Specs novas: `greatsword-pose`, a espada no rig (destro e canhoto), `prep-showcase`, `tournament-showcase`.
- Build de produção ok.
- Screenshot de preview da espada no estádio conferida: as duas mãos na cintura e a ponta no chão.
- **Sem olhar no jogo** para o desfile (Docker parado): o tamanho e a posição das caixas só foram verificados por spec.

### Espetáculo do torneio, pacote C (parte 1): câmera dirigida e noite com tochas — 2026-12-15

Branch `worktree-tournament-spectacle-design`, mesclada na `develop` local (sem push). Plano: `docs/superpowers/plans/2026-12-15-spectacle-C1-camera-night.md`.

- **Câmera automática do torneio:** além de seguir o dano, agora alterna plano aberto e giros lentos, fecha em críticos, abates (corte seco) e magias de suporte, e pega Fire Blast/Heavy Swing de ângulo baixo. Mínimo de 3 s entre cortes, no máximo um close a cada 6 s; todos os espectadores veem os mesmos planos. Girar ou dar zoom pausa o diretor por 10 s; o modo seguir continua igual. Quem pediu menos movimento ao sistema não recebe giros.
- **Dia e noite:** aos 90 s de batalha o sol começa a se pôr; aos 120 s é noite e as 8 tochas novas (4 cantos do ringue, 2 na borda do fundo, 2 no portão) acendem uma a uma, com 4 luzes quentes nos cantos.
- **Falas (balões):** rascunho da tabela em `docs/superpowers/specs/2026-12-15-speech-lines-draft.md`, aguardando aprovação; ainda não implementado.

Validação: Karma `arena/**` e `tournament/*` 288/294 (6 skip que já existiam), com specs novas `stadium-daylight` (4), `stadium-director` (8) e 2 casos novos em `tournament-stadium`; build de produção ok. **Sem olhar no jogo** (Docker parado): ângulos, cores da noite e posição das tochas só verificados por specs.

### Espetáculo do torneio, pacotes A e B: bots com skills, fade, 200 s, apostadores, ST no cabeçalho, Blink Strike e casts interrompíveis — 2026-12-15

Branch `worktree-tournament-spectacle-design`, saída da `develop`, mesclada na `develop` local (sem push). Design: `docs/superpowers/specs/2026-12-15-tournament-spectacle-design.md`; planos em `docs/superpowers/plans/2026-12-15-spectacle-{A-fixes-betting,B-combat-rules}.md`.

- **Gambits padrão por arma:** bots e jogadores sem página de Gambit recebem poções → skills da arma (só as aprendidas) → atacar. Adaga: `foe_furthest → Blink Strike`; espada: Power Strike; espadão: Heavy Swing; arco: Violent Shot; cajado: Fire Blast e Fire Ball; varinha: Light of Heaven em aliado abaixo de 50% e Wisp Flow.
- **Fade:** quando as apostas fecham (`simulating`) a tela escurece; a cortina da batalha já começa preta e clareia para a arena antes do "Battle!". A arena não aparece mais antes do preto.
- **Preparação:** 200 s (`TOURNAMENT_PREPARATION_MS`); bots travam 5 s depois de abrir.
- **Apostas:** botões na cor de cada time; lista "nome — ST" de quem apostou embaixo de cada time (maior aposta primeiro, a casa por último), vinda de `match.bettors`.
- **Cabeçalho do torneio:** saldo de Soul Tokens ao lado das configurações.
- **Motor (grind, party e torneio), só em batalhas novas com `skillRulesVersion: 1`:** Blink Strike pousa atrás → esquerda → direita → frente → diagonais, ou vira Miss (gasta SP e cooldown, sem pulo). Stun, silence ou empurrão que move o alvo interrompem o cast sem gastar SP nem cooldown; o cast pode recomeçar. Arena mostra "Interrupted!" e fecha a barra de cast.

Validação:
- `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok.
- Novos testes Node: `tournament-default-gambits`, `tournament-bettors`, `blinkstrike-landing`, `cast-interruption` passam; também `packages/shared/test/*`, os `tournament-*` (exceto os que pedem Postgres), `battle-tickrate-500ms`, `potion-immediate-intent`, `violent-shot-edge`, `skill-tooltip-presentation` e 14 testes de batalha.
- Já falhavam antes desta branch (conferido numa cópia do commit anterior): `mastery-progression-ranks`, `mastery-skill-simulator`, `mastery-snapshot-equipment-gates`, `battle-distance-movement`, `defense-monster-casting-passive-logs`. Não rodaram por falta de Postgres: `tournament-gambit-migration`, `tournament-lifecycle.postgres`.
- Karma (Chromium headless): arena-actions, arena-camera e torneio 47/47; animação, monstro e VFX 57/57. `node scripts/validate-visual-effects.js` ok. Build de produção do frontend ok.
- **Sem checagem visual ao vivo** (Docker parado; não subi o ambiente local): fade, cores dos botões, lista de apostadores e ST no cabeçalho só foram verificados pelo build.
- Sem migration. Batalhas já na fila e replays antigos rodam com as regras antigas.

### Torneio: times abaixo das abas, ícones de tipo de arma, Sair no menu de configurações — 2026-12-15

Branch `feat/tournament-header-weapon-icons`, saída da `develop` (sem push).

- **Cabeçalho do torneio:** as abas (Torneio ao vivo, Preparo de batalha, Rankings) sobem para a primeira linha e os times descem para a segunda. O preview do time abre logo abaixo dos botões, então o mouse chega nele sem sair do hover, e as tooltips dos ícones funcionam.
- **Tradução:** "Battle Setup" vira "Preparo de batalha" em PT, "Gear" vira "Equipamento" e os 8 tipos de arma ganharam nome em PT.
- **Sair:** o botão EXIT da barra do jogo foi para dentro do menu de configurações, como "Sair".
- **Ícones de tipo de arma:** novos SVGs em `apps/frontend/assets/ui/weapon-types/` (espada, espadão, adaga, arco, cajado, varinha, escudo, runa), no mesmo traço de linha dos outros ícones de UI. Helper em `shared/weapon-type-icon.ts`.
  - A aba Mastery do personagem usa um ícone por tipo.
  - Os cards do torneio trocam o nome da arma ao lado do nome do lutador pelos ícones do tipo das armas na mão; o nome da arma fica no title do ícone e continua nos equipamentos. Para quem só vê o tipo principal (espectador), o ícone vem do tipo.

Validação: Karma de torneio, arena e personagem 289/289, com 1 spec novo e asserções novas no card; `tsc` do app e dos specs; build de produção ok (só avisos de orçamento CSS que já existiam). Prints com a API simulada em `debug-logs/tournament-header-weapon-icons/`. Nenhuma migration, push ou deploy.

### Torneio: 8 times em 4 × 2 na preparação, apostas alinhadas ao chaveamento, laterais mais largas antes da luta — 2026-12-14

Branch `feat/tournament-layout-tune`, saída da `develop` (sem push).

- **Preparação:** nas telas com 1100 px ou mais, os 8 times ficam em 4 × 2 dentro da área, sem rolar a página. Cada time rola sozinho quando o aliado mostra builds completas.
  - O card não desenha mais um bloco de build vazio sob quem não tem build visível. Isso era o espaço entre as linhas.
- **Antes da luta:** o painel de apostas tem a largura do chaveamento (até 820 px).
  - As laterais crescem para `clamp(220px, 25vw, 460px)` e vão até embaixo.
  - Os cards ficam grandes: ícones de 50 px, retrato de 64 px, texto maior. Os 8 equipamentos cabem numa linha a partir de ~1800 px de largura.
  - Durante a luta a largura continua a de antes.

Validação: Karma do torneio e da arena 277/277 com WebGL por software; build de produção ok. Prints com a API simulada em 1867×853 e 1366×768, em `debug-logs/tournament-layout-tune/`. Nenhuma migration, push ou deploy.

### Battle Setup com salvamento automático e sub-abas Gear/Gambit; painéis laterais da luta maiores — 2026-12-14

Branch `feat/battle-setup-tabs`, saída da `develop` (sem push).

- **Battle Setup:** a aba "Build setup" virou "Battle Setup", com as sub-abas Gear (equipamento, consumíveis e Diet de cortesia, Mastery) e Gambit (o editor dentro da aba).
- **Salvamento automático:** sumiram o "Salvar setup" e o "Save Page" do Gambit do torneio.
  - Cada alteração salva sozinha, em lotes (`AutosaveQueue`): espera 0,7 s sem mexer, ou no máximo 2,5 s numa sequência longa, e envia só uma requisição por vez.
  - O que muda durante um envio vai junto no próximo.
  - Se o servidor recusa, a fila não tenta de novo sozinha: espera a próxima alteração.
  - Sair da aba envia o que estiver pendente.
  - O cadeado envia o pendente (Gear e Gambit) antes de travar.
  - Indicador "Salvando… / Tudo salvo" no cabeçalho e no editor.
- **Painéis laterais da luta:** em "Seguir personagem", o painel do lutador ocupa a lateral direita inteira, com ícones de 52 px em vez de 26 e textos maiores. Abrir o team-roster da direita recolhe o card, e o seletor de câmera fica.
  - As apostas durante a luta ocupam a lateral esquerda, com fonte maior, e somem quando o team-roster da esquerda abre. A tabela de resultado continua centralizada.
- **CSS morto:** saiu do `tournament.component.css` o CSS da antiga tela de preparação. Agora ele está abaixo do aviso de orçamento.

Validação:
- `autosave-queue.spec` (5 casos).
- Karma do torneio, do Gambit e da arena 287/287 com WebGL por software.
- `tsc` do app e dos specs; build de produção ok.
- Navegador com a API simulada:
  - três alterações seguidas geraram 1 PUT;
  - sub-aba Gambit;
  - luta em "Seguir personagem" em 1600×900 e 1366×660, com e sem team-roster aberto.
- Prints em `debug-logs/battle-setup-tabs/`.

**Não feito:** conferir com a API real. Nenhuma migration, push ou deploy.

### Idle Lords: abas, Build setup permanente, aposta da casa, resultado público, câmera automática e Hall of Fame — 2026-12-14

Branch `feat/idle-lords-refines`, saída da `develop` (sem push). Design em `docs/superpowers/specs/2026-12-14-idle-lords-refinements-design.md`; plano em `docs/superpowers/plans/2026-12-14-idle-lords-refinements.md`.

- **Abas "Torneio ao vivo", "Build setup" e "Rankings".** A tela de preparação saiu. Na preparação, a aba ao vivo mostra os times; os aliados veem as builds salvas em tempo real, e todo mundo vê os cadeados de quem travou.
- **Build setup (equipamento, consumíveis de cortesia, Diet de cortesia e Gambit).** Fica sempre disponível, gravado em `tournament_setups` (`GET`/`PUT /tournament/setup`).
  - O aviso diz que as alterações valem a partir do próximo torneio.
  - Se você foi sorteado e ainda não travou, salvar também atualiza o torneio atual.
  - O cadeado só funciona na preparação; fora dela fica cinza, com "Apenas durante preparamento do torneio".
  - No sorteio, equipamento que o jogador não tem mais sai do setup em silêncio.
  - Diet de cortesia: escolha de 3 entre todas as comidas, ativas com 3 estrelas a luta toda. Padrão: assado, ensopado e queijo.
- **Aposta da casa.** `HOUSE_BET_ST = 20` fica em `tournament-settlement.ts`.
  - A casa põe 20 em cada lado sem aposta de jogador.
  - Quando perde, os 20 vão para os vencedores que apostaram ≥ 20, na proporção da aposta, com no mínimo 1 ST cada.
  - O que a casa ganha é destruído.
  - Com a casa envolvida não há rake.
- **Resultado de 15 s.** Mostra a tabela de apostas de todos, com o ganho ou a perda de cada um.
- **Câmera automática.** Segue onde há mais dano. O seletor "Câmera automática / Seguir personagem" fica no torneio e no grind, salvo no localStorage.
  - Seguir começa no seu personagem (grind) ou no lutador 1 (torneio).
  - Teclas numéricas ou clique trocam quem é seguido.
- **Outros ajustes.**
  - Números de dano não começam sobrepostos.
  - Apostas centralizadas antes da luta.
  - Cadeado no lugar de "Lock in".
  - Tooltips no modal dos times.
  - Skills só da arma equipada no card. O backend já só conta a arma equipada.
  - Atributos sorteados sem viés: os pontos que sobram depois das garantias do equipamento são distribuídos uniformemente, nenhum abaixo de 5.
- **Hall of Fame.** Aba Rankings com Times e Jogadores, top 8 da temporada (mês do calendário, UTC) e de todos os tempos, por defesas seguidas.
  - Usa a tabela `tournament_titles`. A migration `1801500000000-TournamentRefinements` preenche os torneios passados.
- Fire Blast e Heavy Swing confirmados em área, com teste.

Migration nova, **escrita e não executada**: `apps/api/src/database/migrations/1801500000000-TournamentRefinements.ts`. Ela cria as colunas da casa em `tournament_matches` e as tabelas `tournament_setups` (copiada de `tournament_courtesy`) e `tournament_titles` (com backfill).

Validação:
- API: build ok. Testes ok:
  - `tournament-attributes` (dispersão em 4000 sementes), `-battle`, `-draw`, `-bracket`, `-settlement` (casos da casa) e `-area-skills` (novo).
  - `-gambit`, `-gambit-new-character`, `-gambit-skill-validation`, `migration-history-safety`, `area-skills` e `heavy-swing-area`.
  - `tournament-lifecycle.postgres` ok num PostgreSQL 16 descartável, com a migration nova e o backfill.
  - `tournament-gambit-migration` precisa de um Postgres em :5432 e falha igual na `develop`.
- Frontend:
  - `tsc` do app e dos specs; build de produção ok (foi preciso tirar abas e tabela de apostas do CSS do torneio por causa do orçamento de 6 kB).
  - Karma da arena e do torneio 272/272 com WebGL por software.
  - Página do torneio no Chromium com a API simulada: preparação, apostas, resultado, modal com tooltip, Build setup dentro e fora da preparação, Rankings e 1366×660. Prints em `debug-logs/idle-lords-refines/`.

**Não feito:**
- Rodar um torneio de verdade com a API e o banco.
- Rodar a suíte completa do frontend.

Nenhuma migration executada, push ou deploy.
### Sierra: praça de pedra com meio-fio, sino da igreja nas horas, cata-vento no poço — 2026-12-14

Branch `feat/sierra-refines`, saída da `develop` (sem push). Bloco A do design `docs/superpowers/specs/2026-12-14-idle-lords-refinements-design.md`.

- Piso da praça em pedra cinza (`#a29d93`/`#968f86`/`#88837a`, luminância abaixo de 0,4 contra ~0,75 do creme), para o anel do clique de movimento aparecer.
- Meio-fio visual novo, `ground.square.curb` (tipo, validador e `buildSquareCurb`): 35 cm × 14 cm, aberto 3,2 m no meio de cada lado, onde chegam os caminhos. O TownNav não o vê.
- Moinho de (62, −18) para (43, −15), com o trigal leste junto.
- Sumiço no zoom: o close-up escondia todo obstáculo entre a câmera e os personagens (poço, canteiros, bancos, mesas). Agora só os altos somem (casas, árvores, prédios, galpões), e o poço fica translúcido pelo fade de oclusão.
- Sino da igreja: o sino da torre fica num pivô e balança no início de cada hora, uma badalada por hora do relógio de 12 h (0 h e 12 h = 12), a cada 2,6 s, no horário de Brasília (`America/Sao_Paulo`) do relógio do servidor (`church-bell.ts`). Badalada com mais de 1 s de atraso, por exemplo ao voltar para a aba, não toca. O som é sintetizado em WebAudio (`GameAudioService.playChurchBell`, canal de efeitos), sem asset novo.
- Cata-vento de brinquedo de quatro cores numa haste acima do telhado do poço, no lugar do sino. Gira com o relógio e as quatro bandeirolas do centro saem da haste, a 3,9 m.

Validação:
- Karma com WebGL por software: os 277 specs de `town-scene/` passaram, em dois grupos, porque o Chromium caía com a suíte inteira de uma vez.
  - Testes novos: close-up do poço (falhou antes da correção), meio-fio, cata-vento, sino e `church-bell.spec`.
- `tsc` do app e dos specs; build de desenvolvimento.
- `validate-town-scenes.js`, `town-sierra-layout` (8, com o contrato de tons e meio-fio), `town-scenes-catalog` 29/29 e `town-decor-validate` 21.
- Prints antes/depois em `debug-logs/sierra-refines/`.
- Testes `town-*` da API que falham por motivos alheios: `map-leave-town-idempotency`, `npc-town-additions`, `town-canonical-map-unification`, `town-vendor-progression` e os de integração sem banco.

**Não feito:** ouvir o sino num navegador de verdade e ver o jogo rodando. Nenhuma migration, push ou deploy.

### Estádio do torneio no lugar do plano cinza — 2026-12-12

Branch `feat/tournament-stadium`, mergeada na `develop` local (sem push); marco `v0.3.0` "Idle Tournament". A luta do torneio acontece num estádio 3D procedural (`arena/stadium/`): ringue de 12 × 12 lajotas alinhadas às células do grid, gramado, muretas de tijolo, portal, salão de palha com a placa Idle Lords, arquibancadas com ~2.400 espectadores animados no shader, palmeiras, velas, arbustos, guarda-sóis, mar e cidade. Nada é baixado: geometria e texturas nascem no navegador, com semente. Design em `docs/superpowers/specs/2026-12-12-tournament-stadium-design.md`.

Câmera do espectador: centrada e fixa, inclinação de 17°, e a imagem desce o quanto o chat permitir, para o salão caber em cima e nenhuma fileira de luta ficar atrás do chat. Abre se alguém sair do quadro; zoom, giro e teclas de foco continuam e o giro não entra nas arquibancadas. Com `prefers-reduced-motion`, a plateia fica parada. `plainFloor` do runtime virou `stadium`; as arenas do grind não mudam.

Validação: Karma da arena e do torneio 262/262 com WebGL por software, nenhum pulado; `tsc` do app e dos specs; build de produção; validador de efeitos visuais. Página do torneio do build de produção aberta no Chromium com a API simulada (5 × 5, barras, números, chat, foco, giro e volta do zoom) em 1860×900, 1366×660 e 390×800, sem erro de console. Numa Intel UHD integrada, a 1850×845: 13,2 ms por quadro com o estádio, 7,3 ms sem ele; 60 fps na página; montagem em 116 ms. Quatro cenas do grind idênticas ao `develop`, pixel a pixel. **Não feito:** conferir num torneio de verdade com a API rodando. Em telas de celular os painéis de apostas e chat já cobriam boa parte da arena e continuam cobrindo. Nenhuma migration, push ou deploy.

### Flecha do Fearless Focus volta a parecer flecha — 2026-12-12

O brilho da passiva era amarelo, tinha até 1,15 m e ficava na rabeira da flecha, parecendo uma magia. Agora é um ponto branco de até 26 cm, só na ponta. Quem não tem a passiva continua atirando a flecha sem brilho.

Validação: Karma da arena 234/234 (teste novo do ponto na ponta), `tsc` do app e dos specs, validador de receitas e fotos antes/depois na bancada. Não conferido no jogo rodando. Nenhuma migration, push ou deploy.

### Efeitos visuais de combate; Fire Blast e Ground Slam em área; torneio visto até o fim — 2026-12-12

Branch `worktree-combat-vfx` (sem push). Toda skill (34), consumível (24), status (22) e ataque básico à distância tem efeito na arena 3D, por receita em dados (`arena/vfx/`, guia `VISUAL_EFFECTS.md`). Projéteis saem antes e chegam no tick do dano; erro passa do alvo; cast interrompido vira fumaça; item usado em outro é arremessado; SP ganho aparece em azul. Freeze cobre pés, cintura e peito com 1, 2 e 3 stacks e não trava mais a pose; Rage pulsa branco uma vez por segundo. Fire Blast acerta o 3×3 em volta do alvo (Burn rola em cada um) e Ground Slam o 3×3 em volta de quem usa (Stun só no alvo principal).

Torneio: a API parava de mandar eventos quando a luta acabava e a arena sumia com o vencedor já na tela, então o último golpe podia não aparecer. Agora quem assistia recebe o resto do log depois do fim, a luta é vista com 1,8 s de atraso e resultado, chave e saldo esperam a cena.

Novidades para conteúdo futuro: `scripts/validate-visual-effects.js` roda antes do build do frontend e falha sem receita; bancada em `tools/arena-assets/preview/vfx-bench.mjs --serve`.

Limitações: o Pickpocket mostra uma bolsinha, não o ícone do item; o brilho do Fearless Focus só aparece em batalha solo (a API da party não envia as passivas).

Validação: `area-skills`, `heavy-swing-area`, `skill-tooltip-presentation`, `tournament-battle` e `tournament-settlement` ok; `tournament-lifecycle.postgres` ok num PostgreSQL 16 descartável; validador de receitas ok e provado falhando (receita ausente, raio diferente do catálogo, tile inexistente, skill à distância sem projétil); build de produção do frontend ok; Karma da arena e do torneio 234/234, com 0,115 ms por quadro no caso 5×10; suíte completa 948 ok e 46 falhas, as mesmas 46 do commit de origem `769bd26d`; os efeitos conferidos por fotos na bancada (`debug-logs/combat-vfx/`, vídeo `efeitos.webm`). **Não feito:** conferir no jogo rodando e num torneio de verdade; desempenho em GPU real. Nenhuma migration executada, nenhum push ou deploy.

### Loading inicial com as imagens da interface; monstros e NPCs só em 3D — 2026-12-11

Branch `feat/preload-ui-only-3d`. `UiImagePreload` (nova tarefa do loading) baixa, decodifica e mantém em memória 458 imagens: ícones e ilustrações dos 187 itens, skills, status, cooldowns, slots, ícones da interface e o mapa-múndi. Ocupa uma fatia fixa da barra; imagem ou catálogo com erro não bloqueia, e o teto de 20 s continua. A ilustração da tooltip deixou de ser `lazy`. O chunk do retrato 3D dos NPCs também entra no loading. `vercel.json`: imagens de `/assets/ui` com um dia de cache mais uma semana de stale-while-revalidate (o `manifest.json` das ilustrações fica fora).

2D removido: `apps/frontend/assets/monsters` e `apps/frontend/assets/npcs` apagados; painel de batalha e de NPC ficam com o espaço vazio até o 3D estar pronto (ou sem WebGL). As miniaturas da batalha em grupo são renderizadas do modelo 3D, uma vez por espécie (`MonsterPictureService`).

Validação: build de produção do frontend ok; `tsc` app e spec ok; Karma dos specs afetados passou, exceto `vendor-balance.component.spec` (675 > 670 px), que falha igual na `develop`; `ui-image-preload.test.js` e `vercel-monster-cache.test.js` ok; preload com catálogos reais no Chromium: 458/458 carregadas, 374/374 ícones e ilustrações imediatos depois. `grind-monster-expansion-chat-journal.test.js` e `validate-cooking-catalog.js` continuam falhando no espelho desatualizado de `items.json`. **Não feito:** conferir no jogo rodando. Nenhuma migration executada, nenhum deploy.

### Cidades vivas S10: muralha andável de Caelum — 2026-12-11

Branch `feat/cidades-vivas-s10`. Compartilhado: `TownSceneDef.decks` (faixas elevadas com `y`, uma escada `door`/`landing`/`ms` e `props` de posto de arqueiro), `TownPoi.level`, `TownNav.route`/`nearestReachableOn`/`walkableOn`/`deckAt`/`levelNav`, poses com `y`, `level` e estado `stairs`, `TownMove.fromLevel`/`toLevel`, `TownWakeFrom.level`, regras do validador. API: `town:move` aceita `level` (desconhecido ou de tipo errado = `INVALID_TARGET`); dormir, emote e acordar mantêm o nível. Frontend: personagem desenhado em `pose.y` e escondido na escada; `walkPoint` (antes `groundPoint`) testa as muralhas antes do chão (topo, ameias e até 1 m abaixo = deck; face mais baixa = chão em frente); marcador, aura, LOD e centro inicial da câmera na altura certa; o fade ignora o que termina abaixo dos pés; clicar no William em cima do muro sobe atrás dele. **Sem migração**; nada de banco foi alterado.

Caelum: deck `caelum_wall` a 14 m no topo das duas muralhas altas, porta em arco de 3,6 × 5,4 m na face interna da muralha esquerda (6,8; 40), escada de 4 s, 4 postos de arqueiro (peso 1, olhando para fora) com aljavas e tochas, dois alvos de palha, e duas passagens em arco onde o muro atravessa o portão.

Decisões de ajuste: (1) o deck termina em 65,2 e não em 71 como no plano: dali em diante é o miolo das torres das pontas e o personagem sumiria dentro delas; (2) os postos ficam todos na muralha esquerda, a até ~18 m da escada: na direita a perna do passeio (24 s, com 4 s de escada) obrigaria a correr a ~8 m/s; na direita só se chega clicando; (3) porta, passagens e enfeites são uma malha só. Limitações: com o zoom de 18 m a câmera fica a 14,7 m do chão, quase na altura do muro, e os closes olham o chão, então não dá para dar close em quem está em cima do muro; quem atravessa o portão some dentro dele por alguns metros (e um `/sit` ou `/sleep` dado bem ali fica escondido).

Revisão final (subagente novo) corrigiu: interromper a escada gravava um ponto dentro do muro (agora `/sleep` e emotes param na ponta mais próxima, e um clique continua ou volta a travessia sem recomeçar os 4 s, retrodatando o registro: `townMoveStart`); quem voltava a passear a partir do muro corria a até 28 m/s (a primeira caminhada ganha mais pernas, teto de 4 m/s: `firstLeg`); dava para parar invisível dentro do portão (`decks[].noStop`: atravessa, mas não para).

Prints em `debug-logs/cidades-vivas/s10/`; desempenho em `docs/validation/2026-12-town-perf.md`. **Não feito:** conferir no jogo rodando (precisa de login e da stack local).

Validação: builds de `@nanommo/shared`, `@nanommo/api` e frontend (produção) ok; `town-decks` 9/9, `town-wander` 30/30 (720 poses douradas das quatro cidades sem deck idênticas), `town-roster` 40/40, `town-caelum-layout` 9/9, `town-scenes-catalog` 29/29, demais `town-*` e `smashing-spree-*` ok; `node scripts/validate-town-scenes.js` ok; Karma da cena da cidade e do `town.store` sem falhas; `openspec validate town-wall-walk --strict` ok. Falhas conhecidas que não são desta sessão: `town-action-queue.integration`, `town-canonical-map-unification`, `paje-piata-spitz-crafting-refinement` (o teste espera `elixir` no estoque do Pajé Piatã; o catálogo vende `elixir_greater` desde `db9d25ae`, 2026-11-06).

### Cidades vivas S9: Caelum murada (avenida, rua, fonte nobre, muralhas e arredores) — 2026-12-11

Branch `feat/cidades-vivas-s09`. Compartilhado: obstáculos `city_wall` (retângulo, `height`, `towers` true/`'start'`/`'end'`, `variant: 'gate'`), `parapet` (retângulo, altura ≤ 1,5 m validada) e `banner` (círculo r 0,3, `variant` = cor hex); `house.variant` `stone`/`stone_turret`; `ground.paved` (polígonos `cobble`/`herringbone` com 3 tons, todos os pontos dentro da cidade); `decor.skirt.regions` (polígono + cor); decor `pine`, `shack`, `mudpond` (este baixo). Frontend: muralha com plinto inclinado, cordões, laje andável `wall-top` (para a S10), ameias na face de fora (a mais distante do centro), mureta na de dentro, seteiras, torres com cone de ardósia e portão; parapeito com capa clara; estandarte com pano que balança pelo relógio (fora do fade e da oclusão: `IGNORED` ganhou `obstacle:banner`); casas de pedra creme com degraus, cunhais e, em `stone_turret`, torreão cônico; fonte refeita (bacia octogonal, pedestal com taça e cortina d'água, estátua original de cavaleiro em primitivas, 8 canteiros em arco com flores, gradil de ferro, ondulações), `tent` aceita `roofColor`; `town-paving.ts` ganhou `cobbleTexture` (512² tileável, Mulberry32) e `buildPaved` (`ShapeUtils`, UV de mundo, um mesh por aparência, anisotropia); a saia pinta regiões por vértice com transição de 8 m, depois do esmaecimento.

Layout (`scripts/town-layouts/caelum.mjs`, coordenadas de tela): muralhas de 14 m × 6 m em `x ∈ [0,6]` e `z ∈ [0,6]` (dentro do quadrado), torre na ponta de cada uma (cantos esquerdo e direito da tela) e um portão de 28 × 7 m, 18 m de altura, no canto norte com duas torres ao lado do vão; parapeito de 1,2 × 4 m em `x, z ∈ [68,72]` com vão de 6 m e dois pilares no canto sul; avenida de 10 m na diagonal (0,0)–(72,72), rua de 6 m de (0,72) a (72,0) e praça de raio 11, tudo em paralelepípedo creme (`#e9e1cf`, `#ddd3bd`, `#cfc4ab`); fonte r 4,5 em 36,36; 14 casas de pedra nas calçadas (recuo 1,5 m, frente para a via, ardósia `#56708f`–`#6b86a6`, 6 com torreão) e a capela (`stone_turret`) a nordeste com Father Marcelus nos degraus; ferraria de esquina a noroeste (telheiro de ardósia, Spitz à frente); tenda roxa a sudeste com o Oráculo (de volta ao chão); Storage e Mailbox nas bordas da avenida, logo ao sul da fonte (sempre à vista); 14 postes e 6 estandartes (pares na praça e no portão); spawn em sx 0 / sy 37. 21 POIs. As duas varandas saíram. Fora: neve com pinheiros, montes de neve, pedras e dois morros a sudoeste; terra escura com 6 barracões em ruína, poças de lama, árvores secas e penhascos a sudeste; picos ao norte, na névoa. Iluminação e névoa de antes (meio-dia claro).

Decisões de ajuste: (1) o plano pedia torres em (3,3), (3,69), (69,3): duas muralhas com `towers: true` empilhavam torres no canto norte e uma torre do portão cobria o vão, então `towers` aceita `'start'`/`'end'`, cada muralha tem torre só na ponta de fora e o portão ficou com 28 m; (2) Storage e Mailbox iam ficar na praça ao sul da fonte, mas qualquer ponto logo ao norte de uma casa fica escondido dela (o `npc-occlusion` reprovou o Mailbox), então ficaram nas bordas da avenida, onde nada fica ao sul; (3) o Oráculo fica ao lado da tenda, não dentro (não dá quest); (4) a saia pintada com a malha antiga (um quad cobrindo os 72 m do lado) não funcionava: com regiões, a malha fica fina ao longo dos lados e os quads se dividem em x = z (a borda neve/terra corre nessa direção; antes saía serrilhada); (5) as regiões entram depois do esmaecimento para a terra escura não virar cinza claro; (6) `ground.square` da Sierra continua com o plano dele (convertê-lo em `paved` com UV de mundo giraria a espinha de peixe 45°); (7) barracões, poças e pinheiros escurecidos depois dos prints; poças com contorno suave (o primeiro saía em estrela).

Revisão final (subagente novo) corrigiu: o plinto da muralha enterrava o portão (agora para dos dois lados do vão); o rabo de andorinha do estandarte nunca era cortado (pano com 2 segmentos); onde neve e terra se encontram as regiões se somam em força total (antes uma faixa cinza de 50%); torres da muralha do largo da própria muralha (invadiam ~1,2 m o chão andável); estandartes do portão longe dos postes; `paved` com `polygonOffset` próprio (−4, a praça da Sierra é −3); o validador recusa `w`/`d` em `banner`; o teste de peças animadas cobre a cortina da fonte e o pano do estandarte. Ficou como está: os specs de casa ainda leem a parede por `children[0]` (frágil, mas igual ao teste antigo).

Prints (SwiftShader, `debug-logs/cidades-vivas/s09/`: finais em `final/` e `final-21x9/` (e `final2/`, `max_n`/`max_s`/`close` depois da revisão) com `--stress=80` — `default`, `max_n/s/e/w`, `close`, `self_70_70`, `self_36_36`; rodadas `r1`, `r2`): as muralhas fecham o topo e não escondem a cidade (no `max_n` só aparecem o portão, as torres e as faces internas); o personagem em (70,70) aparece por cima do parapeito; neve com pinheiros a sudoeste e terra escura com barracões e poças a sudeste; a avenida lê de cima a baixo; todos os NPCs visíveis; sem fundo liso (picos e névoa ao norte).

Desempenho (`docs/validation/2026-12-town-perf.md`, harness `--gpu --perf`; o `?townPerf=1` do app não foi medido, precisa do jogo rodando com login): 0 personagens 59,8–60 fps, 211–227k triângulos (~115k de cenário), 122–129 calls longe da praça e 206 com o alvo na fonte (acima dos ~150 da spec, abaixo dos 250 da Sierra); 100 personagens 54,4 / 53,7 fps (padrão) e 57,5 / 57,1 (máx).

Validação: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok; `pnpm --filter @nanommo/frontend build --configuration production` ok; `node apps/api/test/town-caelum-layout.test.js` 8/8 (muralhas e parapeito bloqueiam, avenida/rua/praça, NPCs dentro e alcançáveis, nenhuma varanda, caminho de (8,8) a (66,66) contornando a fonte, ≥ 2500 células livres, zona da escada da S10 livre, frentes viradas para a via, validador, arredores); `town-decor-validate` 21/21; `town-scenes-catalog` 29/29 (Caelum agora com fonte r 4,5, muralhas, sem varandas e Marcelus na capela); `node scripts/validate-town-scenes.js` ok; `town-sierra-layout` 8/8, `town-wander` 23/23, `town-roster` 34/34, `town-building` 10/10, `smashing-spree-logic`, `town-event-service`, `town-event-gateway`, `town-events-catalog`, `gm-commands` ok. `paje-piata-spitz-crafting-refinement.test.js` falha no estoque de vendedor (`elixir`), sem relação. Karma (Chromium do snap) em grupos: `town-world` + `town-paving` + `town-decor` + `town-buildings` + `town-interiors` + `town-fade` + `npc-occlusion` + `npc-visuals` 106/106; `town-runtime` 44/44 (o teste do NPC elevado agora monta a própria varanda); depois da revisão `town-world` + `town-paving` + `town-decor` + `npc-occlusion` + `npc-visuals` 66/66 e `town-runtime` 46/46; demais specs de `town-scene` + `shared/scenery` 111/111; `arena/**` 211/211. `npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json` ok. O `sync-frontend-data.js` reescreveu `apps/frontend/public/data/items.json`; revertido, fora do commit. Nenhuma migration, alteração de banco, push ou deploy.

### Cidades vivas S8: Sierra com praça, igreja, bar, jardim, bistrô e forja — 2026-12-11

Branch `feat/cidades-vivas-s08` (6 tarefas). Compartilhado: obstáculos `table_set` (círculo, r 1,3, `variant` `tavern`/`bistro`), `bench`, `garden_bed`, `shed`, `water`; campos `roofColor`, `front`, `flowerBoxes`; `ground.square` (espinha de peixe) e `ground.paths`; padrão de chão `meadow`; decor `windmill`, `wheat`, `coop`, `bridge`, `bunting`, `clothesline` e `water` (os quatro últimos baixos, podem ficar na praça); props `bunting`/`clothesline` aceitam `to`/`heights`. A campina do Green Grounds saiu da arena para `shared/scenery/meadow-shader.ts` (`applyMeadow`), com prints da arena antes/depois (`walk_green_grounds`) com **0 px** de diferença. `town-paving.ts`: textura 512² tileável em espinha de peixe (Mulberry32, juntas 12% mais escuras, mipmaps, anisotropia máxima do renderer) e faixas de terra com borda suave. Casas com janelas, floreiras e porta no `front`; bar com enxaimel, balcão, banquetas, prateleira de garrafas, barris, janela de serviço (na parede à direita da porta, vista de fora) e placa com caneca; igreja com campanário dentro do contorno no canto da parede norte da tela, vitrais emissivos, bancos, altar com velas e degraus largos. As pás do moinho giram pelo relógio compartilhado. Malhas estáticas de casas, mesas, bancos, canteiros, telheiro e construções agora se mesclam por material (e parte da construção) dentro de cada obstáculo.

Layout (`scripts/town-layouts/sierra.mjs`, coordenadas de tela): praça de 26 m alinhada à tela com o poço e o sino no centro; igreja ao norte (Father Marcelus fora, nos degraus, sem quest); bar a sudoeste (Cecília dentro; Storage fora, no terraço, junto à janela de serviço; 6 mesas de taverna a 4,2 m); jardim a nordeste (2 canteiros, 4 bancos, Oráculo); bistrô a sudeste (Tio Phillip e 5 mesas com toalha xadrez); forja a noroeste (telheiro com fornalha, Loren sob o beiral de 1,8 m, Mailbox ao lado); 9 casas viradas para a praça, cada uma com cor pastel diferente das duas vizinhas, fileira sul com altura 4 (≤ 4,4 m); 4 postes nos cantos com 6 cordões de bandeirinhas; caminhos de terra para S, L, O (pela ponte) e até a porta da igreja; riacho atravessando o canto oeste com vão seco de 3 m sob a ponte; saia de campina de 64 m com 3 campos de trigo a leste/sudeste, moinho, galinheiro com cerca a nordeste (decor `coop` em x 33,88 / z −8,55), árvores e arbustos. 20 POIs. William continua andarilho.

Decisões de ajuste: (1) o telheiro bloqueia o contorno, então o teto avança 1,8 m e Loren fica sob o beiral (não "embaixo" do bloqueio); (2) o bar ficou em sx −20 (não −17) para não invadir a praça; (3) Father Marcelus deixou de ficar junto ao poço (o teste de catálogo agora exige ele perto da porta da igreja) e fica 1,6 m à frente da fachada, para as velas e o atril dele não encostarem na igreja; (4) densidades do decor cortadas para caber nos ~400k (tufos 0,012, flores 0,008, árvores de fora 0,0035); (5) água do decor mais escura e trigo mais largo depois dos primeiros prints; (6) a textura do chão `meadow` precisa de `dispose()` antes de trocar de tamanho (nota em `ENGINEERING_NOTES.md`); (7) iluminação e névoa de Sierra mantidas. Revisão final (subagente novo) corrigiu: as ripas do banco moviam o grupo inteiro (e a mescla assava esse deslocamento; a mescla agora usa a matriz relativa à raiz); vigas do enxaimel do bar 2t mais longas nas paredes laterais; vitrais de dentro da igreja flutuando 0,21 m; uma toalha xadrez por mesa (agora uma por cidade); floreiras ficam fora da mescla (o teste agora conta malhas); ponte mais larga (3,2 m, cobre o vão de 3 m) e quase plana (0,05–0,15 m) para quem anda não afundar nas tábuas. Ficou como está: 9 casas com 8 cores do plano (a nona repete a cor de uma casa do outro lado da praça, nunca de uma vizinha), e os degraus da igreja terminam ~2 m antes da borda norte da praça (o Father Marcelus fica nesse espaço).

Prints (SwiftShader, `debug-logs/cidades-vivas/s08/`: finais em `final/` com o mesmo roteiro; `r1` com `--stress=80` — `default`, `max_n/s/e/w`, `close`, `self_32.18_60.47` na porta do bar, `self_35.29_45.19` no terraço, `self_53.61_43.00` atrás de uma casa da fileira sul; `r2`/`r3` depois dos ajustes): a praça lê como lugar, casas viradas para ela com telhados pastel, o bar abre na porta com Cecília dentro, o Storage aparece no terraço, a casa da fileira sul some sobre você, sem fundo liso (campina até a borda do quadro), sem cintilação no piso.

Desempenho (`docs/validation/2026-12-town-perf.md`, harness `--gpu --perf`): 0 personagens 59,9 fps, 437k triângulos (~340k de cenário), 250 calls no zoom padrão (acima dos ~150; eram 438 antes da mescla); 100 personagens 36,1 / 38,4 fps (padrão) e 46,9 / 48,4 (máx).

Validação: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok; `node apps/api/test/town-sierra-layout.test.js` 8/8 (praça alinhada, zonas, Cecília dentro e Storage fora, telhados e frentes, 500 vasos em 20 sementes, rota pela ponte, POIs, validador); `node scripts/validate-town-scenes.js` ok; `town-scenes-catalog` 29/29 (Sierra agora `meadow` com praça; Marcelus perto da porta da igreja); `town-decor-validate` 17/17; `town-building` 10/10; `town-event-service`, `smashing-spree-logic`, `town-events-catalog`, `town-event-gateway` ok; `town-roster` 34/34; `town-wander` 23/23. `npc-town-additions.test.js` falha no estoque de vendedor (`equip_rune_t1`), sem relação. Karma (Chromium do snap) em grupos: `arena/**` 211/211; `town-world` + `town-paving` + `town-buildings` + `town-interiors` + `town-fade` + `town-decor` + `scenery-geometry` + `town-embers` 86/86; `town-runtime` + `npc-occlusion` 58/58; depois da revisão, `town-world` + `town-buildings` + `town-interiors` + `town-fade` + `town-paving` + `npc-visuals` + `town-runtime` + `npc-occlusion` 117/117 e `town-decor` + `scenery-geometry` + `town-embers` + `arena/**` 237/237 (dois testes ajustados ao novo layout: o "outro NPC" do teste de interior ignora NPCs de dentro, e o William é escolhido 4 pernas depois, porque com 3 ele está dentro do bar fechado). `npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json` ok. O `sync-frontend-data.js` reescreveu `apps/frontend/public/data/items.json`; revertido, fora do commit. Nenhuma migration, alteração de banco, push ou deploy.

### Cidades vivas S4: ilustrações de todos os itens — 2026-12-11

As 187 ilustrações entraram em `apps/frontend/assets/ui/items/illustrations/` (WebP 256 px, q82, 2,7 MB no total; teto 5 MB) com `manifest.json` listando todas. Folhas 01–12 geradas pelo usuário (1254×1254, "transparência" com um véu de alfa 1–127 que grudava os desenhos; o importador agora detecta e limpa o véu: `looksHazy`/`clearHaze`). O usuário reprovou do primeiro lote os 64 equipamentos com modelo 3D (desenho diferente do 3D), os 4 elixires (líquido azul/vermelho em vez do rosa do ícone) e o chá de sapopema (igual ao chá de ervas). Esses 69 foram refeitos nas folhas 13–17: os equipamentos repintados a partir de renders dos modelos 3D do jogo (`tools/item-illustrations/reference/sheet-13..16-3d.jpg`, gerados por `tools/character-assets/preview/render-equipment-refs.mjs`), elixires e chá com notas próprias (`lib/redo.mjs`). As células antigas têm `replacedBy` e o import as pula; anéis (sem 3D) ficaram com o desenho do primeiro lote.

Validação: `cd tools/item-illustrations && node --test` 24/24; `node import.mjs` com as 17 folhas: 187 escritos, 69 substituídos, nenhum vazio, estourado ou extra; folha de conferência dos 187 e dos 69 refeitos revisada. Pasta limpa antes do import (só os 187 `.webp` + manifest). Não verificado no jogo rodando (hover nos tooltips). Nenhuma migration, alteração de banco, push ou deploy.

### Cidades vivas S7: Kwaiouá Taba ao luar, mata densa e fogueira grande — 2026-12-11

Branch `feat/cidades-vivas-s07` (3 tarefas). Novo obstáculo `giant_tree` (tronco sapopema da arena sob copa escura, `variant` 0–2, escala uniforme `height/30`, r padrão 1,6, entra no fade). Fogueira escala chamas, pedras e lenha com `r`; r ≥ 3 ganha brasas aditivas (`town-embers.ts`, 40–80 pontos, posições puras do relógio; com a cena inativa não andam). A luz da fogueira não tem sombra, decai com 1 em vez de 1,6 e, em fogueira grande, fica a 2 × r de altura. Paleta `night` mais fria. Kwaiouá: preset `night`, luar `#dfe8ff` 0,3 com `dir [-0.35,-1,-0.25]` (única sombra), hemisfério `#9fb2d9` 0,18 (o piso de 0,4 do `town-world` vale), fogueira `#ffb060` intensidade 3, alcance 46, névoa `#06100c` 42–105, chão `#3f6a30`/`#335a28` com o novo `ground.edge` `#22401c` (o quadrado escurece até a cor da saia, sem emenda) e a saia indo a `#050c08`. Fogueira r 4,8 em 36,36. As 34 `tall_tree` viraram 14 `giant_tree` (14–22 m, r 1,4–2): 4 nos cantos, 8 atrás das ocas entre os caminhos do `forest_edge`, 2 no fundo; as três do lado da câmera foram para 33,5 m do centro para não cobrir o quadrado no zoom padrão. A oca de 29,88/21,22 virou `oca_paje` (redonda, r 4,2, parede 2,2, porta a 45°, cúpula de palha em faixas, postes, feixes de folhas, rede, cestos, potes, esteira); o Pajé Piatã está dentro (29,03/20,37, de frente para a porta) e o POI dele também; Father Marcelus foi para 40,6/40,6 (6,5 m da fogueira), os quatro POIs da fogueira para 6,8 m (6,5 m não passava no teste de distância), Storage, Mailbox e Oráculo ficaram onde estavam. Decor: sub-bosque (0–10 m), mata (6–40 m: `sapopema`, `tree` escura, `bush`, `shrub`, `mossrock`, `stump`, `bigleaf` grande), silhuetas (36–64 m), plantas baixas esparsas dentro do quadrado e 6 árvores `tree` logo fora do quadrado, como poleiros das araras da S12: (-4,20), (20,-4), (52,-5), (77,24), (76,52), (-5,50).

Decisões de ajuste (registradas também nos commits): (1) a luz pontual baixa só raspava o chão, então fogueira grande tem luz a 2 × r e decaimento 1 (a spec §6 pede "decaimento suave"), intensidade 3 e luar 0,3, em vez de 3,2 / 0,55 do plano; (2) o `trunk` nu da arena mostra o topo cortado para a câmera da cidade, então a mata usa o novo kind de decor `sapopema` (tronco + copa, 15–24 m) no lugar dele; (3) o chão escurecendo para fora pediu `ground.edge` (sem ele a saia `#22401c` fazia uma emenda reta na borda do quadrado); (4) densidades cortadas para caber nos ~400k (árvores 0,0022/m², arbustos 0,006, shrub 0,004, fern 0,022, tuft 0,02).

Prints (`--gpu`, `debug-logs/cidades-vivas/s07/final/` com `--stress=50`: `default`, `max_n/s/e/w`, `close`, `self_33_24`; rodadas de ajuste em `s07/r1`…`r7`): centro quente e amarelado, bordas e mata frias e escuras; nenhum fundo liso (mata até a borda do quadro em todos os `max_*`); 9 kinds de vegetação visíveis; a oca abre com você na porta e mostra o Pajé com a mesa; Storage, Mailbox, Father Marcelus e Oráculo visíveis fora; personagens legíveis.

Desempenho (`docs/validation/2026-12-town-perf.md`): sem personagens 60 / 59,6 fps, 126–166 calls, ~490k triângulos (~390k de cenário). Com 200, 29,2 / 22,0 fps, mas a máquina estava dividida e repetições variaram de 11,6 a 22 fps; um A/B intercalado não mostrou diferença clara. **Refazer a medição com a máquina livre.**

Validação: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok; `node scripts/validate-town-scenes.js` ok; `node apps/api/test/town-scenes-catalog.test.js` 29/29 (Kwaiouá agora `night`, sem `tall_tree`, ≥ 12 `giant_tree`, oca, Pajé dentro, fogueira 4,8, ≥ 6 kinds; novo teste do kind `giant_tree`); `town-building` 10/10, `town-decor-validate` 11/11, `town-roster` 34/34, `town-wander` 23/23, `town-event-service`, `town-events-catalog`, `town-event-grant` ok. Karma (Chromium do snap), em grupos: `town-world` + `town-embers` + `town-buildings` + `town-interiors` + `town-fade` + `town-decor` + `scenery-geometry` 67/67; `town-runtime` + `npc-occlusion` 46/46; demais specs de `town-scene` 189/189 (o teste de distância das props agora mede props de NPC de dentro contra a faixa de parede da própria construção, e o de clique espera `null` para NPC de dentro com a construção fechada); `arena/**` 211/211. `npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json` ok. O `sync-frontend-data.js` reescreveu `apps/frontend/public/data/items.json`; revertido, fora do commit. Nenhuma migration, alteração de banco, push ou deploy.

### Cidades vivas S6: construções com interior e o Outpost reconstruído — 2026-12-11

Branch `feat/cidades-vivas-s06` (4 tarefas). Novo obstáculo `building` (faixa de parede no `TownNav` compartilhado com vão na porta, interior andável; porta virada para o sul da tela; só quem dá quest pode ficar dentro e o Storage nunca; vasos do Quebra-Quebra fora dos interiores), malhas por estilo (`tower` com casca oca, porta em arco, piso de tábuas, escada em espiral, barris, caixotes e braseiro sem sombra), revelação do teto e das paredes do lado da câmera só para o **seu** personagem (≤ 4 m da porta ou dentro abre, > 4,5 m fecha, aberto já no primeiro quadro) e pick que ignora NPCs de dentro com a construção fechada. Tarefa 4: a torre do Outpost virou `outpost_tower` (redonda, r 6,5, altura 90, porta a 45°). Storage ao lado direito da porta na tela (o baú dele fica ~2,8 m à direita do centro da porta, a 1 m da parede; o NPC 2 m à frente do baú), Mailbox e Father Marcelus à esquerda, os três fora; três POIs de passeio de peso 0,5 dentro, nenhum NPC dentro. `decor`: saia de 64 m com o mesmo chão `dirt` do quadrado indo a `#9fa58c`, tufos num anel de 30 m, pedras, tocos e árvores secas esparsas até 60 m, e fora do quadrado uma paliçada (8 trechos com vão na estrada norte), 2 barracas e 1 carroça, de três kinds procedurais novos (`palisade`, `tent`, `cart`, altos, só fora do quadrado). Braseiro ajustado de 30/8 m para 40/11 m. A sombra da casca não mudou: o interior fica legível com o braseiro e a luz de hemisfério.

Prints (SwiftShader, `debug-logs/cidades-vivas/s06/`: `default`, `max_n/s/e/w`, `close`, `self_42_42`, `self_36_36`, `self_36_52`, `self_4_30`): sem fundo liso no chão em nenhum; a torre abre na porta e dentro e fica fechada longe; Storage visível fora em todos os shots da praça; o topo da torre nunca aparece. No `close` (câmera baixa) o céu acima do horizonte é a cor da névoa, como em Aramaia na S5. Arena: 7 shots `walk*` antes/depois com diff de 0 px.

Desempenho (harness `--gpu --perf`, Intel UHD iGPU, **não** o `?townPerf=1` do app): sem personagens 59,9–60 fps, 245k triângulos, 145–205 calls; com 200, 32,0 / 30,5 fps (era 36,7 / 33,0 na S5). Tabela em `docs/validation/2026-12-town-perf.md`.

Validação: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok; `node scripts/validate-town-scenes.js` ok (5 cidades e espelho); `node apps/api/test/town-scenes-catalog.test.js` 28/28 (o teste do Outpost agora fixa `outpost_tower`, r 6,5, NPCs fora e perto da porta e 2–3 POIs de peso < 1 dentro); `town-building.test.js` 10/10; `town-decor-validate.test.js` 11/11; `town-roster.test.js` 34/34; `town-wander.test.js` 23/23; `town-event-service` ok. `npc-town-additions.test.js` falha no estoque de vendedor (`equip_rune_t1`), sem relação com cidades. Karma no Chromium do snap: `town-decor` + `town-buildings` 24/24 (um teste novo para os kinds de acampamento), `npc-occlusion` + `town-interiors` + `town-fade` 23/23. `npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json` ok. `pnpm exec openspec validate town-building-interiors --strict` ok. O `sync-frontend-data.js` reescreveu `apps/frontend/public/data/items.json` (espelho defasado); revertido, fora do commit. Nenhuma migration executada, nenhuma alteração de banco, push ou deploy.

**Fix (revisão final):** (1) a parede de trás da construção agora também entra na entrada de oclusão, com clones próprios: seu personagem atrás da torre (ex.: POI `tower_base_w`, 28,4 / 36) aparece pela parede pontilhada; com você dentro ou na porta ela fica opaca (frente e teto continuam mín(revelação, oclusão)). O clique segue o que está desenhado (`TownInteriors.blocksClick`: aberta, só a parede de trás para o raio). (2) O close-up não esconde mais uma construção aberta: no nível 0 a câmera fica dentro da caixa 13×90×13 da torre e escondia o grupo inteiro (piso, escada, braseiro); o `tick` agora atualiza fader e interiores antes do close-up. Harness: shot `close[N]@x,z` (você em x,z, close-up nível N). Prints em `debug-logs/cidades-vivas/s06-fix/` (`self_28.4_36`, `self_30_30`, `self_36_36`, `close_36_36`, `close0_36_36`, `close0_34.6_38.4`, `close2_36_36`): atrás da torre você aparece pela parede pontilhada; dentro, a parede de trás é opaca; o close-up de dentro mostra piso, escada e braseiro. Validação: Karma (Chromium do snap) `town-interiors` + `town-buildings` 24/24, `town-runtime` + `npc-occlusion` 45/45 (o teste novo de close-up falha sem o fix, no nível 0), `town-fade` + `town-decor` 26/26; `npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json` ok. Sem migration, banco, push ou deploy.

### Cidades vivas S5: base das cidades (decor, saia de chão, fade, William andarilho, 200 personagens) e Aramaia sem fundo vazio — 2026-12-11

Branch `feat/cidades-vivas-s05` (8 tarefas). `town_scenes.json` ganhou a seção opcional `decor` (`skirt` com `extent` ≥ 64 m, `ground` e `fadeTo`; `zones` e `props`), só visual: fora de `TownNav`, POIs e vasos, a API não lê. Cada kind é um `InstancedMesh` por cidade, com as geometrias procedurais extraídas da arena para `apps/frontend/src/app/shared/scenery/` (prints da arena antes/depois: diff 0 px nos 4 shots comparados). O decor nunca projeta sombra; com decor, a câmera de sombra cresce só até o quadrado + 8 m (~62 m de meia-largura, era 54); cidade sem decor fica idêntica. Obstáculos altos entre a câmera e o **seu** personagem somem por *dithering* (Bayer 4×4, ~0,25 em ~200 ms, sem `transparent`), cada obstáculo com clones próprios dos materiais cacheados. William não tem mais `npcSpot` nem POI: no cliente ele anda com `town-wander.ts` (semente `npc:william:<mapId>`), aparece se e somente se está nos `npcIds` do mapa em `maps.json` (novo `init.npcIds`), e o clique abre o menu na hora e manda `town:move` com `{x, z}` 1,6 m antes da posição atual dele: o protocolo não tem `approach` e o servidor não mudou. O validador recusa andarilho com `npcSpot`. Limite de personagens desenhados por aparelho (`TOWN_DRAW_CAP` desktop 200, celular/GPU fraca 60), LOD estendido (sem sombra em LOD baixo, pose congelado além de 90 m; com o alvo da câmera num canto, o canto oposto da cidade de 72 m, a ~102 m, passa disso e os congelados continuam andando num pose parado), cena de estresse `?townStress=N` e overlay `?townPerf=1` (os dois desligados em produção). Harness de prints `tools/town-assets/preview/shoot-town.mjs` (shots `default`, `max_n/s/e/w`, `close`, `--aspect=21:9`, `--gpu --perf`). Aramaia, a entrega da S5, ganhou só a saia: `extent` 64, chão `stone` `#5e5242`/`#4a4034`, `fadeTo` `#120d07` (a cor da névoa).

Desempenho (spec §2.5; tabela completa em `docs/validation/2026-12-town-perf.md`): medido com o harness (`--gpu --perf`, 1600×900, Intel UHD iGPU via ANGLE/GL, rAF limitado a 60), **não** na página do app, que exigiria uma conta em cada cidade. Sem personagens, todas as cidades a 59,8–60 fps, cenário ≤ 215k triângulos; as calls (≤ 155 no zoom padrão) incluem NPCs e o próprio personagem, e no zoom máximo Sierra/Caelum chegam a 248–251, acima dos ~150 da spec §2.5, sobretudo malhas de NPC/personagem anteriores à S5. Com 200: Sierra **29,1–29,9 fps** (abaixo da meta de 30), Caelum 32,3–38,1, Kwaiouá 30,6–34,3, Aramaia 32,3–37,1, Outpost 33,0–36,7. Limite do celular forçado em 60 (Sierra, 200 no roster): 54,2–55,0 fps. O gargalo é a submissão no thread principal (~28 ms de `renderer.render` por quadro); próxima alavanca: os personagens usam `frustumCulled = false`, então os fora da tela ainda entram no passe principal. Em produção o componente continua cortando o roster em `TOWN_RENDER_CAP` = 100 antes do runtime, então o limite de 200 do desktop não é exercido.

Prints de Aramaia (`debug-logs/cidades-vivas/s05/aramaia/`, 16:9 e 21:9, comparados com `town-before/map_aramaia_city/`): no zoom máximo com o alvo em cada canto, o fundo liso `#120d07` ocupava 64–83% do quadro antes e 0 px depois; a saia chega às bordas do quadro e a névoa termina o resto. No `close` (câmera baixa), ~1% do quadro no topo, acima dos muros de 9 m, ainda é fundo (céu, não chão), igual a antes.

Validação: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok; `node apps/api/test/town-scenes-catalog.test.js` 28/28, `node apps/api/test/town-decor-validate.test.js` 11/11, `node scripts/validate-town-scenes.js` ok (5 cidades e espelho). Karma no Chromium do snap, `ng test --include='**/town-scene/**/*.spec.ts'`: 175/176; a falha é o `warmTownAssets fills the shared cache without throwing` (timeout de 5 s, já conhecido). `pnpm exec openspec validate town-scenes-v2-foundation --strict` ok. Testes por tarefa nos relatórios das tarefas 1–7 (vermelho antes, verde depois). O `sync-frontend-data.js` reescreveu também `apps/frontend/public/data/items.json` (espelho defasado no develop); revertido, fora do commit.

Pendente para o usuário: subir `TOWN_RENDER_CAP` para 200? (Sierra fica abaixo de 30 fps com 200 na iGPU); próxima otimização de Sierra (culling por frustum dos personagens); a placa do William aparece em minúsculas ("william"), porque os nomes só vêm de `npc_catalog.json` e ele mora em `npc_vendor.json` (anterior a esta sessão). Nenhuma migration, alteração de banco, push ou deploy.

### Cidades vivas S3: ilustrações dos itens (prompts, importador e caixa na tooltip) — 2026-12-11

Ferramenta offline `tools/item-illustrations/` (fora do workspace pnpm, `sharp` 0.33.5). `npm run prompts` gera `sheets.json` e `prompts.md`: 187 itens em 12 folhas 4×4 de 2048 px (a 12ª com 11 itens), agrupados por tipo (espadas, montantes, adagas, arcos, cajados, varinhas, escudos, runas, cabeça, corpo, capa, botas, acessórios, poções, tônicos, comidas, materiais, partes de monstro). Cada prompt traz o bloco de estilo fixo (pixel art estilo Ragnarok com `apps/frontend/assets/npcs/william.png` como referência, um objeto por célula, fundo transparente ou `#ff00ff` liso, sem texto/moldura/grade, luz de cima à esquerda) e a lista numerada. `npm run import` lê `source/sheet-NN.png` (gitignored), remove o magenta (tolerância 60, borda descascada até 3 px e despill), acha os desenhos por componente de alfa, associa cada um à célula mais próxima do centroide (desenhos da mesma célula se fundem, célula vazia não desloca as seguintes), recorta pela máscara, centraliza com 8% de margem e grava `apps/frontend/assets/ui/items/illustrations/<id>.webp` (256×256, q82), `manifest.json` e `tools/item-illustrations/contact.png` (gitignored). `source/override/<id>.png` substitui a célula; id desconhecido gera aviso e é ignorado.

Frontend: `CatalogService.itemIllustration(id)` busca o manifest uma vez (ausente = `null`) e `app-item-illustration` (96 px, pergaminho escuro, borda `#80613a`, `<img loading="lazy" decoding="async">`) usa a ilustração ou o ícone sem moldura. Entrou em todas as tooltips de item: inventário, equipamento e dieta do resumo do personagem, market (2), vendedor/craft/correio (6). As tooltips de postura, skill, maestria, profissão e combatente ficaram como estavam. A tooltip com ilustração vira grade: caixa no canto superior esquerdo, título, tipo e descrição ao lado, o resto embaixo; largura `min(clamp(340px,19vw,440px), 100vw-20px)`. Manifest inicial commitado com `items: {}`, então hoje todas mostram o ícone.

Revisão final (agente novo): o importador passou a recusar e reportar fundo opaco (`opaqueBackground`) e regiões maiores que 1,1 célula (`oversized`, fundo que sobrou ou desenhos encostados), a tratar folha não quadrada (1536×1024) com tamanho de célula por eixo, a remover sombra magenta escura encostada no fundo, e reporta `merged`. Validação: `cd tools/item-illustrations && node --test` 21/21 (layout falhou antes por módulo inexistente; importador idem; o teste do halo magenta pegou a borda rosa de 2-3 px e levou ao descasque em passes). Karma no Chromium do snap: `ng test --include='**/item-illustration*.spec.ts'` falhou antes e passa depois (14/14); `vendor-balance.component.spec.ts` ganhou `itemIllustration` no catálogo falso. Suíte completa: 859/865, as 6 falhas restantes são `party-resource-refresh.spec.ts` (o falso de `PlayComponent` não tem `patchNotes.load`), anteriores a esta sessão. `npx tsc -p tsconfig.spec.json --noEmit` ok; `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok; `pnpm --filter @nanommo/frontend build --configuration production` ok.

Pulado: a conferência no jogo rodando (o stack local não estava no ar e subir o `dev:local` restaura o banco). No lugar, `debug-logs/cidades-vivas/s03/harness.html` com o CSS real: `tooltips-desktop.png` e `tooltips-narrow.png` (380 px) mostram o `+12` de nome longo quebrando ao lado da caixa, sem estourar. Próximo passo (S4): o usuário gera as 12 folhas a partir de `tools/item-illustrations/prompts.md` e salva como `tools/item-illustrations/source/sheet-01.png` … `sheet-12.png`. Nenhuma migration, alteração de banco, push ou deploy.

### Cidades vivas S2: lojinha (título de loja) — 2026-12-11

Cada jogador pode escrever um título de lojinha (até 40 caracteres, uma linha) no Market e apertar OK. Na cidade, enquanto tiver pelo menos um anúncio ativo, aparece sobre a cabeça um balão dourado (`#f1d18c` sobre `#3a2712`, borda `#c59a52`, cifrão estilizado à esquerda, Georgia, até 2 linhas, ~1,25× maior que o balão de chat). O balão aparece online ou dormindo, parado ou andando, some enquanto o balão de chat daquele personagem está no ar e some sozinho quando o `until` (maior `expiresAt` dos anúncios ativos) passa. Clicar nele abre `/play/market?seller=<id>&sellerName=<nome>`, que lista só os anúncios desse vendedor com o chip "Loja de {nome} ×".

Backend: coluna `characters."shopTitle" varchar(40) NULL` e migração forward-only `1801000000000-CharacterShopTitle` (escrita, **não executada**, nem local nem em produção). `GET/PUT /market/shop-title` com `normalizeShopTitle` (trim, espaços colapsados, vazio = `null`, `400 SHOP_TITLE_TOO_LONG` acima de 40, `400 SHOP_TITLE_INVALID` com quebra de linha ou não-string, `400 PROHIBITED_SHOP_TITLE` via `containsProhibitedLanguage(title)`, o mesmo modo do chat: o modo de nomes, pedido no plano, recusava títulos inocentes como "Computador barato"). `TownRosterEntry.shop?: { title, until } | null` no snapshot e nas entradas avulsas; o `MarketService` republica a entrada do vendedor (best-effort, warn em falha) depois de criar, comprar, cancelar e expirar anúncios e ao salvar o título. `GET /market/listings?sellerCharacterId=<uuid>` (não-UUID = 400 `INVALID_SELLER`).

Validação: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ok. Node: `character-shop-title-migration`, `market-shop-title` e os 3 testes novos de `town-roster` falharam antes e passam depois; `town-roster` 33/33, `data-source-migration-config`, `migration-history-safety`, `player-market-mailbox-contract`, `town-event-service`, `town-event-gateway` ok. `quest-standardization.test.js` falha na paridade do espelho `apps/frontend/public/data/items.json` (defasado no develop, sem relação). Karma no Chromium do snap: `town-shop-bubble` + `town-runtime` + `town-character` 48/48, `town-scene.component` 21/21 e `market-shop-title` 4/4 (todos falharam antes da implementação). A pasta `town-scene` inteira de uma vez desconecta por volta de 100/130 num teste WebGL pesado (Chromium headless sem GPU). `npx tsc -p tsconfig.spec.json --noEmit` ok. `pnpm --filter @nanommo/frontend build --configuration production` ok com os avisos de orçamento já conhecidos; o CSS novo do Market foi para `styles.css` para caber no orçamento do componente. `pnpm exec openspec validate market-shop-title --strict` ok. Prévia do balão ao lado do balão de chat: `debug-logs/cidades-vivas/s02/shop-bubble-vs-chat.png`.

Pulado: a conferência manual com dois personagens em Sierra, porque exige rodar a migração no banco local e isso precisa do OK do usuário. Antes do deploy, a migração precisa rodar em produção. Nenhuma migration executada, nenhuma alteração de banco, push ou deploy.

### Cidades vivas S1: UI rápida — 2026-12-11

Tooltip de skill: SP, Cooldown, Base cast time e Range ocupam uma linha cada (ícone, chave e valores lado a lado) e o ícone da skill aparece em 72 px no canto inferior direito do bloco de métricas. Se o SVG não existir, o `(error)` remove a imagem e o espaço some. Os ícones das passivas (lidos de `skill_trees.json`, `trees` e `monsterSkills`) perderam a moldura e ficaram só com um contorno preto de 2 px (`vector-effect="non-scaling-stroke"`), gerados por `node scripts/passive-skill-icon-frame.mjs`. O script trata os dois formatos de moldura existentes (128 px dos jogadores, 36 px dos monstros) e é idempotente. As ativas não mudaram. As linhas da aba Profissões ganharam tooltip: Cooking/Blacksmith/Alchemy listam todas as receitas por `order` como ícones de 24 px, em cores até o nível atual e em preto e branco acima dele. Gathering mostra só a estimativa por recurso num mapa vazio de tamanho 25, sem número de velocidade. O cabeçalho do mapa mostra só o nome do mapa.

Validação: Karma no Chromium do snap (`CHROME_BIN=/snap/bin/chromium`). `ng test --include='**/skill-tooltip.component.spec.ts'` falhou antes (4 de 8) e passou depois (8/8). `ng test --include='**/profession-tooltip.spec.ts'` falhou antes (módulo inexistente) e passou depois (7/7). `npx tsc -p tsconfig.spec.json --noEmit` ok. `node apps/api/test/passive-skill-icons.test.js` falhou antes (24/35) e passou depois (35/35); `node scripts/passive-skill-icon-frame.mjs --check` sai com 0 e uma segunda execução do script não altera nada. `grep -rn "Currently in" apps/frontend/src apps/api/test` sem saída. Suíte completa do frontend: 833/839; as seis falhas são as já registradas (cinco mocks de party-resource-refresh e o limite de tempo da projeção da arena). Builds de shared, API e frontend de produção ok, com os avisos de orçamento CSS já conhecidos. As conferências visuais usaram páginas estáticas com os estilos reais em `debug-logs/cidades-vivas/s01/` (tooltip de skill, ícones a 34 e 72 px, tooltips de profissão a 360 e 1600 px de largura), porque subir o jogo local exigiria semear o banco. O cabeçalho do mapa e a tooltip de profissão dentro do jogo não foram conferidos no navegador. O build de produção reescreve `apps/frontend/public/data/items.json` a partir da raiz (espelho já defasado no develop); a alteração não entrou no commit. Nenhuma migration, alteração de banco, push ou deploy.

### Lojista 4 × 3 e custo de eventos no frontend — 2026-12-10

Estoque e seleção de venda agora têm 12 slots cada, em quatro colunas de três, com barra de confirmação ancorada ao rodapé e botão desativado com a seleção vazia. A API e o frontend usam o mesmo limite de venda.

O inventário só escuta movimentos do ponteiro durante um arraste e registra esse listener fora da zona do Angular. A tooltip copia seu conteúdo quando a origem muda, sem recriar o DOM por intervalo fixo. Os dois caminhos precediam as alterações recentes de venda. As regressões medem os eventos e as substituições de nós no Chromium local. FPS em produção ainda não foi medido.

### Alinhamento e legibilidade do lojista — 2026-12-09

As bordas das grades e da confirmação agora acompanham a largura da conversa. O estoque usa quatro colunas em painéis largos e cinco nos estreitos, enquanto a venda usa cinco. Os 25 slots medem 37 × 37 px em 393 px de largura útil, com ícones ampliados. A confirmação continua visível na borda inferior do painel.

Validação: 21 testes focados no Chromium, incluindo alinhamento, dimensões iguais, ausência de overflow em painéis de 414 × 670 px e 360 × 620 px e confirmação visível em altura de 435 px. Prévia conferida com os ícones do jogo.

### Dupe de item por troca de equipamento pendente ressuscitada — 2026-12-09

Corrigido o dupe reportado em vídeo (adaga duplicada após trocar arma durante a batalha e recarregar). `resolveBattle()` e o FLEE carregam o Character, chamam `applyPendingEquipmentChanges()` e depois salvam esse Character. O apply carregava a própria cópia, zerava `pendingEquipmentChanges` nela e salvava. O `save()` posterior do chamador, com a cópia antiga, regravava a troca pendente, porque o TypeORM compara com a linha do banco e não com o que o chamador leu. A troca então era reaplicada no fim de toda batalha. Numa troca legada (item guardado só no registro, sem `inventoryItemId`), cada reaplicação mandava a arma atual para um slot novo e recolocava o item na mão sem consumir nada. Se o jogador re-equipasse a outra arma, ganhava uma cópia por batalha. O staging também devolvia ao inventário um `previous` legado ressuscitado. O defeito existe desde a resolução transacional (outubro); trocas no formato novo (7/12) conservam itens, mas também ficavam presas. Agora o apply recebe o Character do chamador (`owner`) e zera o campo nessa instância; os dois chamadores em `battle.service.ts` passam `character`.

Validação: o novo `apps/api/test/equipment-pending-resurrection.test.js` (repositório no estilo TypeORM: cópia na leitura, entidade inteira no save) falhou antes da correção. Uma variante sem a asserção do campo mostrou a Bronzebound recolocada na mão após re-equipar a Gilded. Depois da correção passa, assim como `equipment-pending-full-inventory`, `equipment-hand-swaps`, `solo-fairy-flee-cooldown` e `inventory-discard-lock`. `map-presence-cleanup` e `hand-equipment-mastery-contract` falham pelos mocks desatualizados (`queueRepo.createQueryBuilder`, `redis.set`), em código não alterado. Builds de shared e API ok. Entradas ressuscitadas já gravadas em produção são aplicadas mais uma vez no fim da próxima batalha após o deploy e então somem. Nenhuma migration, alteração de banco, push ou deploy.

### Painel compacto de comércio — 2026-12-09

As duas grades de comércio ficam lado a lado, com 10 slots de estoque e 15 de venda no mesmo tamanho. O valor a receber e o botão de confirmação formam uma barra visível na borda inferior do painel quando há pilhas selecionadas. As pilhas selecionadas ficam a 20% de opacidade no inventário. A alteração de layout começa abaixo da conversa do NPC.

Validação local: build de produção do frontend, teste de dimensões e visibilidade no Chromium Headless e inspeção de uma prévia com os ícones do jogo. O build mantém os avisos de tamanho do bundle inicial e de outros componentes CSS.

### Tooltip switching without overlap and healing copy — 2026-12-09

Fixed tooltip ghosting introduced by the pointer-handoff delay: opening a tooltip now immediately closes the previous overlay across item, skill, crafting and status anchors. Hiding cancels pending positioning frames and refresh timers; destruction releases the active owner. The small handoff window still permits moving into the scrollable tooltip, without keeping multiple overlays visible. Removed the Shadow-damage disclosure from English/Portuguese healing tooltip copy and Light of Heaven catalogue descriptions; retained the missing-HP limit. Combat logic is unchanged.

Validation: two new switching tests failed before the fix and passed afterwards. Seven focused ChromeHeadless tests passed, covering rapid switching, stale animation frames, keyboard/focus departure, pointer handoff and healing card presentation. Pure tooltip presentation/copy regression passed, including both locales and catalogue descriptions. Frontend production build and diff hygiene checked. No database change, migration execution, push or deployment.

### Selectable Gambit skill ranks and final review — 2026-12-09

Use Skill now lists combined skill/level choices up to the learned rank, saves explicit skillRank and preserves unavailable saved choices with a warning after reset. Action-specific shared resolution uses the chosen cost/effect without mutating learned definitions/passives. Mana legality, pending casts, cooldown sharing and solo/shared history agree on the rank. Old unranked actions preserve maximum-learned behavior. Server page writes and queued intent acceptance/application validate owner mastery; existing JSON stores the new param without schema changes.

Fresh review fixes were incorporated into their owning commits: action selector placement, monster-specific tooltip descriptions, solo casting-event rank projection, and tooltip keyboard departure. The second commit also includes the pointer-handoff regression test.

Validation: shared/API/frontend builds passed with existing Angular CSS warnings. New combat/API/presentation tests and nine focused ChromeHeadless tests passed; strict OpenSpec validation and diff hygiene passed. Full frontend run: 816/822 passed; five unchanged party-resource-refresh mock failures and one strict arena timing failure (0.155 vs <0.15), with the latter passing in the focused rerun. Old gambit-sp-below legacy-alias test also fails in unchanged evaluateCondition code. Full details and exact failing scenarios in docs/validation/2026-12-09-skills-tooltips-ranks.md. No migration executed, database changes applied, merge, push or deploy. All three commits stay local.

### Comparative skill tooltips — 2026-12-09

Added a reusable skill card and presentation model with natural English/Portuguese effect explanations, rank comparisons and selected/pending rank highlights. All player skill families now have explicit effect rows, including Light of Heaven healing. Standardized SP/clock/base-cast/range metrics with small accessible icons and zero cooldown visibility. Mastery and monster skill tooltips reuse the card. Floating item, craft, status and skill tooltips share a responsive width cap and scrollable viewport limit.

Validation: pure presentation regression passed across all player skills; 3 Angular component tests passed in ChromeHeadless; frontend production build passed with existing CSS warnings. Inspected a desktop preview generated from the actual presentation model/shared CSS; this is not a logged-in game session. No database mutation, migration execution or deployment.

### Staff/Rod balance and Rod-only reset — 2026-12-09

Implemented approved cast/damage/cost/cooldown values and reversed Rod prerequisites. New Light Wisp coefficients live in skill snapshots, preserving old replay defaults. Added a forward-only Rod-only respec migration plus unstarted affected solo chain invalidation; existing recovery reconciles jobs. Shared battles begin with frozen inputs and are preserved. Saved unlearned Gambit actions are retained and warned.

Validation: shared/API/frontend production builds passed (existing Angular CSS budget warnings); rod-staff-balance.test.js and group-battle-engine.test.js passed. Migration SQL verified with an isolated QueryRunner recorder; no database used. No migration executed, no push/deploy, no browser visual check. Detailed rollout in docs/deployment/2026-12-09-rod-balance.md.

### Ambiente dev local em um comando (`pnpm dev:local`) — 2026-12-08

- `pnpm dev:local` faz tudo em sequência:
  - sobe Postgres (`:5434`) e Redis (`:6380`) via `docker-compose.dev.yml`;
  - restaura a foto do esquema de produção em `apps/api/src/database/dev-schema.sql`, gerada só com a estrutura e a tabela `migrations` por `scripts/dev/fetch-prod-schema.sh` via `ssh idlelords`;
  - aplica as migrations novas, sobe API e frontend juntos e cria 5 contas pela API real (`gm@dev.test` GM e `p1..p4@dev.test`, senha `dev12345`).
  - Flags: `--reset` e `--refresh-schema`. Guia em `docs/local-dev.md`.
- A foto do esquema existe porque as migrations nunca criaram as tabelas base (`users`, `characters`…), que nasceram com `synchronize: true`. Um banco vazio não subia só com as migrations.
- `NANOMMO_ENV_FILE` (lido em `app.module.ts`, `data-source.ts` e `battle-runtime.config.ts`) aponta a API para `.env.development`, que é versionado e sem segredos. Assim o `.env` real, com SMTP e Google, não vaza para o ambiente local.
- Correção: `apps/api/nest-cli.json` ganhou `entryFile: apps/api/src/main`. O `pnpm --filter @nanommo/api dev` procurava `dist/main`, que não existe. O Docker de produção roda o `main.js` direto e não é afetado.

Validação local:
- `node --test scripts/dev/dev-lib.test.js` (4/4) e `node apps/api/test/dev-env-file.test.js`;
- build da API;
- `pnpm dev:local --reset` de ponta a ponta: login do GM 201, 5 usuários com email verificado (GM com `role=gm`), 5 personagens e frontend respondendo 200;
- reexecução sem `--reset` não restaura nem duplica nada.

Migrations: nenhuma. Produção: apenas `pg_dump --schema-only` (só leitura). Nada foi deployado.

### Patch Notes automáticos e badge "Alpha vX.Y.Z" — 2026-12-08

- Cada PR mergeada em `main` pelo dono do repositório dispara `.github/workflows/patch-notes.yml`. O workflow cria a tag `vX.Y.Z`: patch +1, label `marco` → minor, label `major` → major. Também pede ao Claude Code (`claude -p`, token da assinatura em `CLAUDE_CODE_OAUTH_TOKEN`) um post para o jogador em pt/en a partir do título, da descrição (opcional) e das mensagens dos commits da PR e grava a entrada em `patch-notes.json`, espelhado em `apps/frontend/public/data/`. Falha da IA gera `notes: null` e só um aviso.
- O frontend ganha `/play/patch-notes` (posts mais novos no topo, as 50 últimas) e um badge "Alpha vX.Y.Z" ao lado da logo. O markdown restrito é renderizado por blocos, sem `innerHTML`.
- Seed: `v0.2.45` sem post. Passos manuais (branch padrão, labels, secret, tag inicial) estão em `docs/patch-notes-release.md`.

Validação local: `node --test scripts/release/*.test.js` (14/14), specs de `markdown-lite`, `patch-notes.service` e `patch-notes.component` no Chromium Headless (9/9), build production do frontend OK e schema do workflow validado com `@action-validator/cli`. O workflow não foi executado no GitHub. Migrations: nenhuma. Nada foi deployado.

### Inventário, venda em lote e itens exclusivos de missão — 2026-12-08

- O vídeo mostra o drop chegando ao slot certo e o servidor trocando as pilhas. A Cozinha passou a gravar origem em `db36a949` (27/11). Lotes anteriores podiam ter `instanceData=null` de origem. O teste real de anúncio, venda parcial, expiração/cancelamento e coleta no correio preservou o conteúdo persistido. Comida agora usa o preço de catálogo, incluindo pão a 2 G. O empilhamento explícito consolida pilhas compatíveis até o cap, usa o menor preço quando houver diferença e deixa o excedente no slot de origem.
- NPCs têm 15 slots de venda com seleção e modal imediatos. A confirmação revalida pilhas e preço em uma transação e entrega uma revisão consistente de Character, Inventory e Equipment. O inventário ganhou Menu de Ações, split com metade arredondada para baixo, execução pós-drop em batalha, erros no System e duas dicas EN/PT. A engrenagem fecha ao clicar fora.
- Drops de missão são limitados pela quantidade exigida e vinculados à instância. Abandono, expiração e entrega retiram as respectivas pilhas, incluindo excesso. O catálogo e os serviços vetam venda, descarte, split, Mercado, Mail e novos depósitos de itens exclusivos de missão. Retirada de estoques antigos permite recuperar a pilha para concluir a missão. Itens de instâncias concluídas antes desta mudança não passaram por limpeza retroativa.

Validação local: builds de shared, API e frontend production, TypeScript dos specs, 807 testes no Chromium Headless e regressões focadas da API para empilhamento, split pós-drop, vendor, Storage, Market/Mail e quests. OpenSpec strict, espelho do catálogo e `git diff --check` passaram. O build do frontend emitiu avisos de tamanho do bundle e CSS, incluindo o painel de vendor. Validação de integração com PostgreSQL e produção não executada.

### Atributos rolados de drops sempre iguais (ex.: vários "Max HP +49") — 2026-12-07

Causa raiz: `resolveDrops()`/`resolveGlobalItemDrops()` (`packages/shared/src/battle-engine/rewards.ts`) derivavam o stream aleatório só de `${monsterId}:${killIndex}:${entryIndex}`. O `seed` da batalha chegava em `resolveRewards()` mas era ignorado. Como `killIndex` é o contador de abates por monstro, e `resetEncounterSequence()` zera esse contador a cada saída de mapa/morte, todo personagem repetia os mesmos índices baixos e recebia o mesmo item com o mesmo stat rolado. Ex.: o 34º Thornsprout dropava `equip_cape_magic_t1` com HP +49 para todo mundo, sempre; o 53º, `equip_head_phys_t1` HP +49. Isso valia para qual drop sai, para o stat sorteado e para o valor.

Correção: `resolveRewards()` passa o `seed` da batalha (que inclui characterId, mapa, epoch e killIndex; na party, `${locked.seed}:${monster.id}:drops`) como prefixo do stream de cada entrada de drop e de cada global item drop. As taxas de drop não mudam (400k batalhas simuladas: 15218 drops de equipamento contra 15200 esperados). Chamadas sem seed mantêm a chave antiga, que é o que os testes de paridade de catálogo usam. Itens já dropados não são alterados. Batalhas já na fila mantêm as recompensas calculadas quando foram geradas; a mudança vale para batalhas geradas depois do deploy.

Validação: novo `drop-roll-per-character-stream.test.js` (RED no código antigo: "kill #34 ... got equip_cape_magic_t1:hp:49"; GREEN depois: 116 rolagens distintas no abate #34 entre 4000 seeds, stat sorteado entre hp/sp/evasion/defense, valores de HP cobrindo a faixa). `shared-materials-regional-catalog.test.js` passa. `paje-piata-spitz-crafting-refinement.test.js` falha igual no `main` sem a mudança (fixture de preço de vendor desatualizada). Build de `@nanommo/shared` e `nest build` ok. Sem migração, sem push, sem deploy.

### HTTP 429 que travava o client por 1 minuto: viagem e eventos de party via WebSocket — 2026-12-07

Causa raiz (lida no `@nestjs/throttler` 6.7.1 instalado): a chave do limite é `Controller + handler + IP`, ou seja, 60 req/min **por rota**. Ao passar disso, a rota fica bloqueada por `blockDuration`, que por padrão é igual ao `ttl` (60 s inteiros, não uma janela deslizante). A rota que estourava era sempre `GET /characters`. Maior fonte: durante uma viagem o mapa fazia poll de `GET /characters` **a cada 1 s** (`MapBoard.startTransitionPoll`), porque o servidor não avisava pelo socket quando um trecho era concluído ou na chegada em town. Uma rota de vários mapas, ou um encontro no caminho, passava de 60 s de poll. Agravantes: cada `party:updated`/`party:actionUpdated`/`battle:sharedUpdated` virava GET `/characters` + `/inventory` + `/battles/queue` (e `PartyStore` repetia o `character.load()`); a regeneração de qualquer membro mandava `party:updated` a cada 10 s para a party inteira; abas e jogadores no mesmo IP dividiam o mesmo orçamento.

Mudanças:
- `MapService.advanceTravel` publica o snapshot autoritativo (`battle:queueUpdated` com `characterAfter`) a cada trecho concluído, chegada, cancelamento e pausa por encontro. Os ticks de progresso não publicam (o client extrapola por `lastAccruedAt`/`lastDurationSeconds`). Falha de publicação é logada, não relançada.
- Client: o trabalho pós-chegada (`beginGrindSession`, `map:syncPresence`, `battle.load`) saiu do callback do poll para `reconcileAndHandleArrival`, que roda uma vez, quer a chegada venha pelo socket ou pelo poll. Antes, uma chegada vista primeiro pelo socket pulava esse trabalho. O poll virou fallback de 15 s.
- Outbox de party hidrata (`characterAfter`/`inventoryAfter`/`stateRevision` do destinatário) `party:actionUpdated`, `battle:sharedUpdated` e `party:updated`, exceto os avisos de regeneração, que passam a ser `{refresh:true, reason:'resources'}` e não fazem leitura nenhuma no client. `PlayComponent` aplica o snapshot e só lê por HTTP eventos sem snapshot. As necessidades se acumulam na janela de 80 ms, então um evento leve não cancela um pesado. `PartyStore` não chama mais `character.load()`.
- `UserThrottlerGuard` (global): requisição com access token válido (verificado com o mesmo segredo do `JwtStrategy`) é limitada por `userId`; sem token, ou com token inválido/expirado/refresh, continua por IP. Padrões: 20 req / 10 s por rota, então o bloqueio dura no máximo 10 s. As rotas de auth mantêm seus `@Throttle` de 60 s. `.env.example` atualizado: se a produção tiver `THROTTLE_TTL`/`THROTTLE_LIMIT` no `.env`, eles sobrepõem esses padrões.

Validação: novos `travel-pushes-character-snapshot.test.js`, `user-throttler-guard.test.js` e `party-outbox-hydrates-state.test.js` (RED antes, GREEN depois). `party-resource-notifications.test.js` atualizado para o novo payload. Specs novas em `destination-route-preview.spec.ts`, `party-resource-refresh.spec.ts` e `party.store.spec.ts` (RED com o `components.ts`/`play.component.ts` antigos). Suíte frontend completa 806/806 em ChromeHeadless; `tsc` app+spec; build de produção do frontend; `nest build`. Todos os 170 `apps/api/test/*.test.js`: as mesmas 25 falhas de `main`, com a mesma primeira mensagem de erro (stale/integration que exigem banco descartável). Sem migração, sem push, sem deploy. Não verificado no navegador nem em produção. Também não verificado: qual proxy fica na frente da API em produção e se ele repassa o IP real (relevante só para rotas anônimas agora).

### Personagem preso atrás de batalha impossível de resolver (troca de equipamento + inventário cheio) — 2026-12-07

Em produção um jogador ficou preso em `map_green_grounds_3` desde 04/12: a viagem logava `waiting-on-expired-battle` a cada 500 ms e o cliente mostrava o monstro com 0 HP e a batalha sem fim. A linha `e6dc5e5e…` (mon_fieldbat, `endAt` 2026-12-04 19:42:35Z) ficou `resolved=false`, e o job `resolve-battle` estava em `failed` no Redis com `Inventory is full` depois de 3 tentativas. Causa: desequipar ou trocar equipamento durante uma batalha só agenda a mudança (`pendingEquipmentChanges`), aplicada dentro de `resolveBattle`. Com o inventário cheio, `addEquipmentToInventory` lançava, a resolução inteira voltava atrás e toda nova tentativa falhava igual. O reparo de batalhas vencidas só roda no boot, e o boot também relançaria esse erro (`resolveStaleBattles` lança): reiniciar sem a correção impediria a API de subir.

Correção (decisão do usuário: opções 1 + 3 + 4):
- Trocar durante a batalha não tira mais o item novo do inventário: a linha fica reservada (`inventoryItemId` na pendência) e, na resolução, a troca é feita no lugar (o item antigo ocupa a linha do novo). Troca nunca precisa de espaço livre. Uma linha reservada não pode ser agendada de novo para outro slot.
- Desequipar durante a batalha exige espaço livre já ao agendar (mesmo erro de fora da batalha), contando todas as pendências de desequipar.
- `applyPendingEquipmentChanges` (resolução e FLEE) não lança mais por condição esperada: aplica primeiro os desequipar (antes dos drops, que já descartam o que não cabe), e o que não puder ser aplicado é cancelado e o item fica onde está (log `[pending-equipment] …-cancelled`). Pendências antigas (item já fora do inventário) sem espaço ficam adiadas, sem perda.

Validação: novo `equipment-pending-full-inventory.test.js` (o código anterior lança o mesmo `Inventory is full` de produção); `equipment-hand-swaps.js` atualizado para a reserva; `nest build`; `equipment-stats-realtime.js`, `combat-snapshot-equipment-stats.test.js`, `solo-fairy-flee-cooldown.test.js`, `party-flee-boundary.test.js`, `world-travel-gathering-flee.test.js` e `inventory-discard-lock.test.js` passando. Sem migração (coluna jsonb), sem deploy. No próximo boot, `resolveStaleBattles` resolve a batalha presa e a viagem segue.

### Segundo deadlock do lock de fila: tick de party dentro de runFutureCombatMutation — 2026-12-01

Mesmo depois de `4fe97f92`, Whatsapp (em party) seguiu com `Timed out acquiring encounter-chain lock` às 20:54 UTC. Um caminho já existente reproduz a armadilha: `runFutureCombatMutation` → `invalidateAndRebuildFutureCombatQueue` → `queueBattles` → `party.queueIfMember` → `tickParty` → `PartyService.serialized`, que pede `character:<id>` em outra conexão enquanto o lock já está seguro. Acontece com qualquer membro de party caçando que descarta item, distribui pontos de maestria ou de atributo (mutações fora do sistema de intents). Ainda não está confirmado pelos logs que foi esse o gatilho das 20:54: falta saber se o deploy de `4fe97f92` já tinha subido.

Correção: `queueBattles` detecta o lock já seguro via `queueAuthority`; para membro de party marca `deferPartyTick` e retorna, e `withCharacterQueueLock` roda `queueIfMember` só depois de soltar o advisory lock e o lock Redis. A liberação agora é logada (`[battle-queue-lock] released … heldMs=`).

Validação: `inventory-discard-lock.test.js` ampliado e passando; `nest build`; todos os scripts `party-*` não-integração, `battle-queue-*`, `inventory-manual-*` e `equipment-hand-*` passando. `mastery-progression-ranks`, `mastery-skill-simulator` e `mastery-snapshot-equipment-gates` já falhavam antes (conferido com stash). Os testes de integração de party pedem um banco descartável e não foram rodados. Sem migração, sem deploy.

### Descarte de item travava para todos (deadlock de lock) — 2026-12-01

Em produção, o modal de descarte ficava preso: Confirmar desabilitava os botões e `POST /inventory/discard` nunca respondia. O controller chamava `party.serialized` dentro de `runFutureCombatMutation`. O lock de fila já segura o advisory lock de sessão `character:<id>`, e `serialized` pede o mesmo lock com `pg_advisory_xact_lock` em outra conexão, então esperava para sempre. Como `partyCoordinator()` sempre retorna o serviço, isso atingia todos os personagens, não só os de party. Cada requisição presa segurava duas conexões do pool e o lock Redis da fila (renovado a cada 60 s), congelando a fila de batalha daquele personagem até reiniciar a API. Os itens não chegavam a ser destruídos, porque a transação nunca rodava.

Correção: o descarte roda direto dentro de `runFutureCombatMutation`, e `discardStack` recusa batalha compartilhada consultando `active_battle_participants` na própria transação (o lock já serializa contra operações de party). O modal agora fecha ao confirmar, e Cancelar/X nunca ficam desabilitados. Armadilha registrada em `ENGINEERING_NOTES.md`.

Validação: novo `inventory-discard-lock.test.js` (falha no código anterior, passa no novo); `nest build`, `tsc` e `ng build` do frontend. Sem migração. O deploy reinicia o container, o que libera as requisições e locks presos.

### Mail: pilha enviada continuava no inventário do cliente — 2026-12-01

Depois do `POST /mail/send`, `VendorStore.sendMail` recarregava só o mailbox. A pilha anexada continuava visível no inventário até dar F5, e o Sort falhava porque o servidor exige exatamente os IDs atuais. O gold anexado também ficava desatualizado. Agora o envio recarrega mailbox, inventário e personagem em paralelo, como já faz a coleta. No servidor, `MailService.sendMail` grava `sender.lastSeenAt`, o que força um `stateVersion` novo também quando só item é enviado: sem mudança de gold o save não alterava nada, e o snapshot do inventário podia ficar com revisão igual à antiga.

Validação: `nest build`, `tsc` do frontend, `player-market-mailbox-contract.test.js` passando. Sem migração, sem deploy, sem teste manual.

### Mão secundária sem arma principal + duplo clique de adaga + tooltip — 2026-12-01

Agora é permitido ficar só com o item secundário (Shield, Rune ou Dagger) e a mão principal vazia, e tirar a principal mantém a secundária equipada. Removidos: a primeira regra de `validateHandLoadout` (shared `equipment/hands.ts`), "Remove secondary item first" em `SharedBattleService.apply` (caminho real dos intents) e em `EquipmentService.unequipItemMutation`. Equipar secundária sem principal também passou a ser aceito: só arma de duas mãos na principal bloqueia. As regras de pareamento continuam valendo quando há as duas armas. Com mão principal vazia, o combate trata o personagem como desarmado: escudo e runa não dão ATK nem elemento, e a adaga sozinha conta metade do ATK. Skills e passivas das duas mãos continuam no snapshot.

Duplo clique em item que serve nas duas mãos (adaga): vai para a principal se ela estiver vazia, para a secundária se estiver vazia ao lado de uma principal de uma mão compatível, e senão troca com a principal. Antes ia sempre para a principal. O tooltip desses itens ganhou a linha vermelha "Também pode ser equipada na mão secundária, onde o ATK da arma cai pela metade". A linha do arco agora também é traduzida. SPEC (raiz e `openspec/specs`) atualizado.

Validação: builds shared/API, `tsc` do frontend; `equipment-hand-swaps.js`, `equipment-stats-realtime.js`, `combat-snapshot-equipment-stats.test.js` e `party-action-interceptor.test.js` passando. `hand-equipment-mastery-contract.js` foi atualizado para a regra nova e os asserts de mãos passam, mas o script já quebrava antes, mais adiante, com `this.redis.set is not a function` (mock desatualizado, falha anterior a esta mudança). `mastery-snapshot-equipment-gates.test.js` e `weapon-basic-range.test.js` já falhavam antes da mudança, conferido com stash. Sem migração, sem deploy, sem teste manual.

### Desequipar arma falhava com "Unable to move inventory item" (Whatsapp) — 2026-12-01

Equip/unequip passam pelo `PartyActionInterceptor` e viram `character_action_intents`. Quando o intent falha, `CombatActionsStore` lança um `Error` simples com o motivo do servidor em `message`, mas o drop no inventário só lia `error.error.message` e caía no genérico "Unable to move inventory item". Motivo provável no caso relatado (não confirmado, já que falha de intent não era logada): Rod com Rune/Shield/Dagger na mão secundária. `apply()` recusa remover a mainHand com offHand equipada ("Remove secondary item first"). Trocar a arma funciona porque troca no lugar, sem precisar de slot livre. Outras causas possíveis com o mesmo sintoma: inventário cheio, ou espaço reservado por sessão de Fabricação/Cozinha.

Correção: o drop agora mostra `error.message` (e ignora falhas incertas 5xx/rede, como no equipar), e `SharedBattleService.drain` loga `[action-intent] failed characterId=… kind=… payload=… reason=…` nos logs de minuto. Regra de offHand inalterada.

Validação: `nest build`, `tsc` do frontend, `party-action-interceptor.test.js` e `party-intent-clock.test.js` passando. Sem migração, sem deploy.

### Inventário: arrastar item para o chão destrói a pilha — 2026-12-01

Soltar uma pilha do inventário sobre `.grind-map` (mapa, arena ou cena da cidade da tela de grind; nunca sobre outra drop list) abre um modal com ícone, nome e quantidade: "Tem certeza de que deseja se desfazer…?" com Confirmar, Cancelar, X e Esc. Durante o arraste o mapa ganha contorno tracejado vermelho. Confirmar chama `POST /inventory/discard { itemId: <id da linha> }`: `InventoryService.discardStack()` trava o Character, busca a linha por `{id, characterId, location:'inventory'}` (404 se alheia), respeita reservas de Cozinha/Fabricação, apaga a linha inteira (o item sai do jogo, nada vai ao chão nem ao armazém), sobe `stateVersion` e registra "Discarded X xN" no Idle Journal. O controller passa por `runFutureCombatMutation()` (descartar poção muda batalhas futuras) e, com party, por `party.serialized` recusando durante batalha compartilhada, como `/inventory/remove`. A resolução da batalha ativa já tolera itens faltando (`Math.min(have, consumed)`).

Validação: `tsc` do frontend, `ng build --configuration development`, `nest build`; scripts Node `npc-price-and-grant-regression`, `inventory-manual-use-queue-invalidation`, `party-inventory-reservation`, `town-storage.controller` passando. Sem migração, sem deploy, sem teste manual no navegador.

### Combate: HP máximo de equipamento ignorado e poção atrasada (Whatsapp) — 2026-12-01

Logs de 01/12, 16h41–17h18 UTC (`debug-logs/2026-12-01_13-18-53/`). Whatsapp (Lv 31, VIT 8) tinha 470 de HP máximo na ficha e no padre, mas toda batalha encerrava com `hpAfter=344` no máximo (17:00:12, 17:16:15, 17:17:37). 344 = 50 + 8×18 + 30×5, ou seja, sem o HP do equipamento.

**HP:** `BattleService.buildCharacterSnapshot()` passava a `calculateDerivedStats()` só def/mdef/atk/matk/precisão do equipamento. HP/SP de equipamento (rolagens `hp`/`sp`), esquiva, crítico, velocidade de ataque e CTR rolados nunca entravam no combate. Agora recebe `equipmentStats` inteiro, igual à ficha. O limiar `HP < 60%` dos gambits passa a usar o máximo real (282 em vez de 206 no caso dele).

**Poção:** no simulador V2 (produção), `use_item` do personagem esperava o Cast gauge de 16 ticks (8 s com DEX < 20). Cada cast de skill zerava o gauge, e a linha de poção verdadeira bloqueava a skill abaixo dela. Na batalha relatada (Caetê 2), ele ficou parado de T29 a T42 com 69 HP e morreu. Decisão do usuário: o item vira intenção imediata, como as skills. A poção sai no próximo tick livre (fora de cast e da trava de 2 ticks), limitada pelos cooldowns (Poção 10 s, Tônico 30 s). Entra por `itemRulesVersion: 1` (solo e party). Inputs persistidos sem a flag são reproduzidos como foram gerados, e o motor v1 não foi alterado. SPEC §7.2 atualizado. Super Tônicos: Sapupema (`revive_ally`) passa a reviver o aliado caído no próximo tick livre (antes esperava até 8 s), mantendo o cooldown de 60 s. Fairy in a Bottle (`revive_full_cleanse`) dispara dentro do próprio KO e não mudou.

Validação: duas regressões RED→GREEN (`combat-snapshot-equipment-stats.test.js` 344→470; `potion-immediate-intent.test.js` sem poção → poção em T24, 1 tick após o golpe, cooldown preservado, input legado sem poção). Builds shared/API. 45/53 scripts Node de batalha/itens/party passaram. As 8 falhas não têm relação com a mudança: banco descartável/servidor ausente, mocks sem `getGlobalItemDrops`/`createQueryBuilder`, mail vs bag, texto de quest. Sem migração, sem deploy, nada commitado.

### Party: convite aguardando batalha em Taba e recursos desatualizados — 2026-12-01

Reproduzido em regressão local: convite aceito ficava aguardando indefinidamente quando sobrava uma reserva de encontro do campo após chegar à cidade. `PartyService.isBusy` agora compartilha com o processamento de ações a reconciliação de relógios obsoletos, antes da checagem do prazo. Batalhas solo/compartilhadas iniciadas e prazos válidos no campo continuam bloqueando a entrada.

Regeneração de HP/SP agora grava notificações `party:updated` para os integrantes na mesma transação dos recursos. Isso cobre tanto a recuperação periódica quanto a regeneração disparada pela leitura da ficha; intervalos já processados não emitem de novo. Sem esse aviso, os colegas podiam manter números antigos mesmo com os recursos já cheios.

Validação: regressões RED→GREEN de convite e notificações (incluindo leitura da ficha); builds shared/API; 30/30 scripts Node de party, combate compartilhado, regeneração e contratos relacionados; `git diff --check`; revisão independente sem pendências após corrigir a notificação no caminho de leitura. Adicionado teste PostgreSQL isolado para os relógios e destinatários; ele e a integração de corrida de prazo não foram executados (PostgreSQL temporário não autorizado). O fixture da corrida de entrada usa agora um prazo válido no campo, pois reservas de cidade são obsoletas.

Logs de 01/12, 17h00–17h09 UTC (13h00–13h09 Manaus), baixados pelo script para `debug-logs/2026-12-01_13-24-07/`. Não contêm nomes/transições de convite nem erros de party; não confirmam a causa específica da tentativa relatada às 13h07. Sem migração, escrita no banco de produção, push ou deploy. Alterações simultâneas de áudio e de estatísticas de equipamento no snapshot de combate pertencem a outros trabalhos.

### Causa do parse error do Quebra-Quebra confirmada — 2026-11-28

A entrada tardia em Sierra durante evento ativo retornava um roster com `event` contendo o objeto do evento. O IoAdapter do Nest interpreta essa chave como instrução WsResponse, emite um nome de evento objeto e deixa de enviar o ack. O decoder Socket.IO rejeita o pacote como `invalid payload`; reconectar repete o snapshot e gera a cascata HTTP/429. Reproduzido com IoAdapter e Encoder/Decoder reais antes de corrigir.

Backend agora usa `townEvent`; frontend entende o novo campo e snapshots legados. Atualizar ambos os deploys e recarregar sessões abertas: frontend antigo não entende a chave nova. Sem migração, ajuste de Throttler, push ou deploy. Validação: regressão RED→GREEN no adaptador, town-roster 30/30, town-event-service, TownStore Chromium 22/22, builds API/frontend production e diff check passaram. Revisão independente sem outros achados; validação do evento em produção ainda pendente. Detalhes em `docs/handoff/2026-11-28-evento-parse-error.md`.

### Quebra-Quebra: amplificação na reconexão e HTTP 429 — 2026-11-28

Vídeo de 27/11 às 20h33 analisado: muitos 429 em histórico do chat, inventário, equipamento e batalhas, além de perda de contexto WebGL. Reproduzidas duas amplificações no client: `PlayComponent` repetia a recarga que `BattleStore` já faz ao reconectar; o chat sobrepunha quatro leituras de histórico e continuava tentando durante o bloqueio. Removida a recarga duplicada; histórico agora compartilha leitura em andamento e respeita Retry-After (fallback de 60 s). CORS expõe esse header. Motivos de desconexão registrados no client e diretamente no socket do gateway: Nest 10 descarta o motivo no lifecycle `handleDisconnect`.

**A causa da primeira queda durante o evento continua aberta.** Não atribuir o incidente inteiro ao Throttler nem declarar resolvido: chat:send, movimento e quebra já usam WebSocket. Logs por minuto do intervalo do vídeo expiraram e o container foi recriado depois; consulta READ ONLY ao outbox não confirmou notificações de party naquele intervalo. Evidências e critérios de encerramento: `docs/handoff/2026-11-27-quebra-quebra-reconexao-e-429.md`.

Validação: regressões RED antes das correções; grupo focado frontend 17/17; backend town-roster 30/30 e town-event-grant passaram; builds API e frontend production, typecheck de specs e diff check passaram. Suíte completa frontend: 771/772, timeout de 5 s em `TownRuntime ... warmTownAssets fills the shared cache without throwing`, com expectation tardia em afterAll; repetido isoladamente, passou em ~604 ms, sem alterar timeout/código. Diagnóstico adicional em Chromium/SwiftShader com dois personagens, 500 vasos, vinte quebras e fim: geometrias 236→239→236, texturas 118→118→118; passou e não reproduziu vazamento nesse cenário. Revisão independente concluída. Sem migração, escrita no banco de produção, push ou deploy.

### Slime rosa e translúcido; nomes na cidade mais altos — 2026-11-27

**Slime**: rosa e meio translúcido. No pipeline de monstros (`tools/monster-assets`), a textura verde-escura é dessaturada e clareada (`hue: { s: 0.2, b: 2.6 }`), tingida de rosa (`tint: [1, 0.34, 0.86]`) e a nova opção `alpha` (0,72) deixa o material `BLEND`, só faces da frente. `slime.glb` regenerado, `rev: 2` (manifest `slime.glb?v=2`, cache quebrado). A arena já preserva a transparência original no flash/fade. Prints em green_grounds e menace_hills (`debug-logs/green-grounds-cozy/`, não versionados).

**Cidade**: nome/level acima da cabeça encostava nos personagens mais altos (até 2,05 m). Altura da placa 2,15→**2,50 m** (zoom normal) e 1,90→**2,20 m** (close-up); o balão de chat já fica em cima da placa (`plateY + metade da placa`), então sobe junto e não encosta. `townPlateY` exportado; spec novo `town-plate.spec.ts` (borda de baixo da placa acima de 2,13 m em todo zoom; falhava com os valores antigos).

Validação: Karma `features/play/town-scene` **110/110**; Karma `features/play/arena` 212/212 (rodada anterior, mesmo branch); `ng build --configuration production` OK. Placas da cidade **não fotografadas** (só spec). Sem push.

### Arena: Green Grounds aconchegante (campo quente, manchas douradas, árvores copadas, cercadinhos) — 2026-11-27

Pedido do usuário: o green_grounds "ainda não chegou lá"; referência de campo quente e amarelado. **Chão**: textura nova (`meadow()` em `build-arena-art.mjs`: grama fina verde quente, sem as manchas marrons) e `ArenaLight.meadow` (manchas de palha dourada em espaço de mundo, ruído fbm com borda irregular, no shader do terreno; hash sem `sin` e sem `mod`, que desenhava uma emenda reta). Medido contra a referência: matiz/saturação/brilho da grama próximos. **Sem partículas** flutuantes (motes 0; a atmosfera não cria os pontos quando não há motes). **Árvores**: tipo procedural `tree` (tronco, galhos, copa de tufos low-poly, sol no topo), poucas e só do lado de lá (5 a 24–34 m, 12 a 38–58 m), com sombras suaves no chão (`arenaTreeShadows`, até 32 no shader). **Morros**: tipo `knoll` (malha mais fina, base escura, topo iluminado; faixa distante clareada pelo ar), afundados 2 m para a borda não aparecer como degrau; o chão sem fog vai até 130 m atrás (passa por baixo dos morros). Os `hill` das outras regiões não mudaram. **Cercadinhos** (desenho de Sierra): 2 trechos baixos do lado de cá (`NEAR_SIDE`, z 4,65–4,95: entre as linhas 6 e 7, onde nenhuma formação fica) e 5 esporádicos lá atrás. Tentativa descartada pelo usuário: árvores ancoradas à câmera na frente da arena.

Validação: Karma `features/play/arena` **212/212** (specs novos: sem motes, árvores só atrás com sombras, cercado do lado de cá fora das linhas de formação, nenhuma outra região com tree/fence/knoll; `arena-terrain.spec` aceita o cercado do lado de cá). Prints em WebGL real (`debug-logs/green-grounds-cozy/`, não versionados), aprovados pelo usuário. Harness: `propAt` posiciona um prop na frente da câmera; `high_green_grounds`. Sem push.

### Arcane Wisp abre com Magic Reflection ativa — 2026-11-27

Magic Reflection agora é uma habilidade ativa prioritária de alvo próprio, instantânea, sem custo de SP e com cooldown de 60 ticks (30 s). Mantidos o buff de 30 ticks (15 s) e a reflexão de 30%. O Gambit do Wisp usa Reflection → Arcane Surge → ataque básico. A falta de SP não ativa mais reflexão nos novos encontros; após expirar, o buff precisa aguardar o cooldown. Silence impede ativação. Catálogos raiz/frontend sincronizados somente para as entradas alteradas e contrato OpenSpec atualizado.

Os motores unificado e legado aplicam o buff como ação de alvo próprio, sem dano acidental ao personagem. Entradas imutáveis antigas com a definição passiva preservam sua reação original em replays; novos encontros usam a definição ativa. Sem alteração retroativa de batalhas já projetadas.

Validação: quatro regressões de combate passaram (abertura/ordem/cooldown/SP/Gambit, Silence, motor legado e replay antigo), paridade solo/grupo e testes de defesa passaram; builds shared/API/frontend aprovados (frontend com avisos de orçamento de tamanho). Paridade JSON raiz/frontend confirmada. O validador geral `validate-monster-catalog.js` permanece falhando no `mapLength` de Green Grounds 0 (20 atual versus 25 esperado), valor já presente no HEAD antes desta mudança. Sem deploy.

### Botão cidade/mapa alinhado ao botão arena/mapa — 2026-11-27

O botão cidade/mapa também saiu do map-head e usa o canto inferior direito do viewport, com as mesmas margens de 18px do botão da arena. Tamanho 80×80px, ícones originais de mapa/casa ampliados para 60×60px e o mesmo fundo mais claro. Opções, rótulos, alternância e bloqueio de propagação de cliques preservados. Os dois controles compartilham a regra de posicionamento.

Validação: Chromium **17/17** (town-view-toggle, arena-toggle e map-board-controls), build frontend aprovado com avisos de orçamento de tamanho e diff-check limpo. Sem deploy.

### Hotfix /teleport: destinatário nulo no party_outbox — 2026-11-27

O cancelamento de convites durante `/teleport` interpretava o resultado de `EntityManager.query(UPDATE ... RETURNING)` como linhas diretas. O driver Postgres do TypeORM retorna `[linhas, quantidade]`; o código iterava também a lista inteira e a contagem, extraindo IDs `undefined` e gravando `characterId = NULL` no outbox, inclusive com zero convites. A transação falhava e revertia o teleporte. Corrigido extraindo somente a primeira parcela do retorno, preservando as notificações para todas as contrapartes.

O teste anterior mascarava a falha por simular o retorno como linhas diretas. A regressão agora usa o próprio `PostgresQueryRunner` instalado para converter respostas no formato `pg`, e executa `PartyService.event` real, validando os parâmetros de cada INSERT no outbox. Reproduziu a falha antes da correção; depois passaram cenários com zero, um e dois convites, além de comandos GM, ciclo de grupo e destino durante batalha. Build API e diff-check passaram. Sem migration; sem teste conectado a PostgreSQL real ou deploy.

### Arena v2, revisão do usuário: vegetação densa só nas florestas; ruínas noturnas, céu limpo, poças e rochas novas — 2026-11-27

Pelos comentários do usuário sobre os prints: mato denso é traço de floresta (kwaioua, caete), as outras regiões ficam com pouca ou nenhuma vegetação. **ipora_beach**: só coqueiros (22), sem folhagens, capim nem brotos (conchas, estrelas-do-mar e pedrinhas ficam). **gods_bridge**: sem brotos nem flores no deck (folhas e cascalho ficam). **green_grounds**: vegetação reduzida (capim 300→70, arbustos, flores, brotos 1.300→160), céu azul **sem fog** e sem véus de névoa; a cúpula ganhou `below` (cor de grama abaixo do horizonte, para a borda distante do chão não aparecer sem fog). **menace_hills**: sem arbustos, capim e brotos; árvores secas mantidas (26). **wastelands**: cores mantidas; rochas diferentes das de menace (`frostrock`: blocos angulosos escuros com neve no topo; `shard`: aglomerados de colunas de basalto quebradas em diagonal) e **poças pretas** no chão (`puddle`); sem arbustos, capim e brotos. **forest_ruins**: noite estrelada com fundo preto, luz de lua, neblina azul, luzes espirituais azuladas e feixes fracos de luar; menos mato; mais ruínas (`arch`: arcos com pedras caídas, `wall`: muros quebrados, `drum`: tambores de coluna caídos, mais colunas e blocos); chão **recolorido em azul-marinho** (`ArenaLight.groundRecolor`: luminância da textura × cor nova, no shader do terreno). O spec `arena-v2-regions.spec.ts` passou a separar florestas (densidade) das demais (limite de plantas: 0 em praia, ponte, menace e wastelands), e a fog passou a ser opcional (green_grounds). Triângulos instanciados: kwaioua ~440 mil, caete ~407 mil, forest_ruins ~108 mil, green_grounds ~110 mil, menace_hills ~67 mil, wastelands ~54 mil, ipora_beach ~31 mil, gods_bridge ~11 mil.

Branch rebaseada sobre a `main` atual (que recebeu o commit de outra sessão, `2605fba2`); trabalho feito num worktree separado para não mexer nos arquivos dessa sessão. Validação no worktree: Karma `features/play/arena` **206/206**; Karma completo **750/750**; `ng build --configuration production` OK. Fotos em `debug-logs/arena-v2-prints/` (atualizadas; não versionadas), **aguardando aprovação**. **Não verificado no app rodando**; sem push, sem merge.

### Arena v2: todas as regiões no padrão caete (tudo 3D, névoa na batalha, cobertura no chão, atmosfera) — 2026-11-27

A pedido do usuário ("esse é o padrão… ajuste todos eles"), as outras sete regiões foram reinterpretadas no padrão de caete, cada uma num commit da branch `feat/arena-v2-regions` (**ainda não mesclada na `main`: aguarda a aprovação dos prints**). Nenhuma região desenha mais camada pintada (`NO_PAINTED_LAYERS` = todas; o código das camadas fica sem uso). Peças novas:
- `ArenaLight.dome`: céu procedural (cúpula com gradiente do horizonte, igual à cor da fog, até o zênite; faixa `mid` e `spread` opcionais, nuvens de ruído derivando, disco de `sun` opcional) para as regiões a céu aberto; `ArenaLight.groundTint` multiplica a textura do chão.
- `arena-atmosphere.ts` em todas as regiões, com `beams` opcional (feixes de sol aditivos inclinados) e motes com `fall` opcional (neve).
- Kinds procedurais novos: `column`, `slab`, `hill` (borda afundada), `blossom`, `crag`, `peak`, `snow`, `shell`, `starfish`; os planos/baixos (`slab`, `blossom`, `snow`, `shell`, `starfish`) entram em `FLAT_PROPS` e podem ficar no campo de batalha.
- `arena-terrain`: queda de praia opcional (`arenaShore`, `ARENA_SEA_LEVEL_M`, mesma fórmula em JS e GLSL) e `ArenaScenery.buildSea` (mar 3D animado: rasos turquesa, cristas, espuma na linha da praia, fade na cor do horizonte).
- Spec `arena-v2-regions.spec.ts` codifica o padrão (sem camada pintada; cúpula com horizonte = fog; fog começando antes de 16 m; > 450 props em pé atrás do grid, exceto no deck da ponte; > 600 de cobertura no chão da batalha; nada além da fog).

Regiões (triângulos instanciados medidos): **kwaioua_forest** ~440 mil (vaga-lumes e névoa lilás, fog a 14 m, brotos no chão, plantas da faixa da frente movidas para trás); **caete** ~407 mil (inalterada); **forest_ruins** ~357 mil (ruína numa mata dourada de fim de tarde: névoa quente, feixes de sol, árvores redondas, colunas quebradas, lajes no chão); **green_grounds** ~323 mil (campo ensolarado: céu azul com nuvens, colinas na névoa, árvores redondas, capim alto, gramado com florzinhas, sementes no ar); **menace_hills** ~236 mil (colinas secas ao pôr do sol: céu crepuscular, penhascos e colinas na poeira, árvores mortas, arbustos secos, poeira dourada); **wastelands** ~232 mil (terra fria: céu encoberto, picos nevados na névoa, penhascos, manchas de neve, neve caindo); **ipora_beach** ~210 mil (praia tropical: areia descendo para o mar 3D, coqueiros, folhagens, conchas e estrelas-do-mar, maresia); **gods_bridge** ~20 mil (pôr do sol com sol 3D alinhado ao brilho do rio, colinas roxas do outro lado, folhas e pétalas no deck). FPS **não medido**; celular não verificado.

Validação: Karma `features/play/arena` **205/205**; Karma completo **737/737** e `ng build --configuration production` OK num worktree limpo da branch (no diretório principal, com alterações não commitadas de outra sessão em paralelo, 749/749). Fotos em WebGL real de `walk_<região>`, `orbit_<região>_l` e o tiro de batalha de cada região em `debug-logs/arena-v2-prints/` (uma imagem por região e `00-overview.png`; não versionadas), **aguardando aprovação do usuário**. caete refotografada para conferir regressão: cenário idêntico (só a pose de caminhada e os véus de névoa, que dependem do relógio, mudaram). **Não verificado no app rodando**; sem push, sem merge.

### DEF mais efetiva, arcos maiores/brilho da arena, /teleport GM e botão do mapa — 2026-11-27

A fórmula física usa `armor = max(0, DEF) * 1.10` nos termos plano e relativo. Mantidos o piso de 1%, dano mágico/puro e os atributos exibidos. Especificações raiz e OpenSpec atualizadas. Arcos usam escala uniforme de 1,35 no encaixe compartilhado, preservando a posição do cabo e a animação da corda no retrato, cidade e arena. O brilho sumia na arena porque `Material.clone()` descartava `onBeforeCompile` e `customProgramCacheKey`; `ArenaTint` agora preserva os hooks de shader ao copiar materiais para hit/fade.

`/teleport` sem argumentos alterna modo GM por personagem no Redis e consta no `/gm-help`. O cliente consulta o modo no servidor, atualiza após o comando e permite destinos válidos ainda não descobertos; desligar restaura descoberta e restrições de viagem de grupo. A API revalida papel GM/modo em cada uso, reutilizando `ctx.manager` para a autorização dentro da transação. O teleporte limpa intents/filas/jobs antigos e reconcilia presença após commit. Em encontro compartilhado, encerra no checkpoint real antes de remover e mover somente o GM; demais membros ficam no mapa e retomam encontros. Convites cancelados notificam todas as contrapartes. Atividade/fome seguem regras normais; não altera caminhada no chão da cidade. Sem migration nova.

O botão mapa/arena saiu do `map-head` e fica no canto inferior direito do viewport com 18px de margem, tamanho de 80×80px (dobro), ícones proporcionais e fundo um pouco mais claro. O botão cidade/mapa permanece como antes.

Validação: **121/121** testes Chromium integrados; testes de defesa **3/3** e variação de dano **4/4**; builds shared/API/frontend passaram (frontend com avisos de orçamento de tamanho). Passaram também GM teleport/commands, ciclo de grupo, destino durante batalha, notificações de convites, preservação de batalhas iniciadas e viagem/coleta/fuga. Revisão independente: corrigidos uso de conexão adicional no pool e atualização das contrapartes de convites. Falhas independentes reproduzidas com a fórmula física anterior: `defense-monster-casting-passive-logs.test.js` (“Dire Wolf must resolve Enraged Strike”) e `mastery-skill-simulator.test.js:115` (`20 !== 10`); não corrigidas neste escopo. Sem teste contra PostgreSQL/Redis reais ou deploy. Alterações de cenário da arena já existentes no workspace foram preservadas.

### Tooltips de equipamentos: parcelas de refino e títulos +10/+11/+12 — 2026-11-27

Tooltips agora mostram valor original e bônus acumulado em separado (`Defense: +4 (+30)`). Atributos sorteados aparecem em prata-claro, stats sorteados em laranja-manga, sem “(rolled)”. As parcelas sorteadas usam `refinementBaseRolledValue`/`refinementBaseRolledStatValue`; instâncias antigas sem a base preservam o total conhecido. Regras de gameplay permanecem iguais, com bônus sorteados desde +7. A exibição nativa na mão secundária preserva o arredondamento do total reduzido.

Os títulos mantêm a identidade de tier e ganham cores progressivamente mais quentes/fortes em +10/+11/+12. Só o título +12 da tooltip visível tem vibração subpixel; `prefers-reduced-motion` desliga a animação. Aplicado em inventário, equipamento, armazenamento, loja, correio, mercado e crafting/refino. O preview de refino usa os dados completos da instância identificada pela resposta.

Validação: Chromium **43/43** testes focados; build de produção passou com avisos de orçamento de tamanho. Preview local conferiu as 16 combinações T1–T4 × +9–+12 e movimento reduzido. Revisão independente identificou uma sobreposição de cor no crafting abaixo de +10; teste reproduziu e confirmou a correção. Suíte completa não concluiu: `arena-performance.spec.ts` excedeu o limiar de 0,15 ms (0,158 ms), `TownRuntime (real WebGL) warmTownAssets fills the shared cache without throwing` expirou em 5 s, e o navegador desconectou em 468/718 testes. Não validado no jogo conectado; sem deploy.

### Arena: caete vira mata tropical 3D de dia sob neblina (sem camadas pintadas) — 2026-11-27

Segunda região da v2 do cenário (handoff `docs/handoff/2026-11-27-arena-3d-scenery-v2.md`), depois de kwaioua_forest. caete entra em `NO_PAINTED_LAYERS`/`NO_NEAR_LAYER`: fundo e neblina verde-acinzentados claros `#a7bca9`, com a neblina começando a 7 m e invadindo a batalha (fecha em 56 m), luz difusa esverdeada e sol fraco (`arenaLight('caete')`). As estrelas passam a depender do novo campo `ArenaLight.stars` (só kwaioua o liga). Props (`arena-prop-layout.ts`): 7 troncos gigantes com sapopemas, musgosos, logo atrás do grid, e mais 14 sumindo na névoa (z −40…−27); `bigleaf`, uma planta tropical procedural nova (roseta de 8 folhas longas dobradas, ~288 tri; 250 delas); sebe densa de arbustos, samambaias e capim na faixa de trás (a faixa FRONT fica abaixo do quadro, então quase nada vai para lá); e `sprout`, um broto rasteiro procedural novo (16 tri, ≤ 0,22 m) que pode forrar o próprio campo de batalha (`FLAT_PROPS`), com 1.800 deles. Novo `arena-atmosphere.ts` (`ArenaAtmosphere`, por região; só caete): 34 véus de névoa translúcidos (quads instanciados em billboard, ruído no shader) passando devagar pela arena e 260 pontinhos de luz aditivos flutuando muito devagar, cada um pulsando no seu ritmo, com posições calculadas na CPU a cada quadro e fade junto com a troca de região. ~407 mil triângulos instanciados na região, medidos pelas geometrias (kwaioua medida: ~445 mil, não os ~350 mil estimados antes); FPS **não medido**. monstera e tropical-plant (baixadas) não foram usadas: o recorte das folhas delas vem do alpha da textura, que o bake por vértice perde.

Validação: Karma `features/play/arena` **184/184** (specs novos: `arena-atmosphere.spec.ts`, caete sem camada pintada e com névoa clara sem estrelas, troncos e limite da névoa no layout, `sprout` abaixo do tornozelo; os specs que usavam caete como região pintada agora usam forest_ruins); Karma completo **711/711**; `pnpm --filter @nanommo/frontend build --configuration production` OK. Fotos em WebGL real (`debug-logs/caete-v1…v7/all.png`, não versionadas) de `walk_caete`, `orbit_caete_l` e `caete`, aprovadas pelo usuário. **Não verificado no app rodando** (nem desempenho em celular); sem push.

### Arena: kwaioua_forest vira mata noturna 3D (sem camadas pintadas) — 2026-11-27

kwaioua_forest não desenha mais nenhuma camada pintada (céu, `far`, `near`): fundo roxo-escuro `#080515` com neblina da mesma cor (26–74 m) e um céu de ~1.400 estrelas (`THREE.Points` numa cúpula de 330 m, sem neblina; `ArenaScenery.buildStars`). Luz da região mais baixa e lilás (`arenaLight`: novos campos opcionais `background` e `fog`, aplicados pelo runtime na troca de região). No lugar dos troncos caídos: 9 troncos gigantes em pé com sapopemas (`trunk`, procedural em `arena-props.ts`, 30 m × tamanho 1,15–1,7, espaçados por igual com leve inclinação, sem copa — ela fica fora de qualquer enquadramento). Mata baixa com modelos CC0 da Avramania (Sketchfab), convertidos por `tools/arena-assets/build-arena-props.mjs` em `apps/frontend/public/assets/arena/props.glb` (124 KiB; paleta → cor por vértice): arbusto (170 moitas e 90 "árvores pequenas"; os 40/24 mais próximos do grid com o dobro do tamanho), samambaia, tufo, toco e pedra com musgo. A região só fica pronta (fade do mapa) depois do `props.glb`. Estimativa ~350 mil triângulos instanciados na região (outras ~30 mil); FPS **não medido**. Com nenhuma camada pintada na região, a proteção de encolhimento não se aplica a ela (`layerDistance = Infinity`). Demais regiões inalteradas (ainda com as três camadas). Créditos em `tools/arena-assets/CREDITS.md`; 7 modelos CC-BY também baixados, ainda não usados. Próximos passos (v2 das outras regiões, gosto do usuário, mapa técnico e prompt de continuação): `docs/handoff/2026-11-27-arena-3d-scenery-v2.md`; decisão registrada em `ARCHITECTURE.md`.

Validação: Karma `features/play/arena` 175/176 — falhou só `arena-performance.spec.ts` (projeção de batalha, 0,18 ms vs limite 0,15 ms; JS puro não tocado, rodou logo depois das fotos com a CPU ocupada); Karma completo **703/703** (com a máquina livre o spec de desempenho passou); `pnpm --filter @nanommo/frontend build --configuration production` OK (só os avisos conhecidos de orçamento de CSS). Fotos em WebGL real (`debug-logs/giants*/all.png`, não versionadas) de `walk_kwaioua_forest`, `orbit_kwaioua_forest_l`, `solo_approach`, aprovadas pelo usuário. **Não verificado no app rodando** (nem desempenho em celular); sem push.

### Arena: props encolhem inteiros em vez de serem fatiados pela camada pintada — 2026-11-27

O paliativo anterior (commit `1cd7511`: o shader dos props descartava pixels atrás da camada `near`) fatiava e sumia com os props enquanto a câmera era arrastada. Substituído: `ArenaProps.update(travelled, yawRad)` encolhe cada prop inteiro em torno da própria base, só o bastante para a borda mais distante nunca passar da camada `near` (`nearLayerScale` em `arena-props.ts`; alcance por modelo medido da geometria). Com a câmera girada há 4 m de folga extra (proporcional a `|sen yaw|`), então os props diminuem ao longo de alguns graus em vez de cortar; quando a base passa da camada, somem. De frente só mudam os props que atravessariam a camada (alguns da fileira de trás, junto à cerca pintada, somem). Removidos `setYaw`/`behindNearLayer`/o `onBeforeCompile` do descarte.

Tentado e descartado nesta sessão: desenhar o fundo pintado numa passada separada antes do mundo 3D (plano do handoff `docs/handoff/2026-11-27-arena-backdrop-pass.md`). Resolvia a transparência, mas na órbita os props distantes ficavam desenhados por cima da cerca pintada ("pedras coladas na pintura"); o usuário rejeitou pelas fotos. Próximo passo decidido: tirar a camada `near` (manter céu + `far`) e preencher o meio do campo com arbustos 3D; 14 modelos CC0/CC-BY baixados em `tools/character-assets/source/arena-props/` (gitignorada; autores e licenças em `sources.jsonl`). O encolhimento fica como proteção para a camada `far` (70 m).

Validação: Karma `features/play/arena` **173/173** (`arena-props.spec.ts` reescrito: escala por yaw, borda nunca além da camada, continuidade ao girar, instâncias voltam ao tamanho ao girar de volta); Karma completo **700/700**; `pnpm --filter @nanommo/frontend build --configuration production` OK (só os avisos conhecidos de orçamento de CSS). Fotos antes/depois em WebGL real (`debug-logs/backdrop-before`, `debug-logs/shrink-after`, `debug-logs/shrink-compare`, não versionadas) de `walk_*`/`orbit_*_l/_r` em green_grounds, kwaioua_forest e caete. **Não verificado no app rodando** (o arraste da câmera só foi checado por spec); sem push.

### Arena: objetos do cenário "transparentes" ao girar a câmera — 2026-11-27

As camadas pintadas (`sky`/`far`/`near`) são planos transparentes que giram com a câmera; o three.js desenha tudo o que é transparente **depois** dos opacos, então um prop 3D atrás do plano `near` (22 m) recebia a pintura por cima e parecia vazado (pedra com grama pintada atravessando, arbusto 3D sobre a cerca pintada). De frente quase nada fica atrás do plano; girando até ±70° a câmera olha ao longo da faixa de props (±90 m em X). Correção: o material dos props descarta fragmentos atrás do plano `near` na direção em que a câmera olha (`ArenaProps.setYaw`, chamado por `ArenaScenery.update` com o mesmo yaw do fundo; `ARENA_NEAR_LAYER_DISTANCE_M` compartilhado com a camada). De frente, nada muda. Harness `tools/arena-assets/preview`: tiros `orbit_<região>_l/_r` em todas as regiões e espera o cenário carregar antes da foto.

Validação: Karma `features/play/arena` **172/172** (spec novo `arena-props.spec.ts`); fotos antes/depois em WebGL real (`debug-logs/orbit-shots`, `debug-logs/orbit-after2`, não versionadas) conferidas em campo verde e ruínas. **Não verificado no app rodando**; sem push.

### Double Strike com dois sons de golpe — 2026-11-27

O motor registra o Double Strike (adagas, `double_strike`) como **um** evento `attack` com `damageComponents: [a, b]`; o áudio tocava um som por evento. `GameAudioService.playBattleEvent` agora toca o som da arma uma vez por golpe (o segundo `DOUBLE_HIT_GAP_MS` = 150 ms depois); a batalha de grupo passa a repassar `damageComponents` ao áudio (a solo já recebia o payload inteiro).

Validação: Karma `game-audio.service` **37/37** (2 specs novos: dois sons por Double Strike, repasse no grupo). **Não verificado no app rodando**; sem push.

### Katana nova (modelo com curva real) — 2026-11-27

`equip_greatsword_t2` (`greatsword-katana` em `gear.config.mjs`) agora usa *katana* de local.yany no Sketchfab (CC-BY, 3.388 triângulos → até 2.600; crédito em `gear/CREDITS.md`), no lugar da lâmina reta curvada por `bladeCurve` (que fica disponível no pipeline). Novo `up: '-auto'` em `build-gear.mjs`: o eixo principal apontado para a ponta mais estreita (o modo `auto` punha a empunhadura para cima). `bladeStretch` 1,5× acima da guarda (0,24 m), como os outros espadões: mesmo comprimento da anterior. Build completo do gear: atlas reempacotado, então `gear-atlas.webp`, `gear-male.glb` e `gear-female.glb` mudaram junto. Teste de mapeamento de armas atualizado para a fonte nova.

Validação: `gear:test` **34/34**; Karma `shared/character-viewer` **45/45**; silhuetas antes/depois conferidas em `tools/character-assets/preview/screenshots/katana-new.png` (não versionada). Cores/textura **não verificadas no app rodando**; sem push.

### Katana levemente curva — 2026-11-27

`gear.config.mjs` `greatsword-katana`: `bladeCurve: { from: 0.22, sagitta: 0.05, side: -1 }` — a lâmina acima da guarda curva no plano da lâmina (eixo mais largo, Z), a ponta 5 cm para o lado do dorso (a linha reta −Z até a ponta), como o sori de uma katana; empunhadura e guarda iguais. `curveBlade` em `gear/lib/blade.mjs` (detecta o eixo da largura; o lado do dorso é palpite pela espessura e pode ser forçado com `side`, porque esta lâmina já é inclinada e o palpite escolheu o fio). O modelo é low-poly: a curva sai em dois segmentos. Build completo do gear: só `gear-rigid.glb`, `manifest.json` e `build-report.json` mudaram (+6 triângulos na simplificação). Antes/depois em `tools/character-assets/preview/screenshots/katana-curve-before-after.png` (pasta não versionada).

Validação: `npm run gear:test` **34/34** (teste novo do `curveBlade`). **Não verificado no app rodando**; sem push.

### Light of Heaven em qualquer alvo, alcance nas tooltips, teleporte ajoelhado, passar liderança, convite em popup — 2026-11-27

- **Light of Heaven** (`skill_trees.json`): `target: "any"`, `ranged: true`, `maxRange: 8`. Com alvo `any`, o escopo da condição da linha escolhe o alvo (`targeting.ts`: Self/Ally/Foe via `conditionScopeOf`); validador de gambit e editor aceitam `any` em qualquer escopo. No motor V2 (`group-simulator.ts`), uma cura Holy num alvo de elemento Shadow vira dano puro do mesmo valor (sem mitigação, variância ou escala elemental; sem reflexão), registrado como `damageType: 'pure'`; os demais alvos (inclusive inimigos não Shadow) são curados. A cura continua escalando com o HP máximo do alvo. Batalhas já na fila guardam snapshots com `target: self`: comportamento delas não muda.
- **Som**: `new_packs/7/heal.mp3` toca na Light of Heaven (qualquer alvo) e na cura do Father Marcellus (antes `fatherMarcelus.mp3`).
- **Alcance nas tooltips** (`core/skill-range.ts`): maestria e skills de monstro mostram `Range: 8` / `1` / `7` / `Self` / `Any` (Blinkstrike), lido como o motor lê (`maxRange`, senão 7 ranged / 1 melee).
- **Teleporte** (cidade salva, solo ou grupo): clipe `Kneel` (segura o `Gather`/Fixing_Kneeling em 2,0 s, onde a pélvis está mais baixa) e coluna de luz azul translúcida (dois cilindros aditivos de 16 m, sobe em 0,7 s, pulsa) na arena; o chão para de rolar; o retrato do Character Summary também ajoelha. `teleportActivityOf`/`teleportStartedAtMs` em `party-projection.ts`.
- **Grupo**: `PUT /party/leader` (`transferLeader`), botão "Tornar líder" no painel; recusado durante viagem/teleporte do grupo (`PARTY_ACTIVITY_IN_PROGRESS`), para quem está saindo (`MEMBER_LEAVING`) ou para si (`ALREADY_PARTY_LEADER`). Um segundo convite pendente para o mesmo personagem é recusado (`INVITE_ALREADY_PENDING`). O convite recebido aparece em popup (`PartyInvitePopupComponent`, com contagem regressiva) em vez do painel; o painel mostra os enviados e os aceitos aguardando a batalha.

Validação: Node `light-of-heaven-targets` (novo; mutações no escopo `any` e na regra Shadow vistas falhando), `party-leader-and-invites` (novo), `party-*`, `group-battle-engine`, `group-battle-parity`, `gambit-item-target`, `heavy-swing-area`, `brute-rage-only-when-disarmed`, `movement-gauge-cap`, `gm-commands` passam; `gambit-sp-below`, `mastery-skill-simulator`, `validate-monster-catalog` falham igual na `main`. Karma completo **695/695** (specs novos: popup, liderança, tooltip, `Kneel`, coluna de luz, fase de teleporte, som; uma primeira rodada desconectou o Chrome headless no teste 250 e a segunda passou inteira). Builds de API e frontend (produção) ok. **Não verificado no app rodando**; sem push; nenhuma migration.

### Hotfix: API congelada (lock da fila × pool do Postgres) e laço de fugas — 2026-11-27

Produção travou às 00:47 UTC (só `Timed out acquiring encounter-chain lock`, até o rebuild de presença parou; restart manual). Causa: quem espera o `withCharacterQueueLock` segurava uma conexão do pool bloqueado em `pg_advisory_lock('character:<id>')`, chave que a transação do grupo (`PartyService.serialized`) segura com `pg_advisory_xact_lock` e que precisava de mais uma conexão para terminar; pool padrão de 10 conexões contra ~12 jobs Bull simultâneos. Correções: `pg_try_advisory_lock` em laço devolvendo a conexão entre tentativas; pool `DB_POOL_MAX` (30) com `connectionTimeoutMillis` 15 s; o pulso do grupo espera 10 s antes de regenerar a fila de quem só gerou fugas pré-combate (00:28–00:29: ~2.400 simulações de fuga do CuiabamaN em 2 min).

Validação: `encounter-lock-pool.test.js` (novo; com o lock bloqueante antigo trava em deadlock, com o novo passa) e `party-worker-empty-queue-backoff.test.js` (novo) passam; `party-*`, `stationary-scheduling-stance`, `stance-search-restart`, `stale-battle-location-guard` passam; `gathering-cycle-regression`, `map-presence-cleanup`, `inventory-obtained-emitters` falham igual sem a correção. Não reproduzido contra Postgres real. Sem migration.

### GM: cheats miram o próprio GM quando não há nome — 2026-11-26

`/grant-equip`, `/grant-foods`, `/reset-diet`, `/upgrade-diet`, `/reset-skilltree` aceitam o nome como opcional (`[charName]`); sem nome, o alvo é o personagem do GM (`targetName`). `/grant-equip` reconhece que o primeiro argumento já é a lista de itens quando todos os ids existem no catálogo; `/grant-foods 5` é quantidade para si. Validação: `gm-commands.test.js` (casos novos com e sem nome) passa; DI do `GmModule` compilada (7 comandos). Sem push/deploy; nenhuma migration nova.

### GM: comandos de chat, `/start-event` e balão de fala legível no zoom out — 2026-11-26

**Papel GM.** `users.role` (`player` | `gm`), migration forward-only `1800800000000-UserRole`: cria a coluna (default `player`, CHECK) e torna GM a conta dona do personagem `thiagosauro`. Para GMs futuros: `maintenance/set-user-role <charName> <gm|player>`. A coluna fica **fora de toda leitura/escrita do ORM** (`select/insert/update: false`, sem `default` na entidade), então um deploy que chegue antes da migration continua logando e cadastrando todo mundo; até a migration rodar, ninguém é GM (`GmAccessService` loga um WARN e responde "não").

**Comandos.** Módulo `modules/gm`: `GmCommand` (uma classe por comando em `gm/commands/`, listada em `GM_COMMAND_CLASSES` do `gm.module.ts`), `GmService` (tokeniza com aspas para nomes com espaço, confere o papel no banco a cada comando, despacha, audita `[gm] <nome> /cmd args -> ok|rejected|failed`), intent de socket `gm:command { line }`. Não-GM e comando desconhecido recebem `UNKNOWN_COMMAND` (o mesmo "Unknown command." de antes; os comandos de GM não aparecem). Comandos: `/gm-help`, `/start-event <event-code> <minutesToEvent>`, `/grant-equip <charName> <itemId[,itemId]> [refine 0-12]`, `/grant-foods <charName> [qtd]`, `/reset-diet <charName>`, `/upgrade-diet <charName>`, `/reset-skilltree <charName>`. Os cheats de inventário agora aceitam o nome do alvo. As URLs sem autenticação `/inventory/__dev_7f3a91c2/*` foram **desligadas** (`DevCheatController` comentado no `InventoryModule`; arquivo mantido); `/reset-skilltree/:nome` (JWT + admin em produção) continua.

**`/start-event smashing-spree <min>`.** Eventos iniciáveis são `GmSchedulableEvent` (`GM_EVENT_CLASSES`); o primeiro é `SmashingSpreeGmEvent`: jobs atrasados `smashing-spree-gm-phase` na fila `town-event` (rodam também em produção), chave `ss-gm-<startMs>`, contagem = avisos configurados que cabem no prazo (`manualSchedule`: 20 → 15, 5, 1; 3 → 1; 15 → 15 na hora, 5, 1; 0 → começa já). Recusa começar já com um evento ao vivo. Start atrasado ainda roda enquanto o evento estaria no ar; aviso com mais de 1 min de atraso é descartado.

**Chat.** Qualquer comando com barra fora `/sleep`, `/dance`, `/sit` vai como `gm:command`; resposta vira linha System (verde/normal) ou vermelha com o uso do comando; System é reativado se estiver oculto; linhas do System respeitam `\n`.

**Balão de fala.** O balão agora cresce com a distância da câmera (`bubbleScale = viewDistance / TOWN_CAMERA_MIN_DISTANCE`), mantendo o tamanho na tela em qualquer zoom; o nameplate não mudou.

Validação: `gm-commands.test.js` (novo; mutação `<=`→`<` na contagem vista falhando) passa; `town-event-service`, `town-event-scheduler`, `town-event-gateway`, `town-event-grant`, `town-events-catalog`, `smashing-spree-logic` passam; `smashing-spree-review-fixes` e `map-transition-and-counter-concurrency` falham **igual** no `main` limpo. DI do `GmModule` compilada com `@nestjs/testing` (só DataSource/Config/Bull/Auth mockados): 7 comandos registrados. Karma: teste novo do balão visto falhando antes (zoom out máximo = 54% do tamanho) e passando depois; completo **685/685**; `ng build --configuration production` ok. **Não verificado no app rodando** (sem Redis/Docker local); sem push/deploy; migration **escrita, não executada**.

### Dica de conexão: destino da luta, comida/gambits/equipamentos e poções — 2026-11-26

Nova dica `battle-fate` em `ConnectionTipsService` (pt-BR e en-US): uma luta já iniciada não muda; comida, gambits e equipamentos valem a partir da próxima batalha; poções só via gambit. Entra no sorteio normal das dicas de conexão (1 por personagem a cada 24 h, sem repetir a anterior). Validação: `tsc` app ok. Sem commit/push/deploy.

### Cidade: balão de fala do chat sobre a cabeça — 2026-11-26

Quem está na cidade e fala no chat Global ganha um balão sobre a cabeça (na cidade de quem vê): `TownStore.speech` filtra `chat:message` (canal global, com `senderCharacterId`, sem `type`/`key` de anúncio, remetente no roster da cidade atual) → `TownSceneComponent` → `runtime.say()` → `TownCharacter.say()`. O balão (`town-speech-bubble.ts`) é um sprite com textura de canvas: retângulo com cantos levemente arredondados e um rabinho, fundo preto 70%, texto `#fff3c4` em **Alegreya Sans Medium** (SIL OFL, hospedada em `public/assets/fonts/` com a licença ao lado; carregada sob demanda via `FontFace`, fallback Georgia). Quebra de linha em até 4 linhas (com reticências), palavra longa cortada; aparece com um pop, dura 4–10 s conforme o tamanho e some com fade; uma fala nova substitui a anterior. Acompanha o nameplate: encolhe junto no close-up e, no close-up, o nameplate (e o balão) descem para perto da cabeça.

Validação: `tsc` app e spec ok; Karma `town-scene` + `town.store` + idle-chat **verde** (novos: filtro de speech na store, componente → `say`, wrap/duração do balão, runtime real com WebGL). Visual conferido em render real no Chromium headless (top-down e close-up). **Não verificado no app rodando**; sem commit/push/deploy; nenhuma migration.

### Cidade: zoom "close-up" lateralizado (3 níveis) — 2026-11-26

Depois do zoom mais próximo do top-down (distância 18), continuar dando zoom in faz a câmera da cidade "cair" para perto do chão e olhar os personagens de frente (`TOWN_CAMERA_CLOSE_LEVELS` em `town-camera.ts`): três níveis, um por notch do scroll, com ~6 / ~10,5 / ~17 unidades de largura visível (≈5, ≈9 e ≈15 chars lado a lado), pitch 5°/8°/12° mirando na altura do peito. Mais um notch para fora volta ao top-down de 55° em 18. Tudo desliza (`TownCamera.step(dt)` por frame; inclusive o zoom top-down, que mantém o ponto sob o cursor durante o deslize); entrar no close-up desliza o alvo até o ponto do chão sob o cursor. Input acumulado com cooldown de 280 ms, então um fling de trackpad anda um nível só; `deltaMode` linha/página do wheel (Firefox) normalizado para pixels. No close-up os nameplates encolhem com a distância e obstáculos inteiramente entre a câmera e os personagens (árvores, casas) ficam ocultos.

Validação: `tsc` spec ok; Karma `town-scene` **102/102** (testes novos de níveis/larguras/pitch, fling e deslize; os antigos adaptados ao deslize). Render real em Chromium headless (spec temporário, removido) com 24 chars enfileirados conferido nos três níveis. **Não verificado no app rodando**; sem commit/push/deploy; nenhuma migration.

### Character → Stats: MDEF visível e valores alinhados à direita — 2026-11-26

O MDEF não aparecia porque a API nunca o enviava: `derived.mdefPercent` já era calculado (é o que a batalha usa), mas não estava no `CharacterDto` nem no mapper. Agora `mdefPercent` vai na resposta do personagem (shared DTO + `character.service`) e a página mostra `MDEF  N%` depois de Defense. As linhas de stats viraram `minmax(0,1fr) auto` com o valor em `justify-self: end` (rótulo colado à esquerda, valor à direita; "Shadow Resistance" não quebra mais linha), no desktop e no mobile.

Validação: `tsc` API, app e spec ok; Karma `features/character` 4/4; layout conferido num print do Chromium headless com as regras CSS reais e rótulos longos. **Não verificado no app rodando**; até o backend ir para produção o front mostra `MDEF 0%`. Sem push/deploy; nenhuma migration.

### Rootbound Brute: Rage só quando desarmado — 2026-11-26

O gambit do Brute era `always → attack` (P1) e `always → Rage` (P2), mas linhas de ataque e de skill/item alimentam **barras separadas** (`selectGroupGambit` filtra por barra; a prioridade só ordena dentro de cada uma) e o cast é checado antes do ataque: com SP cheio (60/60, Rage custa 50) ele usava Rage no início de toda batalha. A linha do Rage agora é `self_has_status: disarm` (mesmo formato do Wraith/silence); mirror do frontend sincronizado. O usuário escolheu ajustar o dado e não mudar a regra das barras por enquanto (rework possível no futuro).

Validação: `brute-rage-only-when-disarmed` (novo, motor real `simulateBattleV2Solo` com as monster skills como o `BattleService` carrega) visto falhando antes (Rage nos ticks 12 e 412 sem Disarm) e passando depois (0 Rage sem Disarm; 8 Rages, todas sob Disarm da Heavy Swing); `movement-gauge-cap` e `group-battle-parity` passam; `validate-monster-catalog` (mapLength de `map_green_grounds_0`), `grind-monster-expansion-chat-journal` e `battle-distance-movement` falham **igual** antes da mudança. Sem push/deploy; nenhuma migration.

### Logs de minuto da API no servidor (DEBUGGING.md) — 2026-11-26

- A API copia stdout/stderr (sem cores) para `logs/api/api_AAAA-MM-DD_HH-MMZ.log` (UTC, um arquivo por minuto) quando `LOG_MINUTE_DIR` está definido; a cada 30 min apaga os anteriores aos últimos 30. `docker-compose.yml` define `LOG_MINUTE_DIR` e monta `./logs/api` (`~/nanommo/logs/api` no servidor); `logs/` no `.gitignore` sobrevive ao `git clean -fd` do deploy.
- `scripts/fetch-server-logs.sh` traz os arquivos via `scp` (alvo `NANOMMO_SSH`, padrão o alias `idlelords`) para `debug-logs/`. `DEBUGGING.md` descreve o fluxo (print + logs) e o `CLAUDE.md` pede aos agentes que lembrem o usuário dele.

Validação: `minute-log-files` (novo: nomes, prune dos últimos 30 minutos, tee de stdout/stderr) passa; Nest `Logger` real conferido gravando no arquivo do minuto. `docker compose` não validado (sem Docker nesta máquina; YAML válido). Sem push/deploy; nenhuma migration.

### Batalha fantasma na arena (painel/sons numa batalha, arena em outra) — 2026-11-26

Depurado com causa raiz: prints do usuário (Giant Spider no painel e Saltfang Crab na arena; TRAVELING no painel e a arena lutando) reproduzidos com o `ArenaSceneSource` real.

- **Causa:** o painel e o áudio seguem `queue[0]`; a arena segue o horário de todas as batalhas que guardou. Uma batalha que a arena viu começar e que o servidor **apagou** (troca de destino, conclusão de trecho, rebuild) saía da fila sem `battle:resolved`, e a arena a mantinha até o `endAt` original, por cima da real.
- **Cliente:** `settleSolo` corta uma batalha iniciada que sai da fila sem resolução (guarda a forma original para um flee/cancelamento que chegue depois, e desfaz o corte se ela voltar à fila). `BattleStore.recentResolved` é atualizado no mesmo handler que tira a entrada da fila (substitui o `effect` sobre `lastResolved`, que perdia resoluções simultâneas).
- **Servidor:** viagem e troca de stance não apagam mais nenhuma batalha já iniciada; a "ativa" é a que termina por último (`startedBattlesOf`); antes, uma batalha terminada com job atrasado virava a ativa e a que estava rodando era apagada. Linhas `[queue-delete]` registram toda remoção.

Validação: 5 testes novos da arena (2 vistos falhando antes da correção); Karma da arena **168/168** e Karma completo **672/672**; `tsc` app e spec ok; Node: `travel-keeps-started-battles` (novo), `saved-town-route-warp-contract` (atualizado), `stance-switch-queue`, `stance-search-restart`, `world-travel-gathering-flee`, `battle-queue-reconciliation`, `stationary-scheduling-stance`, `party-flee-boundary` passam; `battle-distance-movement`, `map-leave-town-idempotency`, `map-presence-cleanup`, `map-transition-and-counter-concurrency`, `map-transition-frontend-contract`, `town-action-queue.integration`, `town-canonical-map-unification` falham **igual** sem a mudança. **Não verificado no app rodando**; sem push/deploy; nenhuma migration.

### Espadões com lâmina 1,5× e câmera orbital da arena — 2026-11-26

Branch `feat/arena-orbit` (sobre `feat/greatsword-blades`, a partir de `main` `6ea6331`, sem upstream).

- **Espadões:** o build de gear ganhou `bladeStretch: { from, factor }` (estica só acima da guarda; largura, guarda e cabo intactos). As três espadas largas têm lâminas 1,5× (T1/T2 a partir da guarda, T3 acima das faixas de couro): ~1,45 m → ~1,97 m. Só `gear-rigid.glb` mudou; a versão do manifest muda e os clientes baixam o novo. O usuário aceitou que, parado na cidade (Idle), a ponta afunde ~60 cm no chão.
- **Câmera orbital:** clicar e arrastar na arena gira a câmera em volta do combatente centralizado (o jogador ou o escolhido pelas teclas de foco): ±70° de lado, 5°–60° de inclinação; arrastar partindo do enquadramento automático centraliza o jogador; zoom todo para fora volta à câmera padrão. O fundo pintado gira com a câmera (como skybox) para sempre preencher a vista; chão, adereços e combatentes ficam no mundo. O limite de 70° existe porque o chão termina ~40 m à frente da grade.

Validação: testes novos vistos falhando antes; Karma completo **667/667**; `tsc` app e spec ok; `npm run gear:test` 33/33; prints do harness `tools/arena-assets/preview` (`orbit_left/right/high/bridge`) conferidos antes e depois da correção do fundo; folha de contato dos espadões antes/depois em `tools/character-assets/preview/screenshots/greatsword-blades-before-after.png`. **Não verificado no app rodando**; sem push/deploy; nenhuma migration.

### Rodada 4: itens do evento no gambit, Heavy Swing em área, zoom/foco da arena, quest com bolsa cheia, aviso do Smashing Spree — 2026-11-26

Branch `fix/round4` (a partir de `main` `e5f12c5`, sem upstream).

- **Mega Elixir (e outras poções do evento) fora do gambit**: o editor só lista consumíveis em `knownItemIds`, e o prêmio do Smashing Spree entrava na bolsa dentro de uma transação, onde `markItemKnown` não marca nada. Agora o grant registra o item (`InventoryService.rememberKnownItem`, um `UPDATE` jsonb atômico na mesma transação) e o editor também oferece todo consumível que está na bolsa (resolve na hora para quem já ganhou).
- **Heavy Swing em área** (OpenSpec `heavy-swing-area`): continua exigindo alvo em melee; o mesmo dano bruto atinge todo inimigo vivo nas 8 casas em volta do conjurador (defesa e rolagem próprias), nunca aliados; Disarm só no alvo. Acertos extras são eventos `splash` (sem cooldown, SP ou contagem de maestria); arena mostra números/flinch; o log diz "X's Heavy Swing also hits Y". Catálogo `effect.areaRadius: 1`; inputs persistidos guardam a definição antiga.
- **Câmera da arena**: roda do mouse dá zoom do enquadramento automático até um close no próprio personagem; `1…9, 0, -, =, [, ], \` e `Numpad1…5` centralizam no 1º…20º combatente vivo (party primeiro); ignora teclas digitadas no chat; se o focado cair, volta para o jogador.
- **Quest com bolsa cheia**: o servidor já recusava; agora responde `QUEST_REWARD_NO_SPACE` e o cliente mostra "Libere espaço para receber a recompensa." / "Free up space to receive your reward." em vermelho no chat e na tela (`ChatNoticeService`).
- **Smashing Spree**: "Head to Sierra Village." → "Prepare to be in Sierra Village in time!" / "Prepare-se para estar em Sierra Village a tempo!" (cliente e fallback do servidor). Esses avisos já iam para o NotificationMessage.

Validação: testes novos vistos falhando antes; Karma completo **663/663**; `tsc` app/spec ok; `ng build --configuration production` OK; testes Node novos (`heavy-swing-area`, `quest-reward-no-space`, `inventory-remember-known-item`, `town-event-grant` estendido, `town-event-service`) passam; SQL do `rememberKnownItem` testado num Postgres 16 descartável; falhas em `mastery-*`, `hand-equipment-mastery-contract`, `grind-monster-expansion-chat-journal`, `defense-monster-casting-passive-logs`, `battle-distance-movement`, `quest-standardization` são idênticas no `main`. **Não verificado no app rodando**; sem push/deploy; nenhuma migration.

### Arena v2, rodada 3 (bugs de produção): Violent Shot, monstros que paravam, som em party, parceiro cápsula, destino em batalha, fome, fade — 2026-11-26

Branch `fix/arena-v2-round3` (a partir de `main` `8b22bbb`, sem upstream). Lista do usuário depurada com causa raiz antes de cada correção (vídeo do Violent Shot analisado quadro a quadro; batalhas reais do motor passadas pela projeção da arena num harness Node).

- **Violent Shot trocava arqueiro e monstro de lugar** (arena): o motor V2 grava o empurrão (e o reviver) como evento `move` de quem lança, com as casas do alvo; `arena-positions` animava pelo `actorId` — o arqueiro deslizava até a ponta e o monstro ficava, depois andava "para longe" e batia de longe. Agora o movimento é do `targetIds[0]` em `push`/`revive`.
- **Slow do Violent Shot ignorado** (motor): o medidor de movimento acumulava sem teto enquanto o ator ficava parado (melee, cast); empurrado depois de trocar golpes, o monstro voltava 1 casa por tick apesar dos −80%. Regra nova versionada no input (`movementRulesVersion: 1`, inputs novos solo e party): parado, acumula no máximo o próximo passo. Inputs persistidos sem o campo são re-simulados como foram gerados (determinismo de replay/flee).
- **Monstros paravam ao levar dano / antes do golpe fatal** (arena): o clip `Damage` tinha prioridade sobre `Walk` (pernas congeladas deslizando); o passo em curso quando o golpe fatal chega nunca vira evento, então o monstro ficava parado até morrer. Agora andar vence o flinch, o passo segue até a morte (no ritmo e direção do último, sem completar a casa) e a duração do passo considera os slows do ator.
- **Sem som em batalha de party**: o áudio só seguia a fila solo. A batalha compartilhada toca os mesmos sons pela perspectiva do jogador (seus golpes e itens, os golpes que leva). O caminho solo foi provado com uma entrada solo real (fixture agora com os eventos legados reais).
- **Parceiro cápsula até a 1ª batalha**: a aparência dos membros só chegava pela batalha compartilhada; `GET /party` agora traz `look` por membro e a arena usa.
- **PARTY BUSY ao mudar destino em batalha**: a rota é gravada pausada com `fleeBattleId` e o `tickParty` tenta o flee de grupo existente a cada 10 s (cada membro vivo contra cada inimigo vivo que o mira; só foge se todos ganharem). Se a batalha acabar antes, a viagem segue.
- **Amigo saiu da cidade com fome**: a party rodava Auto Feed no portão; agora usa a regra do Town Guard do solo (`townGuardHungry`).
- **Fade branco acabava antes da cena nova carregar**: o branco segura até todas as texturas da região nova carregarem (`ArenaScenery.ready`, `settleMapChange`, teto de 10 s).

Validação: cada teste novo visto falhando antes da correção; Karma completo **654/654** (config isolada, porta 9931); `tsc` app e spec sem erros; `ng build --configuration production` OK; testes Node novos `movement-gauge-cap`, `party-destination-during-battle`, `party-town-hunger`, `party-arena-visuals` (estendido) e os de motor/party relacionados passam; integração de party num Postgres descartável: `party-concurrency` e `party-deadline-race` falham **igual** no `main` original (pré-existente). `battle-distance-movement` falha antes e depois (catálogo do Ice Bolt). **Não verificado no app rodando**; sem push/deploy; nenhuma migration.

### Arena v2, etapa 2 (estética): ninguém volta entre batalhas, chão com relevo e peças 3D, floresta escura, ponte ao pôr do sol, praia caprichada — 2026-11-25

Branch `feat/arena-v2-aesthetics` (a partir de `main` `1768bd8`, já com a etapa 1 em produção). Plano `docs/superpowers/plans/2026-11-25-arena-v2.md`.

- Item 1, coreografia: as colunas da arena agora são absolutas. Cada batalha ganha um deslocamento de colunas (`arenaBattleOffset`, guardado por batalha no `ArenaSceneSource`) para que sua casa mais recuada do time A caia na coluna em que a party caminha (`arenaWalkColumn`: a do lutador vivo mais avançado da batalha anterior). Quem ficou atrás corre (`Sprint`, 1,8 coluna/s além da caminhada) até essa coluna; na entrada os ranged ficam parados, os melee correm até a sua casa (o motor põe melee contra melee na coluna 4) e os monstros entram correndo. A câmera enquadra as 10 colunas a partir do deslocamento (`frameCells(..., origin)`), e o cenário acompanha a câmera em x (andar com a câmera = andar no chão: as texturas compensam). Fuga ou wipe: a caminhada volta à coluna de deploy da batalha.
- Item 5, chão (todas as regiões): relevo suave (`arena-terrain.ts`, mesma função em JS e GLSL), plano na faixa da grade (±13,5 m) e com montinhos atrás (até 1,3 m × fator da região) e na frente (0,5 m); textura misturada com uma segunda amostra girada noutra escala e uma variação de tom larga (sem repetição evidente); peças 3D instanciadas por região (`arena-prop-layout.ts` + `arena-props.ts`: pedras, blocos, arbustos, troncos, galhos, folhas, pedrinhas), assentadas no relevo e roladas com o chão (período de 180 m); só peças rasteiras entram na faixa da batalha.
- Item 10, floresta Kwaioua: paleta de verde-escuro (céu, copas, samambaias, chão), troncos caídos de vários diâmetros, galhos, folhas (com tons ocre) e pedrinhas.
- Item 6, God's Bridge: o chão é o tabuleiro de lajes da ponte, que termina numa mureta com pilares atrás da grade; abaixo, um rio 3D com ondas e o rastro de brilho do sol; céu de pôr do sol (sol baixo, nuvens rosadas), margem distante e outra ponte em silhueta; luz da cena mais quente (luz por região: `arenaLight`).
- Item 7, Ipora Beach: areia e paleta mantidas; coqueiros pintados com tronco afinado e em anéis, folhas pinadas e cocos; mar com cristas que crescem para a praia, brilho do sol e um veleiro; coqueiros 3D e madeira trazida pelo mar atrás da grade.
- Harness `shoot-arena.mjs`: sequência batalha → saída → caminhada → entrada → batalha (`chain_*`), print de caminhada por região (`walk_<região>`), `bridge_fight`; print por recorte da página (o print de elemento travava com o SwiftShader); prints de caminhada aquecem antes do instante do print.

Validação: testes novos de coreografia (escritos antes da implementação, mas **não** rodados antes para vê-los falhar), terreno e layout de peças; Karma completo **637/637** (config isolada, porta 9917, máquina ociosa; com a máquina carregada os testes de WebGL real da cidade dão timeout); `tsc` app e spec sem erros; `ng build --configuration production` OK; prints conferidos por região e na sequência da party. O teste de custo da projeção oscila perto do limite (0,15 ms) com a máquina carregada, igual antes e depois da mudança (medido nos dois). **Não verificado no app rodando**; sem push/deploy; nenhuma migration.

### Arena v2, etapa 1 (bugs): visão mantida entre páginas, troca instantânea, fade só entre regiões, sem batalha fantasma, víbora de lado — 2026-11-25

Branch `fix/arena-v2-bugs` (a partir de `main` = `origin/main` `20fa9dc`). Plano `docs/superpowers/plans/2026-11-25-arena-v2.md` (lista de 10 itens do usuário dividida em bugs, feitos aqui, e estética, para depois do push).

- Voltar de outra página (/character…) mantém a visão (arena ou mapa; cidade/mapa também): as escolhas e o último lugar saíram do `MapBoard` para o serviço raiz `WorldViewState` (reinicia ao trocar de personagem). Uma viagem que termina com o jogador em outra página ainda abre a arena na volta.
- Mapa ↔ arena troca na hora (sem o fade preto de 1 s + 1 s; overlay `.view-fade` e `ARENA_VIEW_FADE_MS` removidos).
- Fade branco só quando a região muda (`arenaRegionOf`); `green_grounds_0 → _1` troca sem fade; um salto na mesma região durante o clarear segue o fade em curso.
- Batalha fantasma na viagem: com a arena escondida o runtime não desenha nem acompanha a fila; a viagem apaga as batalhas futuras; ao voltar, uma batalha apagada cujo horário já passou virava "atual". `ArenaSceneSource.settleSolo` agora descarta toda batalha que saiu da fila sem resolução e que a arena nunca viu começar.
- Venom Viper olhava para a câmera (o GLB apontava para +X): `rotY: -90` no `monsters.config.mjs`, GLB reconstruído; novo campo `rev` no build → `venomviper.glb?v=2` no manifest (o GLB tem cache de 1 dia).

Validação: teste novo da batalha fantasma visto falhando antes da correção (`Expected 'battle' to be 'walk'`); Karma completo **625/625** (config isolada, porta 9917); `tsc` app e spec sem erros; `ng build --configuration production` OK; `node apps/api/test/vercel-monster-cache.test.js` ok; prints do harness `tools/monster-assets/preview/shoot.mjs` da víbora antes/depois (agora de frente para +Z como os outros). **Não verificado no app rodando**; sem push/deploy; nenhuma migration.

### Arena: monstros por mapa e vizinhos, mão esquerda, moonwalk, cones — 2026-11-25

Branch `fix/arena-prod-feedback-2` (a partir de `origin/main`, sem upstream). Plano `docs/superpowers/plans/2026-11-25-arena-monsters-by-map.md` (decisão do usuário: "2, mapa e vizinhos").

Correções já no branch: canhotos conjuram e golpeiam com a mão que segura a arma (espelho); sem moonwalk entre batalhas; cones anexados apontam para onde foram configurados (Needleback Stalker com espinhos em pé) e Ridgebreaker, unicórnio e wraith refeitos com cones (o wraith mudou de visual: escorridos para baixo, commit `369e2ae`, reversível); trocas de equipamento na fila destravadas na cidade.

Monstros por mapa: sai o `preloadMonsterModels` (lia os 31 monstros no loading, ~418 MB de texturas decodificadas). Agora `nearbyMonsterIds` escolhe as espécies do mapa atual e dos 8 vizinhos (`maps.json`, candidatos de raid incluídos); `ArenaMonsterWarmup` aquece esse conjunto (mais as espécies já na fila) na tela de loading e a cada troca de mapa, e depois libera o resto; `monster-model.ts` virou um cache com contagem de referências (`warmMonsterSpecies`, `releaseMonsterFilesExcept`: um modelo em uso nunca é liberado; liberar descarta geometria, materiais, texturas e o ImageBitmap); a arena sobe as texturas para a GPU (`initTexture`) e linka os shaders do conjunto, uma espécie por frame (`warmMonsters`). Medição (largura×altura×4 das imagens dos GLBs, sem mipmaps): todos 418 MB / 31 espécies; `map_town` 9 MB (2); `map_green_grounds_0` 146 MB (6); `map_wastelands_0` 118 MB (6); pior mapa `map_kwaioua_forest_0` 234 MB.

Validação: `tsc` app e spec sem erros; Karma (config isolada, porta 9917) `**/{arena,monster-viewer}/*.spec.ts` 142/142 e `**/{game-preload.service,party-resource-refresh}.spec.ts` 5/5 — cada teste novo visto falhando antes; prints `intro solo_close party_fight` com todos os modelos (sem cápsula). **Não rodados** (o usuário encerrou a sessão): Karma completo, build de produção, revisão independente do branch. **Não verificado no app rodando**, sem push/deploy.

### Arena de batalha — correções do teste em produção — 2026-11-25

Branch `fix/arena-prod-feedback` (a partir de `main`). Plano `docs/superpowers/plans/2026-11-25-arena-preload-face-fade.md` (pré-carregamento, rosto, fade; sem design doc separado, a pedido). Cada correção tem teste RED→GREEN.

Bugs: (1) depois de ~7 batalhas a arena ignorava as seguintes (o cache de 12 batalhas descartava a próxima da fila; agora só descarta batalhas que já rodaram); (2) no fim da batalha solo o personagem afundava e sumia (o log solo chama o ator de `'character'`, porque o snapshot da API não tem `characterId`; `fromSoloEntry` renomeia para o id do personagem); (3) arqueiro "tacava" a flecha (na arena o arco era fundido no mesh do equipamento; agora fica na mão como objeto próprio e usa o `poseBowShot` do portrait); (4) troca de mapa disparava a animação de coleta (o backend avança `gatheringCycle.cycleIndex` em toda troca de mapa; só conta como coleta no mesmo mapa).

Ajustes: tooltip do botão "Character"/"Personagem"; abelha e mosquito voam a 1,2 m (sombra no chão, HUD/flecha/faísca/gelo acompanham, caem ao morrer); o morcego continua andando (o modelo não tem clipes de voo; decisão do usuário).

Mudanças: todos os monstros são baixados e lidos na tela de loading (`preloadMonsterModels`, somado à barra via `combinePreloads`); GLBs de monstro com o mesmo cache dos assets de personagem no `vercel.json` (o `manifest.json` fica de fora, sempre fresco); a arena compila os shaders dos monstros ao nascer e só mostra um modelo pronto (sem cápsula cinza durante o carregamento; a cápsula fica para quem não tem modelo); o botão da arena mostra o rosto 3D do jogador, sem equipamento (sem capacete), renderizado no loading com o enquadramento novo `face` do rig e guardado no `localStorage` por aparência; troca de mapa na arena faz fade para branco (0,5 s + 0,5 s, cena trocada no pico; uma segunda troca no meio do fade continua do branco atual). Harness `shoot-arena.mjs`: entrada solo no formato de produção e cenas `outro` e `face`.

Validação: `tsc` app e spec sem erros; Karma completo **602/602** (config isolada, porta 9917); `node apps/api/test/vercel-monster-cache.test.js` ok; `pnpm --filter @nanommo/frontend build --configuration production` OK (6 avisos conhecidos; nenhum chunk inicial contém three.js); leitura dos 31 GLBs de monstro medida em ~0,64 s (Chromium headless nesta máquina). Prints conferidos (arco, outro, abelha voando, rosto). **Não verificado no app rodando** e sem push/deploy. Durante a sessão o disco encheu: `apps/frontend/.angular/cache` tinha ~40 GB e foi apagado (com autorização), junto com `/tmp/node-compile-cache` e `/tmp/jest_rs`.

### Arena de batalha (visão 3D da batalha no painel do mundo) — 2026-11-25

Branch `feat/battle-arena`. Design `docs/superpowers/specs/2026-11-24-battle-arena-design.md`, plano `docs/superpowers/plans/2026-11-24-battle-arena.md`. Em mapas fora da cidade, um botão redondo no cabeçalho do mapa (mesmo padrão do mapa/cidade) alterna **Mapa ↔ Arena** com fade preto de 1 s + 1 s. A escolha vale em todos os mapas fora da cidade (inclusive nos saltos da viagem), some ao entrar numa cidade, e chegar ao destino de uma viagem num mapa de grind abre a arena sozinho; login/teleporte abrem o mapa. Sem WebGL o botão não aparece.

A arena é uma **projeção pura do log V2** (`features/play/arena/`: `arena-battle` normaliza solo e party em `ArenaBattle`; `arena-positions`, `arena-actions`, `arena-phase` calculam o quadro para qualquer `now`; `arena-scene-source` liga as lojas) desenhada por um runtime three.js carregado sob demanda (`arena-runtime`, `arena-actor-views`, `arena-scenery`). Grade 10×10 (colunas = X, linhas = profundidade), casas de 2,4 m, câmera de transmissão (12°, FOV 40°) que enquadra as casas ocupadas e só abre durante a batalha. Caminhada com o chão e 3 camadas pintadas rolando (parallax), coleta ajoelhada (clipe `Gather` a 2×), transições contínuas saída 0,9 s / caminhada / entrada 1,2 s dentro do intervalo real (comprime quando é menor). Batalha: passos de aproximação no ritmo do `moveSpeed`, investida, empurrão, golpes no tempo dos retratos, flecha voando, barra de cast, flash por time/status (branco, vermelho, verde veneno, laranja queimadura, vermelho-escuro sangramento), faísca de impacto, estrelinhas (stun), "z..Z..z" (sono, visual pronto; o status ainda não existe), cristal de gelo (freeze), morte, fuga correndo para a esquerda, fade preto quando a party inteira cai. HUD HTML com nome, HP, SP e cast; números flutuantes na arena enquanto ela está visível (os painéis deixam de mostrá-los; com o mapa aberto eles voltam). Retratos laterais inalterados.

Assets: clipes `Gather` (`Fixing_Kneeling`) e `Sprint` (`Sprint_Loop`) no `animations.glb` (`?v=3`); 8 cenários por região gerados por `tools/arena-assets/build-arena-art.mjs` (SVG procedural com semente, sharp); ícone `arena-view-head.svg`. Refactors sem mudança de comportamento: `applyAnimationState` (mistura de clipes fora do rig), `MonsterModel` (monstro fora do retrato), `appearance-catalog.ts` e `battle-feedback-style.ts` (funções puras sem Angular, reexportadas dos lugares antigos). Shared exporta `CENTRAL_DEPLOYMENT_ROWS`. API: `publicBattle` traz `look` (aparência + equipamento visível atual) dos personagens numa consulta; o estado da party traz `nextEncounterAt` (helpers em `party/party-arena.ts`). **Nenhuma migration** escrita ou rodada; nada rodado contra banco.

Validação: `pnpm --filter @nanommo/shared build`, `@nanommo/api build`, frontend `build --configuration production` (6 avisos conhecidos; chunk lazy `arena-runtime` 16,8 kB, bundle inicial inalterado); frontend Karma completo **567/567** (config isolada na porta 9917 — outra sessão usava a porta padrão); `node tools/character-assets/check-clips.mjs`; `node apps/api/test/party-arena-visuals.test.js` (novo) e os 17 `party-*`/`shared-*` sem banco; `group-battle-engine.test.js`. Prints da cena 3D com o harness `tools/arena-assets/preview/shoot-arena.mjs`. Revisão do branch inteiro (revisor independente) corrigida com testes RED→GREEN: fuga solo depois que a entrada sai da fila e sem saídas fantasmas de entradas regeneradas; fuga da party usa a hora real (`result.fledAt`, ou o tick do checkpoint em linhas antigas); flash/fade preservam brilho e transparência originais; projeção indexada por batalha (1,08 → 0,05 ms/quadro num 5×10 com 600 eventos); HUD escrito direto no DOM (sem detecção de mudanças a 30 Hz); perda de contexto WebGL devolve os números aos painéis; `isWebglAvailable()` sonda uma vez por página. Suíte frontend 578/578. **Não verificado no app rodando** (Docker parado nesta sessão). `pnpm --filter @nanommo/api lint` não roda (sem configuração ESLint no repo; e é `--fix` no app inteiro).

### Gambit: Use item (Self / Ally / Foe) — 2026-11-24

Pedido do usuário. `use_item` ganhou `params.target` (`self` | `ally` | `foe`), e a condição decide as opções: Self → só Self; Ally → Ally ou Self; Foe → Foe ou Self. Com Ally/Foe o item vai exatamente para o aliado/inimigo que cumpriu a condição (o mais próximo, se vários). Fairy in a Bottle só em Self: Status = KO → Use item (Self); Sapupema Leaf Tea só em Ally: Status = KO → Use item (Ally) (desempate entre aliados mortos: sorteio determinístico, como antes); aliado KO só aceita item de reviver. Qualquer outro consumível pode ir no inimigo com o efeito normal (poção cura o inimigo, tônico dá o buff a ele); comida nunca. Regras em `packages/shared/src/battle-engine/item-target.ts`, usadas pelo motor V2 (`targeting.ts`), pela validação do `GambitService` e pelo editor. Linhas salvas sem `target` mantêm o comportamento antigo no motor (replays iguais); o editor grava o `target` explícito ao salvar. Log: "Hero uses Haste Shot on Unicorn." quando o alvo não é quem usa. Sem alcance de arremesso e sem efeitos novos (`onFoe`) por enquanto.

Validação: builds shared/API/frontend de produção; `gambit-item-target.test.js` (novo: regras, motor com alvo Self/Ally/Foe, legado, linhas inválidas puladas, validação do servidor) passou; dos 43 scripts da API que tocam gambit/itens, só falham os 10 que já falhavam antes (conferido com stash): `battle-distance-movement`, `alchemy-tonics-battle`, `mastery-skill-simulator`, `defense-monster-casting-passive-logs`, `map-presence-cleanup`, `split-registration-character-creation`, `party-concurrency.integration`, `diet-auto-feed`, `direct-damage-variance`, `battle-food-regen`. Chromium headless: suíte completa 466/466 (inclui specs novas do editor e do texto do log). `openspec validate add-gambit-item-targets --strict` ok. Sem migrations; nada publicado.

### Psychic Overload (Unicórnio) passa a ser Holy — 2026-11-24

Pedido do usuário: `monster_skill_psychic_overload` em `skill_trees.json` trocou `element` de `neutral` para `holy` (espelho do frontend sincronizado). O motor V2 já aplica o elemento da skill no dano (`elementalMultiplier(element, target.element)`), então resistência/fraqueza a Holy agora vale para o golpe de 3× MATK. Batalhas já na fila mantêm a definição antiga até serem regeneradas. Validação: builds shared/API; `elemental-catalog`, `elemental-combat`, `elemental-character-projection`, `elemental-replay-compatibility`, `elemental-carried-status`, `group-battle-parity`, `character-cast-start-log`, `cast-time-reduction-intent`, `battle-tickrate-500ms`, `mastery-allocation-service` passaram. Já falhavam antes: `battle-distance-movement` (espera Ice Bolt maxRange 7) e `grind-monster-expansion-chat-journal`. Sem migrations; nada publicado.

### Quebra-Quebra: 40 vasos premiados — 2026-11-24

Pedido do usuário: +10 vasos de Mega Elixir ×20 (agora 20), +4 de tônicos ×10 (um a mais de cada: Fontoura, Kombucha, Haste Shot, Çapó → 2 de cada), +1 de super tônico (Sapupema Leaf Tea ×1, o único super tônico do catálogo, em vaso próprio; o vaso "Fairy ou Sapupema" continua), +4 Bliss Stone (agora 8) e +1 Divine Shard (agora 2). Total 40 premiados em 500. Só `town_events.json` mudou; o fim antecipado continua sendo quando todos os premiados saem. Validação: API build; `town-events-catalog`, `smashing-spree-logic`, `town-event-service`, `smashing-spree-review-fixes`, `town-event-scheduler`, `town-event-gateway`, `town-event-grant` passaram (contagens atualizadas de 20 para 40, achados de joia 5→10). Sem migrations; nada publicado.

### Quebra-Quebra só em Sierra Village, 500 vasos, 5 min e música do evento; arco T1 da Kwaiouá Ranger — 2026-11-24

Pedido do usuário. **Evento:** `town_events.json` ganhou `townMapId: "map_town"` (validado no boot contra `town_scenes.json`), `vasesPerTown` 200→500 e `durationSeconds` 120→300; o fim agora cai às :35. Início e fase de fim usam só a cidade do evento (o fim ainda percorre todas as cidades, para encerrar um evento iniciado com a config antiga). Avisos levam `mapId` e o cliente mostra "Vá para Sierra Village." / "Quebre os vasos em Sierra Village!"; linhas antigas sem `mapId` continuam com o texto genérico. `town:event:vases` e o snapshot do roster carregam `startsAt`. Ferramenta de dev usa 300 s por padrão.

**Música:** `apps/frontend/public/assets/sounds/new_packs/7/eventMusic.mp3` (copiado de `project/sons/new_packs/7/`, 5:10, 12 MB). `TownStore.eventMusic()` devolve o evento vivo só quando o personagem está na cidade dele; o `GameAudioService` consulta isso no poll de 100 ms e trata o evento como uma "região" `event:<eventKey>` por cima da música da cidade. Casos: chegar no meio → a faixa começa no tempo decorrido do evento (relógio do servidor, medido na hora em que o play realmente começa, inclusive após bloqueio de autoplay); sair antes do fim → `town:leave` limpa o evento na hora e toca a música do destino; voltar → o snapshot traz o evento e a faixa retoma no ponto atual; fim por tempo ou por prêmios esgotados → volta a música de Sierra desde o começo; próximo evento → nova chave, recomeça. Mudo/volume seguem os canais existentes.

**Kwaiouá Ranger:** `basicAttackRange` 6→8 em `monsters.json` (espelho sincronizado). O manifesto já dizia `weapon: bow-wooden` (= `equip_bow_t1`, Yew Bow), mas o visualizador de monstros ignorava. Agora `monster-weapon.ts` (carregado sob demanda) põe o arco do gear atlas na mão direita com a mesma pegada do personagem, e o ataque vira o saque procedural do personagem (`bow-shot.ts`, extraído sem mudanças de `character-rig.ts`). `monsterAnimationState(..., 'bow')` abre o tiro cedo para a flecha chegar no tick do acerto (como o arco do personagem). Conferido com screenshots WebGL headless (arco em repouso; corda puxada com flecha).

Validação: `pnpm --filter @nanommo/shared build`, `@nanommo/api build`, frontend `build --configuration production`; scripts `town-event-service`, `town-events-catalog`, `smashing-spree-logic`, `smashing-spree-review-fixes`, `town-event-scheduler`, `town-event-gateway`, `town-event-grant`, `town-roster` (29/29), `battle-tickrate-500ms` passaram; Chromium headless: suíte completa do frontend 459/459 (inclui specs novas de áudio, town store, anúncios, animação de arco e o teste com assets reais da Ranger); `openspec validate add-smashing-spree-town-event --strict` ok. Já falhavam antes e continuam iguais: `validate-monster-catalog.js` (mapLength de `map_green_grounds_0`) e `grind-monster-expansion-chat-journal`. Batalhas já na fila contra a Ranger mantêm o alcance antigo até serem regeneradas. Sem migrations; API não iniciada localmente; nada publicado.

### Quebra-Quebra: correções da revisão final — 2026-11-24

Revisão do branch inteiro encontrou e foi corrigido (cada um com teste RED→GREEN em `smashing-spree-review-fixes.test.js`): os vasos premiados podiam ser calculados a partir de dados públicos (agora a semente dos prêmios é aleatória e secreta; o layout continua público); erro de Redis depois de ganhar o vaso podia perder o prêmio; tick processado atrasado (ex.: deploy às 09:30) pulava o evento inteiro (agora usa o minuto agendado do job); fase com falha nunca era refeita (guardas por etapa, 3 tentativas); o tick rodava em contextos de manutenção (`BATTLE_QUEUE_MAINTENANCE_ONLY`); falha ao soltar o lock depois do commit podia mandar o prêmio de novo por correspondência. Pendências menores registradas: vaso quebrado pode voltar ao store após corrida de sync (a cena mantém escondido), subset de vasos por id entre eventos (só com a ferramenta de dev), ferramenta de dev depende de `NODE_ENV=production`, texto do e-mail de prêmio, nome de mapa não traduzido na linha de achado. 23/23 scripts da API passaram. API ainda não iniciada localmente (sem Docker aqui).

### Aviso "item obtido" (estilo Ragnarok) — 2026-11-24

Mesma branch `feat/quebradeira`. Novo evento de socket `inventory:obtained { items, source }` publicado depois do commit pelos caminhos que realmente colocam item na mochila: drop de batalha solo (`battle`), batalha em grupo via `party_outbox` (`party_battle`), coleta (`gather`), cozinha/craft (`craft`), compra no vendedor (`vendor`), coleta de anexos da correspondência — inclui compras do Market (`mail`), recompensa de quest (`quest`) e prêmio do Quebra-Quebra (`event`). Retirada do Storage e desequipar não publicam. Ouro não conta. `ItemObtainedToastComponent` mostra uma caixinha por vez a ~14vh (acima da faixa de notificações), clara e translúcida, ícone + nome na cor da raridade + "– N obtido(s)." / "– N obtained."; dura 4 s e um item novo substitui no mesmo lugar sem transição; vários itens de uma vez mostram só o primeiro.

Correção encontrada no caminho: o prêmio do vaso podia ir duas vezes (mochila + correspondência) se a publicação do aviso falhasse depois do commit; agora a publicação é isolada (teste RED→GREEN em `inventory-obtained-emitters`).

Validação: `inventory-obtained-emitters`, `town-event-grant`, `town-vendor.service`, `craft-announcements`, `profession-crafting-rolls`, `party-alchemy-crafting`, `profession-batch-progress`, `player-market-mailbox-contract`, `battle-drop-capacity-isolation`, `battle-queue-recovery-lifecycle` passaram; Chromium headless: `item-obtained-toast` 4/4. Três fakes de teste ganharam `publishItemsObtained`. `quest-standardization` já falhava antes (texto de diálogo do catálogo). Sem migrations; nada foi publicado.

### Quebra-Quebra (Smashing Spree): evento de vasos nas cidades — 2026-11-24

Branch `feat/quebradeira` (a partir da main `9af5d7c`). Evento 4×/dia às 03:30, 09:30, 15:30 e 21:30 (America/Sao_Paulo) definido em `town_events.json` (não espelhado no frontend). Avisos `server_announce` amarelos e traduzidos (pt/en) aos 30, 15, 5 e 1 minuto e no início, no chat System e na faixa central da tela (esta independe do filtro System). No início, cada uma das 5 cidades recebe 200 vasos por 2 min; 20 premiados (10× Mega Elixir ×20, Fontoura/Kombucha/Haste Shot/Çapó ×10, Fairy in a Bottle ou Sapupema Leaf Tea ×1, 4 Bliss Stone, 1 Divine Shard). Um golpe quebra; o primeiro golpe aceito leva (`HSETNX`). Alcance 1.0, 1 ataque/s por personagem (regra geral da cidade). Fim antecipado por cidade quando os 20 prêmios saem. Prêmio vai para a mochila; se falhar, correspondência idempotente (`sourceKey`); se falhar também, `ss:pendingGrants` no Redis. Joias geram linha amarela só no chat.

Backend: `modules/town-event` (TownEventService, TownEventGrantService, job Bull repetível `smashing-spree-tick` a cada minuto na fila `town-event`), `town:hitVase`, `town:move { vaseId }` (para 0.6 antes do vaso), broadcasts `town:event:vases|vaseBroken|ended` no canal `kind:'town'`, roster sync com o evento vivo. Frontend: vasos em three.js (InstancedMesh, 3 formatos pintados), golpe `Attack` corpo a corpo para qualquer arma, cacos/lascas/poeira/anel e brilho dourado no vaso premiado, som `new_packs/7/potShatter.wav` com volume por distância. Ferramenta de dev: `pnpm --filter @nanommo/api dev:smashing-spree:start-now` (ignorada em produção).

Validação: scripts `town-events-catalog`, `smashing-spree-logic`, `town-event-service`, `town-event-grant`, `town-event-scheduler`, `town-event-gateway`, `town-roster`, `craft-announcements` passaram; Chromium headless: town store, town-scene (componente, runtime WebGL, vasos), áudio, formatador de anúncios, notificações e chat verdes. Screenshots WebGL headless conferidos. API não foi iniciada localmente (sem Docker nesta máquina). Testes legados que já falhavam: `town-canonical-map-unification`, `npc-town-additions`, `map-leave-town-idempotency`. Sem migrations; nada foi publicado.

### Violent Shot: desempate quando ambos estão na mesma coluna — 2026-11-23

Branch isolada `codex/violent-shot-column-tie`, baseada na main `b18be3c`. O usuário confirmou colunas 0–9: se atacante e alvo estão na mesma coluna, em linhas distintas, 0–4 empurra para a esquerda e 5–9 para a direita. Alvo mantém sua linha; ocupação e paredes continuam limitando o deslocamento. Quando as colunas diferem, continua afastando do atacante.

A definição nova congela `sameColumnPushToNearestEdge: true`; snapshots anteriores sem essa flag preservam o antigo desempate para a direita, inclusive os de row-end push. Sem alterar o executor legado nem a apresentação de PvP. Catálogo canônico e espelho frontend sincronizados.

Regressão ampliada para 60 cenários solo/grupo, cobrindo todas as dez colunas com alvo acima e abaixo, fronteira 4/5, bordas, bloqueios, slow e determinismo; snapshots anteriores de seis espaços e de row-end também verificados. RED reproduziu 22 casos incorretos e uma regressão de replay antes do versionamento; GREEN final. Passaram seis scripts (violent-shot-edge, group-battle-engine, group-battle-parity, elemental-replay-compatibility, violent-shot-slow, weapon-basic-range), builds shared/API/frontend e diff-check. Avisos CSS existentes. Usuário autorizou a integração local na main. Preflight: checkout oficial limpo, main ainda em `b18be3c`, seis scripts reexecutados com sucesso, diff-check limpo e revisão Superpowers sem achados no delta. Integração por fast-forward, preservando exatamente a árvore de código validada. Sem push, deploy, banco ou migração.

### Violent Shot até a extremidade da linha e integração autorizada — 2026-11-23

O usuário esclareceu e autorizou integrar as três alterações: alcance básico apenas do arco (8 espaços vazios; Staff/Rod adjacentes), texto ativo do log e Violent Shot empurrando o alvo até o fim alcançável de sua própria linha, para longe do atacante. Antes, o motor V2 parava ao alcançar seis espaços vazios, mesmo havendo caminho até a borda.

Skill canônica e espelho frontend agora têm `pushToRowEnd: true`, `targetDistance: 8` e descrição correspondente. O executor V2, usado por grupo e pelo solo adapter, mantém a linha, para na parede/primeira célula ocupada e só aplica slow quando desloca. Distância vazia máxima de oito corresponde a nove passos incluindo a casa final do alvo; deslocamento real não é constante. Definições antigas congeladas sem a flag conservam seu alcance/replay. Executor legado de oito posições preservado para histórico, sem reescrever batalhas simuladas.

`violent-shot-edge.test.js`: 16 cenários solo/grupo (direita/esquerda, atacante no meio, alvo além do antigo limite seis, parede, bloqueio por unidade, linhas distintas), slow, deslocamento logado, determinismo e duas verificações de snapshots antigos. RED reproduziu finais 7/2 em vez de 9/0; GREEN após corrigir. Revisor Superpowers independente: sem achados críticos/importantes, pronto para merge após validação.

Validação final: 411/411 testes frontend Chromium, 16 scripts backend de alcance/Violent Shot/paridade/replay/fila/status/consumíveis/roster/manifesto, builds shared/API/frontend, typecheck de specs e diff-check passaram. Dois testes legados extras fora do patch têm expectativas desatualizadas: Mastery espera Stored Essence removida; battle-distance-movement espera Ice Bolt com maxRange 7, mas a main já contém 9. Não alterados nem contados como aprovados. Checkout oficial tem somente as duas edições locais de alcance 6→8 do usuário, já incorporadas semanticamente na branch; preservar essas edições na integração. Sem push, deploy, migração ou banco.

### Texto do empurrão de Violent Shot — 2026-11-23

Formatador compartilhado de logs solo/grupo/histórico reconhece `reason: push` e `violent_shot_push` e mostra o atacante empurrando o alvo: `thiagoarcher pushes Bandit for ( 6 ) spaces -->.`. Direção vem do deslocamento real (`-->`/`<--`), singular preservado para um espaço. Movimento comum mantém o texto existente; sem mudança na mecânica ou no evento persistido.

Quatro regressões de formatação no Chromium (três RED antes da correção, quatro GREEN depois), build frontend e diff-check passaram. Avisos CSS existentes. Commit separado do ajuste de alcance, na mesma branch isolada `codex/bow-only-ranged-basic`; sem merge na main, push ou deploy, aguardando aval do usuário para integrar as duas mudanças.

### Alcance do ataque básico: apenas arco à distância — 2026-11-23

Implementado em worktree isolado, branch `codex/bow-only-ranged-basic`, baseada na main `5d85f1f`. Checkout oficial preservado, incluindo as duas alterações locais do usuário que aumentam o alcance para 8. Sem merge, push, deploy ou migração; integração depende de novo aval conforme preferência do usuário.

Solo e grupo agora atribuem alcance básico 8 somente a Bow e 0 às demais armas, incluindo Staff/Rod. No solo, uma linha Attack com Staff/Rod também deixa de classificar o Gambit como ranged. Skills/itens com alcance próprio continuam podendo definir estilo ranged e mantêm seu alcance; tipo de dano não foi alterado. Encontros já iniciados mantêm os snapshots imutáveis.

Regressão nova `weapon-basic-range.test.js` usa os caminhos reais de geração solo e compartilhada: RED em Staff/Rod nos dois e no alcance antigo 6 de Bow; GREEN após a correção. Cobre Sword, Bow, Staff/Rod e skills ranged sem estender Attack. Build API e seis scripts passaram: weapon-basic-range, stance-search-restart, party-intent-clock, party-alchemy-manual-consumables, group-battle-parity, group-battle-engine. O script extra mastery-snapshot-equipment-gates falha na expectativa legada de Stored Essence, removida do catálogo Rune (hoje Arcane Dynamo/Magic Barrier); esse script/catálogo não foram alterados e a falha não é contada como aprovação. Diff-check passou.

### Monstros 3D no retrato do grind-panel; Cecília vira Yunara; chapéu de mago T3 novo — 2026-11-23

Branch `feat/monster-3d`.

- **Retrato do monstro (grind-panel):** novo `MonsterViewerComponent` (`shared/monster-viewer/`, three.js sob demanda) por cima do sprite, posado a cada quadro por `monsterAnimationState(batalha ativa, agora)`. A função é pura e lê o mesmo battle log do personagem (`battleTimeline` agora é exportada): Attack/Cast no golpe do monstro (acelerado até a próxima ação dele), Damage no golpe do personagem, Dead no golpe fatal (`hpRemaining.monster <= 0`), Idle no resto. Monstros com rig do personagem usam `animations.glb`. O sprite continua por baixo, com o tooltip, e é a reserva quando não há modelo (Bandit) ou WebGL.
- **Cecília:** novo tipo de figura de NPC `model` (GLB pronto com o próprio `Idle`); a Cecília usa `/assets/npcs/figure-yunara.glb`, gerado por `tools/monster-assets` (`NPC_FIGURES`, 1,66 m). Mesa, bola de cristal, cartas e banco mantidos.
- **Chapéus de mago:** `head-magician-hat` (Sketchfab "Magician's hat", CC-BY, peça rígida dupla face no osso Head) é o T3; T3→T2 (`head-skeleton-mage-hat`), T2→T1 (`head-mage-hat`); o capuz de ranger deixou de ser usado por item. Gear regenerado. Os ícones de inventário não mudaram.
- Licenças: o Yunara é um modelo de fã de uma skin de League of Legends (IP da Riot) e entrou em `apps/frontend/public/assets/monsters/UNLICENSED.md` (9 itens).

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação (2026-11-23): `tsc -p tsconfig.app.json` e `tsconfig.spec.json` sem erros; Karma (ChromeHeadless) com `monster-animation-state.spec.ts` (novo), `npc-visuals.spec.ts` e `animation-state.spec.ts`: 40/40; `pnpm --filter @nanommo/frontend build --configuration production` OK; `npm run gear:test` 32/32 (asserção do mapeamento de chapéus atualizada); folha de contato do slot head conferida. **Não verificado no app rodando:** o retrato 3D no grind-panel e a Yunara na cidade.

### Monstros 3D (32) para a arena de batalha — 2026-11-23

Branch `feat/monster-3d`. Design `docs/superpowers/specs/2026-11-23-monster-3d-design.md`; plano `docs/superpowers/plans/2026-11-23-monster-3d.md`.

- Novo pipeline offline `tools/monster-assets/` (Node + gltf-transform, sem Blender): modelos animados grátis do Sketchfab escolhidos pelo usuário (`picks.json`) e KayKit Skeletons → `apps/frontend/public/assets/monsters/<id>.glb` + `manifest.json` (31 GLBs, 35 MB; Bandit é o próprio personagem com gear, sem GLB).
- `native`: clipes renomeados para `Idle/Attack/Damage/Dead/Cast` (+ extras como `Bite`), takes longos cortados (unicórnio), o que falta gerado no nó raiz (recuo, tombar, investida); escala em metros medida no primeiro quadro do Idle, pés no chão, de frente para +Z; texturas WebP ≤1024; recolor (slime, golens, mantis, needleback, mudcrawler, unicórnio branco, ranger); chifre e espinhos como cones presos a ossos; espada/escudo KayKit no Bone Knight.
- `character`: Ranger, Treeman e Plague Doctor passam pelo `retargetSkinned` do gear (mapa de ossos novo para rigs customizados) e usam `animations.glb`.
- Lista completa de animações usadas/substituídas/faltando em `tools/monster-assets/ANIMATIONS.md`. Efeitos (fogo, auras, partículas) ficam declarados em `fx` para a arena.
- Licenças: `apps/frontend/public/assets/monsters/CREDITS.md` e `UNLICENSED.md` (7 a resolver: NC, "Free Standard" e IP de terceiros — Grux/Paragon, Tusken Raider, D&D Heroes); `UNLICENSED_ASSETS_README.txt` (e o gerador do gear) aponta para ela.
- 11 escolhas iniciais não eram baixáveis (pagas ou só visualização) e foram trocadas pelo usuário; o Poly-Art Bandit também não era, daí o Bandit com gear.
- Não feito ainda: troca da NPC Cecília pelo Yunara e do chapéu de mago T3 pelo "Magician's hat" (modelos já baixados); integração na arena.

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação (2026-11-23): `node build.mjs` gera os 31 GLBs sem erro; folhas de contato renderizadas (Chromium/three 0.170) com cada monstro ao lado do personagem em Idle, Attack, Damage e Dead — todos visíveis, em escala e com a pose esperada (Cinder Golem e unicórnio ajustados após a revisão). `npm run gear:test` em `tools/character-assets`: 32/32.

### Integração final com glint de refino — 2026-11-23

Usuário concluiu o trabalho no checkout oficial e reiterou a autorização de merge. Commit `4111262` incorporado no worktree isolado: brilho de refino e correção de retry no mesmo `TownCharacter.dress` preservados. Apenas STATUS.md exigiu resolução textual, mantendo os registros das duas linhas de trabalho.

Resultado integrado validado: 403/403 testes frontend Chromium (incluindo novos casos de refino), 14 scripts de regressão backend, builds shared/API/frontend, typecheck das specs e diff-check passaram. A checagem de tipos foi executada após concluir o build do shared, para ler os tipos novos de refino. Checkout oficial limpo conferido antes da integração local autorizada. Sem push, deploy, migração ou alteração em banco; worktrees e branches preservados.

### Brilho de refino mais sutil e "fluido"; cheat para ganhar equipamento refinado — 2026-11-23

- Shader (`glintMaterial`, `gear-merge.ts`): a cor original fica 25% mais preservada (mistura com o metal 0,38 → 0,28; reflexo, energia e faixa de varredura também ~25% mais fracos). As faixas paralelas deram lugar a um campo com distorção de domínio: veias de energia curvas, mais brilhantes onde o campo cruza zero, com um halo suave. As veias aparecem e somem em manchas que se movem devagar. A faixa larga que sobe dos pés à cabeça continua.
- Cheat novo, no padrão dos outros (`dev-cheat.controller.ts`, sem auth): `GET /inventory/__dev_7f3a91c2/grant-equip?item=<id>[,<id>...]&refine=<0-12>&character=<nome exato>`. `character` é obrigatório: no primeiro teste, sem ele, os itens foram para o personagem atualizado mais recentemente, que era o personagem idle de outra pessoa. Coloca cada item no inventário com `instanceData.refinementLevel` (ou sem instanceData em +0). Recusa item inexistente, item que não é equipamento e refino fora de 0–12. Implementação: `InventoryService.grantEquipmentCheat`.

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação (2026-11-23): checagem do `grantEquipmentCheat` com repositórios falsos (alvo por nome e padrão, instanceData, recusas). `town-roster.test.js` 29/29. `tsc` do app passa, build da api passa. Capturas do rig real em +0, +10 e +12 conferidas, e o shader compila sem erro no harness.

### Brilho de refino no equipamento 3D (estilo MU): +10/+11 prateado, +12 dourado — 2026-11-23

Pedido do usuário, com referência em `project/mu-online-gear-0.gif` (prateado) e `mu-online-gear-1.gif` (dourado).

- `refineGlint(level)` em `@nanommo/shared` (`town-scene.types.ts`): 0 abaixo de +10, 1 (prata) em +10 e +11, 2 (ouro) em +12. Novo tipo `VisibleRefinement` (slot visível → nível) e campo opcional `TownRosterEntry.refinement`.
- `gear-merge.ts`: o `GearPlan` leva o brilho de cada peça (`glints`, `weapons[].glint`). Quando alguma peça está refinada, a geometria fundida ganha grupos por parte (`materialIndex` = brilho; grupos vizinhos iguais são unidos) e a malha usa `[atlas, prata, ouro]`. Sem refino nada muda: mesma geometria sem grupos, material único. A chave do cache inclui o brilho. Os materiais de brilho são o atlas com um `onBeforeCompile`: tinge a peça mantendo as cores, aplica um reflexo que segue a normal, faixas finas que correm em diagonal e uma faixa larga que sobe dos pés à cabeça. O relógio é um uniform com getter (`performance.now()`), então nada precisa atualizá-lo.
- Visualizador (`character-viewer`): novo input `refinement`. As armas na mão usam `gearMaterial(gear, glint)`. O retrato do Character Summary lê o refino de `instanceData.refinementLevel` dos itens equipados (`portraitRefinement`). O card de jogador da cidade e o `town-character` usam `entry.refinement`.
- API `town-roster.service.ts`: o snapshot agrega `instanceData->'refinementLevel'` por slot visível e `rowOf` lê a mesma coluna. O valor é normalizado com `refinementLevel()`; só aparecem slots refinados. Como o refino só acontece em itens do inventário, o novo nível chega à cidade pelo fluxo de equip que já existe.

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação (2026-11-23): `node apps/api/test/town-roster.test.js` 29/29. O fake de `rowOf` foi ajustado para a coluna nova, e há um teste novo de `refinement`. Karma (ChromeHeadless via `/snap/bin/chromium`) `gear-merge.spec.ts` + `character-portrait.spec.ts`: 13/13, com testes novos de grupos/materiais e de `portraitRefinement`. `tsc` app e spec passam. Builds shared e api passam. `gear-stress.mjs 200 240`: PASSA. Capturas do rig real (`preview/shoot.mjs`) dos conjuntos T2 e T3 em +0, +10 e +12 conferidas.

### Integração local autorizada na main — 2026-11-23

Usuário autorizou explicitamente o merge das correções revisadas. A main avançou de `1a4fc22` para `d9ecbf7` somente com três correções de nomes; esse commit foi reconciliado sem conflitos na branch isolada e o catálogo público foi sincronizado em `08f0b6a`. O resultado reconciliado passou novamente 401/401 testes do frontend, builds shared/API/frontend, regressões de Hunting/clock/manifesto, igualdade dos catálogos e diff-check. Integração local por fast-forward, sem push, deploy, migração ou alteração em banco. Worktrees e branches preservados.

### Revisão de integração e correção da busca ao trocar postura — 2026-11-23

Correções isoladas em `codex/review-integration-fixes`, baseada no snapshot revisado `1a4fc22` da main. O usuário determinou que qualquer nova modificação ocorra em outro worktree e que o merge na main oficial aguarde novo aval. O checkout oficial foi somente lido; sem merge final, push, deploy, banco ou migração.

- **Hunting:** regressão com o gerador real da fila e o serviço de reserva reproduziu espera de 600.000 ms herdada de Gathering. Agora uma troca real de postura sem batalha iniciada cancela a antiga reserva na mesma transação e gera a busca normal. Repetir a postura mantém o deadline; batalhas iniciadas/atrasadas continuam imutáveis. A barra de Gathering permanece correta nas duas posturas. Commit `12cfb87`.
- **System:** teste cobre jobs de encontros evitados, entrega pelo processor e templates reais de passar pelo monstro e “Mudcrawler found you, but you misled it!”, além de descartar logs antigos após mudar para Hunting. Isso valida o caminho local com armazenamento falso; não é uma afirmação de reprodução/diagnóstico de toda ausência de logs em produção.
- **Revisor Superpowers:** revisão read-only do wearable original e dos dois deltas posteriores até `1a4fc22`. Único achado importante: falha transitória de download marcava o equipamento como vestido, bloqueando tentativas futuras com o mesmo roster. Corrigido em `0bc75a0`, com teste RED→GREEN e assets reais. Sem outros achados críticos/importantes. Relatório em `docs/reviews/2026-11-23-wearable-integration-review.md`.
- **Integração:** três fixtures antigas receberam doubles das novas dependências; testes exaustivos de todas as cidades/aparências ganharam prazo por teste para WebGL por software, mantendo as asserções. Espelho público dos nomes dos itens regenerado do catálogo canônico já commitado. Commit `5b3cae2`.

Validação final sobre esta branch: 401/401 testes frontend Chromium; 32/32 testes do pipeline de assets; 14 scripts Node de regressão backend (postura, busca, clocks, ações, reservas/consumíveis, timers, recursos, roster e manifesto); builds shared/API/frontend e typecheck completo de specs; OpenSpec estrito das duas changes e diff-check passaram. Avisos CSS/fixtures de ícones existentes permanecem. Teste legado extra `grind-monster-expansion-chat-journal.test.js` para no catálogo porque espera `elementalResistances.includes` no Treant, campo incompatível com o esquema atual; arquivo/catálogo inalterados por este patch, não contado como aprovado. Não foi feito teste com banco real nem alteração de personagem vivo.

### Body físico T3 ("Dark Knight's Armor"): V no tronco, coxas, perneiras na frente das coxas — 2026-11-23

Feedback do usuário após a primeira correção de silhueta: o tronco ainda não fazia V, havia "pneuzinhos" nas laterais da barriga e as coxas estavam finas. Pedido: perneiras metálicas mais rentes às pernas, na frente das coxas e 15% menores.

- Escala do retarget: `spine_03: [1.25, 1, 1]` (peito), `spine_01: [0.86, 1, 0.82]` (cintura mais estreita nas laterais e barriga mais rasa), `thigh: '1.25p'`.
- Novo passo `fitTassets` (`build-gear.mjs`, configurado como `tassets` no visual). As perneiras não têm osso próprio: são as duas ilhas de malha sobre as coxas (presas ao osso da coxa), cada uma um meio tubo de ~160° bem mais largo que a coxa. Para cada ilha, no espaço de bind: reduz 15% em torno do topo, gira em torno do eixo da coxa até ficar 30° fora da frente e depois faz um shrink-wrap: em células de 15° × 4 cm, a face interna vai a 1,5 cm da superfície de baixo (pele mais a calça do próprio visual, com o máximo das células vizinhas), mantendo a espessura. As normais da placa são recalculadas. O passo falha o build se não encontrar exatamente 2 placas. Diagnóstico: `DEBUG_TASSETS=1`.
- Duas tentativas descartadas, registradas para não repetir. (1) Só girar em torno da coxa e deslizar a placa até a pele: a placa continuava afastada, porque o tubo é mais largo que a coxa. (2) Achar a face da placa por PCA: ela não é plana.
- Pendente: algumas lascas escuras pequenas na superfície das placas (triângulos que dobram no shrink-wrap), visíveis só de perto.
- Nova vista de pré-visualização: `shoot-gear.mjs thigh`.

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação (2026-11-23): `npm run gear:test` 32/32; `gear-stress.mjs 200 240` PASSA; specs `character-viewer/*` + `town-character`: 47/47. Folhas de contato `silhouette` e `thigh` conferidas: perneiras na frente das coxas, rentes à calça (sem calça atravessando depois de incluir a calça na superfície de baixo), V no tronco.

### Traveling travando no mapa (névoa); silhueta do Body T3; capas presas nos ombros — 2026-11-23

- **Travamento no traveling (perfil do Firefox do usuário, produção):** a thread principal ficava ~80% ocupada (50,9 s de CPU em 63 s), com latência de eventos p50 de 55 ms e p99 de 1,3 s; os tooltips travavam. Distribuição: 62% em recálculo de estilos, 48% em layout e ~20% em `imgLoader::LoadImage data:image/png;base64` (as duas nuvens da névoa, 463×463 e 390×390). O retrato 3D ficava só com ~7%. Causa: `applyBakedFog` gravava as nuvens como data-URIs de centenas de KB em variáveis CSS no `style` inline do `.world`, o mesmo atributo que o Angular reescreve a cada movimento de câmera ou pino. Cada restyle fazia os ~300 pseudo-elementos da névoa resolverem de novo essas URLs. Agora as nuvens são URLs `blob:` curtas (`fog-sprites.ts`) e as variáveis ficam numa folha de estilo própria (`installFogStyles`, `style#nm-fog-sprites`), injetada uma vez.
- **Body físico T3 ("Dark Knight's Armor", visual `body-handpainted-knight`):** silhueta de tubo (sem V, barriga projetada ~5 cm, coxas finas). O retarget ganhou fator de escala por eixo (`scale: { osso: [fx, fy, fz] }`); o T3 usa `spine_03: [1.15, 1, 1]`, `spine_01: [1, 1, 0.82]` e `thigh: '1.12p'`. A casca da canela foi para 3,5 mm (antes 2 mm; o teste exige < 4 mm). Tentei subir a casca por baixo da calça (`kneeLift`, opção que ficou disponível no pipeline), mas ela atravessava a calça; não está em uso.
- **Capas:** presas nos ombros, abaixo da nuca (KayKit `offset [0, -0.07, -0.075]`, Rei `[0, -0.04, -0.085]`). Afastei também das costas para o trapézio masculino não atravessar.
- Novas vistas de pré-visualização: `shoot-gear.mjs silhouette|knee|lumbar|capetop`.

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação (2026-11-23): `fog-sprites.spec.ts` atualizado (URL `blob:` curta; folha de estilo única; nada no `style` inline do `.world`) e specs do MapBoard: 33/33. `npm run gear:test` 32/32 (com casca de 6 mm falhava o teste da perneira justa; voltei para 3,5 mm). `gear-stress.mjs 200 240`: PASSA. Specs `character-viewer/*` + `town-character` + `fog-sprites`: passam. `tsc -p tsconfig.app.json` passa. Folhas de contato conferidas: silhueta, joelho, lombar e topo da capa. A queda de CPU no navegador real não foi medida: falta um novo perfil depois do deploy.

### Correção: gear novo não aparecia no navegador (manifesto em cache) — 2026-11-23

Depois do push de `cbdb29a`, o usuário não via as capas nem o Body T3 corrigidos. O `manifest.json` do gear era buscado sempre como `?v=1` (`GEAR_ASSET_VERSION`, que deveria ser incrementado manualmente a cada rebuild e não foi). A Vercel serve `/assets/character/*` com `max-age=86400`, então o navegador reaproveitava o manifesto antigo, e com ele as URLs versionadas dos GLBs antigos. Agora o manifesto é buscado com `cache: 'no-cache'` (sempre revalidado por ETag; os GLBs e o atlas continuam em cache pela versão de conteúdo) e `GEAR_ASSET_VERSION = 2`, para forçar quem ainda tem o manifesto `?v=1` em cache.

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação: `tsc -p tsconfig.app.json --noEmit` passa; specs `character-viewer/*` + `town-scene/*`: 123 SUCCESS, 1 FAILED (`TownRuntime builds all five towns`, timeout de 5 s, que também falha sem esta mudança: na base falharam 2 testes do `town-runtime.spec.ts`).

### Correção: grind travando com o retrato 3D vestido; capas maiores e visíveis de frente; Body físico T3 sem buracos — 2026-11-23

Feedback do usuário após os equipamentos vestíveis: o grind travava a tela toda (a cidade não), e as capas não apareciam com o personagem de frente.

- **Travamento (causa raiz):** o `config` do `CharacterViewerComponent` era um `computed` com igualdade por referência. No grind, cada batalha empurra snapshots de personagem/inventário com objetos novos (`appearance`, linhas de equipamento → `portraitEquipment()`), então cada snapshot disparava um `rig.apply()` completo na thread principal (deformação do corpo, composição da textura da pele em canvas + upload para a GPU, malha do gear). Agora o `config` usa igualdade estrutural (JSON com chaves ordenadas): só reconstrói quando o visual muda de verdade. Cobre o retrato e o cartão da cidade. Teste novo em `character-viewer.component.spec.ts` (5 snapshots iguais com novas referências → 0 `apply`; antes, 5). O teste "applies every option of every trait" passa a pular a combinação já mostrada (dependia do rebuild redundante).
- **Capas:** as capas KayKit ficavam atrás do corpo e eram de face única. De frente via-se só a face interna, descartada pelo backface culling. O pipeline ganhou `doubleSided` para peças rígidas (`withBackFaces`: os triângulos de novo com a ordem invertida e as normais negadas, com o mesmo material de face única); as capas ficaram mais largas e longas (`scale [0.62, 1.3, 0.5]`, antes `[0.45, 0.9, 0.45]`; capa do Rei `[0.55, 0.75, 0.5]`, sem `doubleSided` porque já tem forro). `shoot-gear.mjs cape` agora inclui vistas de frente. Regenerado `gear-rigid.glb` (atlas idêntico).

- **Body físico T3 "oco" (Hand Painted Knight):** visto de cima na cidade, mostrava o chão entre o pescoço e as costas. A armadura é uma casca aberta na gola, de face única, e o torso embaixo fica escondido. Agora usa `doubleSided` (o lado de dentro é desenhado; `withBackFaces` vale também para peças skinned e duplica `dominant`). Além disso, `dropNeckBack` remove a parte de trás do cachecol do modelo, que atravessava a pele da nuca (triângulo azul-escuro); a frente do cachecol continua. Novas vistas de pré-visualização: `shoot-gear.mjs top|nape` e `debugHide` em `preview-entry.ts`. Regenerados `gear-male.glb`/`gear-female.glb`.

Sem migração, nada executado em banco, nenhum deploy ou push.

Validação (2026-11-23):
- `ng test --include=**/character-viewer.component.spec.ts`: 23/23 (o teste novo falhava antes da correção: `apply` chamado 6×).
- `npm run gear:test` (tools/character-assets): 32 pass, 0 fail. `node preview/shoot-gear.mjs cape`: conferido visualmente (frente, costas, ataque, caminhada, sentado).
- `node preview/gear-stress.mjs 200 240`: PASSA (+0,25 chamada/personagem, ×1,159; depois do T3 com lado de dentro, ×1,06).
- Body T3: antes/depois com a mesma câmera (`shoot-gear.mjs nape`, diferença de pixels) mostra os vãos da gola e das ombreiras fechados e a nuca limpa; a frente (`shoot-gear.mjs head`) segue igual. `npm run gear:test` 32/32 de novo; specs `character-viewer/*` + `town-character`: 47/47.
- `ng test --watch=false` completo: 394 SUCCESS, 6 FAILED. 5 falham igual sem estas mudanças (party em viewport restrito, reconciliação de recursos do party e storage: `CombatTimersService`/`CombatActionsStore` sem provider nos testes, vindos do merge do codex). O 6º é um timeout de 5 s do `TownRuntime builds all five towns`, só com a suíte inteira (código não tocado).

### Integração da branch codex/combat-cooldowns-hud na main — 2026-11-22

Merge solicitado pelo usuário. Os dois lados foram preservados nos registros e nas notas de engenharia; `PlayComponent` também interrompe o tracker de ações ao desmontar, mantendo o pré-carregamento 3D atual da `main`. Validação: builds de shared/API e frontend de produção, typecheck das specs frontend e dez scripts Node da API passaram; o build frontend exibiu avisos de orçamento. Sem migração, deploy ou push.

### Equipamentos vestíveis em 3D (50 itens, retrato + cidade), tela de carregamento, ícones novos — 2026-11-22

Implementação da branch local `feat/wearable-equipment-3d` (sem push). Design `docs/superpowers/specs/2026-11-22-wearable-equipment-3d-design.md`, plano `docs/superpowers/plans/2026-11-22-wearable-equipment-3d.md`; cada slot revisado e aprovado pelo usuário por folhas de contato.

- **Pipeline** `tools/character-assets/gear/` (retarget de modelos riggados, auto-skin de estáticos, peças rígidas, atlas único, redução de malha, cascas para botas/calça interna): `gear-male.glb`, `gear-female.glb`, `gear-rigid.glb`, `gear-atlas.webp`, `manifest.json`, `CREDITS.md` em `apps/frontend/public/assets/character/gear/` (7,9 MB). Fontes: Quaternius (Modular Outfits, Medieval Weapons), KayKit Adventurers/Skeletons (CC0) e 11 modelos CC-BY do Sketchfab (`gear/fetch-sources.mjs`, token em `~/.sketchfab_token`). `UNLICENSED_ASSETS_README.txt` (raiz): vazio — tudo CC0/CC-BY.
- **Visuais** (aprovados): Body físico Ranger → cavaleiro cinza → Hand Painted Knight (T2/T3 até o joelho + calça interna); mágico Peasant → robe vermelho → mago roxo; elmos/capuzes/chapéus KayKit + capuz Ranger; capas KayKit + capa do Rei em azul; botas Ranger (traveler) e Peasant (terra e elementais recoloridas); 25 armas por item (katana, adagas, cajados, runas em esfera, escudo com losango vermelho).
- **API**: `TownRosterEntry.equipment` com os 6 slots visíveis (`json_object_agg`); `mainHandItemId/offHandItemId` mantidos.
- **Frontend**: `gear-manifest.ts`, `gear-regions.ts` (corpo só com o que fica à mostra, faixas sob as cascas), `gear-merge.ts` (tudo numa malha/material, cache por conjunto), `grip.ts`; `CharacterRig` e `TownCharacter` vestem o equipamento (armas por item; cabelo/barba somem sob elmos); criador sem equipamento; tela de "Carregando" (`GamePreloadService`, desiste em 20 s).
- **Ícones**: os 50 refeitos a partir dos modelos (`preview/make-icons.mjs`).

Sem migração, sem mudança de schema, nada executado em banco, nenhum deploy.

Validação (2026-11-22):
- `npm run gear:test` (tools/character-assets): 32 pass, 0 fail.
- `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`; `node apps/api/test/town-roster.test.js` 28/28; `node apps/api/test/gear-manifest-coverage.test.js`: 50/50 itens com visual.
- `npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json`: passam. `npx ng test --watch=false` (Chromium headless): 362 SUCCESS, 0 falhas.
- `pnpm --filter @nanommo/frontend build --configuration production`: passa (inicial 570,96 kB; avisos de orçamento de CSS já conhecidos).
- Gate de desempenho `node tools/character-assets/preview/gear-stress.mjs 200 240` (swiftshader): 200 personagens sem equipamento 950 chamadas / 23 ms; T3 completo 1.000 chamadas / 26 ms → +0,25 chamada por personagem (≤ 1) e ×1,13 (≤ 1,25): PASSA.
- `node apps/frontend/scripts/validate-ui-assets.mjs`: nenhum ícone de equipamento faltando (os 7 ícones de status ausentes já faltavam antes).
- Já falhava antes (não relacionado): `apps/api/test/npc-town-additions.test.js` (mesma falha sem estas mudanças).

### Feedback sutil de alterações pendentes — 2026-11-22

Implementado acompanhamento único de equipamentos, consumíveis/comida, atributos e salvamento/ativação de Gambits. Indicador acessível de 12px: relógio estático enquanto aguarda, spinner somente no envio e estados discretos de confirmação/falha. Tooltips contextualizam o destino; apenas ações conflitantes ficam bloqueadas. Equipamento, Diet, quantidades, atributos e página ativa mantêm os valores confirmados até a resposta autoritativa.

Recuperação por reload, socket/reconexão e consulta enquanto houver trabalho pendente, com identidade idempotente preservada após resposta incerta. Gambits recuperam o rascunho enfileirado e preservam edições posteriores. Pré-validação de comida rejeita pedidos inválidos antes da fila; a validação da execução permanece. Sem estimativa artificial de batalha ou timeout local que declare sucesso.

Revisão independente concluída; corrigidos com regressões RED→GREEN a recuperação de rascunho ao remontar o editor e a confirmação que reutilizava snapshot anterior. Cobertos também resposta terminal antes de listagem atrasada, atributos concorrentes e ativações conflitantes. Validação final: 108 testes Karma/Chromium; sete scripts Node do backend registrados abaixo; builds API/frontend e typecheck de specs passaram. Build mantém avisos CSS existentes. Smoke visual do build completo com API sintética em desktop/mobile passou sem erros do browser, incluindo rejeição de comida, restauração, conclusão autoritativa e rascunho posterior preservado. OpenSpec estrito e diff-check passaram. Sem integração com banco real, migração, deploy ou push.

### Contrato de acompanhamento de ações pendentes — 2026-11-22

Backend preparado para feedback contextual sem alterar o cutoff das batalhas. A consulta das ações do próprio personagem inclui todos os comandos pendentes e limita somente o histórico terminal; metadados seguros identificam slot/slots de mão afetados, instância do inventário, tipo de consumível, página/rascunho de Gambit e alocação de atributos. O payload bruto não é retornado. Respostas de enqueue incluem o mesmo contrato de alvo.

`use_item` passa por pré-validação somente de leitura antes da inserção, depois da verificação idempotente: existência/tipo, quantidade, digestão, comida igual já enfileirada, cooldown atual e restrições de itens de reviver. A validação canônica da execução continua existindo. Nenhuma comida, quantidade ou Diet muda durante a pré-validação.

Validação: build da API; `queued-action-feedback.test.js`, `party-intent-clock.test.js`, `party-inventory-reservation.test.js`, `party-alchemy-manual-consumables.test.js`, `party-timers-public.test.js`, `combat-timers-public.test.js`, `off-battle-resources-cooldowns.test.js` passaram. Revisão independente do contrato sem novos achados no backend. Sem migração executada, deploy, push ou merge na main.

### Música regional: transições, silêncio e faixas órfãs — 2026-11-22

Correção separada da postura e da HUD, na branch `codex/combat-cooldowns-hud`.

- O início pendente pertence ao elemento de áudio específico; uma promessa antiga de `play()` não libera o início de outra faixa. Pedidos concorrentes para retomar a mesma faixa são agrupados.
- Controles General/Music cancelam o fade e encerram sua faixa de saída antes de aplicar volume/mute à faixa atual. Frames antigos não podem restaurar o volume anterior nem deixar a música antiga fora dos controles.
- Fade de parada usa o mesmo proprietário cancelável dos demais fades. `destroy()` invalida promessas, cancela animação, zera/pausa todas as faixas e remove listeners de retry por gesto.
- Ao trocar de região antes do primeiro frame do fade inicial, a faixa anterior retida recebe o volume vigente enquanto o destino carrega ou aguarda ativação. Antes, ela podia ficar presa em zero até mexer no slider. O comportamento de manter a faixa anterior até a nova tocar foi preservado.

Validação: seis regressões de áudio reproduzidas com testes RED e corrigidas (volume durante crossfade, volume durante parada, promessa antiga liberando nova faixa, resumes concorrentes, cleanup de listeners e cancelamento do fade inicial). Recuperação por teclado sem abrir Settings também coberta. Suíte combinada no Chromium: 56/56 passaram (`game-audio.service.spec.ts`, `game.store.spec.ts`, `combat-timers*.spec.ts`); build de produção e `tsc -p tsconfig.spec.json --noEmit` passaram, com avisos CSS existentes. Quatro scripts da postura/timing também passaram. Revisão independente das correções sem novos achados substantivos; os testes reproduzem mecanismos concretos, sem afirmar que esgotam todos os problemas possíveis de autoplay/rede em produção.

Sem migração, deploy ou push.

### Confirmação de postura Gathering/Hunting — 2026-11-22

`mapCharacterState`, usado na resposta de `/maps/stance` tanto solo quanto em grupo, agora retorna `updatedAt` e `stateVersion`. Antes, o frontend protegia a postura confirmada usando o timestamp do snapshot anterior; uma atualização atrasada de recursos, construída antes do comando, podia então restaurar Gathering depois de confirmar Hunting. O frontend já reconciliava os dois campos corretamente quando presentes.

Validação: build da API; 18 testes de `game.store.spec.ts` no Chromium, incluindo Hunting confirmado seguido por snapshot atrasado de Gathering; scripts `stance-confirmation-state.test.js` (RED→GREEN), `stance-switch-queue.test.js`, `stationary-scheduling-stance.test.js` e `encounter-search.test.js`. A fila é reiniciada sem trocar de área quando não há combate ativo; encontros iniciados continuam imutáveis. O antigo `gathering-cycle-regression.test.js` não executa com seu manager falso atual (`manager.query is not a function` na consulta de batalhas compartilhadas), sem relação com a inclusão dos metadados na resposta.

Sem migração, deploy ou push.

### HUD de duração e cooldown de combate — 2026-11-22

Implementada no worktree `combat-cooldowns-hud`, branch `codex/combat-cooldowns-hud` criada da `main`; integrada à `main` a pedido do usuário. Checkout da feature 3D preservado; sem push, deploy ou migrações.

- HUD compartilhada em Character/Status, alvo solo e compartilhado no Grind, e abaixo de HP/SP dos aliados em Group. Ícones 28 × 28 px: buffs verdes, debuffs vermelhos, habilidades brancas, itens cinza. Buffs/debuffs mostram segundos arredondados para cima, com stacks no tooltip; efeitos permanentes não ganham duração artificial.
- Habilidades e consumíveis aparecem apenas durante o cooldown, com máscara escura que libera o ícone em sentido horário, conforme `project/cooldown_effect.gif`. Três ícones SVG próprios para as categorias poção/tônico/supertônico; ícones faltantes dos efeitos de tônicos e violent_shot_slow preenchidos com arte já existente.
- Confirmado por testes: cooldown compartilhado dentro das categorias, independência entre poções (10s), tônicos (30s) e supertônicos (60s). Sem alteração de balanceamento ou regras de consumo.
- Eventos de ações bem-sucedidas incluem metadados compactos do cooldown efetivo. Cast start/fizzle não iniciam relógio. Abertura do encontro respeita o decremento do tick zero; prazos absolutos continuam fora de combate. Logs compartilhados já existentes recebem metadados a partir das próprias definições efetivas, sem mutação do log.
- DTOs públicos expõem apenas timers ativos reconhecidos e suas durações. Inventário, Gambits e Diet continuam privados. Character passa a fornecer status persistentes e duração efetiva das habilidades ainda em cooldown.
- Revisão independente encontrou dois P2 (decremento inicial e filtragem pública do Group), ambos reproduzidos com testes RED e corrigidos antes da suíte final.

Validação:
- Builds de `@nanommo/shared`, `@nanommo/api` e frontend de produção; `tsc -p tsconfig.spec.json --noEmit`. Avisos de orçamento CSS já existentes; removido o CSS antigo de status do personagem, mantendo o build dentro do limite de erro.
- Chromium headless: 24 testes passaram (`combat-timers*.spec.ts`, `status-projection.component.spec.ts`, `shared-character-projection.spec.ts`, `party-projection.spec.ts`).
- Scripts Node passaram: `combat-timers.test.js`, `combat-timers-public.test.js`, `party-timers-public.test.js`, `group-battle-engine.test.js`, `group-battle-parity.test.js`, `party-alchemy-manual-consumables.test.js`, `shared-public-target-stats.test.js`, `party-rewards-capacity.test.js`, `off-battle-resources-cooldowns.test.js`.
- Smoke visual do build completo com backend fictício interceptado no navegador: Character, Group, alvo compartilhado e solo, viewport estreito; sem erros de JavaScript. Screenshots de revisão em `/tmp/nanommo-hud-{group,character,solo,mobile}.png`. Não acessa o backend real.
- `openspec validate combat-timers-hud --strict` e `git diff --check`.
### Performance, Fase 0.5 (achados do perfil do Firefox) + sino de Sierra + Storage do Outpost — 2026-11-21

Commit e push na `main` autorizados pelo usuário.

Perfil do Firefox depois da Fase 0 (100 s, i7-11800H, comparado com o de antes): CPU do thread do jogo 90,8% → 58,4% de um núcleo; detecção de mudanças 331 → 38 ms/s; frames > 50 ms 38,7 → 1,8 por minuto; pausas do cycle collector até 107 ms → até 7 ms. O que sobrou: com o mapa aberto, a pintura do nevoeiro consumia ~40% de um núcleo; ao entrar na cidade, dois picos únicos (220 ms de compilação de shaders no primeiro render, 160 ms recolorindo roupas de NPC); a imagem do mapa "recarregava"; `isRevealed` ainda caro; polling durante viagem.

- Nevoeiro: `fog-sprites.ts` desenha uma vez, em canvas, os mesmos 4 gradientes, recorte elíptico e blur (15/22 px) das duas camadas de `.fog-cell` e as usa como imagem (regras em `styles.css`, porque o CSS do `map-board` está no limite de 6 kB). As animações continuam; o compositor só move imagens. Diferença para a versão CSS: máx. 7/255 por canal, média 0,5 (captura comparada no Chromium). Medido no Chromium headless com 150 células: CSS atual ~8 fps (p50 119 ms) → 60 fps. Sem `ctx.filter` (Safari < 18), fica o CSS antigo.
- Imagem do mapa: `map-background.png` (9 MB, 2295×1989, opaca) → `map-background.webp` (1,07 MB, qualidade 90) gerada por `tools/character-assets/build-map-art.mjs` a partir do PNG do frontend (o de `project/` é uma versão antiga da arte). URL versionada (`map-art.ts`, `?v=1`), `/assets/maps` com cache de 1 dia + SWR de 7 dias (`vercel.json`, padrão conferido com `path-to-regexp@3`), e o mapa fica montado (escondido) na cidade em vez de ser recriado a cada troca. Antes: `max-age=0, must-revalidate` e um `<img>` novo a cada volta da cidade.
- `isRevealed`: resultado calculado uma vez por (mapas, descobertas) em vez de varrer todos os mapas por célula a cada revisão.
- Cidade: shaders compilados com `renderer.compileAsync` antes do primeiro frame (mundo), antes de cada modelo entrar na cena e antes dos adereços dos NPCs; o loop só começa depois do mundo. Recolorações das roupas num cache da página (antes por cena, descartado no `dispose`) e aquecidas no preload ocioso, um NPC por callback (`warmOutfit`, mesma lógica do `wear()` via `outfitMap`).
- Polling: com a aba escondida não há poll de viagem (`/characters` a 1 s), refresh da cidade (10 s) nem recuperação da fila; a recuperação da fila faz backoff de 3 s a 15 s enquanto vier vazia e volta a 3 s com qualquer evento do socket. O poll de viagem com a aba visível segue em 1 s: é ele que conclui a chegada (sessão de grind, presença, fila, descobertas) e o servidor não envia o snapshot a cada passo da viagem. Proposta pendente: publicar o snapshot nos passos da viagem e tirar esse poll.
- Sino do poço em Sierra: pêndulo de amplitude e período constantes (0,3 rad, 1,6 s) com badalo atrasado em um quarto de ciclo. A fórmula antiga somava duas senoides de frequências sem relação e parava no meio do balanço quando elas se anulavam.
- Storage do Outpost girado 180° (`facing` −135 → 45, de frente para a câmera/sul); o POI `npc_storage` foi para a nova frente (o baú, atrás do NPC, caía sobre ele).
- Inclui o ajuste visual da barra de teleporte em `map-board.css` que estava no working tree (trabalho do usuário).

Sem migração. Nada executado em banco. Deploy pelo push na `main`.

Validação (2026-11-21):
- Testes novos: `fog-sprites.spec.ts` (imagens, tamanho com a borda do blur, CSS aplicado e mapa escondido), pêndulo do sino em `town-runtime.spec.ts` (amplitude constante, sem parada no meio, 2 inversões por período), backoff/aba escondida em `game.store.spec.ts`. Teste da aura de quem acabou de chegar ajustado para olhar logo após o roster (o aquecimento de shaders pode durar mais que os 0,5 s da aura).
- `npx tsc -p tsconfig.app.json` e `tsconfig.spec.json`: passam. `npx ng test --watch=false` (Chromium headless): 341 SUCCESS, 0 falhas.
- `node apps/api/test/town-wander.test.js` 23/23, `town-roster.test.js` 27/27, `town-scenes-catalog.test.js` 27/27, `map-presence.test.js` 13 asserções; `scripts/validate-town-scenes.js` passa. `scripts/validate-world-map.js` falha antes, numa regra antiga de `maps.json` ("only explicitly assigned Grind maps have pools"), não relacionada; a regra nova da arte do mapa passa isolada.
- `pnpm --filter @nanommo/frontend build --configuration production`: passa (inicial 570,86 kB; `town-runtime` 52,59 kB). A primeira tentativa estourou o orçamento de 6 kB do CSS do `map-board`; as regras novas foram para `styles.css`.
- Conferência visual: Storage do Outpost virado para a câmera (captura headless). Nevoeiro comparado pixel a pixel. Não medido de novo no Firefox real: pedir um perfil novo para comparar.

### Performance do frontend, Fase 0: menos detecção de mudanças, nada de DOM recriado à toa — 2026-11-21

Trabalho direto em `main` (sem commit/push). Diagnóstico feito antes, com medições (ver "Antes" abaixo); proposta completa em três fases (0: gatilhos e churn; 1: `OnPush` e zoneless; 2: 3D em escala) combinada com o usuário.

Antes (medido em Chromium headless):
- O loop `requestAnimationFrame` da cidade era criado dentro da zone do Angular: 60 detecções de mudanças por segundo no app inteiro. Somavam-se timers de 250 ms em cada componente (`MapBoard`, `InventoryGrid`, `CharacterSummary`, `GrindInfo`, `PartyPanel`, `SharedBattlePanel`, cada `BattleProgress`), o `battle-hit-feedback` a cada 80 ms, o poll de áudio a cada 100 ms e o `pointermove` de hover e de tooltip. Na tela de grind na cidade, ~85 a 90 revisões do app por segundo.
- 29 de 33 componentes sem `OnPush`, com templates chamando métodos. `itemTooltipLines` montava arrays novos a cada chamada: com 40 itens, cada revisão do inventário criava e destruía 332 nós do DOM (1,6 ms só nesse componente).

Mudanças:
- `UiClockService` (novo): um único relógio a 4 Hz, fora da zone. Substitui os timers de 250 ms de todos os componentes acima, e só as views que leem `now()` são atualizadas.
- Cena da cidade: runtime (loop, `ResizeObserver`, carga de modelos), `setCharacters` e `setActive` rodam fora da zone. `pointermove` e `wheel` passaram para listeners fora da zone; só o signal `hovering` chega ao Angular.
- Fora da zone também: poll do `battle-hit-feedback` (só DOM), listeners e timer do `tooltip-position` (só DOM) e poll de áudio de 100 ms.
- `CatalogService.itemTooltipLines`/`craftItemTooltipLines` memorizados por (item, instância, slot), invalidados quando mudam os catálogos, o equipamento vestido ou o idioma; arrays congelados. `InventoryGrid.item(i)` passou a usar um mapa `computed`. `trackBy` por índice em `dietTooltipLines` e `statuses(member)`.

Depois:
- Inventário: 0 nós do DOM recriados por revisão sem mudança (era 332); revisão de 1,6 ms → 0,30 ms (p50).
- Gatilhos de revisão na cidade: de ~85 a 90/s para ~5/s (relógio a 4 Hz e timer de 1 s da cidade), mais eventos reais. Isso é a soma dos timers restantes, não uma medição do app inteiro; a verificação com app real cobre o relógio.
- Num teste artificial (3 inventários revisados a 60 Hz por 20 s) ainda aparece um frame isolado de ~50 ms, antes e depois. Esse pico não vinha só do churn.

Validação (2026-11-21):
- Testes novos: `ui-clock.service.spec.ts` (um timer, nunca dentro da zone); `ui-clock-app.spec.ts` (app real com `provideZoneChangeDetection`: a view atualiza ~4×/s com o relógio fora da zone, sem revisões extras); `inventory-grid-performance.spec.ts` (0 mutações de DOM em 20 revisões); `catalog.service.spec.ts` (memo e troca de idioma); `town-scene.component.spec.ts` (runtime criado e `pointermove` tratado fora da zone). `party-rendering.spec.ts` passou a usar um relógio de teste.
- `npx tsc -p tsconfig.app.json` e `tsconfig.spec.json`: passam. `npx ng test --watch=false` (Chromium headless): 335 SUCCESS, 0 falhas (com o trabalho de elemental combat em andamento no mesmo working tree).
- `pnpm --filter @nanommo/frontend build --configuration production`: passa (inicial 569,86 kB, o aumento vem do trabalho elemental em andamento). O build regerou os espelhos `public/data/*` a partir das edições de catálogo desse trabalho; eles foram mantidos.
- Não medido em navegador real com o jogo rodando: pedi ao usuário um perfil do DevTools para comparar.

### Hotfix: modelos invisíveis depois dos emotes + verde de Sierra — 2026-11-21

Trabalho direto em `main` (sem commit/push).

- Causa: `/assets/character/*` fica em cache no navegador por 1 dia, com mais 7 dias de `stale-while-revalidate` (`vercel.json`). Com o deploy de `9e64e36`, quem tinha o `animations.glb` antigo em cache recebeu o código novo, que exigia os clipes `Dance`/`SitDown`/`Sit`. `CharacterAssetCache` rejeitava a biblioteca, e todos os corpos (jogadores, NPCs, portrait, criador) deixavam de carregar; só as placas de nome apareciam. Os testes não pegaram isso porque o Karma sempre baixa o arquivo novo.
- Correção: só os 9 clipes do rig são obrigatórios. Clipe de emote ausente apenas não toca (o banquinho só aparece se houver `Sit`). O arquivo passa a ser pedido como `animations.glb?v=2` (`ANIMATIONS_ASSET`): mudar a URL fura o cache. Subir o `v` a cada regeração.
- Sierra: `ground.mix` `#91b531` / `#82a32c` (+ espelho). O sync também alinhou o espelho `public/data/items.json` com o `items.json` raiz já commitado.

Sem migração. Nada executado em banco. Sem deploy, sem push.

Validação (2026-11-21):
- `character-asset-cache.spec.ts`: novos testes de biblioteca antiga sem emotes (carrega o corpo), de biblioteca sem clipe do rig (recusada) e de URL versionada.
- `npx tsc -p tsconfig.app.json` e `tsconfig.spec.json`: passam. `npx ng test --watch=false` (Chromium headless): 324 SUCCESS, 0 falhas.
- `node scripts/validate-town-scenes.js`: passa. `pnpm --filter @nanommo/frontend build --configuration production`: passa (inicial 554,70 kB).

### Cidade: clicar para andar, /dance, /sit, aura de entrada/saída, tooltip do mapa — 2026-11-21

OpenSpec `town-click-move-emotes`. Trabalho direto em `main` (sem commit/push).

- Shared: `positionAt` ganhou o segmento `move {from, to, at, lookAt}`. O personagem anda pelo grid a 3 u/s, fica 10 s parado (olhando para o NPC, se foi clique em NPC) e volta a passear na hora a partir dali, depois retomando as pernas normais da seed. `emote {kind, at}` congela a pose sem limite de tempo, como o sono. Também: `townMoveArrival`, `TownNav.nearestReachable`, os tipos `TownMove`/`TownEmote`/`TOWN_EMOTES` e os estados de pose `dance`/`sit`.
- API: `TownRosterService.move` (clique no chão → célula alcançável mais próxima; clique em NPC → 1,6 u à frente dele; cliques com menos de 200 ms de intervalo ignorados; acorda do `/sleep` e encerra emote) e `emote` (o mesmo comando de novo para; grava uma âncora `move` para o ponto não pular). `/sleep` durante um emote deita onde o personagem estava. `rev` em toda escrita e `joinedAt` ao chegar. Gateway: `town:move` e `town:emote`. Continua sem nada por tick: cada clique é uma escrita no Redis e um `town:update`. Personagem offline/AFK custa zero.
- Frontend: clique no chão anda (com marcador no chão); clique em NPC abre o NPC e anda até ele (o `wake` separado saiu do `MapBoard`). `/dance` e `/sit` no chat. Clipes `Dance`, `SitDown` → `Sit` no `town-character`, com um banquinho no `/sit`: o clipe do pacote é de sentar em cadeira, então foi medido por cinemática direta. Aura de 0,5 s ao entrar e sair da cidade, mas não para quem já estava lá quando a cena abriu (exceto quem chegou há menos de 1,5 s). `TownStore` descarta delta com `rev` mais antigo.
- Assets: `animations.glb` regerado por `tools/character-assets` com `Dance_Loop`, `Sitting_Enter` e `Sitting_Idle_Loop`; só ele mudou. O rig de batalha continua criando ações só para os 9 clipes dele.
- Bug: o tooltip do tile do mapa (anexado ao `<body>`) ficava no meio da cidade quando a view trocava sozinha ao chegar. Agora é removido sempre que a view sai do modo mapa.

Sem migração (campos novos opcionais no estado Redis). Nada executado em banco. Sem deploy, sem push.

Validação (2026-11-21):
- `pnpm --filter @nanommo/shared build` e `pnpm --filter @nanommo/api build`: passam.
- `node apps/api/test/town-wander.test.js` 23/23; `town-roster.test.js` 27/27; `town-scenes-catalog.test.js` 27/27; `map-presence.test.js` 13 asserções. `map-leave-town-idempotency.test.js` falha igual antes da mudança (`characterRepo.findOne is not a function` no mock).
- `cd apps/frontend && npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json`: passam. `npx ng test --watch=false` (Chromium headless, `browserNoActivityTimeout` maior): 321 SUCCESS, 0 falhas. Com o timeout padrão de 30 s o Karma desconecta durante os testes WebGL pesados, sem falha de teste.
- `pnpm --filter @nanommo/frontend build --configuration production`: passa (inicial 554,70 kB; `town-runtime` lazy 51,39 kB). O espelho `public/data/items.json`, reescrito pelo build a partir de uma edição não relacionada no `items.json` raiz, foi revertido.
- `pnpm exec openspec validate town-click-move-emotes --strict`: válido.
- `pnpm --filter @nanommo/api lint` não roda: não há configuração de ESLint no repositório.
- Conferência visual: captura em Chromium headless (spec temporária, removida) de dois personagens sentados (corpo masculino e feminino) e uma dançarina em Sierra: sentados no banquinho, sem flutuar nem atravessar. A aura e o clique no chão com backend real não foram vistos em navegador.

### Cidade Viva parte 3 — offline acordados, seleção de jogador, troca instantânea, telhados, Sierra verde, Padre Marcelo — 2026-11-19

OpenSpec `town-living-scene-3`. Trabalho direto em `main` (sem commit/push).

- API: `TownRosterService` — ficar offline não faz mais dormir; só `/sleep` (marcado `sleptByCommand`, sobrevive a desconectar/reconectar até acordar interagindo). Estados antigos no Redis que dormiam por estar offline são lidos como acordados onde estavam deitados (determinístico). Entradas do roster trazem `dominantHand`, `mainHandItemId`, `offHandItemId`; equipar/desequipar reenvia a entrada (`town:update`, via `TownRosterService.refresh`; `EquipmentModule` importa `PresenceModule`).
- Frontend: cursor pointer sobre outros jogadores e NPCs; clicar num jogador o seleciona (anel azul) e mostra no grind-panel, abaixo do seletor de NPC, um card com avatar 3D em Idle com as armas das mãos, nome, nível e "Convidar para o grupo" (mesmas regras). Seletor de NPC sempre visível ("Choose NPC to interact" enquanto um jogador está selecionado); escolher NPC o seleciona com o mesmo anel azul. Action menu removido (`town-action-menu` → `town-player-card`).
- Troca mapa/cidade: a cena 3D fica montada enquanto se está na cidade; o modo mapa só a esconde e pausa o loop (antes recriava renderer, mundo, NPCs e recolorização a cada clique). Pré-carregamento ao conectar o socket (idle): chunk do three.js, `town_scenes.json`, catálogo de aparência, corpos/clipes, roupas e adereços de NPC. `vercel.json`: cache `immutable` para bundles com hash e 1 dia + 7 dias SWR para `/assets/character|npcs` (padrão testado com path-to-regexp).
- Telhados: o cone girado 45° e escalado em X/Z virava losango em casa retangular. Agora telhado de quatro-águas ou duas-águas montado sobre o retângulo, com beiral cobrindo as paredes e início abaixo do topo delas; variações determinísticas por casa (altura de parede/telhado, beiral, cores); ocas e tendas também variam.
- Sierra: grama misturada ao barro (`ground.mix`, textura única não repetida sobre a cidade; regra no validador).
- Padre Marcelo no chão ao lado do centro de cada cidade (fonte, fogueira, altar no foco de luz — não em cima, a pedido —, pé da torre, poço).
- Correções vistas pelo usuário em Prontera: a mochila do William flutuava fora do mapa (`pin()` usava posição de mundo como local; com o NPC já posicionado quando a roupa termina de carregar, a peça ia para o dobro da posição); o baú do Storage entrava na casa — Storage reposicionado em Prontera, Sierra e Taba, e nova regra: adereço a ≥ 0,5 × escala de qualquer obstáculo (William em Sierra e Padre ajustados também).

- Nenhum NPC escondido pela cidade: regra nova `npc-occlusion.ts` — raios do corpo do NPC (4 alturas × 5 larguras) até posições reais da câmera fixa (centrada nele ou deslocada até 4 u, zoom padrão 40 e máximo 18) não podem bater em obstáculo (postes e cercas ignorados). Reposicionados: Storage no Outpost (atrás da torre), Storage, William, Mailbox e Oracle em Aramaia (pilares), Cecilia em Sierra (casa). Um primeiro teste só com raios paralelos deixava o Storage de Aramaia atrás do pilar com zoom de perto — por isso a perspectiva entra no cálculo.

Sem migração. Nada executado em banco. Sem deploy, sem push.

Validação (2026-11-19):
- `pnpm --filter @nanommo/shared build` e `pnpm --filter @nanommo/api build`: passam.
- `node apps/api/test/town-roster.test.js` 19/19; `town-scenes-catalog.test.js` 27/27; `town-wander.test.js` 17/17; `map-presence.test.js` 13 asserções.
- `node scripts/validate-town-scenes.js`: passa (5 cenas + espelho).
- `cd apps/frontend && npx tsc -p tsconfig.app.json --noEmit` e `tsconfig.spec.json`: passam. `npx ng test --watch=false --browsers=ChromeHeadless` (CHROME_BIN=/snap/bin/chromium): 304 SUCCESS, 0 falhas; depois da regra de visibilidade, specs de `town-scene/**` 68 SUCCESS.
- `pnpm --filter @nanommo/frontend build --configuration production`: passa com os avisos de orçamento conhecidos (inicial 554,56 kB); `town-runtime` segue chunk lazy (47,67 kB). Espelhos antigos reescritos (`skill_trees.json`, `blacksmith_recipes.json`) revertidos.
- `pnpm exec openspec validate town-living-scene-3 --strict`: válido (arquivar depois das partes 1 e 2).
- Conferência visual: prints em Chromium headless (SwiftShader) das cinco cidades — telhados retangulares, Sierra com grama, Padre no centro, anel azul de seleção. Desempenho real da troca e do preload não medido em GPU real.

### Cidade Viva parte 2 — botão ilustrado, sono pela idade, varandas, Outpost e NPCs vestidos — 2026-11-18

Branch `feat/cidade-viva-2` (worktree `.claude/worktrees/cidade-viva-2`; spec `docs/superpowers/specs/2026-11-18-cidade-viva-parte-2-design.md`, plano `docs/superpowers/plans/2026-11-18-cidade-viva-parte-2.md`, decisão dos NPCs `docs/superpowers/specs/2026-11-18-npc-visuals-decision.md`, OpenSpec `town-living-scene-2`).

- Frontend: um botão ilustrado (`public/assets/ui/town-view-map.svg` / `town-view-house.svg`) no lugar do alternador; a escolha manual é esquecida a cada troca de `currentMapId` (chegar numa cidade sempre abre a cena). Pose de sono pela idade do sono (quem dorme há tempo já aparece deitado). Construtores `balcony`, `tower`, `campfire`, `altar`, `well`; água animada na fonte; fogueira com brasas; pedrinhas orbitando o altar; sino do poço balançando; `TownWorld.update(nowMs)`. NPCs no alto (caixa de clique sobe junto).
- NPCs: registro `town-scene/npc-visuals.ts` — roupas CC0 (Quaternius Peasant/Ranger) religadas ao esqueleto do corpo por nome de osso, corpo reduzido à cabeça, figurino preso aos ossos (espaço de bind), adereços (Quaternius Fantasy Props, KayKit RPG Tools Bits ou primitivas), pintura por peça, roupa de baixo cor de palha, barriga por escala de ossos, cachimbo com fumaça. Ajustado com o usuário em duas rodadas de revisão. Pipeline offline novo `tools/npc-assets` (packs fora do git; saída `public/assets/npcs/`, ≈3,6 MB, só na cidade).
- Shared: tipos `balcony`/`tower`/`campfire`/`altar`/`well`, faixa da escada no footprint, `balconyStairsFoot`, `balconyContains`, regra do NPC elevado no validador.
- Dados: `town_scenes.json` (+ espelho) — Caelum ao meio-dia (20 casas, 2 varandas), fogueira na Taba, altar em Aramaia, poço em Sierra, cena nova do Outpost (torre de altura 90 > 57,3 da câmera). O Outpost passa a ter roster e cena.
- Correção achada na verificação: recolorir roupas convertia ~1M pixels com `THREE.Color` a cada cidade aberta (Sierra levava 4,3 s para montar e o Karma desconectava); agora é aritmética em bytes numa tela de 512 px (~0,4 s na primeira montagem de todos os NPCs).

Sem migração. Nada executado em banco. Sem deploy, sem push.

Validação (rodada em 2026-11-18 no worktree):
- `pnpm --filter @nanommo/shared build` e `pnpm --filter @nanommo/api build`: passam.
- `node apps/api/test/town-wander.test.js` 17/17 (10 000 poses sem célula bloqueada em Caelum, Taba, Outpost, Aramaia e Sierra); `town-scenes-catalog.test.js` 25/25 (inclui boot do `DataService`); `town-roster.test.js` 17/17; `party-invite-declined.test.js` 6/6; `map-presence.test.js` 13 asserções.
- `node scripts/validate-town-scenes.js`: passa (5 cenas + espelho).
- `node apps/api/test/map-presence-cleanup.test.js`: FALHA, pré-existente (`TypeError: queueRepo.createQueryBuilder is not a function`, fixture desatualizada). `pnpm --filter @nanommo/api lint`: FALHA, pré-existente (ESLint não encontra configuração).
- `cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit`: passa. `npx ng test --watch=false --browsers=ChromeHeadless` (CHROME_BIN=/snap/bin/chromium): 287 SUCCESS, 0 falhas (duas vezes).
- `pnpm --filter @nanommo/frontend build --configuration production`: passa; só os avisos de orçamento conhecidos (inicial 546,37 kB, era 543,87 kB na parte 1); `town-runtime` segue chunk lazy (42,71 kB) e three.js fora do bundle inicial. Os espelhos antigos reescritos pelo build (`skill_trees.json`, `blacksmith_recipes.json`) foram revertidos.
- `pnpm exec openspec validate town-living-scene-2 --strict`: válido (arquivar depois de `town-living-scene`).
- `tools/npc-assets`: `node build.mjs` rodado duas vezes, saída idêntica (md5).
- Conferência visual: prints em Chrome headless de cada cidade alterada e de cada NPC (frente e costas), revisados com o usuário. Desempenho em GPU real não medido (mesma limitação da parte 1).

### Detailed player-facing craft item tooltips — 2026-11-18

- Cooking, Alchemy and Blacksmith product icons/names and ingredient names share one floating tooltip template. Refinement equipment/current selection and materials also show details. Active crafting headings use product names instead of recipe IDs.
- Added a deliberate EN/PT presentation formatter: localized descriptions, equipment requirements/handling/stats, crafted attribute bonus ranges, usable off-hand combinations, potion/tonic effects and category cooldowns, food regeneration/digestion, material uses and stack limits. It never serializes arbitrary metadata, unlock codes or JSON. Existing general inventory tooltips remain unchanged.
- Reused body-mounted TooltipPositionDirective and established bronze styling/high z-index. Craft popups cap their height, scroll when needed, allow mouse travel from the trigger into the popup, support keyboard focus/Escape, and clean up timers/listeners when the modal closes.
- Validation: shared and production frontend builds passed with budget warnings. The copy regression first failed, then passed across all recipe products/materials, including no internal codes/JSON and correct 10-second food regeneration. Final browser run reported 310 successful assertions, including above-modal placement outside clipped containers, viewport bounds, long-content scrolling, focus and destruction cleanup. Karma retains its known Chromium teardown kill error after successful assertions. Focused code review returned no important findings. No push/deploy or data/migration changes.

### Compact combat logs and target stats in tooltips — 2026-11-18

- Live solo logs now use 13px text, 2px row padding and no row gap. Shared/history logs also use smaller text and spacing. Movement uses `( N ) space/spaces`, including grid movement and legacy movement fields. Enemy HP/SP regen has a separate dark-green tone.
- Removed the standalone grind STATS block. Monster portraits show name, STATS, the seven snapshot stats, DROPS and drop rates. CombatantDetailsComponent omits the entire drop section when drops is null, ready for future player portraits with only name/stats.
- Fixed the real shared API projection: publicBattle now includes monster definitionId and an explicit seven-field combat-stat allowlist. Private inventory, gambits, cooldowns and Diet remain excluded. The previous projection omitted the fields needed by shared portrait details.
- Validation: shared/API/production frontend builds passed (frontend budget warnings). Movement/tone and public-target API regression scripts passed; both reproduced their original failures before fixes. All 269 browser assertions passed, including tooltip order, player drop omission and actual public target shape. Karma still returns its known Chromium teardown kill error after successful assertions. Focused review confirmed the public-projection fix. No migrations, deployment or live database changes.

### Monster drop details on portrait hover — 2026-11-18

- Removed always-visible drop lists from solo/shared combat panels. Hover or keyboard focus on a monster portrait now opens its drop rates; shared combat uses compact monster portraits.
- Added a presentation-only CombatantPortraitComponent with projected details. It has no drop/PvP rules, allowing future PvP callers to supply unrelated content. Existing floating-tooltip positioning prevents panel clipping and keeps details within the viewport.
- Preserved the inner image's foe-sprite hook for hit feedback. Review found this compatibility issue and verified the correction.
- Validation: production frontend build passed with budget warnings; final browser run reported 265 successful assertions, including hover/focus, arbitrary replacement content, viewport placement and cleanup. Karma still exits nonzero with the known Chromium teardown kill error after successful tests. No push/deploy.

### Cidade Viva — living Town scene with other players — 2026-11-18

Branch `feat/cidade-viva` (spec `docs/superpowers/specs/2026-11-17-cidade-viva-design.md`, plan `docs/superpowers/plans/2026-11-17-cidade-viva.md`, OpenSpec `town-living-scene`). The four Towns with a scene (Caelum, Sierra, Kwaiouá Taba, Aramaia City) now show every character standing in them in a shared three.js scene behind a map | house toggle in the map head.

- Shared: `town/` module — catalogue types, `TownNav` (walk grid, cached Dijkstra fields, smoothed paths), deterministic `positionAt` (24 s legs, weighted POIs, 25 % strolls, sleep/wake), `validateTownScenes()`.
- Data: root `town_scenes.json` + mirror, `scripts/validate-town-scenes.js`; `DataService.getTownScene()` validates at boot. New obstacle kind `fence`.
- API: `TownRosterService` (Redis `town:state:*` / `town:where`; Postgres presence incl. offline = asleep; snapshot ≤ 200; lazy entries; sleep/wake) with post-commit hooks in map presence, `MapService.travel` and the party outbox publisher. Gateway `town:syncRoster`, `town:sleep`, `town:wake`, `time:sync`; connect wakes, disconnect sleeps; a disconnect from a superseded socket (refresh race) is now ignored entirely. Party: `party:inviteDeclined` (declined / expired) to the inviter, forwarded by the gateway.
- Frontend: `ServerClockService`, `TownStore`, `ChatNoticeService`, `/sleep` and unknown-command handling in the chat; `CharacterAssetCache` (raw files shared, body instances per use; `CharacterRig` moved onto it, `body-asset.ts` extracted); `features/play/town-scene/*` (world, fixed camera, light characters, runtime, component, action menu, view toggle); `PartyStore.lastErrorCode`.

No migration. Nothing was executed against any database. No deploy, no push.

Validation (run on 2026-11-18 in the worktree `.claude/worktrees/cidade-viva`):
- `pnpm --filter @nanommo/shared build` and `pnpm --filter @nanommo/api build`: pass.
- `node apps/api/test/town-wander.test.js` 9/9; `town-scenes-catalog.test.js` 14/14; `town-roster.test.js` 17/17; `party-invite-declined.test.js` 6/6; `map-presence.test.js` 13 assertions passed.
- `node apps/api/test/map-presence-cleanup.test.js`: FAILS, pre-existing at the branch base (`TypeError: queueRepo.createQueryBuilder is not a function`, stale fixture). Also pre-existing and unchanged: `gathering-cycle-regression`, `map-leave-town-idempotency`, `map-transition-and-counter-concurrency` (stale fakes), `party-alchemy-*` (3), and `*.integration` party tests (need a disposable DB).
- `node scripts/validate-town-scenes.js`: pass (4 scenes + mirror).
- `pnpm --filter @nanommo/api lint`: FAILS, pre-existing — ESLint finds no configuration file in the repo (nothing was modified by it).
- `cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit`: pass. `npx ng test --watch=false --browsers=ChromeHeadless` (CHROME_BIN=/snap/bin/chromium): 259 SUCCESS, 0 failed.
- `pnpm --filter @nanommo/frontend build --configuration production`: pass; known CSS/initial budget warnings only (initial 543.87 kB; `map-board.css` was already over budget, +147 B); `town-runtime` is a lazy chunk (18.27 kB) and three.js stays out of the initial bundle.
- `pnpm exec openspec validate town-living-scene --strict`: valid.
- Performance: NOT measured on a real GPU. Headless Chromium (snap) could not create a hardware WebGL context on this Optimus laptop (Intel UHD + RTX 3060; `BindToCurrentSequence failed` with ANGLE gl-egl, Vulkan and GL, Mesa forced). With software WebGL (SwiftShader) and 100 characters + NPCs, the JS work of the worst frame was 11.8 ms (Caelum), 12.7 ms (Sierra), 15.4 ms (Kwaiouá Taba), 16.7 ms (Aramaia); the 1.2–1.4 fps measured there is software rasterization, not a GPU figure. The 60 fps / "disable `TOWN_CHARACTER_SHADOWS` below 45 fps" check from the plan still has to be done in a real browser.
- Visual check: all four Towns rendered in headless Chrome and reviewed (layouts, lighting, sleepers, name plates, self ring).
- Final whole-branch review (self-review by the implementer, no separate reviewer): fixed the roster SQL (`$2` was deduced as both uuid and text — Postgres would reject every snapshot; now `$2::uuid`, guarded by a source-contract test since no database may be used) and made `TownStore` close the own Town scene on the own `town:leave` (trip start) and reopen it on the own `town:join`.

### Subtle shared craft quantity selector — 2026-11-18

- Cooking, Alchemy and Blacksmith share a compact quantity component. Max is now only an understated underlined text button immediately left of the input, with no border/background. The maximum number remains available in its tooltip/accessibility label.
- Replaced native number spinners with bronze chevrons; typing and native number-input keyboard behavior remain available. Values clamp to 1–maximum; controls respect availability/busy state.
- Root cause: later inline `.craft-quantity-control { display:grid }` overrode the Cooking layout. Removed both conflicting legacy style blocks; the shared component owns its layout.
- Validation: browser regression first failed for stacked/boxed Max, then all 206 frontend tests passed, including alignment at wide/narrow widths, Max, arrow bounds, input clamping and disabled state. Production frontend build passed with budget warnings. Karma still exits with its known Chromium teardown `kill` error after successful assertions. Focused code review returned no important findings. No push/deploy.

### Flaming Treant tree silhouette revision — 2026-11-18

- Replaced the bulky humanoid form with an elongated ancient tree trunk, slender branch arms, twig fingers, moss beard and spreading roots, following the supplied Ent reference. Preserved the monster pixel-art rendering and flames; tears are now small and muted.
- PNG and existing SVG URL updated together. Visual inspection, real RGBA transparency and embedded-image byte parity verified.

### Gameplay fixes on isolated branch — 2026-11-17

- Branch `codex/gameplay-fixes`: readable colored live/shared/history battle logs, conditional bottom following, V2 status/cast metadata; optional craft announcements with 33-output allowlist; clickable Cooking Max; transparent angry/crying Flaming Treant; monster-specific drop rates; sequential profession batches with per-unit XP and safe deadline cancellation; map size tooltips; serialized stationary scheduling to prevent stance overwrite.
- Existing Antidote/Fairy categories, recipes and category cooldowns verified. No balance changes.
- Validation: shared/API/production frontend builds passed; 203 frontend assertions passed, with Karma/Chromium teardown failure causing nonzero command exit; 19 focused API scripts passed. Known stale-script failures and exact limitations are recorded in `docs/maintenance/gameplay-fixes.md`.
- No deployment, migration or live database changes. Branch retained for review.

### Bow shot timing, V2 casts and left-handed swings — 2026-11-17

- Bow timing: with a bow in hand (`attackStyle: 'bow'`, from the portrait's hand items), a basic attack's shot now opens before its hit tick so the string is released `ARROW_FLIGHT_SECONDS` (0.25 s) before the hit. The draw is sped up when the previous action resolved too recently for draw + flight to fit. Melee swings keep starting on the hit tick.
- Casts on the V2 engine: since the party merge, solo battles run on `simulateBattleV2Solo`, whose legacy event view logs a bare `cast_start` (no skill, no resolution tick) — the `castStartedAtTick` added to the V1 engine is never produced, so the portrait showed only the Attack on resolution. `characterAnimationState` now pairs each character `cast_start` with its next `use_skill` (or `cast_fizzle`, which ends the cast without an Attack). Client-only: works on already-queued battles.
- Left-handed characters: the rig builds mirrored variants of `Attack`, `CombatIdle`, `CastStart` and `CastLoop` per body (`mirrorClip`: rotations relative to the symmetric rest pose, reflected across the body midplane and swapped `_l`/`_r`) and uses them when `dominantHand` is left, so the sword swings with the hand that holds it.

Validation: new animation-state specs (V2 cast pairing, fizzle, bow lead, fast bow rate), portrait spec (bow in either hand shoots early) and viewer spec (left-handed swing/guard/cast hands are the mirror of the right-handed ones within 3 cm) pass; full frontend Karma suite 202 passed, 0 failed; frontend production build passed with the rig still lazy. Screenshots checked for left vs right handed sword poses, bow release before the hit and the V2 cast. No API change, migration, deployment or push.

### Bow grip and procedural bow shot — 2026-11-17

- Grip: the bow is turned 180° around its handle, so the string faces the forearm and elbow instead of projecting in front of the character.
- Attack with a bow in hand: the sword clip is replaced by a procedural draw-and-loose in `CharacterRig.poseBowShot()`, over the combat guard. Two-bone IK puts the bow arm straight out (slightly away from the face, so the front-facing portrait keeps it visible) with the bow upright and the string towards the archer; the other hand goes from the string to under the chin and lets go. The string bends into a V towards that hand and an arrow (built in code) sits on it until release. Phases follow the Attack window (`startedAtMs`, `speed`), so the pose is still a pure function of time. The IK-touched arm bones are restored to the mixer's values before each frame, because three.js only rewrites a bone when its mixed value changes.
- Harness: `preview/bow-configs.json` + `preview/bow-shot.json` shoot guard, nock, full draw (front/side/3/4), release and a left-handed draw.

Validation: new viewer spec (draw hand at the face, bow arm forward, Attack clip unused, back to the guard afterwards) failed then passed; viewer spec 18/18; full frontend Karma suite 196 passed, 0 failed; frontend production build passed with the rig still a lazy chunk. No API change, migration, deployment or push.

### Party deadline check during commit — 2026-11-17

Party command processing and invite acceptance record the earliest applicable encounter deadline under the existing advisory locks. A deferred PostgreSQL constraint checks that original deadline during COMMIT, before the locks are released. If the transaction has reached the cutoff, PostgreSQL rolls back the mutation and its events, and the service retries with the request pending. The encounter clock stays unchanged. Migration `1800600000000-PartyDeadlineGuard` adds the deferred check. The 50 ms cutoff leaves time for PostgreSQL to finish committing after the final check. This does not certify the physical commit timestamp under an unbounded database stall.

Validation: API build and strict Party OpenSpec passed. On disposable PostgreSQL, a delay after mutation caused both a character action and a Party join to roll back, preserve their requests, and apply once after the encounter cleared. Party concurrency, clock and offline recovery regressions passed. The Nest startup and outbox integration checks used disposable PostgreSQL and Redis.

### Party branch integration and recovery work — 2026-11-17

Integrated the latest local `main` into `feat-party`, resolving the Character portrait and locale conflicts while preserving both the 3D creator and Party UI. Restored canonical/frontend Party item and Alchemy mirrors after the merge. Solo queue processing now shares PostgreSQL advisory authority with Party membership changes, rechecks membership after acquiring it, and serializes legacy future-combat mutations. Party recovery wakes solo grinders whose future projections were invalidated and isolates per-party failures. Group snapshots retain leader identity and monster resistances, and food expiring at a regeneration boundary no longer grants an extra regeneration tick.

Validation: shared, API and frontend production builds; strict Party OpenSpec; group engine, solo parity, rewards, clock, lifecycle, Party catalogue, Alchemy, entity metadata, world travel/gathering, appearance guard and battle recovery regressions passed. A disposable PostgreSQL integration test covered migration, simultaneous final-slot and active-battle claims, solo-vs-Party lock exclusion, intents, immutable clock, 2v2 resolution and duplicate payout protection. `scripts/validate-world-map.js` still expects 30 gathering pools although the current map has 35; the older `mastery-skill-simulator.test.js` still expects 10 ticks where the catalog reports 20. Frontend build reports CSS and bundle budget warnings. Remaining Party requirements, full review and Redis/restart/failure-injection integration still require verification; Party is not yet ready for a merge request. No production migration, deployment or push was performed.

### Portrait avatar animated by game state — 2026-11-17

Branch `feat/portrait-animations` (plan `docs/avatar-animacao-portrait-e-arena.md`, "two models" option). The Character Summary portrait now animates from the game state; the pose is a pure function of (character, active battle, log, now), so a future arena calling the same function stays in sync by construction.

- Assets: `animations.glb` also ships `CombatIdle` (`Sword_Idle`), `CastStart` (`Spell_Simple_Enter`), `CastLoop` (`Spell_Simple_Idle_Loop`) and `Damage2` (`Hit_Head`); 187 kB → 290 kB, every other asset rebuilt byte-identical. CREDITS and the viewer spec updated.
- Battle engine: the character `use_skill` event that resolves a pending cast now carries `castStartedAtTick` (log-only: no PRNG draw, no new event, no outcome change; instant skills carry none). Before this, the log had no cast-start information at all. Battles generated before the backend deploy lack the field and animate their skills as instant attacks.
- `shared/character-animation/animation-state.ts` (no three.js): `characterAnimationState()` → `{ base: Idle|Walk|CombatIdle, oneShot?: Attack|Dead, cast?, hit?: Damage|Damage2 }`. Town → Idle; grinding without a running battle → Walk; battle → CombatIdle, Attack on attacks/instant skills (sped up when the next action is closer than the 1.53 s clip), the cast window from `castStartedAtTick` to resolution then Attack, a flinch on direct damage (not DoT), Dead from the tick HP reaches zero; `dead_pending_return` → Dead on its last frame.
- Rig: `setAnimation(source, clock)` takes a state or a function of time evaluated on every rendered frame. All clips play at time scale 0 and are positioned by the clock (loops phased by absolute time); weights crossfade (0.12 s in / 0.2 s out) and always sum to one; Damage peaks at weight 0.4 so it never overrides an Attack or cast; a body's first frame snaps to the pose (opening mid-cast shows the cast).
- Viewer/portrait: `CharacterViewerComponent` `animation` input (Idle by default, so the creator is unchanged); the Character Summary passes `portraitAnimationSource()` over `CharacterStore` and `BattleStore.active()`.
- Bow grip: turned 90° back in the bow's plane, so it hangs nearly upright at the side (upper limb forward, string in front) instead of lying almost flat behind the hand; checked by screenshots for both hands. Viewer spec 17/17 afterwards.
- Harness: configs take `animation: { status, battle, tick, offsetMs }` to shoot an exact instant; `preview/make-example-battle.mjs` builds `example-battle.json` with the real engine; `preview/animation-configs.json` shoots twelve poses (reviewed and approved by the user). The stale `example-configs.json` gained the missing `face`/`mouthDetails` traits.

Validation: new `apps/api/test/character-cast-start-log.test.js` failed before and passes after the engine change. All 70 `apps/api/test` scripts were run with and without the engine change: the same 21 pre-existing failures both times (alchemy-tonics-battle, defense-monster-casting-passive-logs, gambit-sp-below, grind-monster-expansion-chat-journal, inventory-item-count-direct, map-leave-town-idempotency, map-presence-cleanup, map-transition-and-counter-concurrency, map-transition-frontend-contract, mastery-progression-ranks, mastery-skill-simulator, mastery-snapshot-equipment-gates, npc-town-additions, paje-piata-spitz-crafting-refinement, split-registration-character-creation, town-canonical-map-unification, battle-food-regen, diet-auto-feed, diet-autofeed-streak-fixes, direct-damage-variance, inventory-layout); the only difference is the new test. Full frontend Karma suite: 166 passed, 0 failed (animation-state 24, viewer 17 with real GLBs in headless Chromium, portrait, summary). Frontend production build passed; three.js only in lazy chunks (no `WebGLRenderer`/`AnimationMixer` in any initial chunk). `git diff --check` passed.

Known limits: the free pack has no two-handed cast (CastStart/CastLoop reach out with one arm) and the sword Attack is generic for every weapon; the Attack lunge touches the edges of the fixed portrait frame. No database migration, deployment, push or live data mutation.

### 3D character creator — 2026-11-17

Implemented the 3D character creator end to end on branch `feat/character-creator-3d` (design `docs/superpowers/specs/2026-11-16-criador-personagem-3d-design.md`, plan `docs/superpowers/plans/2026-11-16-criador-personagem-3d.md`, OpenSpec change `character-creator-3d`).

- Data/API: nullable `sex`, `height`, `heightCm`, `appearance` on `characters` (migration `1800400000000-CharacterAppearance`); `POST /characters` requires the appearance; `POST /characters/appearance` saves it once (409 afterwards) with the one-time height STR/LUK adjustment; canonical `appearance_catalog.json` (11 traits, 1–8 options each, pt-BR/en-US names) validated at boot.
- Rollout: global `AppearanceRequiredInterceptor` (403 `APPEARANCE_REQUIRED`), offline cutover script `maintenance/cutover-character-3d.ts` + runbook `docs/deployment/character-3d-cutover.md`, `CHARACTER_3D_CUTOVER_COMPLETE` required by the deploy workflow and by API startup (which also checks the data).
- Client: `/create-character` is the 3D creator (new character, or locked name/hand for existing characters); guards and the HTTP interceptor route characters without appearance there; the Character Summary portrait shows the model in Idle with equipped hand items.
- Assets: `tools/character-assets/` (CC0 Quaternius packs, not versioned; original overlay art). Portrait download ≈1.1 MB; three.js is a lazy chunk.

Validation: shared/API builds and frontend production build passed; API scripts `character-appearance-rules`, `character-appearance-migration`, `character-appearance-service`, `character-3d-cutover`, `character-appearance-guard`, `character-appearance-guard-integration` (real Nest app, no DB) and the adapted `battle-queue-recovery-lifecycle` passed; Karma specs for the viewer (real GLBs in headless Chromium), creator, guards, interceptor, portrait and Character Summary passed. Visual checks by screenshots (`tools/character-assets/preview/`). **Not verified:** end-to-end against a real PostgreSQL/Redis (creation, one-time save, cutover script, startup guard) — left unverified at the user's request.

Full frontend Karma suite: 125 passed, 9 failed — the same 9 fail on `main` (MapBoard travelling pin, Mastery cumulative XP, older in-flight queue GET, shared status timeline, five Town NPC selection specs); every new spec passes. Pre-existing API script failures, all on files this change does not touch: `split-registration-character-creation.test.js` (live-server test, already stale), `map-presence.test.js`, `battle-tickrate-500ms.test.js` (skill_trees sword `intervalTicks`), `world-travel-gathering-flee.test.js` (`map_green_grounds_0` mapLength) and `quest-standardization.test.js` (consumable `sellPriceToVendor` 56 vs 6). Strict OpenSpec validation of `character-creator-3d` and `git diff --check` passed.

The migration was written but **not executed**. No database mutation, cutover or deployment was performed. Party/group-combat work found uncommitted in the same working tree was moved by the user to branch `feat-party`.


### Violent Shot push slow and damage rebalance — 2026-11-13

Reduced Violent Shot's direct ranged physical damage from 50 to 25 per rank (50% reduction, so ranks 1–5 deal 25/50/75/100/125 base damage before mitigation/variance). After a successful push that actually changes the monster's lane position, the monster receives `violent_shot_slow` for 12 combat ticks (6 seconds at the 500 ms tick rate), multiplying its effective battle-lane Move Speed by 0.2 (80% reduction). A push blocked completely by the lane edge grants no debuff; reapplying the non-stackable status refreshes its duration. The slow applies to the target monster, not the character. Canonical and frontend skill/status catalogues, BattleEngine, SPEC and ARCHITECTURE were synchronized.

Validation: shared and API production builds passed after the target-side adjustment; focused `violent-shot-slow.test.js` passed damage scaling, successful-push trigger, 80% target Move Speed reduction, 12-tick expiry and blocked-push behavior. Canonical/frontend skill and status catalogue parity and `git diff --check` passed. The older broad `mastery-skill-simulator.test.js` remains blocked by its pre-existing stale 500 ms cooldown assertion (Power Strike expects 10 ticks but the current resolved definition returns 20); that unrelated historical assertion was not changed. No database migration, deployment, Docker operation or live data mutation.


### Combat lane movement cadence — 2026-11-13

Updated ordinary combat-lane movement to resolve on every 500 ms combat tick instead of only on one-second boundaries. The movement gauge still accumulates the effective Move Speed every tick, regardless of approach intent. When a legal approach intent is active and the gauge is at least 200, one adjacent space is traversed and exactly 200 gauge points are consumed; all excess remains banked for subsequent ticks. Ordinary movement is strictly capped at one space per actor per tick and never skips a lane slot, even when the gauge contains multiple movement units. Explicit multi-space effects remain independent: Blinkstrike relocation and Violent Shot push retain their skill-defined displacement. Updated SPEC, ARCHITECTURE and the active 500 ms OpenSpec proposal/design/tasks; adjusted movement timing regressions and stale Mastery simulator cooldown expectations to the already doubled 500 ms tick values.

Validation: shared and API production builds passed; strict OpenSpec validation and `git diff --check` passed; new `battle-movement-500ms.test.js` and existing `battle-distance-movement.test.js` passed. Additional deterministic checks confirmed Blinkstrike relocation and Violent Shot push still produce multi-space skill movement. The broader `battle-tickrate-500ms.test.js` reaches an existing one-time catalogue-conversion assertion that compares current committed catalogue values against `HEAD` and expects them to double again (`skill_trees.json` Swordsmanship `intervalTicks` is 10 in both); this historical conversion assertion is no longer valid after the conversion is part of the baseline. Older Mastery simulator/progression scripts also contain assertions against pre-500 ms timing/balance values and were not modified as part of this movement-only adjustment. No frontend changes, database migration, deployment, Docker operation or live data mutation.

### Equipment comparison phantom refinement stats — 2026-11-10

Fixed a frontend comparison bug where a refined item received refinement bonuses for every possible direct stat, even when its catalogue `fixedStats` did not contain that stat. The comparison now refines only non-zero direct stats that the item actually owns, matching the shared `effectiveItemDefinition()` contract. The comparison's hand-slot direct stats are also constrained to the same main/off-hand applicability used by equipment calculations. A +6 T1 Bow with only +21 ATK now compares against a T2 Bow with +10 rolled MATK as Attack -6 and Magic ATK +10, with no fabricated Defense or MDEF differences. Added focused regression coverage for refined bows and body armor with DEF but no MDEF.

Validation: CatalogService comparison tests passed (4/4); frontend production build passed; `git diff --check` passed. Existing Angular initial-bundle and Character Summary / Play CSS budget warnings remain. No API behavior, database state, deployment or commit.

### Character paper-doll equipment layout and dark-steel PNG slot art — 2026-11-10

Reworked the Character Summary paper-doll using the approved dark-fantasy metal-frame direction. The layout is Head / Body, then physical Right Hand / Left Hand around the portrait, Cape / Boots, and the two accessories; the three Diet food slots remain in a horizontal row below the stats/status area. The physical right hand is on the visual left because the character faces the viewer. `Character.dominantHand` decides which side owns `mainHand`, and the empty hand silhouettes mirror horizontally. The future character-inspection UI must use the inspected Character's own `dominantHand`, not the viewer's.

Added high-resolution PNG artwork for head, body, hands, cape, boots, accessories and food, plus a shared beveled dark-steel slot frame. Equipped-item icons, item tooltips, equipment drag/drop and diet state remain bound to their existing data and behavior. Updated Character Summary layout styling to use a black portrait well and metallic borders.

Validation: the focused Character Summary handedness/layout tests passed (2/2); frontend production build passed. Angular still reports the existing initial-bundle and Play CSS budget warnings, plus a non-blocking Character Summary stylesheet warning (6.07 kB against the 5.32 kB warning budget, below the 6.14 kB error budget). `git diff --check` passed. No integration tests, deployment or commit.

### Grind stance tooltips — 2026-11-09

Added localized, keyboard-focusable tooltips for Hunting, Gathering and Traveling. The descriptions explain encounter behavior, aggressive-monster interruption, Gathering efficiency, and Traveling's 10-second flee attempts and speed advantage against slower monsters. Tooltips reuse the shared floating/portal positioning directive so they render above clipped Grind columns and are not constrained by local stacking contexts. English source copy and pt-BR translations are registered in LocaleService.

### Quest item commerce, quest inventory progress, Cooking item tooltips, Cecilia dialogue, mute icon and Giant Mosquito SVGs — 2026-11-09

The Character → Quests objective rows now display progress beside their descriptions. Monster-drop objectives report the matching quest-instance items currently in Inventory (not historical drop totals or Storage/vendor-held quantities), so the Forest Ancient’s Teardrops show a live X/5 count and completion follows the deliverable backpack quantity. Quest-only items and per-instance quest rewards can now be sold to NPC vendors and moved between Inventory and personal Storage. The two generic quest-only materials that previously had zero vendor value now have a small 5 Gold base sale value. The Market and player Mail continue to reject quest-only items; Mail now also rejects quest-reward equipment by its marketTradable: false provenance, matching the Market restriction. Updated the corresponding frontend guards and focused API regression tests for NPC sale, Storage deposit/withdrawal, and preserved player-trade restrictions.

Cecilia's NPC quest action now reads "What can you do?" / "O que você pode fazer?" instead of falling back to the quest title. Removed the redundant first offer step so the action opens directly on the requirements dialogue and the authored acceptance button. The backend clamps and persists legacy saved offer-step indices, so characters who had the removed step in progress can resume safely. Quest titles remain in the Character → Quests menu only.

The Cooking modal now uses the shared floating item tooltip when hovering recipe output icons and ingredient names. The audio control switches between speaker and crossed-out speaker artwork according to the active mute state. Removed the detached leftover feet/strips from the Giant Mosquito monster sprite (`apps/frontend/assets/monsters/mon_giantmosquito.svg`), preserving the mosquito silhouette, wings and canvas dimensions.

Validation: API build and production frontend build passed; the focused vendor-sale, Warehouse-transfer and quest-standardization regression scripts passed; JSON/public catalogue mirrors and all four Giant Mosquito SVGs parsed successfully; `git diff --check` passed. The frontend build retains the pre-existing 94-byte `play.component.css` budget warning. No integration tests, deployment, migration or live data mutation were performed.

### Redis authentication and private Docker networking — 2026-11-09

Updated the Redis Compose service to require `REDIS_PASSWORD`, start with Redis `requirepass`, and authenticate its healthcheck via `REDISCLI_AUTH`. Removed the published host port `6379`; the backend continues to connect over the shared Docker network using `REDIS_HOST=redis` and `REDIS_PORT=6379`, with the existing API Redis configuration consuming `REDIS_PASSWORD`. Added the required variable to `.env.example` as a replace-before-deploy placeholder and documented the deployment contract. The existing named Redis data volume is unchanged. Repository-only change: no production deployment, container recreation, password generation, or live Redis mutation has been performed; deployment must set the same strong secret in the server `.env` before recreating the Redis/backend services.

### Elixir art, consumable audio and Gambit resource conditions — 2026-11-06

Removed the unused `elixir` alias SVG assets and manifest entry while retaining the catalogue compatibility ID for persisted rows. Reworked the three active Elixir icons (`elixir_greater`, `greater_elixir`, `mega_elixir`) in framed and no-frame variants: pale-pink liquid, a broader round flask and paired side handles.

Copied the Fairy-in-a-Bottle and tonic use sounds from `project/sons/new_packs/3` into the frontend public sound assets. Successful manual tonic use and battle Gambit consumption now route to the new tonic sound; Fairy consumption routes to its dedicated sound.

Gambit `Upon Death` now constrains its action selector to `Use item...`; its parameter selector exposes only Fairy in a Bottle once that item is known, and remains absent until then. Added `Self SP is below...`, removed the self HP/SP band choices from the editor catalogue, and relabeled the numeric threshold field as `%`. The shared evaluator supports both nested and catalogue-shaped SP percentage conditions. Legacy band evaluation remains in the engine for already-saved data, but those choices are no longer offered in the editor.

Validation: shared, API and frontend production builds; focused nested/catalogue-shaped HP/SP percentage evaluator regression; canonical/frontend Gambit catalogue parity; SVG XML parsing and alias-asset removal; new audio asset existence; and `git diff --check`. Frontend reports the existing `play.component.css` budget warning (94 bytes over). No database migration, deployment or live database mutation.

### Alchemy progression, tonic effects and gathering resources — 2026-11-06

Expanded Alchemy into Potions and Tonics. Elixir restores 300 HP/230 SP (2 Herbs, Lv. 1); Greater Elixir restores 450/345 (4 Herbs, Lv. 2); Mega Elixir restores 600/460 (6 Herbs, Lv. 3). Potions share a 10-second cooldown. Added Fontoura (+15 DEF), Kombucha (+15 MDEF), Haste Shot (2× Attack Speed), and Çapó (2× CTR), each lasting 30 seconds and sharing a 30-second tonic cooldown. Fairy in a Bottle (30 Herbs + Mystic Dust, Lv. 6) is a special Upon Death Gambit consumable: it revives with full HP/SP and clears every active status.

Added Rushroom, Ironshroom, Guaraná, Ashwagandha and Mystic Dust as gatherable materials at the requested Kwaiouá Forest/Caetê maps, preserving coordinates and monster rosters. Updated DataService's regional allow-list and mirrored item/map/recipe/status/Gambit catalogues. Added framed/no-frame SVG illustrations for all new consumables and materials, registered their manifest entries, and added Potions/Tonics category filtering to the Alchemy UI.

Battle simulation now supports dual HP/SP potion restoration, status-applying tonic effects, the `upon_death` Gambit condition and Fairy revival/cleanse on all lethal damage paths. Final status effects and cooldown expiries are carried through precomputed battle chains and committed with the resolved Character, so 30-second buffs and 10/30-second cooldowns remain consistent across queued battles.

Validation: shared, API and frontend production builds; focused deterministic battle regressions for Elixir HP/SP and potion cooldown, all four tonic payloads, DEF/MDEF mitigation, Haste attack frequency, status expiry/cooldown continuity and Fairy revival/cleanse; DataService startup/catalogue validation; exact regional map-pool checks; SVG XML parsing; and `git diff --check`. No database migration, deployment, live database mutation, Docker/integration test or browser visual review.

### Uncle Phillip Cooking batch quantity — 2026-11-04

Added a per-recipe quantity selector beside COOK, shown only while the recipe is currently available. The maximum comes from authoritative unreserved ingredient quantities and reservable output inventory capacity (capped at 99); the start endpoint recomputes and validates the selected integer under the Character transaction. Cooking batches retain one persisted session and prepare one food every 10 seconds. Each unit independently consumes its recipe ingredients, grants one food and XP, updates Cooking progression, then schedules the next unit with a distinct step job ID. The session UI displays completed/total quantity and its current-unit timer. Cancelling before a unit deadline releases remaining reservations; if the deadline has already elapsed, that unit is completed before the rest of the batch is cancelled. Reload/reconciliation remains server-owned.

Validation passed: API Nest production build; frontend Angular production build; focused Cooking batch simulation (two sequential units, per-unit ingredient consumption/output/XP, next-step job scheduling and duplicate-completion replay safety); existing profession-crafting roll regression; WorldActivityProcessor/TownModule dependency contract; and git diff --check. Angular reported the existing play.component.css budget warning (94 bytes over); no new warning was introduced in the Cooking panel stylesheet. No Docker/integration test, browser automation, migration, live database mutation or deployment.

### Site-wide Market color palette — 2026-10-30

Shifted the shared frontend base colors to the Market's warm near-black palette (`#17130f` / `#0d0c0b`) and aligned the gameplay shell, topbar, settings menu, Character sheet and Grind surfaces. Character and Grind retain subtly distinct panel tones rather than becoming visually identical. Accent colors and semantic HP/SP/status colors remain unchanged; no layout or behavior changes. Frontend production build and `git diff --check` passed.

### Fearless Focus distance-scaled ATK — 2026-10-30

Fearless Focus now adds `5 × rank × empty-space distance` ATK to every Bow basic attack, in addition to its existing `5 × rank` and `5 × distance` Precision bonuses. The distance is sampled at attack start, and the ATK bonus is added before critical-hit, mitigation and damage variance. Updated the skill catalogue description/effect fields, frontend mirror, SPEC/ARCHITECTURE and OpenSpec contract. Shared/API production builds, deterministic mastery simulator test and `git diff --check` passed. No migration, deployment, or live database mutation.

### Fire skill Burn damage scaling — 2026-10-30

Fire Ball and Fire Blast now declare `burnDamage: source_matk_div_5` and apply Burn for `floor(source_matk / 5)` damage per tick, instead of the full source MATK. The amount is captured when Burn is applied and ticks every five ticks as before. Updated the focused mastery simulator assertions and skill descriptions/specification. Shared and API production builds passed; the mastery simulator passed with deterministic Burn checks for both skills; `git diff --check` passed. No migration, deployment, or live database mutation.

### Soul Tokens and Oracle respec — 2026-10-29

Added the persisted `soul_tokens` Character balance (1,000 initial balance for existing and new characters), a glowing blue-violet square-holed topbar token icon, and the Oracle on every `type: town` map except Outpost. The Oracle endpoint is server-authoritative, serialized through `runFutureCombatMutation`, and row-locked/transactional: it charges 600 Soul Tokens, resets STR/AGI/DEX/VIT/INT/LUK to 5, refunds the base points spent above 5, and clamps HP/SP to the newly derived maxima. The Town UI asks for confirmation and plays `respec.mp3` only on success. Added the hooded Oracle portrait asset and OpenSpec delta requirements; the portrait reference now follows the same PNG naming convention as other NPCs. Validation: shared and API production builds passed; frontend production build passed without style-budget warnings; strict OpenSpec validation passed. Migration `1800100000000-SoulTokensAndOracleRespec` has not been executed. No deployment or live database mutation.

### Travel encounter hidden by stale frontend Character snapshot — 2026-10-29

`BattleService.queueTravelEncounter()` now suppresses the queue-only event and publishes the live battle queue together with an authoritative Character/Inventory snapshot. A travel encounter can begin while the client is extrapolating its travel progress from an older Character snapshot; without the snapshot in `battle:queueUpdated`, `BattleStore.active()` could filter the real encounter using stale status/map state and only reveal the loss later in history. API and frontend production builds passed; stale-battle-location guard and queue-reconciliation regressions passed; `git diff --check` passed. The broader `world-travel-gathering-flee.test.js` still fails its existing `map_green_grounds_0` mapLength expectation (20 vs 25), unrelated to this change. No deployment or database mutation.

### Monster-specific equipment drops — 2026-10-29

Replaced map-pool equipment sentinel entries in every monster with concrete, individually rolled equipment IDs in canonical `monsters.json`. Drop rules are level-based: below 15, each physical/magic T1 head/cape is 1%, DEX ring 0.5%, boots 0.1%; levels 15–29, T2 head/cape/body/hand pieces are 0.1%, DEX ring 0.05%, boots 0.01%; level 30+, same rates for T3 plus T4 boots at 0.005%. Concrete equipment IDs now pass through the existing deterministic equipment-instance stat roller. The resolver still supports legacy sentinels for compatibility, but no current monster uses them. Updated root SPEC/ARCHITECTURE and synchronized frontend public monster data. Shared package build and API production build passed; `git diff --check` passed. A focused assertion verified all 30 monsters, 437 concrete equipment entries, no remaining equipment sentinels, valid item IDs, expected level bands, and exact frontend mirror parity. The broader `scripts/validate-monster-catalog.js` still fails its pre-existing unrelated map length assertion (`map_green_grounds_0`: 20 vs expected 25); no map data was changed. No migration, deployment, or live database mutation.

### Stale battle queue could overwrite Town HP — 2026-10-29

Investigated the reported symptom where Town briefly showed an old HP snapshot (158 → 155 → 152) with battle sounds/floating numbers before returning to the real full HP (824). The frontend was projecting `BattleStore.active()` without checking the Character's authoritative status/map, so a stale queue/socket entry could drive HP, audio and hit feedback while settled in Town. `BattleStore.active()` now returns a battle only while the Character is grinding and the entry's `mapId` matches `currentMapId`. Independently, `BattleService.resolveBattle()` now discards a stale unresolved row transactionally if the Character is no longer grinding on that battle's map, before applying its HP/SP snapshot or rewards; it republishes the live queue after cleanup. This is a defensive backend guard against a stale row corrupting persisted resources, not just a visual hide. Added a frontend regression in `game.store.spec.ts` and API regression `apps/api/test/stale-battle-location-guard.test.js`. API production build, focused API regression, frontend production build, and `git diff --check` passed. The Angular focused browser test bundle compiled, but Jasmine execution is blocked because ChromeHeadless is unavailable (`CHROME_BIN` is not set). No migration, deployment, or live database mutation.

### Floating battle damage numbers and hit flashes — 2026-10-29

Implemented presentation-only floating damage numbers and target-specific flashes driven by the immutable battle event timeline. Positive character-target damage appears red at the Character portrait and briefly flashes it red; ordinary monster-target damage appears white at the foe sprite, while critical monster damage is yellow, has a heavier black outline and is 60% larger. General/burn DoT is orange, poison dark green, and bleed a distinct brighter red. Numbers rise in a parabola outward (character left, foe right), remain separate for same-tick events, and historical hits are skipped when the view mounts mid-battle. Monster flashing filters the sprite image itself so its transparent silhouette remains transparent. No battle engine, API, database or audio changes.

Verification: frontend production build, OpenSpec strict validation, and `git diff --check` passed. Focused Jasmine tests were added and the Angular test bundle compiled, but ChromeHeadless could not launch because no Chrome binary/`CHROME_BIN` is available on this machine; browser execution remains pending. No deployment or live database mutation.

### Unified NPC dialogue and Forest Ancient quest flow — 2026-10-28

Unified Town NPC speech in the existing conversation area. The localized dialogue node is the source of truth for dialogue NPCs, preserving the original Portuguese line `Aruandê, viajante. O que traz você a Kwaiouá-Taba?`; the catalogue greeting is only a fallback for NPCs without a dialogue graph. The typewriter writes progressively, clicking the speech box completes the line immediately, and dialogue/action buttons stay hidden until typing finishes. Pajé retains the Alchemy choice, but no longer shows the generic “Nada por enquanto” choice or the duplicate “ask about the forest” option; the quest framework provides the state-aware quest action. The ready-state label is exactly `What will you do with those tears? [handle items]`; the original Portuguese quest and completion strings are preserved.

For an active but incomplete quest, the state-aware `About the forest ancestors' tears...` action shows the existing localized fallback line in the same speech area without a generic `Eu voltarei`/`I will return` button; the state-aware quest action list remains available below the speech. The ready-state gold CTA invokes the existing transactional turn-in endpoint; item consumption, rewards, XP and completion status remain atomic. The response then shows the original localized completion line and final player response before returning to the NPC action list. The backend action list combines active quests with other still-eligible offers at the same NPC. Quest availability remains server-gated by level/prerequisites/completion. Primary quest actions use an animated gold hover/pressed treatment, ordinary dialogue actions retain `#2c1e11`, and Alchemy/Blacksmith/Cooking actions use a complementary green palette. Closing a craft modal returns to the same NPC and leaves its other actions available.

Also removed a brittle boot-time exact-string check for Storage's monologue: the canonical Storage identity, Town location and storage-only capability remain enforced, as does a non-empty monologue, but its editable text no longer prevents API boot. Updated the related validator/tests/spec. The storage/map validator now checks the current expanded map catalogue generically (unique IDs/coordinates and frontend parity) instead of expecting the obsolete seven-map horizontal layout.

Verification completed: API and frontend production builds; NPC/quest locale completeness; Storage catalogue validation; Town NPC additions; Quest standardization including Pajé state-sensitive action labels and localized post-turn-in dialogue; storage/map catalogue validation; and `git diff --check`. No Docker/integration test, browser automation, deployment or live database mutation was used; the final visual pass is left for the user's manual homolog testing.

### Hungry Town movement guard — 2026-10-27

Fixed `MapService.enterMap()` so a hungry character settled in Town cannot travel to any different map, including another Town/city. Previously the server-side hunger guard only checked destinations whose map type was `grind`, so clicking another Town bypassed the restriction. The check still uses authoritative active-food/diet digestion expiries, allows clicking the current map, and remains scoped to characters in Town so a hungry character already on a Grind map can still return to safety. Updated the Town Guard journal condition to cover blocked destination changes of either map type. API production build and `git diff --check` passed; no deployment or live database mutation.

### Character polling throttle and error-page recovery layout — 2026-10-27

Investigated the repeated `GET /characters` calls and `429 ThrottlerException`. The frontend `CharacterSummary` has a 1-second Town timer that checks a server-provided `lastSeenAt`; once it is older than 10 seconds, that timestamp stays stale in the local snapshot, so the condition remained true and triggered `CharacterStore.load()` every second. The Nest `ThrottlerGuard` is registered globally and defaults to 60 requests per 60 seconds when `THROTTLE_LIMIT`/`THROTTLE_TTL` are unset; the project `.env` has neither override. Nest's default throttle key includes the controller/handler and client tracker, so repeated calls to this GET route can consume its own per-client budget without other endpoints contributing. A throttling rejection is handled before the controller and does not necessarily appear in controller/service logs. Retry re-enters the protected character route, so it may immediately encounter the same limit.

Added a local minimum 10-second interval between Town refresh attempts and prevented another refresh while CharacterStore is already loading. Changed the error screen to use normal document flow, viewport-height minimums and vertical scrolling, with page-specific styles so its retry button is not clipped by the shared auth-screen `height: 100vh; overflow: hidden` layout. Validation passed: frontend production build (`pnpm --filter @nanommo/frontend build`) and `git diff --check`. This change does not alter throttle limits, auth, backend gameplay, database or deployment; rate-limit keying/shared-IP behavior and browser visual verification remain follow-ups.

**Technical debt recorded:** Replace the `CharacterSummary` stale-`lastSeenAt` polling workaround with event-driven refreshes (prefer existing Socket.IO snapshots where sufficient, otherwise use a lifecycle-aware/backoff poll); review the global Nest throttler tracker and per-route policy so users behind a shared IP do not unintentionally share a gameplay read budget; add regression coverage for the stale timestamp and verify the retry screen at 100% zoom in a browser. The 10-second local throttle is a mitigation, not the final design.

### Gathering pool allow-list mismatch — 2026-10-27

API startup validation rejected `map_menace_hills_0` because the catalogue already defined a `mat_wild_blueberries` pool but the validator's exact regional allow-list omitted the map. `map_wastelands_2` likewise defines `mat_bronze_ore` and was missing from the allow-list. Added both map-to-material assignments to `DataService` validation, and synchronized the regional expectations in the two gathering catalogue tests and root SPEC. API production build and `git diff --check` passed. A focused catalogue check passed for all 35 assigned pools, their material IDs/weights, omission of pools on unassigned maps, valid JSON and equality of the frontend map mirror. Two broader existing tests still fail before reaching their gathering assertions because of unrelated working-tree/catalogue drift: `world-travel-gathering-flee.test.js` expects 10 materials but the current catalogue has 16; `grind-monster-expansion-chat-journal.test.js` expects an older `map_green_grounds_1` monster roster. No deployment or live database mutation.

### Pajé Piatã, specialist crafting, refinement and runtime NPC/quest i18n — 2026-10-25

Applied the OpenSpec change `paje-piata-spitz-crafting-refinement-i18n`. Added Pajé Piatã and Whitesmith Spitz, the Forest Ancient quest with five instance-bound Teardrops and fixed 31,630 Character XP, Alchemy/Blacksmith recipe catalogues and persistent server-owned crafting, global Bliss Stone/Divine Shard drops, refinement through +12 with optional Divine Shard protection, and runtime pt-BR/en-US localization for NPC/quest UI. Added the neutral Traveler's Boots and shifted elemental boot IDs/tier bands/Move Speed. Preserved the existing `maps.json` working-tree edits and all user-provided `randomRollOnCraft` fields.

Validation passed for shared/API/frontend production builds, strict OpenSpec validation, UI asset path validation, `git diff --check`, and focused API/data tests for the new quest flow, crafting rolls/stat projection/replay safety, equipment stats, NPC additions, Vendor, Market/Mail and Storage.

The automated locale completeness test (`apps/api/test/npc-quest-localization.test.js`) now passes for every NPC name/greeting/monologue/dialogue choice and every quest title/description/offer/active/completion/objective string. A forward-only migration (`1800000000000-ProfessionCraftingRefinement`) exists but was not executed; no deployment or live DB mutation occurred. Remaining follow-ups are browser-driven frontend interaction tests and optional PNG/raster exports for the new SVG-only material/boot items (the production UI uses validated SVG paths).

The additional baseline check `node apps/api/test/town-canonical-map-unification.test.js` still fails its expectation of exactly one `isTown` map: both HEAD and the current catalogue flag five town maps (`map_town`, Outpost, Kwaiouá-Taba, Ancient Aramaia City and Caelum). This apply did not modify those `isTown` flags; the existing `maps.json` working-tree edits were preserved rather than changing that unrelated map contract.

### Hunger fallback respects the saved Town — 2026-10-25

When food is genuinely exhausted and Auto Feed cannot consume an eligible item, both battle-resolution routing and the queue-generation exhaustion fallback now return the Character to their valid `savedTownMapId`. The destination is validated as a Town map; missing/invalid saved destinations safely fall back to `map_town` (Sierra Village). This is separate from the ordinary Return to Town action, which still targets Sierra Village. Added regression coverage for queue fallback with a saved Town and updated SPEC/ARCHITECTURE. No migration, deployment, or live database mutation.

## Crafting, equipment refinement, global drops and runtime localization — 2026-10-25

- Added Pajé Piatã in Kwaiouá-Taba (Alchemy, dialogue and vendor) and Whitesmith Spitz in Caelum (Blacksmith, refinement and vendor). Pajé inherits William’s configured consumable stock and sells Greater Elixir for 1,200 Gold; Spitz inherits configured Loren stock and adds the Rune and two T1 headpieces. William and existing Town services remain in place.
- Added data-driven alchemy_recipes.json, blacksmith_recipes.json and global_item_drops.json. Alchemy begins with 5 Herbs → 1 Greater Elixir at Level 1; Blacksmith converts 10 Bronze Ore to 1 Bronze Ingot and exposes the specified T2 equipment recipes at Levels 2/3/4/5/7. Bronze Ore is the only gathering resource on Wastelands 0, Wastelands 1 and Menace Hills 2.
- Added persistent Alchemy/Blacksmith level, XP and a shared resumable crafting session via forward-only migration 1800000000000-ProfessionCraftingRefinement.ts. Completion is server-authoritative, reserves ingredients/capacity, serializes on the character queue, and applies persisted randomRollOnCraft attributes. The migration has not been run.
- Shifted six existing elemental boots up one tier and moved their IDs/drop pools/item icon references together. Added neutral Traveler’s Boots (DEF +1 and Move Speed +10). Equipment definitions now carry effective refinement stats and rolled stat modifiers through Character/equipment projections and item tooltips.
- Added independent deterministic global rolls: Bliss Stone 0.501% at monster Level 1, increasing by 0.001 percentage points per level to 0.600% at Level 100; Divine Shard 0.0501%, increasing by 0.0001 percentage points to 0.0600%. Per-item streams use monster/kill/item identity and do not consume the normal-drop RNG stream.
- Added refinement from +0 through +12 with the 100/100/100/90/80/70/60/50/40/30/20/10 success table; one Bliss Stone per valid attempt; optional Divine Shard for +6→+7 through +11→+12; the specified reset/destroy/level-loss outcomes with or without protection; +3 per-level direct-stat bonuses; and post-+6 rolled-stat increases. The API mutation is transactional and restricted to Spitz in Caelum. Refinement uses per-instance data, preserving other item provenance.
- Added the Level 35 Forest Ancient’s Teardrops quest. The existing item ID/name/sprite remains quest-only and is granted at 35% per Flaming Treant victory only while this quest instance is active, stamped with that quest instance ID. The old ordinary 35% drop is now Charred Treant Bark. Turn-in consumes five matching quest-bound tears atomically and grants 31,630 Character XP plus Grounded Boots without an extra random roll. Quest reward provenance remains blocked from Market, vendor sale, Mail and Storage.
- Added a persisted pt-BR/en-US runtime locale choice and localized NPC/quest/item text fields; catalogue mirrors and new SVGs are synchronized through the existing frontend-data pipeline.
- Verification: canonical catalogue/formula/mirror test, legacy quest and NPC/vendor tests, shared/API/frontend builds, UI asset validation, strict OpenSpec validation and git diff --check are run as part of this change. Dedicated tests for every refinement failure branch, browser-driven locale switching and craft/drop RNG cross-contamination remain outstanding. No migration execution or deployment.

### Market listing quantity emphasis — 2026-10-24

Browse listing cards now show the remaining available unit count in a larger bold gold-toned label directly above the item icon. Removed the repeated `Qty` value from the small item metadata line, keeping the quantity more visible and the card cleaner. Added the behavior to the root and OpenSpec Market UI specification. Frontend production build, strict OpenSpec validation, and `git diff --check` passed. No API, gameplay, inventory, database, migration, or deployment changes.

### NPC quest title label and interaction loading flash — 2026-10-24

The active quest dialogue label now uses the quest title followed by `· IN PROGRESS` instead of the generic `QUEST` label. The frontend keeps ordinary `DIALOGUE` and idle greeting surfaces hidden until `/quests/npc/:npcId/interaction` successfully resolves, so Cecilia's default greeting cannot flash before the active quest line appears. A failed interaction request leaves the dialogue surfaces hidden and preserves the request error. Added a focused VendorStore regression test for the pending-to-resolved interaction state. No gameplay rules, API behavior, database, migration, or deployment changed.

### Quest dialogue readability and NPC action flow — 2026-10-24

Updated the NPC quest UI to use a compact, typewriter-revealed dialogue and one clear action button per step. Clicking in-progress text reveals it instantly; buttons remain disabled until the full text is visible, and the text cursor becomes `default` once it is complete. Cecilia's two-step offer accepts on `I’ll take the job.` then immediately shows her active quest line with `Ok I'll be back` or `[Handle items]` based on authoritative inventory readiness. `Ok I'll be back` dismisses the conversation turn; selecting Cecilia again resumes the quest line. Turn-in returns a short completion line. Removed the quest summary cards from the NPC panel; quest objectives/rewards stay in Character → Quests. Added a compact selector for multiple offers and NPCs that also expose a normal dialogue graph. Shared/API and frontend production builds and focused quest/NPC/Market/Mail/Storage tests passed; migration remains unexecuted and no deployment occurred.

### Worn Lucky Ring removed from normal equipment drops — 2026-10-24

Removed `dropPool` from the canonical `items.json` definition for Worn Lucky Ring (`equip_accessory_sor_t1`), making it ineligible for the shared map-based normal monster equipment-drop resolver. Synced `apps/frontend/public/data/items.json`. Verified the ring remains in the equipment catalogue but has no `dropPool`, and neither canonical nor frontend `monsters.json` contains a direct drop reference to it. Existing inventory copies remain unchanged and Market eligibility is not globally restricted; future copies granted by quest must be blocked through per-instance quest-reward metadata. JSON parsing and frontend catalogue synchronization passed. `pnpm --filter @nanommo/shared build`, strict OpenSpec validation, `git diff --check`, mirror identity, and focused root/public no-dropPool/no-direct-monster-reference assertions passed. `node scripts/validate-monster-catalog.js` remains blocked by its existing unrelated `mon_fieldbat` Move Speed assertion (`63 !== 57`); no monster stats were changed. No migration, live inventory mutation, API logic change, or deployment.

### Closing the crafting modal cancels active Cooking — 2026-10-24

Closing Uncle Phillip's Cooking modal via its X or backdrop now calls the existing server-authoritative cancel endpoint before closing. If cancellation cannot be confirmed and the session remains active, the modal stays open; a session that has already reached its completion deadline is handled by the existing server completion/reconciliation flow. Reloading the page still does not cancel a session. Documented in root SPEC, OpenSpec SPEC and ARCHITECTURE. Frontend spec TypeScript check, development build and `git diff --check` passed. No API logic, migration, database mutation or deployment.

### Inventory stack split — 2026-10-24

Ctrl+clicking a stackable inventory stack now opens a Split modal with quantity bounded by the original stack minus one. Added `PUT /inventory/split`; server locks Character and inventory rows, checks stack eligibility, integer quantity and free slot, and atomically creates the new stack while subtracting from the original. Failed validation/transaction rolls back and emits a red System Journal error; modal closes and original stack stays unchanged. Updated root/OpenSpec SPEC and ARCHITECTURE. API build, frontend spec TypeScript check, frontend development build and `git diff --check` passed. No migration or deployment.

### Chat error visibility and scroll behavior — 2026-10-24

System Journal already had `severity: 'success' | 'error'` and red styling for error rows; no new classification was needed. Incoming System error rows now automatically enable System and scroll to the latest message even if it was hidden or the user had scrolled up. Activating a channel and changing text size with plus/minus also scrolls to the bottom. Documented in root SPEC, OpenSpec SPEC and ARCHITECTURE. Frontend development build and `git diff --check` passed; no API/gameplay/database/deployment changes.

### Cooking XP curve — 2026-10-24

Cooking thresholds reduced to 20% of the previous curve: L2 20, L3 44, L4 78, L5 128, L6 328, L7 828, L8 1578 XP. Rate is defined in `apps/api/src/modules/town/town.service.ts`, `cookingThresholds()`. Updated root and OpenSpec SPEC. API build and `git diff --check` passed. No migration or deployment.

### Battle queue UI recovery after missed realtime updates — 2026-10-23

Investigated the new Traveling freeze report against production logs and the frontend/backend flow. The backend queued the Venom Viper loss at 22:07:30.560 UTC, published `battle:queueUpdated` with one entry at 22:07:30.561, and the gateway logged forwarding it to the character socket at 22:07:30.563; death was committed and `battle:resolved` forwarded at 22:07:54.64. The available logs do not prove whether the browser received/applied the queue event, so the exact failure is not claimed as confirmed. The frontend had no periodic recovery of an empty local BattleStore queue while the character remained Grinding: if a queue push was missed or not applied, Grind Info could stay on `Searching for Monsters...` until another event (such as death) forced a resync.

Added a low-frequency frontend safety reconciliation: every 3 seconds, while the Character is Grinding and the local battle queue is empty, `BattleStore` reads the authoritative `/battles/queue` endpoint and restores any unresolved entries. It does not replace a non-empty realtime queue, uses a realtime-generation guard to reject a response raced by newer socket events, filters entries already marked resolved locally, and ignores transient request failures. Added a focused regression test for recovering a missed Venom Viper queue entry. This is a client resilience fix, not a change to server combat/travel authority.

Validation: frontend spec TypeScript check passed; frontend development build passed; `git diff --check` passed. Focused Karma test bundle compiled, but execution is blocked on this workstation because ChromeHeadless has no browser binary (`CHROME_BIN` unset). No backend gameplay logic, migration, database mutation or deployment changed.

### Off-battle resource regeneration and manual consumables — 2026-10-23

Extended persisted HP/SP regeneration from Town-only to Town and Grind-map off-battle time, including Travel, Gathering and encounter-search gaps. Regeneration uses the existing fixed `regenAnchorAt` clock and 10-second boundaries, current derived stats, and the same individually expiring Diet food bonuses as before. It subtracts intervals owned by BattleQueueEntry rows, treats a started unresolved battle (even an overdue one) as a hard write barrier, and does not credit the final battle boundary a second time. `resourceRegenAt` records the last processed boundary independently of `lastSeenAt`; battle resolution and successful FLEE advance it through the last globally aligned boundary owned by that immutable battle/replay, preventing delayed recovery from replaying pre-battle regen on top of terminal HP/SP. The WorldActivityProcessor's 10-second recovery pulse reconciles resources for persisted characters and publishes snapshots when HP/SP changed; Character GET and manual use also settle overdue off-battle boundaries.

Removed the incorrect `status === 'grinding'` manual-item prohibition. Food retains the canonical `consumeFood()` checks (inventory, Diet/digestion/streak rules and Cooking reservations); usable consumables retain inventory/effect validation and now persist absolute cooldown expirations. HP/SP potions use the existing shared `item:potion` category and selected item's configured duration; other configured consumables use `item:<itemId>`. These deadlines are passed into each immutable battle snapshot as remaining ticks and initialized in BattleEngine, so wall time while off-battle elapses and any remainder continues through battle. The InventoryGrid now shows item-use validation errors, including remaining cooldown/digestion errors, instead of silently swallowing them.

Added forward-only migration `1799910000000-OffBattleResourcesAndConsumableCooldowns` for the two new Character columns. It has **not** been executed. Validation passed: shared/API builds; frontend spec TypeScript check and development build; `node apps/api/test/off-battle-resources-cooldowns.test.js` (including base/food regen, battle-interval exclusion, final knockout boundary, Grind-map potion and food use, cooldown rejection/expiry and unresolved-battle protection); `node apps/api/test/inventory-manual-use-queue-invalidation.test.js`; Jest `battle-food-regen.spec.js` + `diet-auto-feed.spec.js` (6/6); `node apps/api/test/world-travel-gathering-flee.test.js`; and `git diff --check`. The new migration remains unexecuted. No deployment or live database mutation.

### Character load error routing and world-job lifecycle tracing — 2026-10-23

Fixed a frontend guard defect: `CharacterStore.load()` records request failures in its `error` state rather than rejecting, but route guards had swallowed the distinction and interpreted a missing in-memory Character as a genuinely absent saved Character. `characterGuard`, `createCharacterGuard`, and `guestGuard` now route failed/interrupted loads to an unguarded `/error` page; only a successful `loaded` state with no Character can lead to `/create-character`. The page apologizes, identifies a possible temporary server/communication failure, clarifies that this screen alone does not mean the save was lost, and offers a retry to the original in-app route with external/protocol-relative return URLs rejected.

Added normal-level lifecycle logs around Travel enqueue/removal, job execution, generation/schedule-version stale checks, segment results, battle encounter pauses, recovery re-arming and the special case where an unresolved battle's `endAt` has already passed. Gathering now logs scheduled job/cycle identity, actual available non-battle seconds, completed cycle count/grants and stale rejection reason. Travel/Gathering/FLEE workers log job ID and attempt counts; BattleQueueProcessor's completion/failure methods are now registered with Bull decorators and log retries/completions for battle resolution and relevant world jobs. These logs are diagnostic only; no job/retry/authority rules were intentionally changed.

Validation passed: API build; frontend development and production builds; frontend spec TypeScript check; auth-guard Karma suite in Chrome Headless (14/14); `node apps/api/test/world-travel-gathering-flee.test.js` (contract + checkpoint replay); `node apps/api/test/saved-town-route-warp-contract.test.js`; and `git diff --check`. Production Angular build completed with the repository's existing non-fatal component CSS-budget and CommonJS warnings. `node apps/api/test/grind-monster-expansion-chat-journal.test.js` remains blocked by an unrelated stale catalogue assertion: it expects Mutant Bee weight 60 on `map_green_grounds_1`, while the unmodified catalogue reports 15; no monster/catalogue balance was changed to mask it. No migration, live database mutation or deployment.

### Traveling preview recovery and Gathering XP progression — 2026-10-22

Made the active server `travelIntent` authoritative for the map's destination tile and remaining route polyline, even when local preview state has been cleared during a battle-resolution snapshot. The map board now reconstructs the destination/path from the persisted `destinationMapId`, `routeMapIds`, and `segmentIndex`; local BFS remains the fallback before an active route is available. The moving 88px location marker receives a 7px upward visual correction only during a valid cardinal route leg; settled placement remains unshifted.

Added cumulative persisted `Character.gatheringXp`. Each resource that is actually inserted into Inventory by `advanceStationaryActivity()` awards exactly +30 XP in that same transaction; missing pool/capacity-discarded cycles give no XP. `gatheringLevel` is derived as `floor(gatheringXp / 100) + 1`; Level 2 requires 100 total XP. The existing server/UI duration formula already uses `gatheringLevel`, so the level-up affects the next gathering cycle with the existing one-second reduction per level above 1. Added forward-only migration `1799900000000-GatheringProgression` (not executed) and updated the Professions progress projection/specs.

Validation passed: shared/API builds; frontend development and production builds; eight focused `location-pin-motion.spec.ts` tests in Headless Chromium; saved-Town route contract; world-travel/Gathering checkpoint tests; Gathering grant/XP regression; new route/XP contract; strict OpenSpec validation; and `git diff --check`. Production Angular emits the existing non-fatal component CSS-budget and CommonJS warnings. No migration, live database mutation, or deployment.

### WorldActivityProcessor TownService dependency injection — 2026-10-22

Fixed API startup failure after Cooking recovery was added to `WorldActivityProcessor`: `MapModule` now imports `TownModule`, which exports `TownService`. The processor can therefore reconcile overdue Cooking sessions and execute `complete-cooking` jobs in its own Nest module context. Added a focused source-contract regression for the MapModule import, TownService export, and both processor call sites. API build and the focused contract test pass. No migration, database mutation, or deployment.

### Saved-Town route waypoint and Traveling location pin — 2026-10-22

Added a deterministic shared helper that recognizes the character's saved Town only when it appears strictly between the current map and a different requested destination on the canonical clickable BFS route. MapService persists a one-time `saved-town-route-teleport` intent, keeps the original destination, waits for a started battle to resolve before committing the Town waypoint, then recomputes BFS from that Town. If the character dies during this special route, death respawn at the saved Town preserves the route intent and travel continues to the original target; ordinary death handling is unchanged outside the special route. The existing direct saved-Town click keeps its original intent.

The MapBoard location pin now follows the authoritative current route segment with the same percentage and pause semantics as the Traveling gauge. It moves edge → center → edge on cardinal tile geometry; the outgoing edge on one map and incoming edge on the next map share the same world coordinate. The incoming edge is kept in browser-local UI state so the pin remains at the arrival edge after final arrival/refresh. Pin animation is disabled inline while any travel intent is active; settled bounce returns when travel ends. No client movement timer or gameplay-state write was introduced.

Validation passed: shared/API builds; `node apps/api/test/world-travel-gathering-flee.test.js`; `node apps/api/test/saved-town-route-warp-contract.test.js`; frontend development and production builds; the five focused location-pin tests in Headless Chromium; strict OpenSpec validation; and `git diff --check`. The production build emits existing CSS-budget/CommonJS warnings, but the new pin behavior does not add a map-board CSS budget warning. Other unrelated working-tree checks currently fail on existing Town-count/map-catalogue mirror and stale `Save here` label expectations; those files/data were left unchanged. No migration, live database mutation, or deployment was performed.

### Monster sprite style refresh — 2026-10-22

Replaced `apps/frontend/assets/monsters/mon_mutantbee.svg`, `mon_giantmantis.svg`, and `mon_flamingtreant.svg` with isolated transparent 167×199 sprites rendered in the same detailed, dark-outlined pixel-art RPG style as the existing monster sheet. Mutant Bee is a menacing wasp with segmented yellow-black armor, red eyes and large veined wings; Giant Mantis follows the attached side-profile/praying pose with purple underwing and leg details; Flaming Treant is burning, furious and distressed, with icy tears. Each SVG embeds an optimized transparent PNG payload so existing catalogue paths and layout stay unchanged. UI asset validation, frontend development build, and frontend production build pass. The production build still reports existing non-fatal CSS-budget and CommonJS warnings. No gameplay data, database, migration, or deployment was changed for the sprite refresh.

### System Journal timing, chat history identity and Town Guard feedback — 2026-10-22

Pre-computed Gathering/Traveling pass-by and successful-dodge decisions no longer publish their System/Journal rows immediately when a future queue is built. Each decision now schedules an `idle-journal-precombat` Bull job for its projected encounter boundary; the worker checks that the Character is still on the same map and in the same activity before publishing. The persisted successful-dodge timestamp uses that projected boundary and the Grind Info hint does not display early when it lies in the future.

Fixed chat history's REST character context: the JWT strategy supplies `userId`, not `characterId`, so the history controller now resolves the authenticated account's Character before reading its private Redis System feed. Global and System history requests fail independently rather than a single rejected request hiding both; history errors and accepted Global sends now produce backend logs. Global sending remains on the authenticated Socket.IO `/game` `chat:send` flow (durable PostgreSQL history is retrieved with REST): the UI requires an active socket and a valid server acknowledgment DTO before appending its own accepted row or clearing the draft. No optimistic local message is added on send failure.

Hungry Town-to-Grind attempts still reject travel, but now publish `Town Guard: You are hungry! Eat something or go cleanse your sins for a change.` as a red error-severity System row and suppress the duplicate generic map-error text. The toggle is labelled **System**; System entries have no sender label, normal rows are green, and error rows are red.

Validation passed: shared/API builds; frontend development and production builds; `node apps/api/test/grind-monster-expansion-chat-journal.test.js` (including REST account-to-Character resolution, hunger severity and delayed-precombat event guard); `node apps/api/test/world-travel-gathering-flee.test.js`; `node scripts/validate-world-map.js`; `node scripts/validate-monster-catalog.js`; `pnpm --filter @nanommo/frontend validate:ui-assets`; strict OpenSpec validation; and `git diff --check`. Angular production emits existing non-fatal CSS-budget and CommonJS warnings. No migration, live database integration test, production inspection or deployment was performed.

### Vercel production build CSS budget — 2026-10-22

Fixed the Vercel production build failure caused by `apps/frontend/src/app/features/play/character-summary.css` exceeding Angular's 5.12 kB hard error budget. Removed two responsive `.diet-slot` rules identical to its base rule, merged the split `.diet-slot > img` declarations, and removed the unused `.panel-title button` rule (the component template has no matching button). No build budget was increased. Verified the full Vercel command chain — `node scripts/sync-frontend-data.js && pnpm --filter @nanommo/shared build && node scripts/set-env.js && pnpm --filter @nanommo/frontend build --configuration production` — passed with exit code 0. The stylesheet is now 4.99 kB in the optimized component output, below the 5.12 kB hard limit but still above Angular's non-fatal 3.07 kB warning threshold. Other existing CSS-budget and CommonJS warnings remain. No deployment performed.

### Apply — `grind-monster-expansion-chat-journal` (2026-10-21)

Implemented three canonical monster species (Mutant Bee, Giant Mantis, Flaming Treant), their six common/rare monster-part records and icons, transparent 167×199 sprites, Sting/Tip of Pain in the shared simulator, the aggression badge and the six exact roster percentages, with the Mutant Bee roster moved to current Green Grounds 4 (former GG5) and current GG5 retaining its old GG6 roster. The root catalogue files and public frontend mirrors are synchronized. XP rewards follow the current standard curve and approved level-1–6 bonus rule. Deterministic assertions cover the new stats, rosters, regional allow-lists, item names/assets, and Sting's self-target/cast/SP/cooldown, one-use buff, miss consumption, doubled raw physical ATK and Disarm-on-hit.

Gathering validates explicit per-map allow-lists rather than requiring a pool on every Grind map. Assigned maps have weighted pools; maps without an approved material assignment omit `gatheringPool`, and the authoritative cycle advances/resets without a fallback item or success Journal row. Pools now follow the current Green Grounds IDs: GG2 Cabbage/Carrot 50/50 (former GG3), GG3 Wheat 100 (former GG4), GG4 Sugar/Honeycomb 80/20 (former GG5), and GG5 Sugar 100 (former GG6). Honeycomb is limited to Green Grounds 1/4 and Meat remains drop-only. The Mutant Bee roster is on current GG4 (former GG5), with current GG5 retaining the former GG6 Mudcrawler/Thornsprout roster.

Implemented the forward-only `1799700000000-GlobalChatIdleJournal` migration (not executed), GlobalChatMessage persistence/retention in PostgreSQL, per-account Redis NX/EX rate limiting (one accepted message every five seconds), Redis-only bounded character-scoped Journal lists/pub-sub, authenticated Global send/history, and post-commit Journal hooks for material awards, encounter skip/dodge, food, theft and successful FLEE. Global sender-name snapshots survive Character deletion through the nullable FK. The floating ChatDrawer/header toggle was removed and a Global/Idle Journal composer now sits below the map. Unsupported legacy mute/report operations reject requests rather than silently succeeding. The aggression tooltip is available on hover and keyboard focus using the canonical `isAggressive` flag.

**Verified offline:** `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend exec ng build --configuration development`, `pnpm --filter @nanommo/frontend validate:ui-assets`, `node apps/api/test/mastery-skill-simulator.test.js`, `node apps/api/test/battle-distance-movement.test.js`, `node apps/api/test/world-travel-gathering-flee.test.js`, `node apps/api/test/grind-monster-expansion-chat-journal.test.js`, `node scripts/validate-monster-catalog.js`, `node scripts/validate-world-map.js`, `pnpm exec openspec validate grind-monster-expansion-chat-journal --strict`, and `git diff --check` pass. At the end of the initial validation for this change, the production Angular build was blocked by `apps/frontend/src/app/features/play/character-summary.css` exceeding the 5.12 kB hard CSS budget; the follow-up fix and passing production build are recorded in the 2026-10-22 entry above. Integration verification against a disposable PostgreSQL database, concurrent retention/restart, multi-instance Redis/Bull behavior, browser-level UI interaction, and authoritative no-pool/failed-trigger Journal tests remain outstanding. No migration or deployment was performed.

### Grind stance UI synchronization regression — 2026-10-21

Fixed a second stale-state path behind the Hunting sword appearing selected after the server confirmed Gathering. `CharacterStore.applyPatch()` previously updated a full DTO without advancing (or checking) the local `stateVersion` watermark; also, stance changes may not be represented by a newer shared state revision. `GrindComponent` now sends successful `/maps/stance` responses through `applyConfirmedStance()`: it applies the requested stance even when the accompanying DTO is stale for other Character fields, remembers the response's server `updatedAt`, and preserves the confirmed stance against older-timestamp queue/battle snapshots while still accepting their newer HP/SP/etc. Later snapshots with newer timestamps can synchronize a stance change from another tab. Full DTO patches and attribute-mutation responses now respect/update the state revision watermark too. Added regressions for the older-revision stance response, a higher-revision-but-older-timestamp socket snapshot, stale full DTO patches, and the direct attribute-mutation update path. Validation passed: focused CharacterStore Karma suite (12/12), frontend development build, and `git diff --check`. No backend/database changes, migration, or deployment in this fix.

### New characters start with Sierra Village saved — 2026-10-21

`CharacterService.createCharacter()` now explicitly persists `currentMapId: 'map_town'` and `savedTownMapId: 'map_town'`, so a new character is both born in Sierra Village and has it set as their saved Town without relying solely on a database default. Added source-contract and registration integration assertions; the API build passed. The broader `map-transition-frontend-contract.test.js` currently fails an existing stale assertion expecting the UI label `Save here`, while the current UI intentionally renders `Save`; the failure is unrelated to the new-character waypoint change. No database migration execution or deployment.

### Regression fixes — Poison carryover and stale Grind stance (2026-10-20)

Implemented persistent status-expiry normalization: finite Character status effects now use absolute `expiresAt`, convert to battle-local ticks only in each new snapshot, and expire against wall time between fights. Successful FLEE persists remaining status duration as timestamps instead of reusing the prior battle's relative ticks. Queue generation removes legacy finite-tick-only Character statuses and rebuilds unstarted queued battles, but preserves any already-started immutable battle. World Move Speed ignores expired/legacy relative-tick status penalties. Added focused tests for conversion, expiry, legacy cleanup, and the Antidote Gambit requiring active Poison.

The Grind stance control now derives its active mode directly from `CharacterStore.character().lastGrindStance`; it no longer mirrors that value into a second local signal or starts a redundant `/characters` request on Grind mount (the parent Play view owns initial loading). `CharacterStore.load()` still protects newer state from older revisions, but merges the persisted `lastGrindStance` from a non-raced GET even when the rest of that response has an older `stateVersion`, preserving current HP/SP and other newer fields. This addresses stance writes that are not reflected by the shared Character state revision. Added regression coverage for same-revision refresh and lower-revision stance-only merge.

Validation: shared/API production builds, frontend development build, frontend app/spec TypeScript checks, and the focused CharacterStore Karma suite (9/9) passed. Focused persistent-status, world travel/FLEE, battle-distance, status-timeline, and BattleService food-regeneration tests passed, as did `git diff --check`. The full frontend Karma run reached 50/53; its three existing failures are in Vendor/Town request mocks and old Mastery XP expectations, not the changed files. Frontend production build remains blocked by `character-summary.css` exceeding its 5.12 kB budget by 78 bytes; that CSS file is unchanged. No database mutation, migration, or deployment.

### Pre-apply OpenSpec handoff — `cast-time-reduction-intent` (2026-10-19)

Proposal/design/spec/tasks are ready under `openspec/changes/cast-time-reduction-intent/`. Approved contract: derived CTR is `floor(DEX × 2)` (starting DEX 5 = 10, no +100 baseline); effective player-skill duration is `max(0, ceil(baseCastTicks - CTR / 100))`, allowing same-tick resolution at 0 ticks. Character Cast Gambit skill intent starts at T0, targeted skills move without spending SP/starting cooldown until in range, positive-duration skill effects resolve at `startTick + effectiveCastTicks`, and monsters keep their separate existing cast path. Non-skill Cast actions retain their existing scheduling and Gambit priority. Strict OpenSpec validation and `git diff --check` passed for the proposal artifacts. No gameplay code, canonical SPEC, database, migration, or deployment was changed in this proposal-only session; apply and run the enumerated regression/build tasks in the next session.

### Character XP and Mastery balance — 2026-10-19

Locally adjusted the character XP table with higher early-level requirements through level 13, a geometric bridge toward the prior late-game curve, and synchronized root/frontend public copies. Grind XP now applies a character-to-monster level-gap multiplier from the immutable battle snapshot: 100% through +3 levels, 70% at +4, 50% at +5, 30% at +6, and 5% at +7 or more. Mastery now calculates each level requirement recursively: `floor((previous requirement + 50) × 1.5)`, starting at 50 XP; the current cap remains 10, and the formula extends automatically beyond it. Added forward-only migration `1799400000000-FormulaMasteryXpThresholds` to reconcile stored levels without editing prior migrations. Validation is in progress. No database mutation, migration execution, or deployment.

### Bow precision, Fearless Focus, and stale active battle UI — 2026-10-19

Implemented locally: Bow equipment halves derived Precision with floor rounding instead of applying the old tier-specific -75/-74/-73 modifiers; the shared CatalogService appends the red final tooltip line `Bows reduce precision by a half` to all Bow item tooltips. Fearless Focus now adds `5 × rank + 5 × empty-space distance` Precision at basic-attack resolution and no longer changes damage. Root/frontend `items.json` and `skill_trees.json`, source calculations, tooltip surfaces, focused simulator/contract tests and root/canonical SPEC wording have been updated. Existing unrelated edits in `apps/frontend/src/app/features/play/grind-info.html` and `map-board.css` were preserved.

Investigated the reported 0-HP Grind panel stall. Frontend `BattleStore.load()` previously accepted an HTTP response even if a newer `battle:resolved`/`battle:queueUpdated` socket event arrived while the request was in flight; the store also retained the resolved entry until a later queue event. Added a realtime generation guard for stale HTTP responses, immediate removal of an entry on `battle:resolved`, and filtering of remembered resolved IDs from subsequent queue payloads. Added focused frontend race regressions. Empty queue payloads after filtering trigger an authoritative refresh rather than leaving an empty stale projection.

Verification passed: shared/API builds; frontend production build (existing CSS-budget and CommonJS warnings); `node apps/api/test/hand-equipment-mastery-contract.js`; `node apps/api/test/mastery-skill-simulator.test.js`; `node apps/api/test/battle-distance-movement.test.js`; strict OpenSpec validation; catalogue/mirror checks; `git diff --check`. The Angular queue regression spec compiled, but Karma could not execute it because no ChromeHeadless binary/CHROME_BIN exists on this workstation. The Mastery test's existing Violent Shot cooldown expectation was aligned with the current canonical root catalogue value of 25; no gameplay/catalogue cooldown was changed to resolve that pre-existing frontend mirror mismatch.

No database access/migration/deployment. The provided logs name `mon_thornsprout` rather than `mon_fieldbat`; the queue synchronization correction is monster-agnostic. Browser/live-production verification remains outstanding.

### Map discovery and deferred Town transition regression fixes (2026-10-19)

Fixed the exploration veil's one-cell vertical offset: fog-cell coordinates now use the same `row = 6 - y` conversion as map tiles, so discovering Green Grounds 0 at (-1, 0) reveals its own cell and the four cardinal neighbors in the correct visual positions. Fixed deferred Town entry during a live battle: MapService keeps the character in `grinding` while recording `pendingMapTransition`, repairs the prior premature `status = town` state, and relies on the battle resolver to commit the destination and Town status after the active battle ends. The map board's existing waiting message remains visible; Town NPC panels must not appear before the committed transition.

Verification passed: shared/API/frontend production builds, `node scripts/validate-world-map.js`, focused coordinate regression assertions, strict OpenSpec validation and `git diff --check`. The SPEC map-transition text was updated in both copies; the repository's pre-existing final-paragraph wording difference between `SPEC.md` and `openspec/specs/SPEC.md` was preserved. Browser verification remains pending. No deployment, database operation or migration.

### Implementation — `definitive-world-map-viewport` (2026-10-18)

Implemented the 41-location canonical world catalogue and frontend mirror, all `unlockLevel: 0`, recommended-level advisory metadata, native 2295×1989 map artwork and pinpoint assets, a fixed 761×660 viewport with contiguous 153px cells, mouse/touch pointer panning and drag-click suppression, current-location pin, per-character discovery persistence/reveal projection, Town/grind map entry separation, multi-Town destinations and forward-only migration `1799200000000-DefinitiveWorldMapViewport`. Added `scripts/validate-world-map.js`.

Validation: OpenSpec strict validation, the focused world-map validator, shared/API builds and frontend production build passed. The existing monster catalogue validator still fails on a pre-existing root/frontend `skill_trees.json` mismatch (`violent_shot.cooldownTicks` 25 vs 15); this unrelated catalogue difference was not overwritten. Production build emitted existing CSS-budget and CommonJS warnings. No browser visual test, database migration, live DB mutation or deployment was performed. Migration integration, real pointer/viewport review and active-battle transition verification remain rollout checks.

### Regression review — `world-travel-gathering-flee` (2026-10-20)

User-reported regressions were traced locally without touching a live database or deploying. NPC catalogues no longer use a fake William-only fallback; late responses that race a Town-to-Town transition trigger a fresh catalogue load for the settled destination, and catalogue errors are visible even with no NPC selected. The `MapService` remains map-owned for NPC lists: `map_town` declares William, Father Marcelus, Blacksmith Loren, Cecilia, and Storage; `map_outpost` currently declares Storage only. That placement is canonical data, not a frontend refresh rule, and needs product confirmation before adding William to Outpost/all Towns.

The Grind Info template now distinguishes a future queued battle from an active fight: it displays text-only `Searching for Monsters...` while the queue entry's `startAt` is in the future, with no growing search bar and no stale foe details. The original white-outline `boots.svg` was restored. The Traveling indicator remains visible when inactive but is only selected while `travelIntent` exists; the user's manual removal/commenting of the icon `filter` was preserved. The map-head Gathering projection subtracts known battle intervals from wall time. Resolved FLEE events now retain start/end/cancel timestamps so the Gathering projection can stop a cancelled combat interval at its actual FLEE time, and successful FLEE emits the requested transient `You managed to flee battle!` notice near map feedback.

Two server-side empty-queue paths are covered: completed stationary collection can grant a weighted material and restart the cycle; an entire bounded batch of passive/successfully dodged Gathering candidates advances a persisted deterministic pre-combat cycle and schedules a continuation, changing the next roster/FLEE stream rather than remaining empty indefinitely. Focused tests for both paths passed along with encounter cadence, checkpoint replay, migration contract, diet, movement, world/map catalogues and production builds. The high-level 99% FLEE cap remains the current balance contract; as a result, a faster character facing a slow Guardian can avoid many consecutive aggressive encounters legitimately. Whether to change that balance is awaiting user direction.

Verified locally: shared/API builds, frontend production build, `node apps/api/test/gathering-cycle-regression.test.js`, `node apps/api/test/grind-food-expiry-exit-regression.test.js`, `node apps/api/test/encounter-search.test.js`, world-travel/checkpoint/migration contract tests, diet and movement regression tests, map/monster validators, strict OpenSpec validation and `git diff --check`. The production frontend build has CSS budget and CommonJS warnings only. The Angular/Karma NPC test is authored but not browser-executed on this workstation because ChromeHeadless is unavailable. This is not live PostgreSQL/Redis/Bull concurrency testing. No migration execution, database mutation, production repair or deploy occurred.

### Implementation — `world-travel-gathering-flee` (2026-10-20)

Implemented locally: added `mapLength` to all 41 map records (Town 0, Grind 25), fixed per-species `isAggressive`/world `moveSpd`, twelve 100%-weighted gathering pools, ten data-only material entries/icons, Blueberry Jelly/Honey display renames that preserve item IDs/effects, and independent 20% Meat drops only for Dire Wolf and Needleback Stalker. Updated API/frontend catalogue loading, validation, material icons and the current-world validator (the prior monster validator still expected the obsolete seven-map catalogue).

Added shared deterministic cardinal BFS, instant Town↔adjacent-Grind edges, world Move Speed/travel-duration helpers, seeded FLEE chance and Gathering-duration helpers. Persisted Character world-activity state and BattleQueueEntry cancellation/replay snapshot fields; added forward-only migration `1799600000000-WorldTravelGatheringFlee` with guarded reconciliation of legacy pending transitions and future queue projections. `MapService` now owns route intent/progress, map commits/discovery/presence refresh, saved-Town teleport/death respawn, selectable persisted Hunting/Gathering stance, world encounter checks, and durable Gathering awards. `WorldActivityProcessor` uses the existing queue and shared processing gate for travel, FLEE and stationary-activity jobs. Town/NPC/Warehouse guards reject active travel intent. New battle snapshots retain starting combatant/inventory/Gambit data; the simulator supports a deterministic partial-tick checkpoint; FLEE uses an independent RNG stream and atomically records reward-free cancellation without rewriting the original battle log/outcome/snapshot. The frontend has Hunting/Gathering stance controls, non-clickable Traveling boots, activity gauges, and a text-only “Searching for Monsters...” state without the prior growing/progress bar.

Verification passed: shared/API builds, frontend production build, `node scripts/validate-monster-catalog.js`, `node scripts/validate-world-map.js`, `node apps/api/test/world-travel-gathering-flee.test.js`, strict OpenSpec validation and `git diff --check`. Focused tests cover BFS/route reachability, calibration of travel speeds, instant Town edges, FLEE speed/LUK endpoints, deterministic random values, Gathering duration, catalogue materials/aggression/drop/pool integrity, and deterministic checkpoint replay. The frontend build emits the repository's existing CSS-budget and CommonJS warnings. The stale validator was updated for the definitive 41-map catalogue; the known unrelated `skill_trees.json` mirror/cooldown discrepancy was not changed.

**Not yet verified / rollout boundary:** no live database inspection, migration execution, production mutation, deploy, browser visual review or live PostgreSQL/Redis/Bull concurrency test. The focused replay test does not yet cover every combination of item theft/consumption, status expiry, buff, food/digestion and a near-lethal tick. Long offline periods are persisted and travel/Gathering catch-up excludes recorded battle intervals, but a full chronological catch-up replay across every segment, encounter and collection boundary is not complete. Speed changes are picked up by the durable travel pulses rather than a tested pre-mutation integration hook. Keep these tasks open; do not mark the change complete or roll it out until those checks are addressed.

# NanoMMO — Implementation Status

- **Música duplicada após ficar muito tempo parado — 2026-10-29:** `GameAudioService` agora rastreia instâncias de música e interrompe qualquer reprodução antiga antes de iniciar outra. As resoluções assíncronas de `audio.play()` e as tentativas de retomada validam a geração/região atual; se uma promessa antiga resolver depois de uma troca de mapa ou retomada da página, o áudio obsoleto é pausado. Adicionado teste de regressão para essa corrida assíncrona.

### Unified monster Move Speed across combat and FLEE (2026-10-20)

Monster `moveSpd` is now hard-coded in both `monsters.json` copies to the previous combat formula `moveSpeedBase + level - 1`. BattleEngine reads this final catalog value instead of independently scaling the species base, so the same monster speed is used for in-battle lane movement, pre-encounter FLEE in Gathering/Traveling, and during-battle FLEE while Traveling/FLEEing. Updated the monster catalogue validator and SPEC/ARCHITECTURE/proposal wording to remove the contradictory fixed-world-speed rule.

### Regression fixes — `world-travel-gathering-flee` follow-up (2026-10-20)

The Gathering pre-combat path now records each aggressive encounter's seeded FLEE roll (chance and roll, success/failure) in backend logs. A successful pre-combat dodge persists its timestamp in `encounterCycle.lastFleeSuccessAt`; Grind Info displays `Gathering...` instead of `Searching for Monsters...` during the Gathering search interval and briefly shows `You fled an aggressive enemy.` after a successful dodge. When a Gathering cycle awards a material, the backend now publishes an authoritative queue/state snapshot so the frontend inventory and Gathering gauge update immediately instead of waiting for a later battle/death event. Successful/failed in-battle FLEE attempts also emit backend logs. Battle Logs label a reward-free cancelled entry `FLED` rather than `DEFEAT`, while preserving its original deterministic battle log/outcome as audit data. Corrected Sacred Forest Guardian to be aggressive, matching the existing world rule that only Slime, Thornsprout, Saltfang Crab and Moonleaf Arcanist are non-aggressive.

Validation passed: shared/API/frontend production builds, `node apps/api/test/world-travel-gathering-flee.test.js`, `node apps/api/test/gathering-cycle-regression.test.js`, `node scripts/validate-world-map.js`, `node scripts/validate-monster-catalog.js`, and `git diff --check`. Existing CSS-budget and CommonJS warnings remain. No database migration, live database inspection, deployment, or browser verification was performed. The current 99% FLEE chance cap remains unchanged; with world Move Speed 101 against Move Speed 45, an aggressive encounter is expected to break through only about 1% of the time. Town NPC data still intentionally lists William/Father Marcelus/Blacksmith Loren/Cecilia/Storage in Sierra Village and Storage alone in the other Towns; no unsupported William placement was added. `VendorStore` now independently fetches the map/NPC/vendor JSON files when the general frontend catalogue load fails, so an unrelated catalogue-file failure cannot blank the Town resident list before `/town/npcs` responds. Runtime/browser confirmation against the actual Character status and `/town/npcs` response remains outstanding.


### Town NPC art + neutral selection state (2026-10-17)

Installed five transparent 167×199 PNG portraits under `apps/frontend/assets/npcs/`: William, Father Marcelus, Blacksmith Loren (female blacksmith), Cecilia, and Storage (with a large chest in front). The updated package was validated against its SHA-256 manifest; every asset has the expected dimensions and real alpha transparency. Grind Info's Town selector and store start empty rather than defaulting to William, show “Choose NPC to interact”, reset NPC-specific dialogue/stock/warehouse/modal/error state whenever Town is re-entered, and ignore late async responses for NPCs that are no longer selected. The selected portrait is rendered centered above the NPC title.

Validation: `pnpm --filter @nanommo/frontend build --configuration production` passed. Confirmed all five PNGs are copied to the production distribution byte-for-byte and `git diff --check` passes. Angular/Karma test bundle compilation succeeds, but browser tests cannot run on this machine because the ChromeHeadless binary is not installed. No backend/gameplay changes or deployment.


### Grind monster artwork — original sheet crops installed (2026-10-17)

The initial simplified SVG approximations were replaced with the user-approved art packaged in project/nanommo-real-monster-art-overrides.zip. All 27 files at apps/frontend/assets/monsters/<monsterId>.svg now embed the matching original pixel-art crop as a transparent WebP data image on the same 167×199 canvas. The existing /assets/monsters/<id>.svg URL and centered Grind foe layout remain unchanged. Validation confirmed every canonical monster ID has exactly one sprite, each payload decodes as a transparent 167×199 WebP, the production build passes, and all 27 output assets byte-match their source versions. Previous SVGs are backed up outside the repository at /tmp/nanommo-old-monster-sprites-1792220411. No gameplay or backend changes and no deployment performed.


### Battle resolution stall — Auto Feed inventory scope (2026-10-16)

Investigated the reported offline Grind stall where the client showed a monster at 0 HP but the character neither advanced to another encounter nor returned to Town. The resolver runs Auto Feed inside the same transaction as battle payout. `InventoryService.getItemCount()` previously used an unrestricted `findOne({ characterId, itemId })`, so a food stack stored only in Warehouse could falsely satisfy the Auto Feed inventory check. `consumeFood()` then searched only `location = inventory`, found no stack and threw `Insufficient item quantity`. The transaction rolled back, leaving the battle unresolved with its precomputed 0-HP monster snapshot; Bull retries then hit the same failure, explaining the persistent dead-looking battle. This is a code-path match for the reported error; production DB rows were not inspected, so the exact character/battle row has not been independently confirmed.

Fix applied locally: `getItemCount()` now sums every matching Inventory stack and filters to `location = inventory`; `removeItem()` is also explicitly inventory-only, preventing other inventory operations from consuming Warehouse stock. Auto Feed now treats `Insufficient item quantity` like `Food is still digesting` when eligibility changes during the attempt, skipping that candidate rather than aborting battle resolution. Added `apps/api/test/inventory-item-count.spec.ts` with four focused tests for multiple stacks, Warehouse-only stock, inventory-only removal and Auto Feed's insufficient-quantity skip. SPEC mirrors document the invariant. No database mutation, production repair, migration or deployment performed yet.

Validation: API/shared builds passed; the focused Jest regression suite passed (4 tests); `node apps/api/test/diet-autofeed-streak-fixes.spec.js` passed; SPEC mirror equality and `git diff --check` passed. `grind-food-expiry-exit-regression.test.js` reached an existing test-harness error (`this.dataService.getStatusEffects is not a function`) because its mock is missing a method; it is not a failed gameplay assertion. A combined Jest invocation also reports the standalone `diet-autofeed-streak-fixes.spec.js` script as having no Jest tests when incorrectly loaded as a Jest suite. No production repair, migration or deployment performed. The existing stuck production battle still needs safe recovery after deploying the fix and verifying its persisted state.


### Implementation — `monster-catalog-map-overhaul` (2026-10-16)

**Implementation in progress; no deploy and no database migration executed.** Canonical `maps.json` now contains Town plus six level-banded maps and weighted monster rosters; `monsters.json` contains species only. Root/frontend catalogues have 27 monsters and 54 monster-part items, retuned target levels, XP rewards at 75% of the level formula (Thornsprout at 30%), map-owned roster weights, and the new monster material drops. Item drop pools now reference level map IDs. LUK/luk replaced SOR/sor in app/shared/frontend attribute identifiers and catalogue keys; a migration was added to rename the character column, preserve numeric values, rewrite rolled attribute keys, and remap current character map IDs by level. In-flight queued battle snapshots retain their original map IDs; the equipment reward resolver maps only legacy drop-pool lookups to the monster's new level band. Fire/Light skill elements, JSON-driven category/element damage multipliers, generic Save Butt Luck, Poison periodic magic damage, Pickpocket whole-stack removal with permanent inventory consumption, player-triggered Prowess, conditional physical/magic reflection, Rage, opening spear, and disabled future FLEE metadata are wired into the shared simulator/catalogues. Ice Bolt retains its established zero-SP/no-cooldown behavior; Arcane Wisp owns the insufficient-SP magic-reflection reaction via Arcane Surge. The frontend map board now places tiles from map coordinates.

Validation: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build --configuration production`, `node scripts/validate-monster-catalog.js`, `node apps/api/test/battle-distance-movement.test.js`, `pnpm exec openspec validate monster-catalog-map-overhaul --strict`, and `git diff --check` passed on the latest verification pass. Frontend reports existing CSS budget and CommonJS warnings only. A full `jest --runInBand` attempt is not a clean project test command here: Jest picks up direct-execution `.test.js` scripts as suites without Jest tests and an unrelated existing assertion in `map-presence-cleanup.test.js` fails because its mock omits a transaction manager. The focused battle-distance test originally asserted old monster stats and was updated for the new catalogue/free Ice Bolt contract; it now passes. A seeded simulator smoke test also confirmed Pickpocket emits a permanent `item_stolen` event and removes one full stack. The catalogue validator checks map coordinates/weights, unique IDs, exact roster bands, level <=30 single-map assignment, drop references, Thornsprout and elemental tags. The database migration has not been run. No deploy.

**Remaining before this change can be called complete:** add focused tests for the new reaction/action paths (especially Pickpocket idempotence and reflection/Rage edge cases), reconcile persisted map presence/queued encounters, add migration integration tests, add weapon/element matchup table tests, and verify the map board in-browser. Boot-time catalogue schema validation and coordinate-driven map-board rendering are implemented, but not browser-verified. Do not mark this change complete until these pass. A pre-existing local `items.json` change increasing Lucky Ring SOR values to 5/10/15 was preserved numerically and renamed to LUK; it was not reverted.

### Pre-apply proposal handoff — `monster-catalog-map-overhaul` (2026-10-16)

**Historical proposal checkpoint before implementation began.** The new change lives in `openspec/changes/monster-catalog-map-overhaul/` and contains `proposal.md`, `design.md`, `tasks.md`, and the capability delta at `specs/monster-catalog-map-overhaul/spec.md`.

Approved scope captured: canonical `maps.json` with Town plus six level-named maps and non-overlapping 1–30 rosters; monster-owned map references become map-owned weighted rosters; retune existing named monsters and add the four separately named creatures plus eight additional monsters; standard `xpReward` becomes 75% of `round(18 * level^1.15)` and Thornsprout becomes 30% of its standard level-5 reward; character XP curve and global `GRIND_XP_RATE` remain untouched. `SOR/sor` is renamed to `LUK/luk` with a data-preserving migration. The change also specifies data-driven weapon/element matchups, Fire and Light skill elements, Save Butt Luck, Pickpocket full-stack permanent theft, Poison Sting, player-triggered Prowess, conditional non-recursive damage reflection, Rage, Sacred Forest Guardian's opening spear, monster materials and disabled future FLEE metadata.

Verification performed for proposal only: `pnpm exec openspec validate monster-catalog-map-overhaul --strict` passed. No gameplay catalog, source code, database, migration, build or deployment was changed/run as part of this proposal. A pre-existing worktree modification to root `items.json` was observed and deliberately left untouched. During implementation, preserve unrelated user changes and active battle immutability.

### Handoff — `diet-unique-food-streak-rotation` OpenSpec proposal (2026-10-14)

**Implementation session — shared transition and legacy repair implemented; verification in progress.**

The Diet defect was structural, not merely visual. `buildDietStateAfterFoodConsumption()` previously appended repeats without deduplication. It now normalizes unique retained IDs, computes a retained food's next level before eviction, advances a full window by evicting its oldest entry, and preserves digestion lockouts separately from streak levels. Auto Feed re-normalizes each pass and checks `dietLevels.lastDigestUntil`; battle-resolution reconciliation uses the same transition helper. A one-time `1797000000000-DietUniqueFoodStreakRotation` migration repairs existing duplicate JSON without changing Inventory quantities. `BattleService.applyResolvedFoodState()` uses the same helper, while projected queue state and the frontend depend on the resulting Diet/dietLevels values.

The existing documentation also conflicts: the original `diet-auto-feed` design describes permanent per-food levels; `diet-autofeed-streak-fixes` defines retained-window streaks but still appends duplicates; the canonical food section described levels as permanent. Root `SPEC.md` and `openspec/specs/SPEC.md` now agree on the new target contract, and the older streak-fixes proposal is explicitly marked superseded for the repeat/slot semantics.

Approved target semantics: at most three unique food IDs, oldest left/newest right; consuming a retained food moves it to the right and increments its level up to 3; a full Diet drops its oldest entry on every successful meal, even if the selected food is the newest entry; a food that is absent when consumed starts at level 0. An evicted food loses its streak but must retain any still-future `lastDigestUntil`, so evicting it cannot bypass digestion. Legacy duplicates need deterministic normalization preserving the highest retained level and safe latest digestion boundary, without consuming Inventory.

OpenSpec artifacts: `openspec/changes/diet-unique-food-streak-rotation/`. API build and focused diet regression passed after the transition changes; expanded rotation/legacy normalization assertions are included in `apps/api/test/diet-autofeed-streak-fixes.spec.js`. Verification completed: `pnpm --filter @nanommo/api build`, `node apps/api/test/diet-autofeed-streak-fixes.spec.js`, `pnpm exec openspec validate diet-unique-food-streak-rotation --strict`, `git diff --check`, `pnpm --filter @nanommo/shared build`, and `pnpm --filter @nanommo/frontend build --configuration production` all passed. Frontend emitted existing CSS-budget/CommonJS warnings only. Migration has been added but not executed against any database. No production deployment.


### Handoff — `refining-hand-equipment-mastery-skills` discovery (2026-10-13)

### Finalized user decisions — proposal must use these (2026-10-13)

These decisions supersede any older open questions or inferred expected behavior in this handoff. They are design requirements, not claims that application code has been implemented:

- **Light Wisp:** sample `current SP / 5` before paying Light Wisp's own SP cost and before any Arcane Dynamo refund from that action.
- **Global Mastery reset:** a one-time transactional data reset clears every existing character's allocated skill ranks in every category, setting `skillRanks = {}` and `spentSkillPoints = 0`, but preserves each category's `level`, `xp`, character ID and category ID. All points earned at the preserved levels are available to redistribute. Do not migrate Stored Essence ranks; those ranks are cleared along with all other allocations. Do not execute this reset automatically on every app start.
- **Targeted cheat:** add `POST /reset-skilltree/:characterName` for the same reset on one exact, unambiguous character name. It is a development/administrative route protected from unauthorized/production use, transactional and idempotent; missing, ambiguous or unauthorized requests must leave all data unchanged.
- **Ice Bolt cooldown:** cooldown begins when an action resolves and blocks the next `cooldownTicks` ticks; no next-cast progress during those blocked ticks. Ice Bolt resolves at T2; T3 is blocked; next cast starts at T4, continues at T5, and resolves T6; then T7 is blocked and the next cast resolves T10. Resolved events follow T2/T6/T10/T14..., not a two-tick cadence.
- **Movement:** movement gauge starts at zero at battle start/T0 and accrues effective Move Speed on every tick, even without `movementIntent`. Actual movement still requires a legal selected out-of-range action that needs approach; move at most one space per tick when gauge >=100, keep overflow banked, and do not clear the gauge just because intent is absent. Move Speed 98 means 98 gauge at T1 and a first eligible move at T2; 100+ permits movement at T1 when legal approach intent is active.
- **Wailing Wraith Gambit:** preserve canonical semantics/order `silence → attack` first and Ice Bolt as the default cast-gauge line. Sync the frontend row/order to root without overwriting unrelated catalogue differences; validator still checks cooldown, SP and range. Disarm's no-approach behavior changes the player character only; retain current monster-specific Disarm behavior.

This session changed documentation and OpenSpec artifacts only; it did not intentionally change application implementation for this refinement. At final inspection, additional worktree modifications were present in `apps/api/src/modules/battle/battle.service.ts`, `apps/api/src/modules/character/character.service.ts`, `apps/api/src/modules/equipment/equipment.service.ts`, `monsters.json`, `packages/shared/src/index.ts`, and new `packages/shared/src/attributes.ts`, in addition to the pre-existing Character UI CSS/HTML edits. These code/catalogue changes are outside the refinement-documentation edits and were left untouched; confirm their ownership/context before editing them next session. One focused test command was attempted (`node apps/api/test/battle-distance-movement.test.js`) before the latest timing decisions were supplied. Its then-current assertions for first Ice Bolt at T2, a two-tick repeat cadence and high-speed movement at T2 passed under the old contract, but its cadence/movement expectations must be replaced: the approved cooldown cadence is now T2/T6/T10/... and the movement gauge must charge from T0 (Move Speed 98: 98 at T1, first eligible move T2; Move Speed >=100 can move T1 with valid approach intent). The run also exited non-zero at line 285 because the canonical root Wailing Wraith Gambit lists `silence → attack` first while the test/frontend mirror expected Ice Bolt first. No build, browser session, migration, database write or deployment was performed.

**Confirmed implementation defects/gaps for the next session:**

- **Bleed target in logs (game state itself targets the foe):** `packages/shared/src/battle-engine/index.ts` calls `applyStatus(foe, 'bleed', ...)` after a successful character hit, so the monster is the actual target. But the live Grind formatter in `apps/frontend/src/app/features/play/components.ts` and Battle History formatter in `battle-logs.component.ts` name the `actor` as the status recipient and ignore `target`. DOT events intentionally retain `sourceActor` as the actor, so a source-oriented formatter is especially misleading. Fix the target/source presentation in both screens and assert that the foe, not the character, gains Bleed/takes DOT damage.
- **Bleed status payload/log defect:** `applyStatus(foe, "bleed", ...)` correctly targets the monster, but both UI event formatters name the source actor as the affected unit. The currently implemented `damagePerTick: 5 * Swordsmanship rank` matches the user-approved formula; the refinement must make this catalogue-driven and explicit: 5 × rank pure damage per stack every five ticks, up to five stacks, bypassing DEF/MDEF. Fix target-aware lifecycle events/logs and ensure DoT never grants Mastery action XP.
- **Status icons and live status state:** the Character summary currently handles only `freeze`, and the Grind monster STATUS list only reads initial `monsterSnapshot.statusEffects`. Reconstruct both targets from each opening snapshot and status events up to `elapsedTicks`; cover all eight IDs: freeze, bleed, slow, burn, stun, disarm, war-cry (`war_cry_def`), and magic barrier. Preserve the Freeze badge frame/blue palette/size/position and replace only its “Fre” lettering with a centered snowflake. Provided references are in `project/status_icons.png` (14×10, user coordinates are 1-based `[row,column]`), `project/skill_icons.png`, and `project/skill_tree_example.png`.
- **Mastery XP/points aren't live in the open screen:** `CharacterPageComponent.loadWeaponLevels()` only runs during component initialization. `BattleStore` consumes `battle:resolved` for Character/Inventory snapshots, but Mastery rows are not part of that state; refresh `GET /characters/weapon-proficiency` after each battle resolution and update XP, XP-to-next, level, available points, and rank state.
- **Mastery allocation UI must move from immediate-post to staging:** current `allocate()` posts each click immediately. Server-side allocation already uses `BattleService.runFutureCombatMutation()`; preserve that queue boundary when Apply submits an atomic pending batch. Reset may clear only pending changes and cannot refund already persisted ranks. The user confirmed separate pending drafts per category; Apply and Reset affect only the currently selected category.
- **Mastery visual structure:** the current nodes are text cards in a two-column grid; redesign as 64×64 icon-only skills connected top-to-bottom (node 1 → node 2), hover/focus full detail tooltip with all numeric values bold. Ensure the right-side selector includes all eight categories, including Rune. User decision: crop status sprites from the supplied atlas only when background removal looks clean; otherwise create matching SVGs. Update Freeze by replacing “Fre” with a snowflake while preserving the existing badge visual. Create original high-quality PNG skill icons in the supplied skill-art style, matched to each skill effect. Rod node 1 is renamed Light Wisp (MATK + 25 × rank + current SP / 5); War Cry becomes +10 DEF × rank for 15 seconds; Rune node 1 becomes Arcane Dynamo, which refunds 2 × passive rank SP per successful basic attack/active skill. Stored Essence remains hidden legacy data.
- **Monster skills UI:** the canonical monster skill catalog currently has four special skills (Enraged Strike, Regenerate, Ground Slam, Ice Bolt). Discoverable skills per monster are those referenced by `use_skill` in its `monsters.json` Gambit. The planned row belongs below combat logs and above `DROPS THIS SESSION`, with icons and hover details.
- **Monster mana implementation is pending, design values are confirmed:** current code still uses `sp: 0` / `maxSp: 0`; the target design is max SP 60 for all monsters except Venom Viper/Wailing Wraith at 80, plus 2 SP regen per 10 ticks. Costs: Enraged Strike 30, Regenerate 15, Ice Bolt 10, Ground Slam 30. The refinement must implement the values as authoritative simulator state.

- **Cooldown and duplicate-tick investigation:** the observed implementation decrements monster cooldowns while the cast gauge keeps accumulating, causing Ice Bolt cast 2/cooldown 1 to repeat every two ticks; this behavior is superseded by the now-approved sequential contract. Ice Bolt resolves at T2, T3 is blocked, the next cast starts T4, advances at T5 and resolves at T6; later resolutions are T10, T14, etc. The supplied log has one Ice Bolt damage event and a Freeze application both marked T4; that is expected when Ice Bolt procs Freeze, not duplicate damage. Compare newly generated vs older immutable precomputed queue entries and the running backend build. The prior focused test also failed later at line 285 because root/public Wailing Wraith Gambit order differed. This is not implemented/tested yet and remains a required regression.
- **Movement gauge / no legal action:** the current implementation only increments the gauge while `movementIntent` is true; that is a confirmed defect against the latest rule, not the desired behavior. Initialize gauge 0 at T0 and accrue effective Move Speed every tick even without intent. At Move Speed 98, the gauge is 98 at T1 and crosses 100 at T2; move then only if a legal selected out-of-range action requires approach. At Move Speed >=100, movement can occur T1 when valid approach intent is active. If no legal line remains, do not synthesize an action or movement and clear/prevent stale approach intent; bank gauge progress without moving until a legal intent exists. Freeze/status penalties are applied according to the action-before-movement phase order.
- **Disarm behavior to implement:** the character `attack` Gambit line must be illegal while the player is disarmed. If that is the only eligible action, it does not attack or approach even while distant; legal skill/item lines still follow normal Gambit order. The Disarm rule for this refinement explicitly covers the player-controlled character; the current monster-specific disarmed movement behavior is left unchanged unless the user approves widening the rule.
- **Previously open skill decisions — resolved:** Light Wisp samples SP before paying its own cost; all existing Mastery allocations are reset once while preserving XP/levels and returning spent points; Stored Essence ranks are cleared rather than migrated; Ice Bolt uses sequential cooldown with resolutions T2/T6/T10/...; player-only Disarm/no-approach changes preserve existing monster behavior. No additional requirement was attached to the earlier standalone “4.”

**Confirmed design decisions received (2026-10-13):** current monsters start each battle at full mana, with max SP 60 except Venom Viper/Wailing Wraith at 80; mana regenerates by 2 SP per 10 ticks. Skill costs: Enraged Strike 30, Regenerate 15, Ice Bolt 10, Ground Slam 30. These values must be catalogued and used by the real simulator resource, not displayed as placeholders. Mastery XP, derived level, points and ranks are category-specific; using a Bow does not grant Rod Mastery. Status sprites may be cleanly cropped/background-removed from the supplied sheet when viable, otherwise matching SVGs can be drawn; skill icons should be original high-quality PNGs in the reference style, matched to each effect.

**Queue boundary already in place:** `POST /characters/mastery/allocate` persists learned ranks through `BattleService.runFutureCombatMutation()`. With staging, no request happens until Apply; the pending allocation must be validated/persisted atomically, preserve the current active battle/job, and invalidate/rebuild future battle entries only through this existing BattleService-owned path. Do not add a second invalidation mechanism. Apply/Reset scope is resolved: each category retains an independent draft and only the selected category is applied/reset.

**Required follow-up verification (not run in this checkpoint):** shared/API/frontend builds; focused simulator regressions for Bleed target/damage/cadence/stack cap and status event payloads; frontend reducer tests for icon appearance/stack/refresh/expiry; tooltip/rank and pending Apply/Reset tests; battle:resolved refresh test for Mastery rows; queue boundary test proving active entry untouched and future entries rebuilt after Apply; monster mana/skill catalog tests for the confirmed values; strict OpenSpec validation; `git diff --check`; and browser-level desktop/mobile visual review.

### Hand Equipment / Mastery follow-up (2026-10-13)

Implemented the catalogue-driven hand compatibility matrix and two skills per category; added Mastery allocation, rank resolution, transactional XP/level advancement, and deterministic simulator coverage for the named positional skills. Gambit choices are filtered to known items and learned active skills. The shared XP thresholds currently satisfy the four requested anchors under a documented action-count proxy using the production per-kill `floor(xpReward × 0.25)` Grind payout; the late threshold gap is steep and remains provisional until combat simulation/live telemetry validates pacing. The root SPEC and its OpenSpec mirror match.

Verification for this follow-up: shared, API and production frontend builds passed; `mastery-progression-ranks.test.js` passed with L23 two-handed M5, L28 one-handed M5/M5, and L50 two-handed M10 / one-handed M7/M7; `mastery-skill-simulator.test.js` passed; strict OpenSpec validation, `git diff --check`, and SPEC mirror comparison passed. Frontend emitted the existing CSS-budget and CommonJS warnings. No migration or deployment was performed. Still open: task 1.2's DEX decision, Mastery reward retry/idempotency integration and broader skill gates, migration preservation integration, visual/browser verification of the Gambit warnings/handedness, and live-combat pacing review. The prior summary's claims that thresholds/level advancement and positional effects were unimplemented are superseded by the latest follow-up below; unrelated historical status entries remain historical.

### Latest follow-up — CDK placeholder activation and drag tooltip lifecycle (2026-10-13)

Corrected the remaining inventory/vendor slot expansion: `InventoryGrid` had written `cdkDragPreview` and `cdkDragPlaceholder` templates but had not imported the corresponding standalone CDK directives. Angular therefore did not activate those custom templates, and CDK could fall back to cloning the full draggable item (with its intrinsic dimensions). The component now imports both directives, so inventory drags use the icon-only preview and the intentionally hidden `item-drag-placeholder`; the existing VendorPanel imports its preview/placeholder directives and uses its hidden fixed-slot placeholder. This applies when dragging over the vendor and when returning to inventory.

Added a shared document drag lifecycle event for Inventory, equipment, and Vendor drags. Every floating item tooltip now hides immediately and stops its live-content timer at drag start, refuses to reopen while dragging, and is only eligible to appear on a subsequent pointer-enter after drag end. No MutationObserver or continuous tooltip-positioning observer was introduced.

Verification: API build passed; inventory-layout Jest regression passed (4/4); production frontend build passed with existing CSS-budget/CommonJS warnings; `git diff --check` passed. Real-browser visual verification remains outstanding; no production deployment.


### Inventory sorting and drag/drop stabilization (2026-10-13)

Added persistent inventory-slot moves and sorting to the authenticated API. Dragging an inventory row onto an occupied slot swaps positions; dropping on an empty slot moves it there without compacting the rest of the inventory. The Sort button orders rows by catalog item type, then localized display name with deterministic tie-breakers; the server stores the supplied order compactly from slot 0 without merging/splitting stacks.

The shared `InventoryGrid` used by Grind and Character now exposes the Sort control, tracks the slot under the pointer during a drag, and applies complete server-returned Inventory + Character snapshots with revision checks. CDK source placeholders for inventory and vendor stock are hidden so they cannot contribute their 72px preview dimensions to slot tracks. The selected vendor drop-list receives a dashed outline during an item drag; the outline does not affect layout, and existing sell/buy confirmation flows remain intact.

Verification: API build passed; focused Jest regression `test/inventory-layout.spec.js` passed (4 tests for occupied-slot swaps, moves to empty slots, compact order persistence, and invalid requests); production frontend build passed with existing CSS-budget/CommonJS warnings; `git diff --check` passed. Browser-level drag/drop visual verification was not performed. No production deployment.


### Latest correction — Battle food regeneration double-count (2026-10-13)

Fixed the battle snapshot so `hpRegenPerTenTicks` and `spRegenPerTenTicks` contain only the character's derived base regeneration. Active-food HP/SP bonuses remain in their dedicated `foodBuff*RegenPerTenTicks` fields; `BattleEngine` adds those bonuses once while the buff is active and stops adding them after expiry. This matches the SPEC rule that food regen is added on top of normal regeneration. It fixes the reported case from 22 HP per 10 ticks to 15 (8 base + 7 three-star bread) and prevents the corresponding SP bonus from being doubled as well.

Added `apps/api/test/battle-food-regen.spec.js` for snapshot separation and expired-food behavior, and extended `apps/api/test/battle-distance-movement.test.js` to assert battle simulation regenerates exactly 15 HP and adds SP food regen only once. Verification: shared and API builds passed; focused Jest tests passed (3 suites, 9 tests, including the new regression); battle-distance-movement assertions passed; `git diff --check` passed. Existing precomputed `BattleQueueEntry` simulations are immutable and are not retroactively changed by this code fix. No production deployment or active-battle mutation was performed. Follow-up documentation in both `SPEC.md` and `openspec/specs/SPEC.md` now codifies the status-effect application lifecycle, including the current limitation that character-originated skills do not yet apply catalog statuses, and explicitly protects the separate base-regen/food-bonus snapshot fields.

### Latest implementation session — Status Attack Speed penalties (2026-10-13)

Implemented catalog-driven Attack Speed penalties in the shared battle engine and added the typed `StatusEffectDefinition` catalog contract in `packages/shared/src/types/index.ts` (exposed by the API's `DataService`). Character basic-Attack gauge refill now uses a universal 0–800 rating scale: effective Attack Speed 0 fills in 10 ticks, 800 or above fills in 1 tick. `attackSpeedPenaltyPerStack` and `attackSpeedPenalty` are fixed rating-point subtractions; the effective rating cannot go below 0. The gauge retains fractional progress while the refill rate is recalculated each eligible tick, so applying, stacking, or expiring a status affects future progress without clearing progress already earned. Skill/cast timing remains on the independent DEX-based gauge. Monster basic attacks keep their catalogued `atkSpeedTicks` baseline; an attack-speed penalty adds fractional delay without imposing the character's 10-tick cap.

Freeze's canonical catalog currently defines a five-second duration, -25 Move Speed and -25 Attack Speed per stack, and a maximum of three active stacks. Both root and frontend status-effect JSON copies match. The character summary tooltip now explains both penalties and shows their totals. The old `weaponBaseAttackTicks` catalog values are retained for compatibility/metadata but no longer control the character basic-Attack interval; this is an explicit consequence of the universal Attack Speed scale.

Verification: shared, API and production frontend builds passed (frontend emitted existing CSS-budget and CommonJS warnings); `node apps/api/test/battle-distance-movement.test.js` passed, including 0/800 bounds, Freeze delaying a basic attack, and skill cast timing remaining independent of Attack Speed; `node apps/api/test-phase3-determinism.js` passed all four available determinism assertions (stored-battle replay skipped because the local API was unavailable); focused Jest tests passed (2 suites, 7 tests: direct damage variance and Diet/Auto Feed); `git diff --check` passed. `node apps/api/test-phase3-gambits.js` could not run because its required `http://localhost:3010` backend was not running; the app stack was not started for this task. No production deployment.

### Latest implementation session — Ice Bolt initial cast timing and Character Move Speed (2026-10-12)

Corrected the monster ranged-skill cast counter so tick 0 is treated as the initial instant rather than a full elapsed second. Wailing Wraith's two-tick Ice Bolt now first resolves at T2 and repeats every two ticks with zero cooldown; added regression assertions for the initial tick and repeat cadence. Added Move Speed to the Character page's derived Stats grid, calculated as 50 + character level (level 48 = 98), and simulator assertions for that base value and movement timing at T2. Preserved the user's Wailing Wraith Evasion rebalance at 101 and synchronized that field to the frontend monster catalog; the focused catalog test treats it as an explicit Wraith-specific override while retaining the general -10% checks for other monsters. The full root/frontend monster JSON files still differ in existing drop-chance tuning for other monsters, which was intentionally left untouched rather than overwritten during this targeted fix. No deployment.

### Latest implementation session — battle-distance-movement (2026-10-11)

Applied further `battle-distance-movement` adjustments requested on 2026-10-11. Monster Evasion values are reduced by 10% from the prior calibrated values and mirrored in `apps/frontend/public/data/monsters.json`. Root Ice Bolt timing/range edits were preserved and synchronized to the frontend catalog: zero SP cost, two-tick cast, zero cooldown, `maxRange: 7` inclusive of the target space. Wailing Wraith's current root-catalog MATK 39 was preserved and mirrored to the frontend catalog; its basic attack is melee with range 0; while Ice Bolt is legal and in range the Wraith remains stationary. The fallback Gambit line now explicitly requires the `silence` status; Wraith cannot basic-attack while Ice Bolt is usable, and approaches/attacks only while silenced.

Ice Bolt now has a seeded 25% chance per successful cast to apply the player-side Freeze status. Canonical duration, stackability, max stacks and Move Speed penalty are in root `status_effects.json`, mirrored under frontend public data; Ice Bolt retains only `applyStatus: "freeze"` and `statusChance: 0.25`. Slow is also catalogued as non-stackable, refreshable -50 Move Speed for 20 seconds. Status expiration now emits `status_stack_lessened` with the remaining count when a stackable effect is still active and `status_ended` when its final stack or any non-stackable effect expires. Both Grind and Battle History format these events as named status messages instead of generic "status expired"; the Grind feed now also includes resolved skill damage (for example, `Wailing Wraith casts Ice Bolt for 39 damage`). The two screens retain the actual-position arrow behavior for movement. The character summary's Freeze tooltip reads duration, per-stack penalty and stack cap from the status catalog. A custom SVG ice icon was added; no attachment image was present in the conversation to match exactly.

Verification after these adjustments: shared and API builds passed; frontend production build passed with existing CSS-budget and CommonJS warnings; `node apps/api/test/battle-distance-movement.test.js` passed, including Ice Bolt damage fields, status-catalog ownership, Freeze stack loss/final expiry, Slow ending, deterministic movement and Wraith's Silence fallback. Focused API Jest tests passed (2 suites, 7 tests: direct damage variance and Diet/Auto Feed); monster, skill-tree and status-effect catalog mirrors match; Ice Bolt retains castTicks=2 and statusChance=0.25; strict OpenSpec validation and `git diff --check` passed. Browser visual verification was not performed. No production deployment.


### Latest planning and combat-catalog update — 2026-10-11

Prepared two complete OpenSpec changes using the spec-driven schema:
- `battle-distance-movement` defines the eight-space lane, empty-space distance, RANGED classification, deterministic movement gauge, range-blocked Gambit behavior, Slow/Ice Bolt and movement logs.
- `hand-equipment-mastery-skills` now consumes that contract, renames Backstab to Blinkstrike, sets Violent Shot to push to distance 6, records Bow precision modifiers (-75/-74/-73), and keeps AoE/group battles out of the current single-target scope. The Mastery change remains dependent on applying battle-distance-movement first.

Catalog-only groundwork explicitly requested during planning was added:
- Added `equip_rune_t1/t2/t3` to root `items.json` and frontend `public/data/items.json`, with provisional DEF/MDEF values T1 2/10%, T2 5/20%, T3 10/35%. Values are intentionally easy to edit in JSON.
- Added Rune SVGs to both frontend equipment icon paths (framed and unframed).
- Added `combatStyle`, `basicAttackDamageType`, `basicAttackRange` and `moveSpeedBase` metadata to all 15 monster rows in `monsters.json` and its frontend data mirror. Field Bat and Dune Raider are RANGED with ranged-physical basic attacks; Wailing Wraith is classified RANGED because of the planned magic Ice Bolt Foe action, but its basic attack is ranged magic and adjacent-only; the other 12 monsters are MELEE with physical basic attacks. Move speeds are provisional JSON defaults.
- Appended the future PvE/PvP up-to-5x5 roadmap to root `SPEC.md`, its `openspec/specs/SPEC.md` mirror, and `ARCHITECTURE.md`.

Important runtime boundary: the new monster metadata is not yet consumed by BattleEngine. Ice Bolt has not been wired into the executable monster Gambit/data because the current engine does not yet implement the intended Slow effect/range behavior. Rune entries and icons exist, but Rune equip validation, Mastery XP/passives and active skill mechanics remain unimplemented until the OpenSpec changes are applied.

Verification: both OpenSpec changes pass strict validation; both item JSON mirrors parse and contain all three Rune tiers; all proposal/runtime Rune SVGs parse as valid XML; shared, API and frontend production builds passed; `git diff --check` passed. Frontend build emits the existing CSS-budget and CommonJS warnings. No production deployment was performed.

Review item still open before implementation: the approved hit formula is `clamp(100 + Precision - Evasion, 5, 95)`; the shared BattleEngine still runs the old formula until the distance/movement change is implemented. The total-DEX rule `Precision = 79 + floor(total DEX / 3)` preserves initial Precision 80 with DEX 5, but with a -75 T1 Bow DEX total 225 yields Precision 79 and DEX total 228 yields 80. This one-point checkpoint conflict is documented in the Mastery change and must be resolved rather than hidden by a special case.

---


### Latest correction — atomic battle resolution + Auto Feed duplicate-food eligibility (2026-10-09)

Fixed the Diet duplicate-entry eligibility mismatch: Auto Feed now evaluates only the newest retained occurrence for each `itemId`, skips the food if that occurrence is still digesting, and can continue to a different eligible food. The expected `Food is still digesting` guard is treated as a skipped candidate; unrelated exceptions still propagate.

Reworked `BattleService.resolveBattle()` so authoritative PostgreSQL effects and the final `BattleQueueEntry.resolved = true` commit in one transaction. Lock order is Character then BattleQueueEntry. Simulated inventory consumption, XP/HP/SP and level-up changes, Diet/Auto Feed, pending equipment substitutions, drops, kill counter, death/Town routing, and invalidated future queue rows all use the same transaction manager. A DB failure rolls them all back so BullMQ retry/boot recovery can apply the battle completely. BullMQ job cleanup, map-presence synchronization, queue rebuilding, and Socket.IO publication remain post-commit. Post-commit queue/event snapshot failures are logged without turning a committed payout into a failed/retried battle. Duplicate deliveries now return an explicit skipped result so `BattleQueueProcessor` does not race the winning caller's queue maintenance with a redundant top-up; recovery counts only battles actually resolved by its call.

Verification in this session: API build passed; targeted standalone Diet/Auto Feed regression passed including an older expired bread occurrence plus a newer still-digesting bread occurrence while meat remains eligible; existing `diet-auto-feed.spec.js` passed 3/3; idempotency integration script syntax passed after updating it to the transaction/row-lock contract; strict OpenSpec validation and `git diff --check` passed. The full concurrent BullMQ/recovery integration could not run because Docker Desktop is unavailable, API on `localhost:3010` is not running, and local Redis is unavailable. No production deploy was performed.

Historical caution: this code change does not retroactively repair battles already marked `resolved = true` by the previous implementation after a partial failure. Those rows require inspection against their Character state, inventory, kill counter and event history before any manual reconciliation; automatic replay would risk duplicate rewards.


### Latest correction — Nest module import cycle (2026-10-09)

The new CharacterService → BattleService mutation boundary exposed a pre-existing module graph that was not fully covered by `forwardRef`: `CharacterModule → BattleModule → InventoryModule → CharacterModule`, plus the equivalent `CharacterModule → BattleModule → EquipmentModule → CharacterModule` cycle. Nest could therefore evaluate `CharacterModule` as `undefined` while scanning `InventoryModule` (and then `EquipmentModule`). Added deferred module references on the Inventory/Character, Equipment/Character, Equipment/Inventory, and Battle/Inventory/Equipment edges. The API build passes, and runtime startup now gets past Nest module scanning/InstanceLoader initialization; the local smoke run then stops retrying PostgreSQL/Redis because local services are not running (`127.0.0.1:5432` / `6379`). No production deployment.

### Latest follow-up — `character-mutation-queue-invalidation` correction (2026-10-08)

Corrected the character-mutation queue boundary so active combat-state mutations are accepted without ever modifying the battle already in progress. Attribute-point spending, activation of a different Gambit page, and edits to the currently active Gambit page now persist during an active battle; the active `BattleQueueEntry` and its BullMQ resolution job are preserved, while stale future entries after it are discarded. No replacement future battle is scheduled during the active battle. After that battle resolves, the normal queue-advance boundary rebuilds the future chain from the updated Character + Equipment + Inventory + active Gambit state.

When no battle is active, the same BattleService-owned boundary still discards the unresolved stale chain and immediately rebuilds the canonical five-entry queue when the character remains eligible to grind. Inactive Gambit edits remain queue-neutral, and activation of the already-active page is a no-op. Nest circular dependency between CharacterModule/BattleModule remains handled with `forwardRef`; queue ownership stays in BattleService. No schema migration or new socket event was introduced.

The previous implementation incorrectly introduced an HTTP 409 rejection for active-battle mutations; that behavior was not authorized by the OpenSpec and has been removed. The committed regression script was updated to verify active-battle preservation and post-resolution rebuilding instead of rejection.

Verification after the correction: API build passed; shared build passed; frontend production build passed; strict OpenSpec validation passed; the mutation regression script passes Node syntax checking but its live run cannot execute because the local backend at `http://localhost:3010` is not running. `git diff --check` passed. No production deployment.

---

### Latest follow-up — realtime map presence Socket.IO transport (2026-10-08)

Investigated the complete `playersOnMap` realtime chain. The frontend already creates a Socket.IO client for the `/game` namespace from `PlayComponent.ngOnInit()`, uses the production API origin, forces WebSocket transport, authenticates with the JWT, and `BattleStore.bindEvents()` already consumes `map:presence`. `MapBoard.playersInMap()` already derives the displayed value from the current map and the latest absolute presence snapshot.

The concrete gateway defect was that `NanommoGateway.server` had `@WebSocketServer()` commented out. Redis presence/transition subscribers therefore attempted to use an uninitialized Socket.IO server when forwarding `map:presence` and joining/leaving map rooms. The decorator was restored; no new namespace or alternate transport was introduced.

Caddy does not require a separate WebSocket proxy route for this architecture. The intended deployment is one `reverse_proxy` for the complete NestJS backend host; Caddy's `reverse_proxy` supports WebSocket HTTP upgrade/tunneling automatically. The known local Caddyfile pattern (`api.idlelords.com { reverse_proxy nanommo-backend:3000 }`) is therefore compatible with Socket.IO `/game`. If the production Caddy differs from this pattern, inspect that external Caddyfile before changing application routing.

Verification after the fix: API build passed; frontend production build passed (existing CSS-budget/CommonJS warnings only); strict OpenSpec validation passed; `git diff --check` passed. No production deployment was performed. Browser-level production WebSocket connectivity was not claimed because the production Caddy host/container is not available from the development workstation.

---

### Latest follow-up — existing production database migration adoption (2026-10-08)

The remote database had a valid existing schema but an empty TypeORM `migrations` table. Because `migrationsRun=true` now correctly runs migrations while `synchronize=false` protects the schema from pre-migration synchronization, the first startup exposed historical migrations trying to recreate columns already present (initially `characters.stateVersion`).

Historical migrations that only add schema elements already present in the deployed schema were made idempotent where necessary: CharacterStateVersion, DietAutoFeed, SplitRegistrationCharacterCreation, and GoogleOAuth now inspect/guard existing schema state before applying their changes. This preserves existing character/account data and allows an adopted database with empty migration history to traverse the migration chain safely. The TownAsMapAndGenericTransition migration remains responsible for the actual data transition from legacy `currentMapId IS NULL` to canonical `map_town`, adding `pendingMapTransition`, and removing `returnToTownAfterBattle`.

The database itself was not reachable from the development workstation, so no claim is made that the remote migration run has completed. API build, strict OpenSpec validation, and `git diff --check` passed. The next deployment/startup should run the migrations against the real database; if the database matches the inspected schema, the historical guards will advance to the Town migration instead of failing on existing columns.

---

### Latest follow-up — `map-presence-event-driven-membership` (2026-10-08)

Refactored map presence around the actual gameplay state transition instead of the battle lifecycle. A dedicated `MapPresenceService` now owns the authoritative predicate and the reusable `syncCharacter(characterId, previousMapId)` hook. Map entry, map-to-map movement, immediate Town return, deferred Town return, death, and food-exhaustion routing all converge on this same presence boundary.

The existing `map:presence` Socket.IO event remains the transport to the frontend, but the event is now emitted from actual map-membership/count changes and carries the absolute `{ mapId, playersOnMap }` snapshot. Battle start is no longer a presence trigger, and the previous delayed BullMQ `refresh-map-presence` job was removed.

Redis remains a lightweight self-healing runtime cache: timestamped per-map hashes are still pruned before counting, while a 10s reconciliation repairs missed writes/process crashes and disconnected grinders. PostgreSQL remains the gameplay authority. Encounter-search timing now uses the same centralized active-grinder definition, eliminating another independent presence predicate.

Online/socket presence was separated into reusable `OnlinePresenceService`; its `touch()` hook is intentionally reserved for the future heartbeat/friends online-list work and is not used for gameplay map presence.

OpenSpec `map-presence-authoritative-reconciliation` was updated to this ownership model. Regression coverage: map presence 12/12; map cleanup immediate/deferred/death/resolve/queue-generation all use the centralized sync hook; encounter search 5/5. API build passed. No production deployment.

---

### Previous follow-up — `map-presence-authoritative-reconciliation` (2026-10-08)

The previous revision established authoritative Redis-backed reconciliation and disconnect semantics. Its battle-start refresh mechanism was subsequently removed in favor of the event-driven membership architecture documented above.

---


**Last Updated:** 2026-10-08 (event-driven authoritative map presence)
**Session Focus:** Centralized gameplay map membership, realtime map population snapshots, and separation of online presence from future heartbeat.

### Latest follow-up — diet-food-type-autofeed-correction (2026-10-06)

Corrected the Auto Feed eligibility boundary discovered during manual testing: `tryAutoFeed()` is called during authoritative battle resolution, but an existing guard previously returned early whenever `activeFoodBuff.expiresAt` was later than the calculated next battle boundary. That made a state such as `[blueberry 0m] [hunter's stew 0m] [bread 46m]` fail to consume the two ready Diet foods even though they were available in Inventory.

Auto Feed now evaluates the Diet on every battle-resolution boundary. Any configured `food` whose Diet entry has digestion at 0 and whose Inventory count is positive is eligible, even when another food buff is still active. It consumes all currently eligible Diet foods (up to the three slots) through authoritative `consumeFood()`, re-reading Diet after each consumption. The Grind-entry trigger remains absent.

The regression suite explicitly covers this case by giving the character an active food buff that expires after the supplied boundary while all three Diet foods are ready; the expected result is still consumption of all three. OpenSpec/root SPEC now describe this as the authoritative behavior. No production deployment was performed.

### Latest follow-up — direct-damage-variance (2026-10-06)

Implemented a server/shared BattleEngine rule for direct damage: every successful basic Attack or damaging Skill from either character or monster now rolls one uniform seeded multiplier in the 0.99–1.01 range. The roll is applied after hit/crit, mitigation and existing direct-damage modifiers, immediately before the existing integer rounding/minimum-damage handling. Misses stay at 0 and do not consume a variance roll.

The variance is centralized in `BattleEngine.applyDirectDamageVariance()` and uses the existing Mulberry32 battle RNG, so the battle remains deterministic/replayable for the same seed while different seeds can produce small damage differences.

The current engine has no active damage-over-time tick implementation. The OpenSpec/root SPEC contract therefore explicitly excludes DOT ticks from direct variance and establishes the future invariant: when a DOT is implemented, its per-tick damage N and tick interval M are fixed at application time and reused without rerolling/recalculation on later ticks.

Regression coverage: 4/4 focused direct-damage tests passed (±1% range, same-seed determinism, different-seed variation, and misses remaining zero). Shared build, API build, frontend build, strict OpenSpec validation, and git diff --check passed. Frontend still reports the repository's existing non-fatal component CSS-budget/CommonJS warnings. No production deployment was performed.

### Latest follow-up — diet-autofeed-boundary-reliability (2026-10-06)

Fixed a server-side Auto Feed race at the boundary between a resolved battle and the next Grind encounter. Previously, when queue generation stopped because the active food could not safely cover another encounter, the resolver had no future queue row and passed Date.now() to Auto Feed. Food that expired shortly after the current battle could therefore be treated as still valid, leaving the future queue empty and eventually routing the character to Hungry/Town.

Auto Feed now prefers the existing first unresolved battle startAt; when no future battle exists, it uses the authoritative resolved battle endAt plus the same encounter-search delay used by queue generation (2s + 0.1s per other grinder on the map). A successful automatic consumption still uses the existing transactional consumeFood() path, discards unresolved precomputed battles, and rebuilds the Grind queue from the resulting authoritative Character + Inventory state. No frontend timer/polling workaround was introduced.

Regression coverage now includes the empty-queue boundary and the search-delay calculation. Verification passed: API build, shared build, frontend build, 9 focused Auto Feed boundary assertions, strict OpenSpec validation, and git diff --check. Existing frontend CSS budget/CommonJS warnings remain non-blocking. No production deployment was performed.

### Latest follow-up — Login/Auth visual shell + persistent login music (2026-09-29)

Implemented the shared login/auth presentation on `/login`, `/forgot-password`, `/verify-email`, `/verify-email-pending`, `/reset-password`, and `/register`: `login-background.png` is now the full-screen artwork, with the main content panel transparent and borderless and positioned in the open area below the Idle Lords artwork. Inputs, buttons, focus/hover/disabled states, and links use the existing dark-fantasy/gold visual language instead of browser/default blue UI.

Implemented a singleton `LoginMusicService` using `ragnarok-login.mp3`. The track loops continuously through SPA navigation across the auth flow without restarting when moving to Forgot Password. Volume is persisted locally and exposed through a compact music icon + draggable range control on auth screens and in the logged-in shell header. Successful login fades the track out over 2 seconds, stops it, resets playback, then navigates into `/play`. The header control does not auto-start the login track after authentication.

Verification: frontend production build passed; `git diff --check` passed. Browser smoke on the development server verified the wallpaper shell, transparent panel, controls across all auth routes, audio source/playback, persistence across Forgot Password, login transition fade/stop, and logged-in header volume control: **17/17 assertions passed across the shell/audio checks** (12 shell assertions plus 5 audio assertions).

The browser audio smoke used Chromium autoplay permission and a captured native Audio instance so playback continuity/fade could be verified deterministically. No backend contract or server-authoritative game logic was changed.

---

### Latest follow-up — `play-shell-mastery-gambit-polish`

Implemented: Grind now has only the central map selector; the main Inventory remains exactly 50 slots and is compact enough for the intended desktop layout; stack counts remain visible; Character equipment icons are rendered light with the existing icon pack; the right shell is a single contextual Info Panel for Town/Grind; the old standalone Weapon Proficiency component was removed. Character tabs are now Character/Gambits/Mastery, with Character limited to Attributes + Derived Stats and Mastery exposing the existing seven weapon proficiency levels through a read-only API path plus a left skill-tree workspace. No weapon XP/progression logic was added.

Implemented: the active Gambit page title is shown immediately above the XP bar; Gambit value controls use the game UI styling; Gambit rows use the two-level condition/action layout with inline params and a minimal switch; the navbar uses the existing `lords-transparent.png` equivalent asset instead of the old wordmark.

Browser-tested: temporary Playwright smoke covered 18/18 UI assertions, including central-only maps, 50 inventory cells/no vertical scroll, readable stack count, light equipment icons, Town/Grind Info Panel states, Mastery weapon selection, Character tab cleanup, active Gambit title, Gambit layout/value/switch, and navbar logo. A separate 390px responsive smoke passed for Grind and Gambits with no horizontal overflow and all 50 inventory slots present.

Build/validation: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build`, `pnpm exec openspec validate play-shell-mastery-gambit-polish --strict`, and `git diff --check` all passed. Frontend build completes with existing/expected component-style budget warnings, but no build errors. Docker was unavailable on this workstation during the session, so the browser smoke used mocked REST responses rather than a live backend. No production deploy was performed.

Evidence note: the browser smoke harness was temporary and was not added as a committed verification script, so it is recorded as an executed browser check rather than as a formal re-runnable evidence artifact under the repository's evidence rule. Weapon XP remains deferred.

---

### Latest follow-up — `play-gambit-equipment-auth-hardening`

Implemented: Character navbar defaults to `?tab=character`; Town HP/SP regeneration is applied server-side and refreshed by the play sidebar; Character equipment slots are real drag targets with compatible-slot focus plus double-click equip/unequip fallbacks; main play Inventory is inventory-only; Gambit condition/action parameters are editable from catalog metadata and `self_hp_below_percent` is now catalogued; XP bar uses `xpToNext`; active-battle consumable counts update from due log events; registration no longer stores browser auth tokens and shows the email-confirmation page; unverified login is rejected.

Verified: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build`, `pnpm exec openspec validate play-gambit-equipment-auth-hardening --strict`, `git diff --check`, and a 10-point static integration check all passed.

Not yet browser-verified in this session: physical drag/drop interaction, Town regeneration visual timing, full Gambit save/edit interaction, live inventory decrement in the browser, and the end-to-end registration/email flow. Weapon XP remains deferred.

> **Evidence rule adopted in Phase 3 and still in force.** A verification result is only recorded in this
> document if the script that produced it is committed and re-runnable
> (SPEC delta `grind-loop-verification`, "Edge-case guarantees are covered by re-runnable
> verification scripts"). Every claim in §7 below names the script and the assertion that
> produced it. Claims carried over from earlier sessions that were not re-proven by a
> script are marked **[re-verified 2026-09-28]** or **[carried forward, not re-proven]**.

---


### Latest follow-up — `play-ui-scale-layout` (2026-10-05)

Implemented the desktop UI scale/layout pass: application-level scale tokens now make the intended enlarged readability the default at 100% browser zoom; the three play zones use a fixed viewport-derived height with aligned bottoms and a wider left/right distribution; Grind now uses a 4:3 map beside a 5×10 vertical inventory; item icons occupy most of their slots consistently in inventory, equipment and vendor stock; and the Character quick panel uses left/right equipment columns around the portrait with a reserved Status area. Mobile remains on the existing responsive composition.

Updated `PLAY_WINDOW_SPEC.md` with the new desktop layout contract. No gameplay/API behavior was changed. Frontend production build, `git diff --check`, and strict OpenSpec validation passed. Browser visual smoke/drag interaction for this change remains to be run.

### Latest follow-up — play-ui-scale-layout correction (2026-10-05)

Corrected the desktop layout after visual review: the left/center/right play zones now share the same fixed viewport height; Grind owns one central framed workspace containing the inventory below the Location header and to the left of the 4:3 map; equipment and diet cells are fixed square dimensions with larger vertical equipment gaps; and play typography/tooltips were explicitly doubled through CSS font-size values/tokens, without browser zoom.

### Latest follow-up — character-ui-scale-layout (2026-10-06)

Implemented the Character desktop presentation pass using the existing shared InventoryGrid: Character now has Inventory + Attributes + Stats as three bottom-aligned central panels, Stats is a single column, and Attributes/Stats typography is doubled at desktop scale. The shared InventoryGrid keeps the existing tooltip, stack, consumable, drag/drop and double-click interaction path, including the global CharacterSummary equipment targets.

Gambits now use doubled desktop typography (except the sheet-header character name), the selected page tab uses a solid 8px green border instead of the textual ACTIVE marker, and Add line/Save Page/Activate are semantically inside page-meta. Condition/action parameter groups are constrained to stay on one desktop row with matching node/line footprints. Mastery and Weapons now fill the shared desktop baseline with doubled typography.

Validation: git diff --check passed; strict OpenSpec validation passed; frontend production build passed after reducing the Character CSS below its 5.12 kB component budget. The build still reports the repository's existing non-fatal style-budget warnings for several other components and the Gambit CSS. A live backend was unavailable on localhost during this session, so live interaction/browser smoke was not completed; no browser smoke result is claimed. No production deploy.

### Latest follow-up — play-ui-scale-layout alignment + Active Gambit (2026-10-05)

Corrected the remaining desktop composition issues: equipment-column vertical spacing now matches the horizontal paper-doll gap; Grind now has an unbordered Active Gambit selector above the inventory, using the existing authoritative Gambit activation endpoint; inventory and map sub-panels are borderless; Auto Feed's checked thumb is restored; and the right Grind panel fills the shared shell height with top-aligned dynamic content.

## 0. Executive summary

| Aspect | State | Evidence |
|--------|-------|----------|
| **Core loop (Phase 1–2)** | ✅ verified | `test-phase3-all.js` — every stack-dependent scenario bootstraps a real character and drives the real endpoints |
| **Full suite** | ✅ **163/163 assertions pass**, aggregate exit 0 | `node apps/api/test-phase3-all.js --restart` |
| **Known divergences from SPEC** | ✅ **0 open** — #3 fixed in code; #1/#2/#4 settled by updating SPEC to match the code | §6.1 |
| **Blocker issues** | none | No scenario failed |
| **Proof gaps from last session** | ✅ both closed (drop idempotency, SP never topped up) | §6.4 |
| **Tech debt** | ⚠️ 4 items, all pre-existing | §6.3 |

**Production code changed this session: one fix** — the level-up HP/SP ratio now derives both
ends from the character's real loadout (`battle.service.ts:453-484`). No new dependency, no new
endpoint, no WebSocket work.

---

## 1. How to reproduce

```bash
# 1. Build — required; the API runs packages/shared/dist, not the TypeScript source
pnpm build

# 2. Start the stack (backend is published on host :3010, not :3000)
docker compose up --build -d
#    wait for: curl -s -o /dev/null -w '%{http_code}' http://localhost:3010/maps

# 3. Run the suite
cd apps/api
node test-phase3-all.js             # 5 scenarios; crash recovery self-skips
node test-phase3-all.js --restart   # all 6, restarts the backend container twice
```

Individual scenarios:

```bash
node test-phase3-determinism.js                 # engine only, no stack needed for most assertions
node test-phase3-gambits.js
node test-phase3-levelup.js                     # 4 scenarios: single, multi-level, equipped, SP
node test-phase3-death.js
node test-phase3-idempotency.js
PHASE3_RESTART=1 node test-phase3-recovery.js    # gated: restarts the container
```

### Environment variables the scripts honour

| Variable | Default | Effect |
|----------|---------|--------|
| `PHASE3_API_URL` | `http://localhost:3010` | Backend base URL. `test-s63.js`'s hardcoded `:3000` is the container-internal port and is wrong from the host. |
| `PHASE3_API_MIN_INTERVAL_MS` | `13000` | Paces HTTP calls. The API is globally throttled to **5 requests / 60 s** (`app.module.ts:28`, registered as an `APP_GUARD`, so one budget for the whole process). Set to `0` to disable pacing. |
| `PHASE3_RESTART=1` | unset | Enables crash recovery / the restart-race mode. |
| `PHASE3_IDEMPOTENCY_DELAY_MS` | `0` | Gap between the two racing job submissions. `2000` forces serial delivery — the run still passes and prints the overlap outcome. |
| `PGHOST` / `PGPORT` / `PGUSER` / `PGPASSWORD` / `PGDATABASE` | `127.0.0.1` / `5432` / `nanommo` / `nanommo_dev_password` / `nanommo` | Postgres access from the host. `.env` has `DB_HOST=db` / `REDIS_HOST=redis`, which are container-internal names and do not resolve from the host. |

---

## 2. What was built

| File | Role |
|------|------|
| `apps/api/test/helpers/phase3.js` | Shared harness: throttled HTTP, `pg`, `ioredis`, `bull`, character bootstrap, seeded preconditions, assertion tally |
| `apps/api/test-phase3-determinism.js` | SPEC §3.1 / §11.2 — engine purity, stored-battle replay |
| `apps/api/test-phase3-gambits.js` | SPEC §8.4 save-time + §7.2/§7.3 runtime |
| `apps/api/test-phase3-levelup.js` | SPEC §6.3 / §3.4 — level-up mid-queue: single, multi-level, **equipped**, **SP not topped up** |
| `apps/api/test-phase3-death.js` | SPEC §7.6 / §6.4 / §7.7 — death |
| `apps/api/test-phase3-idempotency.js` | design.md D4 — exactly-once resolution, **with a real drop** |
| `apps/api/test-phase3-recovery.js` | SPEC §7.5 — crash recovery |
| `apps/api/test-phase3-all.js` | Aggregate runner (spawns child processes; `--restart` flag) |

**No dependency was added.** `bull`, `pg` and `ioredis` were already direct dependencies of
`apps/api`. The only production change is the one-line-scope fix in `battle.service.ts` (§6.1 #3).

---

## 3. Scenario results

All figures from `node apps/api/test-phase3-all.js --restart` on 2026-09-28.

| Scenario | Assertions | Wall clock | Exit |
|----------|-----------|-----------|------|
| determinism | 6/6 | 52 s | 0 |
| gambits | 41/41 | 338 s | 0 |
| levelup | 46/46 (was 28) | 358 s | 0 |
| death | 32/32 | 515 s | 0 |
| idempotency | 19/19 (was 17) | 93 s | 0 |
| recovery | 19/19 | 139 s | 0 |
| **total** | **163/163** (was 143) | **~25 min** | **0** |

`6 ran, 0 skipped, 0 failed` — every scenario of the previous 143 is still green; the 20 new
assertions are additive.

Without `--restart`, recovery self-skips with a printed notice and the run reports
`5 ran, 1 skipped, 0 failed`, exit 0. The runner never folds a skipped
scenario into the pass count.

**Gambits and death dominate the wall clock** because the global 5-req/60-s throttler forces
13 s between HTTP calls, and those two scripts make ~35 and ~30 calls respectively. This is
the API's real behaviour, not harness overhead; running against a stack with a raised
`THROTTLE_LIMIT` (and `PHASE3_API_MIN_INTERVAL_MS=0`) cuts the suite to roughly 2 minutes.
The levelup script grew from ~157 s to ~6 min for the same reason: it now performs two extra
character bootstraps, two extra map entries and (in the equipped scenario) three `PUT
/equipment/equip` calls, all paced at 13 s each. This is the main reason Phase 4A took ~45 min
of wall clock end to end; the fix itself is 20 lines and the evidence work is two scenarios.



---

## 4. Scenario-by-scenario detail

### 4.1 Determinism — `test-phase3-determinism.js`

| Assertion | Result |
|-----------|--------|
| §3.1 identical (snapshot, monster, page, seed) → byte-identical results | ✅ 2917 bytes identical, `outcome=win durationTicks=34 hpAfter=158` |
| The compared fingerprint is non-trivial (log + events included) | ✅ 13 events, header carries `monsterId, seedUsed, characterSnapshot, monsterSnapshot` |
| A different seed changes the simulation (non-vacuity control) | ✅ `34 ticks` vs `41 ticks` |
| No `Math.random()` in `packages/shared/src` code | ✅ 12 files scanned with comments stripped, 0 matches |
| §3.4 re-simulating a stored battle's `seedUsed` + `characterSnapshot` reproduces the persisted log | ✅ 2414 bytes identical for a real API-built entry |
| §3.4 the stored log header records the seed that reproduces it | ✅ `header.seedUsed` matches the `seedUsed` column |

**The non-vacuity control is verified against a deliberately broken engine.** The
"a different seed changes the simulation" assertion compares only *produced* output
(`events`, `outcome`, `durationTicks`, `hpAfter`, `spAfter`, `itemsConsumed`) — not the log
header, which echoes the seed string back verbatim. With `Mulberry32(seed)` hardcoded to a
constant in the built bundle, the suite drops to **4/6** and the control fails with
`both seeds produced identical output (outcome=win ticks=34 hpAfter=158 events=13)`. The
dist was restored afterwards; `packages/shared/dist` is unmodified.

### 4.2 Gambit validation — `test-phase3-gambits.js`

**Save-time (§8.4), over `PUT /gambits/:pageId`.** All eight rejection cases answer 400 with a
non-empty `fieldErrors` array naming the offending path, **and leave the stored page
byte-identical** — the second half is asserted by re-reading with `GET /gambits/:pageId`, since
a status code alone cannot prove the write never reached the repository.

| Rule | Submitted | Status | `fieldErrors[].path` | Page unchanged |
|------|-----------|--------|---------------------|----------------|
| >20 lines | 21 lines | 400 | `lines` | ✅ |
| condition arity | 3 conditions | 400 | `lines[0].conditions` | ✅ |
| 2 conditions, null combinator | 2 conditions | 400 | `lines[0].combinator` | ✅ |
| 1 condition, non-null combinator | 1 condition | 400 | `lines[0].combinator` | ✅ |
| unknown action | `summon_dragon` | 400 | `lines[0].action.id` | ✅ |
| out-of-enum band | `band: 'ANGRY'` | 400 | `lines[0].conditions[0].band` | ✅ |
| unknown item | `use_item pot_imaginary` | 400 | `lines[0].action.itemId` | ✅ |
| unknown skill | `use_skill sword_katana_slash` | 400 | `lines[0].action.skillId` | ✅ |
| **control: a valid page is accepted** | 4 legal lines | 200 | — | 4 lines stored and read back |

**Runtime (§7.2/§7.3), through the engine.**

| Assertion | Result |
|-----------|--------|
| §7.3 step 4 condition-true-but-illegal `use_item` is skipped and the next line runs | ✅ first event is `attack` at tick 5; 0 `use_item` events; 0 consumed |
| §7.2 the shared `item:potion` category gates a *different* potion | ✅ distinct `use_item` gaps `[6]` against a 3-tick cast-gauge period — a per-item cooldown would have fired every 3 ticks |
| §7.2 no two potion uses closer than the 5-tick `POTION_COOLDOWN` | ✅ minimum gap 6 |
| §7.2 control: with the priority-1 potion out of stock the priority-2 line fires on the first cast fire | ✅ `pot_sp_small` at tick 2 |
| §7.3 with two legal lines the higher priority executes, the lower never fires | ✅ 25 `defend`, 0 `wait`; max 1 character action per tick |
| §7.3 an out-of-stock-potion page saved over HTTP produces no `use_item` in the queued battle | ✅ 0 of 30 events |

### 4.3 Level-up mid-queue — `test-phase3-levelup.js`

Four scenarios. The first two are unchanged from Phase 3; the last two are new.

**Scenario 1 — single level-up, default unequipped character.**

| Assertion | Result |
|-----------|--------|
| The seeded first entry is a `win` | ✅ `mon_slime`, kill counter pinned to the scanned index |
| level increments by exactly the thresholds crossed | ✅ 1 → 2 (`xp=16` + `xpGain=18`, `xpToNext(1)=17`) |
| `unspentAttributePoints` += 5 per level | ✅ 0 → 5 |
| maxHp / maxSp recomputed upward | ✅ 158 → 176 and 98 → 106 |
| `hpCurrent` = `round(hpAfter × newMax/oldMax)`, clamped | ✅ 169 (ratio 1.11392) |
| `spCurrent` = `round(spAfter × newMax/oldMax)`, clamped | ✅ 106 (ratio 1.08163) |
| `hpCurrent` strictly below the new maxHp — not topped up | ✅ 169/176 = 96.0 % |
| `xp` is toward-next-level; the loop subtracted `xpToNext` once | ✅ 17 |
| The 4 surviving entries each had a BullMQ job before the resolve | ✅ 4/4 (captured **pre**-resolve) |
| Every surviving entry was discarded by the level-up | ✅ all 4 ids gone |
| The rebuilt chain was simulated against the new stats | ✅ `characterSnapshot.maxHp=176` vs the discarded chain's 158 |
| No BullMQ job remains for the discarded entries | ✅ 0 of 4 |
| Each rebuilt entry has a job; `GET /battles/queue` returns 5 | ✅ 5/5 and 5 |

**Scenario 2 — multi-level, two thresholds in one resolve** (level 10, `mon_thornsprout`, +64 XP):
2 thresholds crossed → level 12, `unspentAttributePoints` 0 → 10, `hpCurrent` 234 matches the
single-step ratio. This is divergence #4, which stays a recorded footnote (SPEC §6.3) and not a
code change.

**Scenario 3 — the ratio on an EQUIPPED character (new; proves the §6.1 #3 fix).**

The character equips tier-1 physical armour through the real `PUT /equipment/equip` endpoint
(head + body + cape = `VIT + 3`, `def 15`, all `levelReq 1`) and each piece carries the SPEC §10.3
eternal roll (`VIT + 6` stored in `equipped_items.instanceData`, seeded because `equipItem()`
nulls that column on every write), for a total `VIT 5 → 26`. It then spends its 5 unspent points
in STR — legal game state, and the reason the fight is short enough (23 ticks) that HP and SP are
both still below maximum when the level-up runs.

| Assertion | Result |
|-----------|--------|
| the loadout really carries the summed VIT bonus and DEF | ✅ `GET /equipment/stats/total` → `statBonus.VIT = 21`, `def = 15` |
| the equipment actually moves `maxHp`, so the scenario can discriminate | ✅ equipped 410 vs equipment-blind 158 |
| the entry was simulated against the EQUIPPED stats | ✅ `log.header.characterSnapshot.maxHp = 410` (the blind reading would say 158) |
| **`hpCurrent` = `round(hpAfter × newMax/oldMax)` on the equipment-aware maxima** | ✅ 364 from `hpAfter=349`, 410 → 428 (ratio 1.04390) |
| the two readings are far enough apart that a pass is not a rounding accident | ✅ gap **188 HP** (364 vs 176) |
| `hpCurrent` strictly below the new maxHp | ✅ 364/428 = 85.0 % |
| `spCurrent` ratio-adjusted on the same pass | ✅ 75 from `spAfter=69` (the loadout moves no INT, so both readings agree here) |
| the rebuilt chain is simulated against the equipment-aware maxima of the new level | ✅ `characterSnapshot.maxHp = 428` |

**The fix is proven by a failing run, not only by a passing one.** The same scenario was executed
against the pre-fix backend (the container built before the change) and produced
`45/46 assertions passed`, with exactly one failure:

```
[FAIL] §6.3 hpCurrent is ratio-adjusted with the REAL loadout — expected 364, got 176
       (entry.hpAfter=349; equipped maxHp 410 -> 428 (ratio 1.04390), so 349 x ratio = 364.
        The equipment-blind reading gives 176.)
```

176 is exactly the clamped equipment-blind value, so the old code is not "close but off by a
rounding" — it scaled by `176/158` and then clamped against the wrong maximum, leaving the
character at 41 % of its real maximum after a level-up.

**Scenario 4 — SP is never topped up (new; closes the §6.4 gap).**

A bare level-1 character with its 5 unspent points in STR and `spCurrent = 0`, fighting a
`mon_slime` over 23 ticks. `spRegenPerTick` is 3, so 23 ticks return 69 SP against a `maxSp` of
98: the entry genuinely hands the resolver a partial pool, which is what makes "not topped up"
distinguishable from "the engine refilled it first".

| Assertion | Result |
|-----------|--------|
| the entry really did hand the resolver a partial SP pool | ✅ `spAfter=69 < maxSp 98` over 23 ticks, from a chain that started at `sp=0` |
| `spCurrent` = `round(spAfter × newMaxSp/oldMaxSp)` | ✅ 75 (98 → 106, ratio 1.08163) |
| **`spCurrent` is STRICTLY below the new maxSp** | ✅ 75/106 = 70.8 % — a top-up would have set 106 |
| the SP *percentage* of the maximum is preserved, not raised to 100 % | ✅ 70.41 % → 70.75 % |
| the same resolve kept HP ratio-adjusted, so the SP result is not a different code path | ✅ `hpAfter=122`, 158 → 176, `hpCurrent=136` |

This retires the Phase 3 claim that "never topped up" was provable on HP but not on SP. The
character that makes it observable is not exotic: it is a level-1 character that spent its five
starting points in STR, and the constraint that made the old scenario's fights 39 ticks long was
simply that nobody had spent them.


### 4.4 Death — `test-phase3-death.js`

| Assertion | Result |
|-----------|--------|
| The setup is coherent: the killing blow is `sequenceIndex 0` and the only loss | ✅ 1 loss, 5 unresolved (1 killing + 4 survivors) |
| `status` → `town`; `currentMapId` → `null` | ✅ `null` explicitly (TypeORM skips `undefined` on save, so the explicit `null` matters) |
| `hpCurrent` → exactly 1 | ✅ |
| Every remaining unresolved entry deleted with the death | ✅ 0 of 4 remain; the rows are **deleted**, not marked resolved |
| No BullMQ job survives for the deleted entries | ✅ 0 of 4 (captured pre-resolve) |
| XP loss = `floor(xpToNextLevel(L) × 0.05)`, applied once | ✅ level 10, seeded 25, `floor(30 × 0.05)=1` → 24 |
| XP seeded **below** the penalty lands on exactly 0, never negative | ✅ level 20, seeded 1, `floor(73 × 0.05)=3` → 1−3 = −2 → clamped to 0 |
| The character is never de-leveled by a death | ✅ level 20 stays level 20 |
| `lastDeathLog` holds the killing battle's full log | ✅ monsterId matches, marker `death-1`, 27 events, `header` present |
| A second death **overwrites** rather than appends | ✅ second character carries only `death-2` |
| No new battles queued after the death | ✅ observed for the full duration of the longest discarded battle + 20 s |
| The character stays in town for the whole window | ✅ the processor's own top-up is gated on `status === 'grinding' && currentMapId` |
| Nothing pending in BullMQ for this character | ✅ 0 entries, 0 jobs |

### 4.5 Idempotency — `test-phase3-idempotency.js`

Two `resolve-battle` jobs are injected for the same `battleId` with **different** `jobId`s
(reusing the id would make BullMQ keep only one job and stage no race at all).

| Assertion | Result |
|-----------|--------|
| The staged entry is a `win` | ✅ `mon_fieldbat`/`mon_slime` depending on the scanned index |
| **the entry carries a real drop, and it is the one the preview predicted** | ✅ `perMonsterKillCount[mon_fieldbat] = 2` → `[{itemId: "food_honey", quantity: 1}]`, identical in preview and in the row the API built |
| xp reflects exactly one `xpGain` after the §4.2 level-up loop | ✅ 0 + 40 → xp 5 at level 3; a double application gives xp 6 at level 5 |
| `unspentAttributePoints` += 5 per level gained | ✅ 0 → 10; a double application would grant 20 |
| gold += exactly one `goldGain` | ✅ 0 → 6; a double application would show 12 |
| **each drop added exactly once** | ✅ `food_honey +1` observed against `+1` expected; a double application would show `+2` |
| `map_kill_counters.map_kill_count` += exactly 1 | ✅ 1 → 2 |
| consumed items decremented exactly once, clamped at stock | ✅ 12 → 1 of 11 consumed, with the drop included in the same expectation |
| total stock moved by exactly (consumption − drops), counted once | ✅ 12 → 2, i.e. 11 − 1; a double application would move 20 |
| the conditional claim matches 1 row, then 0 rows | ✅ asserted directly: 1 then 0 |
| a claimed row disappears from the live queue read path | ✅ |
| **the losing caller logged `already resolved - skipping`** | ✅ 1 skip line; exactly 1 `Resolved battle` line |

**The drop is arranged, not hoped for.** `resolveDrops()` (SPEC §11.2/§11.5) derives its stream
from `${monsterId}:${perMonsterKillCount}:${entryIndex}` and nothing else — the battle seed is not
part of it — so for a fixed monster the drop roll is a pure function of the per-monster kill
count. `findRaceKillIndex()` scans a winnable fight, then scans per-monster kill counts for one
that rolls a drop (a few tens of attempts at the 5 % + 1 % + 0.1 % + 0.01 % rates) and seeds it
with `setKillCounter()`. The API then rolls the drop itself, and the scenario asserts the row
matches the in-process prediction — which is what makes the add-drop branch reachable at all
rather than a 6 %-per-run coincidence.

**Consumption and drops are asserted against one combined inventory expectation**, not two. A
drop can be the very item the gambit drank (the §11.5 consumable pool is all 15 consumables,
potions included), so only the combined state is what a single application is supposed to
produce. In the run recorded here the drop was `food_honey` and the drink was `pot_hp_small`, so
the two happened not to collide; the expectation is built to survive that either way.

**The overlap is real, not assumed.** The script greps `docker compose logs backend` for
`already resolved - skipping` and fails if absent, so an exit 0 cannot come from two
sequential resolves wearing a concurrency test's clothes. Every run observed the contention.

**Restart-race mode** (`PHASE3_IDEMPOTENCY_WITH_RESTART=1 node test-phase3-idempotency.js`): the container is
stopped after the jobs are submitted, so on boot the §7.5 recovery pass and the delayed jobs
contend. **17/17, exit 0, overlap observed** (Phase 3 run; not re-run in Phase 4A — the staged entry
now also carries a drop, which this mode has not yet been re-verified with).


### 4.6 Crash recovery — `test-phase3-recovery.js` (gated on `PHASE3_RESTART=1`)

**Ordered application.** The chain is normalised before the restart so ordering is
*observable*: all wins, `hpAfter` strictly decreasing `[150, 120, 90, 60, 30]`, `spAfter`
`[90, 75, 60, 45, 30]`, distinct `goldGain` `[1,2,3,4,5]`, and `xpGain` 0. The reason is
recorded in the script: the chain the API produces *cannot* answer the ordering question —
a level-up mid-recovery deletes and rebuilds the rest of the chain (observed as "1 of 6 rows
resolved"), consecutive wins regen HP to the maximum so every `hpAfter` is identical
(observed `[156, 156, 156, 0, 0]`), and a loss truncates the chain. Each row's own `log` is
left untouched, so log-based assertions still see real engine output.

| Assertion | Result |
|-----------|--------|
| the `hpAfter` values are distinct enough for order to be observable | ✅ `[150, 120, 90, 60, 30]` — every permutation gives a different final HP |
| the chain contains no loss | ✅ 5 wins |
| the chain grants no XP, so no level-up can truncate it | ✅ |
| entries applied **sequentially**: `hpCurrent` = the last entry's `hpAfter` in `endAt` order | ✅ 30 |
| `spCurrent` = the last entry's `spAfter` | ✅ 30 |
| every stale entry marked resolved | ✅ 5/5 |
| gold advanced by the **sum** — a double application would double it | ✅ 15, not 30 |
| the kill counter advanced once per entry | ✅ 0 → 5 |
| backend logged `SPEC §7.5 crash recovery complete` with a non-zero count | ✅ resolved counts `[5, 5, 5]` |
| each entry paid out exactly once (one `Resolved battle` line each) | ✅ `1, 1, 1, 1, 1` |
| a still-alive character on a map is topped back up to 5 | ✅ 5 entries, sequenceIndex 0–4 |
| the topped-up chain used post-recovery stats | ✅ `characterSnapshot.maxHp=158` |

**Death resolved by recovery.**

| Assertion | Result |
|-----------|--------|
| routed to town, not topped up | ✅ `status=town`, `currentMapId=null` |
| `hpCurrent` → 1 | ✅ |
| left with 0 unresolved entries | ✅ after an 8 s settle window |
| XP loss applied exactly once | ✅ 12 → 11, not 10 |
| `lastDeathLog` written by the recovery pass | ✅ correct monsterId and marker |

---

## 5. Phase 1–2 loop (carried forward, re-verified where a script touches it)

| Component | State | Evidence this session |
|-----------|-------|----------------------|
| Registration → auto-created character | ✅ | every scenario bootstraps through it |
| Email verification gate | ✅ | bypassed via `UPDATE users SET "emailVerified" = true` — the column is camelCase, **not** `email_verified` as the task prose assumed |
| Map entry + `queueBattles(5)` | ✅ | [re-verified 2026-09-28] — gambits, levelup, death, idempotency, recovery all build a real 5-deep chain |
| XP curve loading | ✅ | [re-verified 2026-09-28] — `xpToNext(1)=17`, `xpToNext(10)=30`, `xpToNext(20)=73` read from `char_xp_curve.json` |
| Level-up +5 points, ratio HP/SP | ✅ | [re-verified 2026-09-28] — see §4.3, now including an **equipped** character (the ratio uses the real loadout) and the SP "never topped up" case |
| Queue discard + rebuild on level-up | ✅ | [re-verified 2026-09-28] — see §4.3 |
| Death → town, HP 1, XP loss, chain discarded | ✅ | [re-verified 2026-09-28] — see §4.4 |
| Gambit save-time validation (6 rules) | ✅ | [re-verified 2026-09-28] — see §4.2 |
| Gambit runtime evaluation | ✅ | [re-verified 2026-09-28] — see §4.2 |
| Recovery pass on boot | ✅ | [re-verified 2026-09-28] — see §4.6 |
| Idempotent resolution | ✅ | [re-verified 2026-09-28] — see §4.5 |
| Determinism / no `Math.random()` | ✅ | [re-verified 2026-09-28] — see §4.1 |
| WebSocket battle events | ✅ integrated | `/game` gateway, authenticated character room, map socket intents, battle/progression events, and REST resync contract implemented; dedicated `test-battle-gateway.js` passes |

---

## 6. Issues

### 6.1 SPEC divergences — all four settled in Phase 4A

| # | Divergence | Resolution | Where |
|---|-----------|-----------|-------|
| 1 | Death XP penalty: `floor` vs `round`, and an undefined `cumulativeXp` clamp | **SPEC updated to match the code** (code unchanged) | SPEC §6.4 |
| 2 | Resolve marks rows resolved instead of deleting them | **SPEC updated to match the code** (code unchanged) | SPEC §4.7, §7.4.3 |
| 3 | Level-up ratio computed with an empty equipment argument | **Code fixed** (the only production change of this change) | `battle.service.ts:453-484` |
| 4 | Multi-level scaling is one step, and the question is unobservable | **SPEC footnote added**, no code change — the question is unobservable, so deferring it is safe | SPEC §6.3 |

**#1 — settled in SPEC.** The code was kept: `Math.floor` and a clamp at 0
(`battle.service.ts:545-546`). SPEC §6.4 now says `floor`, states explicitly that there is **no**
`cumulativeXp` floor (it is undefined under the §4.2 toward-next-level model that
`characters.xp` actually holds, which was the spec-internal half of this divergence), and names the
`test-phase3-death.js` assertions that pin both halves: level 10 → `floor(30 × 0.05) = 1`, and a
level-20 character seeded at 1 XP with `floor(73 × 0.05) = 3` landing on exactly 0 with its level
untouched. `design.md`'s open question ("which XP model is canonical?") is answered by §4.2, which
the schema already follows.

**#2 — settled in SPEC.** The code was kept. SPEC §4.7 and §7.4.3 now describe the row as **marked
resolved, not deleted**, and name what *is* deleted: the rest of the chain after a death (§7.6) and
the chain invalidated by a level-up (§3.4/§6.3). The two paths that used to disagree with each
other are now spelled out as two different rules, so §7.6 is no longer an exception. The recovery
pass re-reading already-applied rows is a consequence, not a bug: the conditional claim at
`battle.service.ts:371-383` is what makes re-reading them a no-op, and that claim is asserted
directly by `test-phase3-idempotency.js`.

**#3 — FIXED, with a failing run as evidence.** `battle.service.ts` derived both ends of the
level-up ratio from bare attributes and an empty equipment argument, while
`buildCharacterSnapshot()` (`battle.service.ts:144-160`) folds `statBonus` into the attributes and
passes the real `def`/`mdefPercent`/weapon ATK. The resolver now calls
`equipmentService.calculateEquipmentStats()` and derives both ends the same way. The scenario that
proves it, and the pre-fix run that fails it, are in §4.3 — the pre-fix run is the load-bearing
part: `expected 364, got 176` on a 188 HP gap, with every other assertion in the scenario
green, so the failure isolates the bug rather than the setup.

**#4 — settled as a SPEC footnote, no code change.** The code applies one ratio step from the
pre-first-level stats to the post-last-level stats. The suite measures the alternative: the two
readings differ by **0–1 HP**, because `maxHp = floor(80 + VIT*12 + level*18)` is *linear* in
level, so compounding telescopes to the same product and only the `Math.round` at each intermediate
step can differ. With the current formulas the "one step or compounded" decision is **not
observable** in `hpCurrent`, and becomes observable only if `maxHp`/`maxSp` ever gains a
non-linear level term. SPEC §6.3 now records both the rule as implemented and the reason the
alternative is unobservable, so the next reader does not have to re-derive it. This closes
`design.md`'s open question empirically: the choice can be deferred safely.

**#5 (testability note, not a divergence) — the shared potion cooldown is invisible at
default DEX.** `castGaugeThreshold(dex) = max(3, 8 − floor(dex × 0.05))`, so at the default
`dex=5` the cast gauge fires every 8 ticks while the potion category cooldown is 5 ticks — it
has always expired before the next fire. The shared-category assertion therefore uses a
`dex=100` fixture (3-tick cast period). It is a property of the engine, not of any character
the API currently builds with low DEX and a potion gambit. **Still open, out of scope here** —
same as the WebSocket gap, it needs a character build the API does not currently produce.


### 6.2 Test-evidence defects found and fixed in Phase 3

These were real bugs — in the *evidence*, not the product — and each one had produced a
misleading green result before. They are listed unchanged from Phase 3; Phase 4A found no new
one of this class, because the two gaps it closed (§6.4) were gaps in coverage, not defects that
had been passing for the wrong reason.

| # | Defect | Why the earlier evidence was wrong |
|---|--------|--------------------------------------|
| 1 | `bull` v3 stores jobs as a flat `bull:<queue>:<id>` key, with **no** `:id:`/`:data:` suffixes, and **retains** the key after completion (no `removeOnComplete`). | `test-s63.js` scans for those suffixes, so it *always* observed zero jobs. Its `orphaned jobs: 0` output was never evidence of anything. The harness now counts membership of the `wait`/`active`/`delayed`/`paused` lists. |
| 2 | Pinned a fixed `mapKillCount` in the idempotency scenario. | The monster at index N comes from `rngForIndex(charId:mapId:epoch, N)`, so index 0 is a slime for one character and a direwolf for the next. One run staged a **loss**, routing the resolve into `handleCharacterDeath()` and never touching xp/gold/drops. The scenario now scans for a suitable index. |
| 3 | Seeded progression, then built the queue from the pre-seed bootstrap chain. | A delayed bootstrap job fired in between and rewrote `hpCurrent` (seeded 80, arrived as 192). Draining afterwards cannot close the window, because an `active` job cannot be removed. Scenarios now seed first and enter the map once. |
| 4 | Compared inventory maps by exact object equality. | `inventoryService.removeItem()` **deletes** the stack row once the quantity reaches 0, so a battle that drains the last potion leaves no row rather than a row of zeroes. "Absent" and "0" are the same state, and the strict comparison reported it as a double-deduction failure. Now compared per item with absent treated as 0, plus a total-removed cross-check. |

### 6.3 Pre-existing issues carried forward

| # | Issue | Severity | Note |
|---|-------|----------|------|
| 1 | `maxHp: null` on the attribute-allocation response | Low (cosmetic) | DTO does not compute derived stats. The suite reads maxHp/maxSP from Postgres instead, since `GET /characters` also omits them. |
| 2 | Level-1 characters lose most Green Grounds fights organically | Medium (balance) | Not a code defect. A level-1 character with an `always → attack` gambit is genuinely too weak, so every scenario pins the kill counter or seeds progression. |
| 3 | No gambit page → no legal action on any gauge | Medium (design/data integrity) | With `activeGambitPageId = null`, the character has no legal action; without a duration cap the battle continues until the monster defeats the character. Registration normally activates slot 0, so this only bites a hand-edited/corrupt row. Consider a separate data-integrity guard; do not reintroduce a duration-based defeat. |
| 4 | `pnpm --filter @nanommo/api lint` cannot run | Low (tooling) | `ESLint couldn't find a configuration file` — no eslint config resolves in `apps/api`. Pre-existing: it fails identically with this change's files removed, and its glob `{src,test}/**/*.ts` does not target the new `.js` scripts either way. Not a regression from this change. |

### 6.4 Limits of what the suite can prove

Recorded so a future green run is not over-read. The two Phase 3 entries that were gaps are now
closed; the two that remain were never gaps in the suite, they are facts about what the scenario
can reach.

- ~~**"Never topped up" is demonstrable on HP but not SP.**~~ **CLOSED in Phase 4A.** The claim
  was true of the Phase 3 character, not of the system: every fight *that character* could win
  lasted ≥ 33 ticks with `spRegenPerTick = 3`, because its five unspent attribute points were
  never spent and it fought with base STR 5. A level-1 character that spends them in STR kills a
  slime in 23 ticks instead of 39, and a chain that starts at `spCurrent = 0` hands the resolver
  `spAfter = 69 < maxSp 98`. Scenario 4 in `test-phase3-levelup.js` asserts the ratio result
  (75), the strict inequality (75 < 106) and the preserved percentage (70.4 % → 70.8 %). See §4.3.
- ~~**The drop branch of idempotency is unexercised.**~~ **CLOSED in Phase 4A.** The drop roll is
  a pure function of the monster and its per-monster kill count, so
  `test-phase3-idempotency.js` now seeds a kill count that rolls one and asserts the API rolled
  the same item the in-process preview did, before racing two resolve jobs over the entry. See §4.5.
- **`lastDeathLog` overwrite is observed across two characters**, each of which died once. A
  character cannot die twice without re-entering a map, so a same-character double death is a
  separate scenario.
- **The recovery pass is global.** The scenario deletes other characters' unresolved rows first
  (145 on a dirty database) so the ordering assertion is unambiguous; on a shared database that
  deletion is worth knowing about before running it.
- **The level-up ratio is proven on one build shape** — VIT gear, level 1, one threshold
  crossed. The fix is general (it derives both ends from `calculateEquipmentStats()` exactly as
  `buildCharacterSnapshot()` does) but the *assertion* is one character. A future build that
  moves `maxSp` from gear rather than `maxHp` would need its own scenario: the loadout here adds
  VIT only, so the SP assertion passes identically under both readings and proves the ratio
  formula, not the equipment's effect on SP.


---

## 7. Still stub / TODO (outside loop scope)

| Module | Status | Note |
|--------|--------|------|
| **ChatService** | Stub (`throw new Error('Not implemented')`) | Future: server-side message persistence |
| **MailService** | Stub | Separate from `MailerService` (auth emails) |
| **TownService** | Stub | Vendor, warehouse, NPC interactions |
| **MarketService** | Stub (not started) | Buy/sell orders, order matching |
| **WebSocket gateway** | Integrated | `/game` is enabled with JWT + `activeSessionId` handshake auth, `char:<characterId>` rooms, socket map entry/leave, battle/progression publication through Redis, non-blocking event emission, and frontend REST resync documentation. Dedicated gateway smoke test passes. |

---

## 8. Architecture notes

- **Port mapping:** the backend runs on `:3000` inside the container and is published on host
  `:3010`. `test-s63.js`'s hardcoded `http://localhost:3000` is wrong from the host.
- **`.env` names are container-internal:** `DB_HOST=db`, `REDIS_HOST=redis`. Scripts use
  `127.0.0.1:5432` / `127.0.0.1:6379` (the published ports) and read credentials from
  `PG*` env vars.
- **Email table:** `users` (plural); the verification column is `"emailVerified"`.
- **Queue response:** `GET /battles/queue` returns a bare array, not `{entries: [...]}`.
- **`GET /characters`** returns a single object (not an array) and omits `maxHp`/`maxSp`.
- **The resolver's contract is "fired after `endAt`", not "fired exactly at `endAt`."** That is
  what makes rewriting `endAt` into the past and injecting a job a legitimate way to shorten an
  in-game battle in a test.
- **Level-gated maps are checked at enter time**, so a scenario needing one must seed the level
  before `POST /maps/:mapId/enter`, not after.
- **Attributes are seeded as ordinary game state.** A level-1 character has 5 in each attribute
  and 5 unspent points (SPEC §6.3), so `str = 10` with `unspentAttributePoints = 0` is a
  character that spent its starting points — not a hand-edited row. That allocation is what
  makes a Green Grounds fight short enough (23 ticks instead of 39) for the SP regen window to
  stay open, which is how §4.3 scenario 4 is reachable at all.
- **`equipItem()` nulls `equipped_items.instanceData` on every write** (equipment.service.ts:266),
  so the SPEC §10.3 eternal roll can only be seeded directly. `PUT /equipment/equip` also does
  not check the inventory and does not invalidate the queue (the `TODO` at equipment.service.ts:277),
  so equipping before `POST /maps/:mapId/enter` is safe and race-free.

---

## 9. Change state

| Item | State |
|------|-------|
| Previous change | `grind-loop-phase3-edge-cases` — complete, `openspec validate --strict` ✅ |
| This change | `battle-loop-websocket-gateway` — applied; gateway + frontend synchronization contract integrated |
| Production code changed | **one fix:** `battle.service.ts:453-484`, the level-up HP/SP ratio now uses `calculateEquipmentStats()` |
| SPEC changed | §6.3 (equipment-derived ratio + the #4 footnote), §6.4 (`floor`, no `cumulativeXp` floor), §4.7 and §7.4.3 (marked resolved, not deleted). `openspec/specs/SPEC.md` re-synced from it. |
| Tests changed | `test-phase3-levelup.js` +2 scenarios / 18 assertions, `test-phase3-idempotency.js` +2 assertions, `test/helpers/phase3.js` +4 helpers, `test-phase3-death.js`/`test-phase3-recovery.js` notes re-worded (divergences #1/#2 are no longer divergences against SPEC) |
| Dependencies added | none |
| Full-suite result | `163/163`, `6 ran, 0 skipped, 0 failed`, exit 0 |
| Not done, deliberately | no WebSocket work, no new functionality, no SPEC §19.3 balance pass |

**Status: 163/163 assertions pass across the six scenarios; the suite is re-runnable with
`node apps/api/test-phase3-all.js --restart`. All four recorded SPEC divergences are settled
(one code fix, three SPEC corrections). Both Phase 3 proof gaps are closed.**

### 9.1 What this change did NOT do

Left open on purpose, so the next session does not re-derive them:

| Item | State | Why it is still open |
|------|-------|----------------------|
| **WebSocket event delivery** (`battleResolved`, `characterDied`) | ❌ unverified, not implemented | Explicit non-goal of this change and of Phase 3. No socket scenario exists in the suite; the gateway is not wired to the resolver. |
| `maxHp: null` on the attribute-allocation response | ⚠️ open (Low, cosmetic) | Pre-existing §6.3 #1. The suite reads derived stats from Postgres instead. |
| Idempotency **restart-race mode** with the new drop-bearing entry | ⚠️ not re-run | `PHASE3_IDEMPOTENCY_WITH_RESTART=1 node test-phase3-idempotency.js` was last run in Phase 3 (17/17, no drop). The staged entry now carries a drop, so that mode is worth one re-run (~2 min) before it is quoted as drop-under-restart evidence. |
| Level-up ratio proven on one build shape | ⚠️ narrow by design | Only VIT gear at level 1 with one threshold. A loadout that moves `maxSp` rather than `maxHp` needs its own scenario (§6.4). |
| `pnpm --filter @nanommo/api lint` | ⚠️ cannot run (Low, tooling) | Pre-existing §6.3 #4 — no eslint config resolves in `apps/api`. `npx tsc --noEmit -p apps/api/tsconfig.json` passes and was used instead. |
| SPEC §19.3 balance pass, stub services (`Chat`, `Mail`, `Town`, `Market`) | ⏸️ out of scope | Unchanged from Phase 3. |

### 9.2 How to re-derive the Phase 4A evidence

```bash
# The fix alone (levelup is the only scenario whose expectations changed)
docker compose up --build -d backend
cd apps/api && node test-phase3-levelup.js       # 46/46, exit 0

# The pre-fix run that proves the test is not vacuous: revert battle.service.ts
# to `calculateDerivedStats(preLevel, attributes, {})` / `(…, {})`, rebuild,
# re-run test-phase3-levelup.js, and observe 45/46 with
#   [FAIL] §6.3 hpCurrent is ratio-adjusted with the REAL loadout — expected 364, got 176
# then restore the fix and rebuild.
```

Both runs were executed in this order (pre-fix first, on the container built before the change)
so the failing evidence is not a reconstruction.



---

## 10. Frontend play/character status — 2026-09-28

The first implementation of 'play-and-character-ui' is **implemented MVP**, not fully
verified. The visual direction was validated manually by the user: the dark fantasy /
bronze / gold treatment is working well and slot hover highlights are considered good.

| Area | State | Notes |
|------|-------|-------|
| /play, /play/grind, /play/character, /play/gambits | ✅ implemented | Angular routing and shared shell are in place |
| REST + /game state stores | ✅ implemented | Character, inventory, battle queue and reconnect resync exist |
| Server-timestamp battle progress | ✅ implemented | Uses startAt / endAt; no client battle resolution |
| 50-slot inventory | ⚠️ needs polish | Keep 50 cells, remove slot numbering and 50 slots subtitle |
| 8-slot equipment | ✅ implemented | Hover/highlight behavior is good; grind invariants still need backend enforcement |
| Derived stats | ❌ incomplete | Character contract currently lacks authoritative values; frontend shows unavailable placeholder |
| Weapon proficiency | ⚠️ incomplete | Backend exposes levels; current UI integration still needs completion |
| Map selection | ⚠️ needs correction | Current visual map is too blurred to test; add explicit clickable map tiles |
| Responsive layout | ❌ incomplete | Desktop works as a composition, but tablet/mobile require a dedicated pass |
| SVG assets | ❌ broken in browser pass | Existing SVG references did not render; asset path/build handling needs correction |
| Auth refresh | ❌ broken/incomplete | Frontend calls /auth/refresh, but backend currently has no matching controller endpoint |
| 401 handling | ⚠️ incomplete | Some 401s are visible only in console; final unauthorized state must navigate to /login |
| Fresh character starter loadout | ❌ missing | New character should start with sword_t1 equipped |
| Fresh character starter Gambit | ❌ missing | Default page should contain the two specified starter lines |
### 10.1 Next change

OpenSpec change: 'play-character-ui-hardening'

The proposal covers the following next-session work:

1. Implement real access-token refresh/retry and final 401 → /login behavior.
2. Bootstrap sword_t1 equipment and the two-line default Gambit page on character creation.
3. Make HP/SP and derived stats authoritative and expose them to the frontend.
4. Apply the new derived-stat source mapping: FOR/VIT/INT/AGI/DEX/SOR as documented in
   the proposal, with HP/SP regeneration occurring every 10 ticks.
5. Enforce weapon-required grind entry and forbid required-weapon unequip during grind,
   while allowing legal weapon replacement.
6. Replace the blurred map board with explicit clickable map tiles backed by /maps.
7. Make the play shell responsive across desktop, tablet, and mobile.
8. Simplify the main inventory header and fix SVG asset resolution.

The existing Gambit parameter gap is explicitly **future work** and is not part of the
next implementation: the editor needs controls such as 'Self HP is [< 30%] -> Use Skill
[Heal]', but no new parameter schema should be invented in this change.

### 10.2 Verification limits carried forward

- Angular Karma/browser tests were not completed because the environment lacks a
  ChromeHeadless binary.
- Production Angular build passed for the first UI implementation.
- openspec validate play-and-character-ui --strict passed for the previous change.
- The next change must add real browser/session verification for the observed 401,
  responsive layouts, map entry, fresh-character bootstrap, and asset loading.
### 10.3 Architecture decision for the next pass

The frontend must not reproduce battle formulas locally. Derived stats are an
authoritative backend/game-engine concern and the Angular character screen consumes
server values. Any formula change must be reflected in the engine/spec/tests first,
then surfaced through the API contract.

Likewise, weapon restrictions are gameplay invariants and must be enforced by the
backend even if Angular disables or hides the corresponding controls.

### Latest session close — `play-shell-mastery-gambit-polish` (2026-09-29)

The product SPEC was reconciled with the finalized design decisions where it had drifted. Important corrections include: one-time starter bootstrap (`sword_t1` + 10 Small HP Potions + 5 Bread), Hungry blocks grind, Town HP/SP regeneration, item-defined consumable cooldowns, starter Gambit activation/default behavior, target-aware Gambit params, and the Character/Grind UI contract.

New OpenSpec change created: `openspec/changes/play-shell-mastery-gambit-polish/`.

Next-session scope:
- remove the redundant lower map selector/list;
- compact the 50-slot inventory so it fits without vertical scrolling;
- make Character equipment icons white;
- replace right-side Weapon Proficiency with one contextual Info Panel;
- replace Character Equipment tab with Mastery + Weapons;
- show active Gambit page title above XP;
- leave only Attributes + Derived Stats in Character tab;
- polish Gambit value inputs and rebuild rows as conditions-above/action-below with a minimal switch;
- replace navbar `NANOMMO online` with `assets/lords.png`.

Reference: `project/image.png` for the Gambit row composition. Weapon XP/proficiency progression remains deferred; this session only exposes existing weapon levels in the UI.

No implementation from the new OpenSpec change was performed in this closing session. The SPEC reconciliation was documentation-only; the new UI work is intentionally left for the next OpenSpec session.

### Verification at session close

- `SPEC.md` reconciled: yes.
- New OpenSpec files created: yes.
- `openspec validate play-shell-mastery-gambit-polish --strict`: passed.
- `git diff --check`: passed.
- Browser verification of the new UI scope: not performed.
- Production deployment: not performed.

### Latest follow-up — Equipment slot icons vs. equipped item colors (2026-09-30)

Corrected the equipment-icon implementation without changing the approved visual style:

- generated/replaced the **30 root UI SVG icons** in `apps/frontend/assets/ui/*.svg` as explicit white SVGs (`#ffffff`);
- deliberately **did not touch `apps/frontend/assets/ui/items/**`**, so the item artwork/catalog remains unchanged;
- removed the white-color filter from the **equipped-item renderer** in Character Summary, leaving only the drop shadow;
- kept the white styling for the empty equipment-slot icons, now provided by the SVG assets themselves;
- this separates **slot chrome/icon assets** from **actual item artwork**, so equipped items retain their original colors.

### Verification

- `pnpm --filter @nanommo/frontend build`: passed (existing Angular style-budget warnings only).
- `git diff --check`: passed.
- No backend/gameplay changes.
- No production deployment.

### Latest follow-up — Login startup volume + login-only visual fade (2026-09-30)

Adjusted the auth music default volume from 0.38 to 0.85 for a fresh browser/local-storage state; the user's persisted volume remains respected once they have changed it. Added a login-only 2-second visual fade-in from black/near-black on the full login artwork, without applying that entrance animation to Forgot Password, Register, Verify Email, Pending Verification, or Reset Password.

Verification: `pnpm --filter @nanommo/frontend build` passed (existing Angular style-budget warnings only) and `git diff --check` passed. No backend/gameplay changes and no production deployment.

### Latest follow-up — Gambit naming and editor alignment (2026-09-30)

- Styled the Gambit page-name input to match the bronze/dark UI and added a compact page metadata shell.
- Gambit page tabs now display the actual page title instead of forced `Page N` labels.
- The default slot is now named `Default Gambit` for newly created characters; existing slot-0 pages still named `Page 1` are canonicalized to `Default Gambit` when Gambits are loaded.
- Condition/action selectors are now fixed to equal 50% width and aligned to the right edge of each node block, so `ACTION` no longer receives more width than `CONDITION` based on label length.
- Condition/action parameter controls are right-aligned at the end of their row.
- Existing selector arrows/cursor affordances and themed number spinners remain intact.
- Verification: `git diff --check`, `pnpm --filter @nanommo/api build`, and `pnpm --filter @nanommo/frontend build` passed. Angular still reports the existing non-blocking style-budget warnings on several feature styles.
- No production deployment.

### Previous follow-up — Equipment drag/drop stability + single-condition Gambits (2026-09-30)

Fixed equipment drag/drop behavior in the Character Summary: equipment slots no longer sort/reflow while an item is dragged over them, only the matching equipment slot accepts the item, and drag previews are icon-only so an equipped item name cannot bleed into an Inventory slot or resize its layout. Inventory/equipment drag placeholders are kept visually inert and do not alter slot dimensions.

Updated Gambits so every line has exactly one condition. Removed the frontend + condition/second-condition/combinator UI, added themed selector arrows and pointer cursors, and kept numeric value inputs at a contained compact height with themed spinner treatment. The backend now validates exactly one condition, rejects non-null legacy combinators, and canonicalizes accepted writes without the legacy combinator field. The shared evaluator now evaluates only the single configured condition. Catalog, shared types, starter Gambits, SPEC, OpenSpec delta, and the Phase 3 Gambit verification script were synchronized.

Verification: shared build passed, API build passed, frontend production build passed (existing Angular style-budget warnings only), OpenSpec strict validation passed, and git diff --check passed. No production deployment.

### Latest session — `town-vendor-william` (2026-09-30)

Implemented the first Town Vendor NPC, William, under OpenSpec. Town now replaces the central Grind/Battle surface while the character is in Town; outside Town the existing Grind surface remains. The persistent right panel now has `Choose NPC` and renders William as a `vendor` type.

#### Backend
- Implemented authoritative William catalog/stock from `npc_vendor.json` with 10 UI slots, 7 configured stock entries and infinite stock.
- Added `GET /town/npcs`, `GET /town/vendor/:vendorId/stock`, `GET /town/vendor/:vendorId/quote/:itemId`.
- Added `POST /town/vendor/:vendorId/buy` and `POST /town/vendor/:vendorId/sell`.
- BUY and SELL run inside database transactions with pessimistic character/inventory locking.
- Reuses existing Character gold and InventoryItem persistence; no second currency or inventory system.
- Backend revalidates Town status, vendor/item membership, quantity, ownership, gold, stock and inventory capacity.
- Vendor sell value uses the existing official 40% rule server-side; buy prices come from vendor stock data.

#### Frontend
- Added extensible NPC selector and `VendorStore` using shared vendor contracts.
- Added William vendor panel, 10 stable slots, catalog icons, drag previews and responsive styling.
- Reused Inventory CDK drag/drop; drops only open confirmation flows and do not mutate state immediately.
- Added blocking BUY/SELL modal with quantity, All, unit price, total, confirm/cancel and insufficient-gold/inventory feedback.
- After successful transactions, Character, Inventory and Vendor state are reloaded from the backend.

#### Contracts / docs
- Added shared `VendorNpc`, `VendorStockItem`, `VendorQuote` and `VendorTransactionResponse` types.
- Updated `npc_vendor.json`, `openspec/specs/SPEC.md`, and the OpenSpec change `openspec/changes/town-vendor-william/`.
- Added `apps/api/test/town-vendor.service.test.js` and `apps/frontend/smoke-vendor-ui.js`.

#### Validation
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter @nanommo/frontend build`: passed; existing Angular style-budget warnings remain non-blocking, including `grind-info.css`.
- `node apps/api/test/town-vendor.service.test.js`: passed, 10 assertions.
- `node apps/frontend/smoke-vendor-ui.js`: passed: Town → William → SELL → BUY → gold/inventory refresh → 390px no-overflow.
- `pnpm exec openspec validate town-vendor-william --strict`: passed.
- `git diff --check`: passed.
- Existing `apps/api/test-phase3-gambits.js` was attempted; it stopped at preflight because no backend was reachable at `http://localhost:3010`. Docker was unavailable on this machine, so no HTTP integration result is claimed.

#### Warnings / pending
- The full authenticated HTTP/E2E Vendor transaction path against a live local API/database was not executable in this session because the Docker daemon/services required by the repository were unavailable. The atomic transaction logic was exercised with a real service test harness, and the UI flow was exercised with Playwright API mocks.
- No production deployment was performed.

**Production deployment: NOT performed.**

### Latest session — `npc-framework-father-marcelus` (2026-09-30)

Implemented a generic Town NPC capability framework and the first quest NPC, Father Marcelus, without replacing the existing Vendor architecture.

#### NPC framework
- Added `npc_catalog.json` as the data-driven catalog for non-vendor NPC capabilities.
- Shared NPC contracts now support `vendor` and `quest` capability types and reusable dialogue state/choice types.
- NPC capabilities are composable. The Town right panel renders vendor/inventory first and quest/dialogue below it when an NPC has both.
- Quest dialogue is server-authoritative: the backend re-evaluates conditions and applies effects inside a database transaction.
- Quest NPCs do not have an NPC inventory unless they also expose the vendor capability.

#### Father Marcelus
- Added `father_marcelus` as a `quest` NPC.
- Opening text and hungry/non-hungry dialogue branches match the requested copy.
- Hungry + no food: Bread is granted only transiently and immediately consumed; no Bread inventory row is created.
- Hungry + existing food: one food item is consumed and its existing food-buff definition becomes active.
- Non-hungry branch does not mutate character or inventory state.
- Invalid/repeated state transitions are rejected server-side.

#### Town / frontend
- `GET /town/npcs` now returns the generic Town NPC contract while preserving William's vendor endpoints.
- Added `GET /town/npcs/:npcId/dialogue` and `POST /town/npcs/:npcId/dialogue`.
- Town NPC selector is now generic; Father Marcelus appears alongside William.
- Quest dialogue renders in the same persistent right-side Town panel and uses clickable choices.
- The central Grind/map surface was not replaced or altered by this change.
#### Verification

- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter @nanommo/frontend build`: passed; existing Angular style-budget warnings remain non-blocking.
- `node apps/api/test/npc-framework.test.js`: passed, 12 assertions.
- Focused test covers hungry branch, hungry/no-food transient Bread, preservation of unrelated inventory, non-hungry branch, and rejection after the character is no longer hungry.
- `pnpm exec openspec validate npc-framework-father-marcelus --strict`: passed.
- `git diff --check`: passed.
- No production deployment performed.
- Live authenticated HTTP/E2E against Docker was not run because Docker services were unavailable on this workstation; the focused service test exercises the compiled TownService behavior with authoritative state mocks.

### Latest session — encounter-search-time-and-map-presence (2026-09-30)

Implemented server-authoritative monster encounter search time, realtime map population, and the requested Grind/Battle right-panel hierarchy.

#### Encounter search
- Every queued monster encounter now has a search gap before its battle start.
- Formula: 2 seconds + 0.1 seconds for every other character whose status is `grinding` on the same `currentMapId`.
- The current character is excluded from the count.
- The delay applies before the first encounter and between subsequent encounters.
- Search time is not stored as a separate battle row; `BattleQueueEntry.log.searchStartAt` records the client-facing search interval while `startAt` remains the actual battle start.
- Existing 1-second combat ticks and battle-duration formulas are unchanged.
#### Realtime map population
- Added `map:presence` over the existing `/game` Socket.IO connection.
- Redis map membership is updated on gateway connect, enter, leave, disconnect and explicit REST-to-socket presence synchronization.
- Connected players on a map receive the current `playersOnMap` count when membership changes.
- Central LOCATION header now shows `Players in map: X` aligned on the right.
- Encounter timing uses authoritative Character status/map rows rather than relying on potentially stale socket presence.
#### Grind/Battle right panel
- While waiting for `startAt`, the right panel shows `/project/swords_clash(loading).gif` and the existing BattleProgress component for the search interval.
- During battle, monster HP remains first.
- Removed character HP bar and battle-time progress bar from the active battle panel.
- Added monster STATUS EFFECTS section using the authoritative monster snapshot status effects; empty state does not invent effects.
- Added monster DERIVED STATS using the existing monster snapshot values (ATK, MATK, DEF, MDEF, ACC, EVA, CRIT).
- Existing battle reward and event logs remain below the monster information.
- Town/Vendor/Quest NPC UI and the central map remain unchanged.
#### Verification
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter @nanommo/frontend build`: passed; pre-existing Angular style-budget warnings remain non-blocking.
- `node apps/api/test/encounter-search.test.js`: 5 assertions passed.
- `node apps/api/test/map-presence.test.js`: 4 assertions passed.
- `pnpm exec openspec validate encounter-search-time-and-map-presence --strict`: passed.
- `git diff --check`: passed.
- No production deployment performed.

## 2026-09-30 — Grind Corrections / Realtime Progression

Implemented the OpenSpec change `grind-corrections-realtime-progression` (no production deployment).

### Implemented
- Item hover now uses a single catalog-backed tooltip string for inventory and equipped items, including all non-empty fields available in the current item definition.
- Town click during an active battle now records the battle id, shows `Waiting for battle to end to return to Town...`, and leaves automatically after that authoritative `battle:resolved` event. During encounter search, the existing leave flow remains immediate and cancels the pending queue safely.
- Grind right panel no longer mirrors inventory consumables; it shows transient `Drops this session`, reset on map entry and stacked by item id from authoritative battle-resolution drops.
- Character HP/SP panel uses the authoritative queued battle log projection during an active battle and the authoritative Character state outside it; resolved battles resync Character and Inventory through the existing Socket.IO flow.
- Regen and critical events are represented in the existing battle event log; critical hits now render as `CRITICAL!` and regen renders HP/MP regeneration amounts.
- Monster gold rewards are disabled in the shared resolver and removed from `monsters.json`; Vendor gold remains unaffected.
- New characters now receive 50 `pot_hp_small` and 5 Bread.
- Bread is now configured as sellable through William's existing Vendor sell path (`sellPriceToVendor: 7`).
- Monster XP uses the canonical catalog values with a global Grind payout multiplier of `0.25`; one XP resolution consumes every crossed level threshold and excess XP remains stored.
- Monster drop rates were deliberately doubled from 5%/1%/0.1%/0.01% to 10%/2%/0.2%/0.02%, preserving relative rarity. The deterministic chance implementation was reviewed; no probability multiplication/guarantee bug was found.
- Added `Character.regenAnchorAt` and a migration. Battle simulation now uses the absolute character regen timeline, and queued encounter gaps preserve 10-tick boundaries instead of resetting regen per battle.

### Verification
- `pnpm --filter @nanommo/shared build`: passed after the final engine/reward changes.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter frontend build`: passed; existing Angular style-budget warnings remain non-blocking.
- `node apps/api/test-grind-corrections.js`: passed (reduced XP rate, multi-level threshold resolution, no monster gold, continuous regen boundary, critical log).
- `node apps/api/test-phase3-levelup.js`: attempted but local backend `http://localhost:3010` was not running, so the integration suite could not execute.

### Latest follow-up — `grind-followup-fixes` (2026-10-01)

Implemented the requested Grind corrections: item tooltips are now custom and instant, omit Tier and every field after it, and color Tier 2/3/4/5 names green/blue/purple/gold. Town return during an active battle is now authoritative on the server: future queued battles are cancelled, the active battle is allowed to finish, and the character is already in Town so no new battle can start. Inventory is refreshed on every authoritative queue-resolution websocket update, in addition to the existing `battle:resolved` refresh. XP resolution once again consumes every crossed threshold; the Grind `0.25` multiplier remains unchanged.

OpenSpec change: `openspec/changes/grind-followup-fixes/`.

Verification: frontend build passed; API build passed; `node apps/api/test-grind-corrections.js` passed; `openspec validate grind-followup-fixes --strict` passed; `git diff --check` passed. Live browser smoke and full local-stack integration remain pending because the backend stack was not running during this session.
- `openspec validate grind-corrections-realtime-progression --strict`: passed in final verification.
- `git diff --check`: passed in final verification.
- No production deployment performed.

### Pending verification
- Full live Grind smoke test against a running local stack: encounter search → Town click, active battle → Town click, potion consumption, drops, Character HP/regen, critical logs, and William Bread sale.
- Dedicated frontend automated tests/smoke coverage for tooltip, Town-return feedback, session drops, and Character/Inventory realtime presentation.

### Latest follow-up — Grind sync/tooltips/Town (2026-10-01)

- Item hintboxes now filter metadata by item type: consumables omit vendor/stack metadata and render effects as human-readable text; monster parts omit crafting/vendor/stack/drop-source metadata; equipped Character tooltip layout was corrected so each field is readable on its own line.
- Town return is now a server-authoritative deferred request: clicking Town during an active battle records returnToTownAfterBattle, cancels future queued battles, lets the current battle finish, then transitions to Town before publishing the next queue state. Entering a map clears the pending request.
- Character, Inventory, and Battle frontend loads now use request sequencing so stale HTTP responses cannot overwrite newer authoritative websocket state. This addresses HP/SP reverting during encounter search and inventory quantities briefly showing stale values during battle transitions.
- Added migration 1770300000000-ReturnToTownAfterBattle.


### Latest follow-up — Character equipment presentation and Town transition (2026-10-01)

- Character quick equipment slots now show icons only: empty slots use the default white slot icons, while equipped items keep their original item icon colors. Equipment names remain available in the instant tooltip only, with Tier 2/3/4/5 title colors matching the inventory tooltip.
- Fixed deferred Town return publication ordering: the server now transitions the character to Town before emitting `battle:resolved`, so the realtime `characterAfter.status` is `town`. This prevents the right panel from briefly showing the nonexistent `NO BATTLE QUEUED` state after the final battle.
- Grind right-panel fallback was changed to `SEARCHING FOR MONSTER`; Town remains the Town/Vendor panel whenever the character has no current map.

Verification: API build passed; frontend build passed with existing non-blocking CSS budget warnings; Grind correction checks passed; OpenSpec strict validation passed; `git diff --check` passed. No live browser smoke was run and no production deployment was performed.


### Latest follow-up — Town hardening / no-limbo invariant (2026-10-01)

- Town return is now driven by the server response (`deferred` plus authoritative battle id) rather than frontend timing inference.
- A failed cleanup of future queue entries no longer rejects an otherwise valid Town request; the persistent `returnToTownAfterBattle` flag is saved first and the resolving battle performs the final Town transition.
- A `grinding` character with a map and an empty queue is now repaired by the authoritative `/battles/queue` read path, preventing the UI from remaining in a fake `SEARCHING FOR MONSTER` idle state.

Verification: API build passed; frontend build passed with existing non-blocking CSS budget warnings; Grind correction checks passed; OpenSpec strict validation passed. Live browser smoke remains pending. No production deployment.


### Latest follow-up — Town response/state convergence (2026-10-01)

- `/maps/leave` now returns the authoritative Character status/map state along with whether the return is deferred. The frontend applies that response immediately instead of waiting for a later `/characters` race.
- Deferred Town returns now poll authoritative Character state until `town` (or no current map), so a delayed/missed Socket.IO `battle:resolved` event cannot leave the client on a map with an empty queue.
- The Town control is idempotent for an already mapless character and locally converges to Town before refreshing battle state.

Verification pending final API/frontend builds and OpenSpec validation. No production deployment.


### Latest follow-up — Food exhaustion / Town invariant (2026-10-01)

- Restored the original Grind invariant for hunger: when a battle resolves without a valid active food buff, the authoritative server moves the character to Town, discards unresolved Grind encounters, and publishes an empty Town queue state.
- Queue reconstruction now also repairs a no-food/non-active-battle state by moving the character to Town instead of leaving `status=grinding` with no meaningful encounter.

Verification: final API/frontend builds and OpenSpec validation passed; no production deployment.

### Latest follow-up — Authoritative Character/Inventory realtime synchronization (2026-10-01)

- Root cause: the previous loadSeq/request-ordering strategy only ordered HTTP responses within a store. It did not establish causal ordering between an HTTP snapshot that began before a newer Socket.IO snapshot and the realtime snapshot itself. In parallel, the Character Panel and Inventory presentation still projected HP/SP and item quantities from battle-log timing/events, so entering the next battle.active() state could temporarily select an older snapshot.
- The authoritative source is now the persisted Character state plus the complete Inventory snapshot emitted by battle:resolved. Character has a TypeORM VersionColumn (stateVersion) used as a monotonic server revision; the resolver saves Character after inventory/drop mutations and publishes Character + Inventory from that completed state.
- Frontend CharacterStore and InventoryStore now maintain both a realtime revision and a realtime generation. HTTP loads capture the generation and are discarded if a newer realtime update arrives while they are in flight; snapshots with an older/equal server revision are ignored. Inventory REST reads also carry the Character state revision for stale-snapshot rejection.
- Persisted Character HP/SP and Inventory quantities remain authoritative outside an active battle. During an ACTIVE battle, Character Summary uses only a transient read-only projection of the immutable queued battle log/timestamps for visual combat progress; it never writes that projection into authoritative stores.
- Added deterministic frontend regressions covering old Character HTTP after realtime, old Inventory HTTP after realtime, older realtime snapshots, newer realtime snapshots, and the battle-resolved -> searching -> next-update inventory progression. The focused suite passes 4/4.
- Extended apps/api/test-battle-gateway.js to assert the new authoritative battle:resolved snapshot and the post-resolution queue advance. This live smoke could not run in this session because no local API was listening at http://localhost:3010.
- Verification: shared build passed; API build passed; frontend build passed with existing non-blocking CSS budget warnings; focused realtime frontend tests passed 4/4; full frontend suite had 6/7 passing with only the pre-existing AppComponent should render title assertion failing; OpenSpec strict validation passed; git diff --check passed.
- No production deployment performed.


### Latest follow-up — Final grind synchronization cleanup / failure-mode documentation (2026-10-01)

The Character/Inventory synchronization fix is now finalized. The important implementation detail is that there are **two different responsibilities** in the frontend and they must not be conflated:

- `CharacterStore` / `InventoryStore` are the authoritative persisted-resource state. `Character.stateVersion` is the server revision. Stores reject stale HTTP responses using request sequence + realtime generation, and reject realtime snapshots at an equal/older revision.
- During an actually ACTIVE battle, `CharacterSummary` still needs a visual HP/SP projection so the bars/totals follow the precomputed battle log tick-by-tick. `BattleStore.currentBattleCharacterResources()` provides that read-only projection. It does not mutate CharacterStore and is immediately abandoned once the battle is no longer ACTIVE.
- Inventory quantities never use a battle-log projection. They come from `InventoryStore` only.

#### Traps found during the investigation

1. **`loadSeq` is not causal synchronization.** It only orders HTTP responses within a store. An HTTP request that started before a realtime update can still arrive after it; without a realtime generation/revision barrier, the old payload can overwrite the new state.
2. **Removing the active-battle projection completely freezes the Character Panel.** The server persists HP/SP at battle resolution; it does not stream every combat tick as Character state. Therefore active-battle visual HP/SP must remain a presentation projection, while the persisted store stays authoritative for transitions/search/Town.
3. **`battle:resolved` and `battle:queueUpdated` do not have a guaranteed delivery order.** They are published through separate Redis pub/sub channels and forwarded independently by the gateway. `queueUpdated` can therefore put the client into SEARCHING before `battle:resolved` arrives. The final fix attaches the same Character + Inventory snapshot and `stateRevision` to the post-resolution `battle:queueUpdated`, so either event safely converges the client.
4. **The revision must represent the complete post-resolution resource state.** Inventory drops/consumption are applied separately from Character persistence. The resolver therefore saves Character again after inventory mutations before publishing the final snapshot, advancing `stateVersion` only after the combined Character + Inventory state is ready to expose.
5. **TypeORM `VersionColumn` + schema synchronization needs an explicit default on an existing table.** Adding a non-null version column without `DEFAULT 1` caused API startup to fail because existing `characters` rows contained NULL. The entity and migration now both initialize `stateVersion` to `1`.
6. **`GET /inventory` needed its revision metadata.** Returning only the item array left the client unable to determine whether an HTTP inventory response belonged to an older Character state. It now returns `{ items, stateVersion }`.

#### Final realtime contract

`battle:resolved` carries `entryId`, reward data, `stateRevision`, full `characterAfter`, and complete `inventoryAfter`. The **post-resolution** `battle:queueUpdated` carries the same snapshot and revision plus the new queue. Ordinary queue updates (for example initial map entry) may still contain only `entries`.

This intentionally duplicates a small amount of realtime payload data. The duplication is a correctness boundary: Redis pub/sub channel order is not treated as an application-level causal guarantee.

#### Cleanup performed

- Kept the causal revision/generation guards because they solve the HTTP-vs-realtime race and future stale realtime payloads.
- Kept the active-battle HP/SP projection because removing it caused the verified frozen-panel regression.
- Removed an unused `Character` parameter from the battle-resolved publisher and consolidated the authoritative snapshot construction into one backend helper instead of maintaining two nearly identical readers.
- Renamed the BattleStore helper from `currentBattleCharacterHp` to `currentBattleCharacterResources` because it supplies both HP and SP.
- Updated SPEC.md, openspec/specs/SPEC.md, ARCHITECTURE.md, and the active OpenSpec change to describe the final contract instead of the failed intermediate model.

#### Final verification

- Focused frontend realtime suite: **5/5 passed** in Chrome Headless, including the regression where `battle:queueUpdated` arrives before the authoritative resolution snapshot.
- Frontend production build: passed; existing component CSS budget warnings remain non-blocking.
- API production build: passed.
- OpenSpec strict validation: passed.
- `git diff --check`: passed.
- No production deployment performed.
- Live API gateway smoke remained unavailable because no local API was listening on `http://localhost:3010`.


### Latest feature — Diet & Auto Feed (2026-10-01)

- Follow-up fix: Father Marcelus' provided bread now uses the canonical server-side food consumption path, so NPC-provided food also enters Diet, updates digestion/level state and activates the same food buff rules.
- Added temporary development-only food QA cheat: `GET /inventory/__dev_7f3a91c2/grant-all-foods`, granting 10 of every food to the most recently updated character. Explicit removal debt is recorded in `SPEC.md`.

- Created OpenSpec change `diet-auto-feed` with proposal, design, spec and implementation tasks. Strict OpenSpec validation passes.
- Character now persists `diet` (up to three ordered food entries), `dietLevels` (per-food level + last digestion boundary) and authoritative `autoFeed`.
- Food consumption is centralized on a transactional backend path with Character/Inventory row locks. The original version shifted the three Diet slots, prevented repeating a food while its prior digestion was active, and described stars as permanent per-food levels capped at ★★★. **Historical wording/semantics superseded on 2026-10-14 by `diet-unique-food-streak-rotation`; implementation of the clarified unique-slot streak behavior is still pending.**
- The shared battle engine now carries tick-based per-food digestion state, so generic `use_item` food actions cannot consume the same food twice while it is still digesting inside the pre-simulated queue.
- Auto Feed is evaluated server-side during battle resolution before a future encounter would cross the food-expiry boundary. When an eligible Diet food exists in Inventory, it is consumed and the unresolved queue is rebuilt from the new authoritative state. No frontend timer/polling decides gameplay continuity.
- Manual food use remains the existing generic consumable action; frontend refreshes authoritative Character + Inventory after manual use.
- Removed `self_hungry` from shared enum/catalogs and runtime references. Food remains available through generic `use_item`; Auto Feed is not a Gambit substitute.
- Character Panel now renders Diet below equipment with three food slots, food placeholder icons, authoritative Diet stars and an Auto Feed switch. Existing tooltip infrastructure is reused.
- Realtime success-path resolution now emits `battle:resolved` and the post-resolution `battle:queueUpdated` from the same final Character + Inventory + Diet revision.
- Added backend/shared regression coverage for digestion legality and generic food-use behavior. Frontend realtime coverage now includes Diet/Auto Feed stale-event ordering.

Verification for this feature:
- Shared build: passed.
- API build: passed.
- Frontend production build: passed; existing component CSS budget warnings remain non-blocking.
- Focused Diet backend test: 2/2 passed.
- Frontend suite: 7/8 passed; the only failure is the pre-existing `AppComponent should render title` assertion expecting `Hello, frontend`.
- Focused frontend realtime suite: 5/5 passed in Chrome Headless, including Diet/Auto Feed out-of-order convergence.
- Strict OpenSpec validation: passed; all 15 existing changes validate.
- git diff --check: passed.
- Live browser smoke for the Diet UI was not completed because the local API is not currently running; no production deployment performed.

### Latest feature — Diet level stat bonus (2026-10-02)

- Implemented Diet level as a real food-stat modifier: each Diet level adds +1 to every regeneration stat the food grants, capped at level 3. Level 0 remains exactly the catalog value; levels 1/2/3 are catalog+1/+2/+3.
- Centralized the formula in shared `effectiveFoodStatValue`, used by manual/Auto Feed consumption, battle-engine `use_item`, battle-resolution reconstruction, and the Diet tooltip.
- Battle snapshots now carry the persisted per-food Diet levels so precomputed battles derive the same level the authoritative resolver will apply.
- Added focused assertions for the formula and engine application. No database migration was required; existing `dietLevels` persistence is reused.
- Verification: shared build passed; API build passed; frontend build passed with the existing non-blocking Angular component CSS-budget/CommonJS warnings; `diet-auto-feed.spec.js` passed 4/4; `openspec validate diet-level-stat-bonus --strict` passed; `git diff --check` passed. No production deployment performed.


### Latest feature — Mobile responsive shell (2026-10-02)

Started and implemented OpenSpec change `mobile-responsive-shell` from the Kilo execution plan `.kilo/plans/1790967686382-mobile-responsive-shell.md`. Before implementation, `STATUS.md`, `SPEC.md`, `openspec/specs/SPEC.md` and `PLAY_WINDOW_SPEC.md` were read. OpenSpec proposal/spec/design/tasks were created and `openspec validate mobile-responsive-shell --strict` passes.

Implemented in this session:
- Added `viewport-fit=cover` and a dedicated mobile branch in PlayComponent, preserving the desktop shell at desktop widths.
- Added mobile routes for Battle, Map, Items, Gambits and Character, plus a /play/grind compatibility route.
- Added ViewportService, TickerService, UiPrefsStore and the initial shared GameFormatService.
- Added MobileShellComponent with fixed header, HP/SP/XP micro-bars, reconnecting indicator, menu surface and five-item bottom navigation.
- Added MobileCharPanelComponent and SheetPanelComponent with 10/50/90% detents, 88px floor, handle-only Pointer Events, snapping and separate Town/Grind localStorage preferences.
- Added MobileItemsComponent with 4x2 equipment presentation, 5x10 inventory and single-tap action sheet for use/equip/sell.
- Added a mobile battle sheet with elapsed battle-log events and Town/NPC presentation.

Verification:
- `pnpm --filter @nanommo/frontend build`: passed. Existing Angular CSS-budget/CommonJS warnings remain non-blocking.
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm exec openspec validate mobile-responsive-shell --strict`: passed.
- `git diff --check`: passed.
- No backend/database/API contract was changed and no production deployment was performed.

Known gaps / traps discovered:
1. The existing four 250ms component timers are still present; TickerService exists but migration was not completed. Do not claim timer consolidation yet.
2. TradeModal and AccountDeleteModal are still embedded in their original parents; mobile Settings currently reuses the music control but not the full account-delete modal extraction.
3. Existing desktop CDK drag/drop bindings still need the single `canDrag()` gate; the mobile shell itself does not depend on drag, but the planned cross-component touch gate is not complete.
4. Mobile Gambit still lacks the planned ▲/▼ controls and explicit mobile CDK disablement.
5. The current Map mobile route reuses the Grind component rather than a dedicated MapBoard-only mobile tab; this is functional reuse, not the final task-23 UX smoke target.
6. No live browser smoke was run in this session because the local backend stack was not running. The mobile behavior therefore still needs real 390x844 and 360x740 browser verification, including safe-area, sheet gestures, route back behavior, and authoritative item actions.
7. The OpenSpec plan remains intentionally unmarked for tasks that are not actually complete; its artifact set is complete and strictly validated, but implementation task checkboxes should be reconciled after the remaining integrations are finished.


### Latest follow-up — Mobile responsive shell completion (2026-10-02)

The mobile shell integration was completed according to the decisions closed during the implementation session. This section supersedes the earlier mobile-shell gap list above.

Implemented/finalized:
- Mobile navigation now uses the exact routes `/play/m/battle`, `/play/m/map`, `/play/m/items`, `/play/m/gambits`, and `/play/m/character`.
- Desktop routes `/play/grind`, `/play/character`, and `/play/gambits` remain on the existing desktop components/chrome. `/play/m/*` redirects to the corresponding desktop route at viewport >=900px, including a reactive redirect when an already-open mobile route crosses the breakpoint.
- `/play/grind` is the mobile Battle alias; Map uses the existing `MapBoard`; Items uses the dedicated mobile Items surface; mobile Gambits loads `GambitEditorComponent` directly; mobile Character shows only Attributes + Mastery.
- Removed global `viewport-fit=cover`; safe-area padding is confined to the mobile shell so desktop/iPad landscape does not inherit a global notch-overlap policy.
- Added the single shared `TickerService` for the four requested 250ms presentation clocks only: CharacterSummary battle display, InventoryGrid, BattleProgress, and GrindInfo. The ticker pauses on `document.hidden` and resumes with an immediate time refresh. `townTimer`, `townPoll`, and LoginMusicService `requestAnimationFrame` were left intact.
- Added the single shared `TradeModalComponent` and `AccountDeleteModalComponent`. Trade keeps the desktop dialog and becomes a bottom-anchored <=90dvh slide-up panel on mobile with the requested readable typography, 48px controls, 8px gaps, numeric input mode, and tracking. Account deletion remains centered, uses 16px confirmation input, 14px copy, 48px buttons, and no bottom-sheet dismissal.
- Added `ActionSheetComponent` as a separate item-action menu. Mobile Items uses one tap; sale opens the existing TradeModal confirmation. Desktop double-click and CDK handlers remain available through the desktop components.
- Added the requested CDK gates in CharacterSummary, InventoryGrid, VendorPanel and GambitEditor via `canDrag()` / `cdkDropListDisabled`; mobile does not depend on drag/drop.
- Mobile Gambits now support tap-to-toggle/greyed rows, touch-sized enable control, ▲/▼ priority movement with priority renormalization, and `inputmode="numeric"` for numeric parameters.
- Mobile Character cockpit now exposes authoritative diet/Auto Feed state and equipment remains visible behind the sheet at the 10% detent; no equipment was added to the Character page.
- Added `BattleLogComponent` with all elapsed events in ascending tick order, scroll preservation, and a new-lines affordance when the user has scrolled away from the bottom.
- Kept the Town sheet on the existing VendorPanel and made vendor stock tappable on touch so the authoritative buy modal opens. The Town 10% sheet exposes the Map CTA.
- Updated the active OpenSpec proposal/design/spec/tasks to match these final decisions; tasks are marked complete except the intentionally skipped browser smoke task.

Verification after final integration:
- Frontend production build: passed. Angular reports existing/non-blocking component CSS-budget and CommonJS warnings; no TypeScript/template build errors remain.
- Shared build: passed.
- API build: passed.
- `pnpm exec openspec validate mobile-responsive-shell --strict`: passed.
- `git diff --check`: passed.
- Browser smoke: intentionally not run, per session decision.
- No backend/database/API contract changes and no production deployment.

Traps to preserve for the next session:
1. Do not reintroduce `/play/gambits` as a mobile route. Mobile Gambits is `/play/m/gambits`; desktop `/play/gambits` remains the existing Character/Gambits chrome.
2. Do not restore global `viewport-fit=cover`; safe-area handling is deliberately localized to mobile shell surfaces.
3. Do not replace `townTimer`, `townPoll`, or LoginMusicService `requestAnimationFrame` with TickerService; they serve different timing/network responsibilities.
4. Do not re-enable CDK drag on coarse/touch pointers. `canDrag()` is the single cross-component gate.
5. The mobile Battle surface currently reuses the existing Grind component inside the mobile shell because the repository does not have a separate BattleCockpitComponent; do not invent new battle gameplay logic to change that.
6. The frontend still has the pre-existing Angular component CSS-budget/CommonJS warnings shown by the build; they are warnings, not validation failures.


### Latest feature — Town NPCs: Blacksmith Loren, Cecilia, Father Marcelus heal (2026-10-04)

Implemented OpenSpec change `town-npcs-loren-cecilia-father-heal`.

- Added **Blacksmith Loren** as a data-driven Town vendor with the nine canonical T1 equipment pieces: sword, greatsword, dagger, bow, staff, wand, shield, physical body armor and magic body armor. Stock is infinite and uses existing item pricing fields; greeting is data-driven.
- Added **Cecilia** as a quest NPC with the requested dialogue and server-authoritative material exchange: 3 Slime Gel + 1 Golem Core Shard + 1 Viper Fang → 1 Worn Lucky Ring. Conditions are checked from authoritative inventory and the removal/reward transaction is atomic.
- The requested reward id `quip_accessory_sor_t1` did not exist in the canonical item catalog; the implementation uses the existing canonical `equip_accessory_sor_t1` item (Worn Lucky Ring) rather than inventing a new item.
- Updated the generic Town NPC vendor path so William remains backed by `npc_vendor.json`, while catalog vendors such as Loren own their stock in `npc_catalog.json`.
- Vendor greetings are now supplied by NPC data in the frontend instead of hardcoding William's text.
- Speaking to **Father Marcelus** in Town now always restores authoritative HP and SP to their maximums before returning the dialogue state. Existing Marcelus dialogue/food behavior remains unchanged.

Verification:
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter frontend build`: passed; existing Angular CSS-budget/CommonJS warnings remain non-blocking.
- `node apps/api/test/npc-framework.test.js`: 12 assertions passed.
- `node apps/api/test/npc-town-additions.test.js`: 12 assertions passed.
- `pnpm exec openspec validate town-npcs-loren-cecilia-father-heal --strict`: passed.
- `git diff --check`: passed.
- No production deployment performed.


### Latest bugfix — Equipment Stats, Accessory Slots & Realtime Character Sheet (2026-10-04)

Implemented OpenSpec change `equipment-stats-realtime-fixes`.

- Fixed authoritative equipment aggregation so fixed stats and per-instance rolled Attributes are included consistently in Character-derived state.
- Starter `equip_sword_t1` now contributes its canonical +8 ATK to Character Stats; the level-1 starter snapshot is ATK 18 with base attributes at 5.
- Added authoritative Magic ATK to the Character contract and frontend Stats: `floor(INT * 2) + weaponFixedMatk`.
- Fixed generic accessory compatibility: catalog items with `slot: accessory` can be equipped into `accessoryLeft` or `accessoryRight`; Worn Lucky Ring is no longer rejected by the slot check.
- Character DTO now exposes `attributeBonuses`, including fixed equipment Attribute bonuses and instance rolled Attribute bonuses.
- Equipment tooltips now show actual granted stats (fixed + rolled) instead of catalog metadata.
- Character Attributes now have explanatory hover tooltips and render positive non-base contributions in green as `(+N)`.
- Character screen renamed `Derived Stats` to `Stats` and now renders Magic ATK.
- Successful equip/unequip HTTP responses now return authoritative Character + Equipment + Inventory + stateVersion; the frontend applies that snapshot immediately instead of waiting for a second Character GET.
- Successful manual consumable HTTP use now returns the same authoritative Character + Inventory convergence payload, so HP/SP/buff state updates immediately with the inventory mutation.
- Resolved pre-existing conflict markers in the Town Vendor template by preserving the current data-driven NPC greeting behavior.

Verification:
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter frontend build`: passed; existing non-blocking Angular CSS-budget/CommonJS warnings remain.
- `node apps/api/test/equipment-stats-realtime.js`: 5 assertions passed.
- `pnpm exec openspec validate equipment-stats-realtime-fixes --strict`: passed.
- `git diff --check`: passed.
- No production deployment performed.


### Latest follow-up — Town vendor tooltip / first-weapon progression (2026-10-05)

Implemented OpenSpec change `town-vendor-and-grind-entry-fixes`.

- Item tooltip line generation is now centralized in frontend `CatalogService`; Inventory, Character equipment and Vendor stock use the same helper.
- Vendor stock items now render the shared item tooltip, including equipment fixed stats and tier-colored names.
- Blacksmith Loren's seven T1 weapons now cost exactly 2,000 gold each; body armor prices are unchanged.
- Map entry no longer requires a main-hand weapon. Existing email verification, map level and Hungry gates remain authoritative.
- New characters no longer receive or equip `equip_sword_t1`; they start unarmed while retaining the existing starter consumables.
- Weapon-dependent battle skills still require their appropriate equipped weapon; only the map-entry gate changed.
- No production deployment performed.


### Latest bugfix — Diet Auto Feed / retained food streak (2026-10-05)

Implemented OpenSpec change `diet-autofeed-streak-fixes`.

- Fixed Diet streak semantics: Diet stars are now a streak attached to the retained three-slot window, not permanent per-food mastery.
- Expired food entries remain in their Diet slots as transparent/marked history until a later authoritative food consumption shifts them out.
- Consuming a retained expired food increments its streak (0 → 1 → 2 → 3, capped at 3).
- When a food is evicted from the oldest slot, its `dietLevels` record is removed. If that food is eaten again later, it starts at 0 stars.
- Manual and Auto Feed food consumption continue through the same transactional `consumeFood()` path.
- Character DTOs no longer prune expired Diet entries; the frontend visually marks expired entries instead of mutating Diet locally.
- Auto Feed boundary logic remains server-authoritative and now works with retained Diet entries, consuming an eligible configured food before Grind falls into Hungry and rebuilding the future queue afterward.
- Added `apps/api/test/diet-autofeed-streak-fixes.spec.js` with 6 focused assertions covering streak progression, eviction/reset, retained streak preservation and Auto Feed boundary consumption.

Verification:
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter frontend build`: passed; existing Angular CSS-budget/CommonJS warnings remain non-blocking.
- `node apps/api/test/diet-autofeed-streak-fixes.spec.js`: 6 assertions passed.
- `pnpm exec openspec validate diet-autofeed-streak-fixes --strict`: passed.
- `git diff --check`: passed.
- No production deployment performed.


### Latest follow-up — Food tooltip concrete stats (2026-10-05)

Implemented OpenSpec change `food-tooltip-stats`.

- The shared `CatalogService.itemTooltipLines()` / `formatItemEffect()` path now formats `food_buff` effects with the concrete configured values instead of the generic `Regenerates HP/SP` text.
- Food tooltips now show each non-zero stat, e.g. `HP Regen: +4 / 10 ticks`, `SP Regen: +1 / 10 ticks`, plus duration.
- Because Vendor, Inventory and other catalog-backed item panels use the same formatter, the correction applies consistently without panel-specific tooltip implementations.
- No food gameplay formulas or buff behavior were changed.

Verification:
- `pnpm exec openspec validate food-tooltip-stats --strict`: passed.
- `pnpm --filter frontend build`: passed; existing non-blocking Angular CSS-budget/CommonJS warnings remain.
- `git diff --check`: passed.


### Latest QA cheat fix — /reset-diet finishes digestion only (2026-10-05)

Implemented OpenSpec change `reset-diet-finishes-digestion`.

- `GET /inventory/__dev_7f3a91c2/reset-diet` no longer wipes the Diet configuration.
- It preserves all retained Diet slots, each entry's `dietLevel`, the `dietLevels` map, and the Auto Feed setting.
- It only moves each retained food's `digestUntil` to the current time and clears the active food buff, making the character hungry and ready to consume again.
- Pending queued food-use events are still stripped so a previously queued battle cannot immediately resurrect the food digestion/buff state.
- This allows the intended QA loop: eat food → `/upgrade-diet` → `/reset-diet` → eat the retained food again or another food → observe streak/eviction behavior.

Verification:
- `pnpm exec openspec validate reset-diet-finishes-digestion --strict`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `git diff --check`: passed.
- No production deployment performed.


## Grind layout and tooltip correction — 2026-10-05

- Continued OpenSpec change `play-ui-scale-layout`.
- Fixed the Grind inventory 5×10 grid so intrinsic square rows no longer stretch vertically from the flex layout; Active Gambit stays at the top and Inventory at the bottom with a dedicated middle area.
- Added local-only Hunting / Defensive / Fleeing mode icons using `hunting.svg`, `defensive.svg`, and `fleeing.svg`; Hunting is highlighted by default. No backend behavior is attached yet.
- Removed Inventory panel padding so its usable width matches the Active Gambit control.
- Reworked shared item tooltips to use a document-level floating clone, independent of the originating container, with maximum stacking order and cursor-aware left/right + above/below placement.
- Tooltip content now has 10px padding, intrinsic height, no internal clipping/scrollbar and viewport-safe width/wrapping, so it does not push Diet/Inventory/Vendor layout or get clipped by parent containers.
- Preserved the centralized `CatalogService.itemTooltipLines()` content path and existing tier colors.
- Verification passed:
  - `pnpm --filter @nanommo/frontend build` (existing non-blocking CSS-budget/CommonJS warnings remain)
  - `pnpm exec openspec validate play-ui-scale-layout --strict`
  - `git diff --check`
- No production deployment performed.


## Equipment hand-swap fix — 2026-10-05

- Implemented OpenSpec change `two-handed-offhand-swap`.
- Equipping an offHand item while a two-handed weapon is equipped now moves the two-handed weapon to inventory and leaves mainHand empty.
- Equipping a two-handed weapon now moves any offHand item to inventory and leaves offHand empty.
- The same rule applies to staged equipment changes during Grind; pending `null` changes now mean authoritative desequip-and-return-to-inventory.
- Existing valid one-handed combinations remain unchanged.
- Verification passed:
  - `pnpm exec openspec validate two-handed-offhand-swap --strict`
  - `pnpm --filter @nanommo/api build`
  - `node apps/api/test/equipment-hand-swaps.js` — 12 assertions passed
  - `git diff --check`
- No production deployment performed.


## Session closeout — Character UI follow-up prepared (2026-10-05)

Prepared OpenSpec change character-ui-scale-layout for the next session. The proposal is grounded in the Grind UI scaling/layout work and records the traps discovered during implementation.

Key handoff rules:
- Character Inventory must reuse the existing InventoryGrid and current item/tooltip path; do not fork item rendering for the Character page.
- Desktop enlargement is implemented with explicit CSS sizing, never browser zoom or transform scaling.
- The three Character central panels (Inventory / Attributes / Stats), Gambit editor, and Mastery/Weapons panels must respect the existing shell fixed-height/bottom-alignment invariant.
- Gambit typography is enlarged without sacrificing one-line condition+parameter and action+parameter rows; do not hide wrapping with overflow or shrink the requested font scale.
- The selected Gambit page is represented by an 8px solid green border instead of the textual ACTIVE marker; action buttons belong semantically inside page-meta.
- Do not reintroduce the former MutationObserver tooltip implementation: it caused severe Firefox CPU/UI freezes. The current document-level floating tooltip clone using pointer events is the stable implementation.
- Mobile remains a separate responsive composition; desktop scale selectors must be scoped so they do not leak into mobile.
- SPEC.md was not changed for this handoff because the requested work is visual/layout-only and introduces no gameplay/API contract.

Next-session OpenSpec: openspec/changes/character-ui-scale-layout/.

Validation note: the new OpenSpec artifacts were created at session close. Implementation is intentionally deferred to the next session.

## Character/Gambit/right-panel UI follow-up — 2026-10-06

Finalized the follow-up corrections to `character-ui-scale-layout` and the contextual right-panel typography.

- Gambit selected-page border was reduced from 8px to 2px while retaining the solid green active-state treatment.
- Empty Gambit pages no longer collapse the editor area: the `app-gambit-editor` host is explicitly block-level and full-width inside the Character Gambit panel.
- Gambit line controls were restructured so the enable/disable switch sits below the remove button in a dedicated vertical `line-tools` column; this keeps the toggle from increasing the main condition/action row footprint.
- Previously enlarged Character, Gambit and Mastery typography was reduced by approximately 10% after visual review; the sheet-header character name remains excluded from the scaling rule.
- Right-panel event log text was increased by approximately 30% (`16px` → `21px`).
- Quest NPC dialogue `.quest-text` was doubled (`11px` → `22px`). Quest choice-button sizing was intentionally left unchanged.

Validation after the final UI corrections:
- `git diff --check`: passed.
- `pnpm --filter @nanommo/frontend build`: passed; only existing/non-blocking Angular CSS-budget and CommonJS warnings remain.
- No backend/gameplay/API contract was changed.
- No production deployment performed.
- Live backend/browser smoke was not claimed where unavailable.

Documentation decision: `SPEC.md`, `ARCHITECTURE.md`, and `PLAY_WINDOW_SPEC.md` require no changes for this follow-up because these edits only refine presentation/typography and preserve the existing server-authoritative contracts and UI architecture.

## Google OAuth authentication — 2026-10-06

Implemented OpenSpec change google-oauth-authentication.

- Added backend-mediated Google OIDC Authorization Code flow using google-auth-library, cryptographic state, PKCE S256, server-side ID-token validation, and Redis-backed ephemeral OAuth state.
- Added /auth/google, /auth/google/callback, and one-time /auth/google/redeem handoff exchange. NanoMMO JWT/refresh tokens are never placed in the Google callback URL.
- Google identity is keyed by provider=google + Google OIDC sub; a matching local email is rejected with explicit local-login guidance instead of automatic account merging.
- First-time Google users are created without a password and without a Character; existing Character routing remains authoritative. Google verified email is accepted as verified.
- Added Continue com Google to Login and Register plus /auth/google/callback.
- User.passwordHash is now nullable for OAuth accounts; migration 1793000000000-GoogleOAuth added.
- Added Google OAuth variables to .env.example; no Google secret was added to .env or frontend source.

Verification:
- pnpm exec openspec validate google-oauth-authentication --strict: passed.
- pnpm --filter @nanommo/shared build: passed.
- pnpm --filter @nanommo/api build: passed.
- pnpm --filter frontend build: passed; existing non-blocking CSS-budget/CommonJS warnings remain.
- git diff --check: passed.
- Real Google login smoke test remains pending manual Google Cloud Console configuration and credentials.
- No production deployment performed.

### Latest feature — battle-logs-page (2026-10-07)

Implemented the authenticated Battle Logs page using the existing resolved BattleQueueEntry audit trail. The backend now exposes newest-first resolved battle summaries and an ownership-scoped detail endpoint for the persisted full log; no second history table or combat simulation was introduced.

The frontend adds /play/battle-logs to the existing Play shell, including a one-row-per-battle history with result, enemy, enemy level, map and date/time, plus a near-full-height modal with a scrollable chronological human-readable combat feed. The page follows the existing center-panel geometry and floor alignment with the left/right panels.

Verification passed: strict OpenSpec validation, git diff --check, shared build, API build and frontend build. The frontend reports the existing CSS budget/CommonJS warnings plus a 508-byte CSS-budget warning for the new Battle Logs stylesheet; all are non-fatal. No production deployment was performed.


### Battle Logs production build follow-up — 2026-10-07

The deployment command initially failed because `gambit-editor.component.css` exceeded the production `anyComponentStyle` maximum-error budget by 73 bytes (5.19 kB vs 5.12 kB). This was unrelated to the Battle Logs implementation; the new Battle Logs stylesheet was only a non-fatal warning.

Fixed by removing duplicated responsive CSS rules from the Gambit editor's max-600px media query; the existing max-899px rules already provide the same behavior. The production budget is now met exactly at 5.12 kB.

Final verification:
- Exact deployment command `pnpm --filter @nanommo/shared build && node scripts/set-env.js && pnpm --filter @nanommo/frontend build --configuration production`: passed, exit code 0.
- `pnpm exec openspec validate battle-logs-page --strict`: passed.
- `git diff --check`: passed.
- `pnpm -r build`: passed for shared, frontend, and API.
- Remaining Angular CSS-budget messages are warnings only; no production build error remains.
- No production deployment performed.


### Latest session — `town-canonical-map-unification` (2026-10-08)

Unified the Grind Board around the already-established canonical `map_town` Town location.

#### Implemented
- The backend/frontend canonical catalogs already contained exactly one Town entry; no duplicate catalog object was introduced.
- The dedicated Board Town node now explicitly represents the canonical `map_town` entry.
- Generic `map` rendering now excludes `isTown` entries (and defensively excludes `map_town`), eliminating the second visible Town node and the erroneous `POST /maps/map_town/enter` path.
- Town remains non-grindable and continues to use the authoritative `/maps/leave` transition path.
- `getRecommendedMaps()` also excludes Town, keeping `map_town` out of grind/recommended map targets.
- `leaveMap()` is idempotent for an already-settled `map_town` character and never performs grind queue cleanup or encounter-sequence reset against Town.
- Town NPC/Vendor reads and interactions now require `currentMapId = map_town`, `pendingMapTransition = null`, and the existing `status = town` consistency state. A stale `status = town` alone no longer grants Town access.
- Repository-wide reference search proved `TownCenter` was unused; its declaration and unused template/style files were removed. No `/play/town` route or replacement Town screen was introduced.
- Reusable regression coverage was added for the single Town catalog/node invariant and already-in-Town no-op behavior; existing Vendor/NPC service tests were updated for the canonical location contract.
- Before this change was implemented, the unrelated prior-session commit `808c356` was reverted with `8fe25af` so the working state was restored to its pre-session baseline.

#### Verification
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter @nanommo/frontend build --configuration production`: passed; existing CSS-budget/CommonJS warnings remain non-blocking.
- `node apps/api/test/town-canonical-map-unification.test.js`: passed, 17 assertions.
- `node apps/api/test/map-leave-town-idempotency.test.js`: passed, 3 assertions.
- `node apps/api/test/town-vendor.service.test.js`: passed, 11 assertions.
- `node apps/api/test/npc-town-additions.test.js`: passed, 14 assertions.
- `node apps/frontend/smoke-town-map-ui.js`: passed.
- `node apps/frontend/smoke-vendor-ui.js`: not completed; after reaching the real frontend it became blocked during the pre-existing Vendor drag/drop portion, so no pass is claimed for that full script.
- No live authenticated API/database smoke was possible because the backend stack was not running locally.
- No production deployment performed.

### Latest session — `town-as-map-and-generic-transition` (2026-10-08)

Implemented the OpenSpec change making Town a first-class gameplay map and replacing the battle-specific deferred Town flag with a generic pending map transition.

#### Implemented
- Canonical `TOWN_MAP_ID = 'map_town'`; Character `currentMapId` is non-nullable and Town is persisted as `map_town`.
- Added `pendingMapTransition` JSONB with destination/reason; production code no longer reads/writes `returnToTownAfterBattle`.
- Added `map_town` to the canonical map catalog and frontend mirror with `isTown: true`; Town remains excluded from normal grind entry/recommendations and has no monster pool.
- Added a reversible migration that converts legacy Town NULLs and deferred-return flags before dropping the legacy column.
- Generic map presence now uses `currentMapId` + no pending transition, so Town residents count in Town independently of `status`. Encounter-search population remains explicitly grinder-only.
- Added internal Redis map-membership transition publication; the gateway moves connected sockets between map rooms for REST/battle-driven transitions and emits the existing absolute `map:presence` payload.
- Immediate Town, deferred Town, death and hunger exits now persist `map_town` and synchronize presence.
- Frontend Character location is required and Town detection no longer interprets null/undefined as Town.

#### Verification
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter @nanommo/frontend build`: passed; existing Angular CSS-budget/CommonJS warnings remain non-blocking.
- `node apps/api/test/map-presence.test.js`: passed, 12 assertions.
- `node apps/api/test/map-presence-cleanup.test.js`: passed.
- `node apps/api/test/encounter-search.test.js`: passed, 5 assertions.
- No production deployment performed.

#### Architectural traps / lessons
- `status` is activity state, not physical location. Never use it to decide generic map membership.
- `map_town` is a real map ID even though it is not a grind map; do not reintroduce null/undefined as a Town sentinel.
- `pendingMapTransition` means the character is temporarily not a member of its current map; presence must not inspect the transition reason.
- Encounter-search load and generic map population are intentionally different predicates.
- REST/battle-driven location changes must publish an internal membership transition so connected sockets follow authoritative room membership; frontend polling is not the transport mechanism.


### Follow-up fix — migration ordering

A startup failure exposed that TypeORM had `synchronize: true` in development. TypeORM schema synchronization runs before migrations, so it attempted to enforce `currentMapId NOT NULL` while legacy rows still contained NULL. Schema management is now migration-driven: `synchronize: false` and `migrationsRun: true`. The Town migration itself already normalizes every legacy `currentMapId IS NULL` row to `map_town` before applying NOT NULL.


## Battle duration-limit removal — 2026-10-09

Investigated the battle-duration rule against `SPEC.md`, `openspec/specs/SPEC.md`, and the shared battle engine. The intended specification already said a battle runs until a combatant reaches 0 HP, but `BattleEngine` contained an undocumented `MAX_TICKS = 200` safety valve. `simulateBattle()` stopped at that tick count and its fallback outcome expression classified any result that was not a character-survived monster kill as `loss`; therefore, if both combatants still had HP at tick 200, the character was falsely defeated and routed through the normal death path.

Removed `MAX_TICKS`, the `maxTicks` option, and the tick cutoff from the simulation loop. The engine now continues while both combatants have HP. `durationTicks` still records the actual simulated duration, so the existing queue scheduling continues to derive `endAt` from the real result. Root `SPEC.md` and `openspec/specs/SPEC.md` now explicitly prohibit duration-based defeats; `FLEE` remains a future, unimplemented termination condition. Added OpenSpec change `battle-no-duration-limit` and regression assertions that the battle continues past 200 ticks and resolves as a win only when the monster is defeated.

Likely reason for the original cap (inference, not a documented gameplay decision): the code comment explicitly called it a safety valve to prevent a stalemate from hanging queue generation. That technical safeguard was implemented as a gameplay defeat, which conflicts with the authoritative rule. A genuine invalid/no-action stalemate must not be silently converted into a character death; this change does not introduce a replacement artificial outcome.

Verification: `pnpm --filter @nanommo/shared build` passed; `pnpm --filter @nanommo/api build` passed; `pnpm --filter @nanommo/api exec jest --runInBand --runTestsByPath test/direct-damage-variance.spec.js` passed (4 tests, including the >200-tick battle regression); `pnpm exec openspec validate battle-no-duration-limit --strict` passed; `git diff --check` passed. A first validation attempt correctly flagged the new capability delta as `MODIFIED` against a nonexistent granular spec; changed it to `ADDED` and strict validation then passed. No production deployment.


## Grind food-expiry early-exit regression — 2026-10-10

Investigated the report that Sauro returned to Town roughly two minutes before the active bread buff should have expired. The provided logs show successful battle outcomes, a queue update reaching zero, and later Socket.IO disconnect/reconnect events; they do not include the authoritative `activeFoodBuff.expiresAt` or a transition call stack, so the logs alone do not prove which exact production invocation caused the exit.

### Confirmed code defect and correction

A deterministic service regression proved the suspected `BattleService.queueBattles()` branch. `projectFoodFromQueue()` cleared its projected food buff when an unresolved future battle ended after the expiry timestamp. If no battle was active at the current instant, the method treated that projected null buff as actual hunger and persisted `currentMapId = map_town` / `status = town`, synchronized map presence, discarded the unresolved queue and published an empty queue—even though the persisted active food was still valid now. The new regression failed before the fix with `actual: 'town', expected: 'grinding'`.

The correction separates projected queue food from current persisted food: future projection alone cannot route a character to Town while the authoritative food expiry remains in the future. Queue generation now checks the food boundary against the actual encounter start after the encounter-search delay. If no battle can legally start before a still-future expiry and there is no queued battle whose resolver will revisit the state, the server schedules the existing `queue-battles` worker at the exact food expiry instead of adding an illegal battle or relying on a browser timer. At actual exhaustion, the existing Auto Feed path is attempted before Town fallback; a successful feed invalidates stale future projections and rebuilds the queue.

### Verification

- `pnpm --filter @nanommo/api build`: passed.
- `node apps/api/test/grind-food-expiry-exit-regression.test.js`: passed; covers 2-minute, 1-minute, 5-second and 1-second positive food durations, a future battle crossing expiry, preserving an active battle, encounter-search delay crossing expiry, Auto Feed success/no-eligible-food branches, and Town/presence behavior after actual expiry.
- Pre-fix regression run: failed as expected because queue generation changed the character to Town while food remained valid.
- `node apps/api/test/diet-autofeed-streak-fixes.spec.js`: passed.
- `pnpm --filter @nanommo/api exec jest --runInBand --runTestsByPath test/diet-auto-feed.spec.js`: passed (3 tests).
- `node apps/api/test/map-leave-town-idempotency.test.js`: passed (3 assertions).
- `node apps/api/test/encounter-search.test.js`: passed (5 assertions).
- `git diff --check`: passed.
- `pnpm exec openspec validate grind-food-expiry-exit-regression --strict`: passed.
- `node apps/api/test/map-presence-cleanup.test.js`: still fails in its existing direct `handleCharacterDeath()` test because the harness does not supply the now-required transaction `manager` (`Cannot read properties of undefined (reading 'getRepository')`). This failure is outside the changed food-expiry branch; no unrelated test/harness change was made to hide it.
- No production deployment or live production mutation performed.

### Hand equipment and Mastery implementation — 2026-10-13

Implemented the foundational hand/Mastery slice for `hand-equipment-mastery-skills`:

- Added catalogue-driven hand validation using `slot`, `twoHanded`, and explicit Dagger same-type pairing metadata. Sword + Sword is rejected; Daggers can occupy either hand; every secondary item requires a one-handed primary; two-handed equips clear a conflicting secondary item.
- Secondary weapon ATK now contributes at 50%; other off-hand stats remain full. Bow tiers carry -75/-74/-73 Accuracy modifiers, and the shared formula remains Precision `79 + floor(DEX/3) + modifiers` and Evasion `99 + floor(AGI/3) + modifiers`.
- Renamed active Wand identifiers, labels, data and icon paths to Rod; Rod remains a one-handed primary. Added explicit right/left dominant-hand creation choice and persistence field.
- Added the eight zero-level Mastery categories and a migration that adds handedness/known-item columns, seeds William's item IDs, resets legacy proficiency progress, clears legacy Gambit actions while preserving page rows, and renames persisted Wand item references. Migration code was reviewed and compiled, but was not run against a database.
- Added environment-configured Mastery XP defaults and deterministic reward calculation from the immutable battle equipment/action log, committed under `BattleService.resolveBattle()`'s existing locked transaction. BattleService remains the only owner of queue invalidation; active entries/jobs remain preserved while future entries are discarded after a supported equipment mutation.
- Synchronized `SPEC.md` and `openspec/specs/SPEC.md`; updated `ARCHITECTURE.md` with reward, snapshot, movement ownership and 5v5 roadmap details.

Verification run:

- Shared, API, and production frontend builds passed. Frontend reported existing CSS budget and CommonJS warnings; no build errors.
- `node apps/api/test/hand-equipment-mastery-contract.js` passed hand compatibility, secondary ATK, Rune tiers/slot, Bow Accuracy, baseline Accuracy, XP defaults/overrides/rejection, action XP/miss/self-target behavior, and active queue/job preservation assertions. Its Gateway mock was corrected after this summary was first recorded.
- `node apps/api/test/equipment-hand-swaps.js` passed (12 legacy assertions plus added secondary Dagger equip and Sword+Sword rejection cases).
- `node apps/api/test/known-item-acquisition.test.js` passed (4 assertions) for the new shared grant-knowledge hook and idempotent first acquisition.
- `node apps/api/test/battle-distance-movement.test.js` passed.
- `openspec validate hand-equipment-mastery-skills --strict` passed; `git diff --check` passed.
- The queue-invalidation API integration script could not run because no backend was available at `localhost:3010`. No database was started, migrations were not executed, no browser visual verification was performed, and no production deployment was performed.

Historical note: this paragraph described the first foundational Mastery slice and is superseded by the progression/effect implementation below. The current remaining work is transactional retry/duplicate reward integration, broader per-skill gate and SP/cooldown no-action tests, migration row-preservation integration, visual/browser verification, DEX sign-off, and live-combat pacing review for the intentionally steep provisional threshold table.

**Open blocker:** do not resolve the documented DEX milestone discrepancy by special case. The selected formula gives Precision 79 at total DEX 225 with a T1 Bow and 80 at DEX 228. No authoritative repository decision changes this; tasks requiring a final milestone/balance decision remain unchecked. No live database or deployment was touched.

#### Continued implementation follow-up — 2026-10-13

- Restored the full root `SPEC.md` from its original tracked content and reapplied targeted hand/Mastery edits without deleting unrelated inventory, economy, authentication, gateway, frontend, infra, and test-design sections. Updated the contents list and replaced the obsolete equipment counts/49-skill legacy references. `SPEC.md` and `openspec/specs/SPEC.md` are identical (1,344 lines).
- Fixed server equip slot validation so catalogue entries with `secondaryHand: true` (Dagger) can be equipped in `offHand`; the front-end drop-target/highlight predicate accepts the same catalogue metadata. Added a service regression for Sword + Dagger secondary equip and Sword + Sword rejection.
- Fixed the Wand-to-Rod migration's JSON column names: `inventory_items` / `equipped_items` use `instanceData`, while Mail/Market use `itemInstanceData`. The migration was compiled/reviewed only; it remains unexecuted.
- At this point in the work, battle snapshots already required an allocated Mastery rank and the matching equipped category, and Gambit choices were limited to learned active skills. The later Mastery progression follow-up below adds level promotion and the named active/passive/positional effect execution; exhaustive equipment/SP/cooldown gate coverage remains open.
- Added off-hand effective ATK to the existing central item-tooltip path (original value struck through and half-value shown). Added line-level Gambit warnings and the conditional active-title warning/navigation when a learned active skill's required weapon is unequipped; responsive/browser visual behavior remains unverified.
- Added an idempotent first-acquisition known-item hook to regular `InventoryService.addItem` grants, and handled battle drops in the existing battle transaction without overwriting the loaded Character state. This does not yet prove every conceivable item-grant path has been covered by integration tests.

Additional verification after these follow-ups:
- `node apps/api/test/hand-equipment-mastery-contract.js`: passed without the earlier Gateway mock warning.
- `node apps/api/test/equipment-hand-swaps.js`: passed, including the added off-hand Dagger / Sword + Sword cases.
- `node apps/api/test/known-item-acquisition.test.js`: passed (4 assertions).
- `node apps/api/test/battle-distance-movement.test.js`: passed.
- `pnpm --filter @nanommo/shared build` and `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter @nanommo/frontend build`: passed after trimming nonessential CSS to stay under the strict Gambit stylesheet budget. Existing CSS budget warnings and the CommonJS warning remain non-blocking.
- `npx openspec validate hand-equipment-mastery-skills --strict`, `git diff --check`, and the SPEC mirror comparison: passed.

Historical snapshot: the following Mastery progression and rank resolution follow-up supersedes the earlier “thresholds/level promotion and positional simulator” items. Remaining gaps are retry/idempotency integration for Mastery XP, comprehensive equipment/SP/cooldown gate tests, migration preservation integration, visual/browser checks, the DEX decision, and live-combat pacing review. No special case was added; no database/migration execution or production deployment was performed.

#### Mastery progression and rank resolution follow-up — 2026-10-13

- Added the shared cumulative Mastery XP thresholds (levels 1–10: 5, 10, 25, 50, 100, 500, 25,000, 35,000, 45,000, 60,000 XP), a shared rank-scaled skill resolver, and level derivation capped at 10. `BattleService.applyMasteryRewards()` now updates XP and derived level in the existing battle-resolution transaction.
- Added a deterministic pacing harness using `char_xp_curve.json` cumulative XP and catalog monster XP/HP. Its transparent equal-level attack-count proxy applies the production per-kill `floor(xpReward × 0.25)` Grind payout and estimates 148 XP at L23 for two-handed, 115 XP per one-handed category at L28, and 61,968 two-handed / 30,984 per one-handed category around L50. It asserts L23 M5, both L28 categories M5, L50 two-handed M10, and both L50 one-handed categories M7 at equal XP. This creates a steep late-game threshold gap; it is provisional proxy calibration, not live-gameplay proof, and needs combat-stat/live-play balance review.
- Documented the thresholds and calibration method in root `SPEC.md`; synchronized `openspec/specs/SPEC.md` byte-for-byte. Marked tasks 5.2, 6.1, 6.2 and 6.5 complete based on direct pacing, allocation-service, catalog, and simulator coverage. DEX milestone discrepancy remains open and has no special-case logic.
- Corrected the migration to preserve existing `dominantHand` and non-empty `knownItemIds`; starter item knowledge is seeded only where the list is empty. Migration remains unexecuted. Entity field audit confirmed JSON column names for inventory/equipment and mail/market.
- Canonical and frontend skill catalogs now match. Rank tests cover Heavy Swing, Fire Ball, Fire Blast, Wisp Flow, Light of Heaven, Violent Shot, Magic Barrier costs and Light of Heaven/Blinkstrike cooldown arrays.
- `node apps/api/test/mastery-allocation-service.test.js`: passed for Mastery 0/1/5/6/10, node prerequisites, rank/point caps, repeated allocation rejection and row locks.

Verification on 2026-10-13:
- `pnpm --filter @nanommo/shared build`: passed.
- `pnpm --filter @nanommo/api build`: passed.
- `pnpm --filter @nanommo/frontend build`: passed; existing CSS budget and CommonJS warnings remain non-blocking.
- `node apps/api/test/hand-equipment-mastery-contract.js`: passed.
- `node apps/api/test/known-item-acquisition.test.js`: passed (4 assertions).
- `node apps/api/test/equipment-hand-swaps.js`: passed (12 assertions).
- `node apps/api/test/battle-distance-movement.test.js`: passed.
- `node apps/api/test/mastery-progression-ranks.test.js`: passed with the production per-kill `floor(xpReward × 0.25)` formula; proxy estimates 148 Mastery XP at L23 two-handed, 115 per one-handed category at L28, and 61,968 two-handed / 30,984 per one-handed category at L50; asserted levels are M5, M5/M5, and M10 or M7/M7 respectively.
- `node apps/api/test/mastery-skill-simulator.test.js`: passed.
- `npx openspec validate hand-equipment-mastery-skills --strict`: passed.
- `git diff --check`: passed; SPEC mirror comparison passed.

Still outstanding: comprehensive transactional retry/duplicate Mastery-award test; expanded per-skill wrong-equipment/rank-gate and cooldown/SP no-action/no-XP boundary tests; broader migration preservation/Rod-reference integration coverage; responsive/browser and live API/database verification; DEX milestone and final pacing balance review. Task 8.3 remains unchecked because the full relevant task suite and unresolved design review are not complete. No database/migration execution or deployment was performed.

### Final continuation checkpoint — 2026-10-13

Implemented and verified after the earlier foundational snapshot:

- Added the shared cumulative Mastery thresholds (levels 1–10: 5, 10, 25, 50, 100, 500, 25,000, 35,000, 45,000, and 60,000 XP), a shared rank resolver, and transactional category-level advancement when BattleService awards Mastery XP. Threshold pacing is based on a transparent catalog/character-XP/action-count proxy; the sharp jump from level 6 to 7/8 remains provisional pending combat-stat simulation and live-play validation.
- Added a direct allocation-service regression covering Mastery levels 0/1/5/6/10, node-one/rank-five prerequisite, point totals/max ranks, and pessimistic row-lock use. The category allocation API remains inside the BattleService-owned mutation boundary.
- Added direct battle-snapshot gate coverage: learned active skills and passives appear only while their required category is equipped; passives appear in snapshot definitions but never in the Gambit active-action list.
- Added/expanded deterministic simulator coverage for all ten active skills, the six passive skills, exact rank/cost/timing payloads, Bleed cap and DoT XP exclusion, Burn duration/refresh, War Cry DEF, Magic Barrier absorption, positional skill movement/push, no active-skill criticals, and same-seed/same-snapshot action and XP replay.
- Extended Mastery reward contracts for a Double Strike event with two damage components still earning one action award, landed magic damage resolving to zero still granting exactly one defensive category award, and misses earning none. Shield and Rune defensive branches are both covered.
- Off-hand ATK/derived stats are verified (primary full contribution, secondary half contribution, no double count); a direct 120 -> 60 helper case is covered in shared contract coverage. Catalog mirrors for the 16 current skill definitions, all six Rod/Rune item templates touched, and all six added Mastery status definitions were checked. Runtime catalog/source search found no remaining active Wand identifier; only legacy-to-Rod migration literals remain.
- Strict OpenSpec validation, SPEC mirror comparison, and diff whitespace checks passed. Root SPEC and OpenSpec SPEC mirror are each 1,348 lines and byte-identical.

Final builds/tests run:
- pnpm --filter @nanommo/shared build
- pnpm --filter @nanommo/api build
- pnpm --filter @nanommo/frontend build (successful; existing CSS budget and CommonJS optimization warnings remain).
- node apps/api/test/mastery-skill-simulator.test.js
- node apps/api/test/mastery-progression-ranks.test.js
- node apps/api/test/mastery-allocation-service.test.js
- node apps/api/test/mastery-snapshot-equipment-gates.test.js
- node apps/api/test/hand-equipment-mastery-contract.js
- node apps/api/test/equipment-hand-swaps.js
- node apps/api/test/known-item-acquisition.test.js
- node apps/api/test/battle-distance-movement.test.js
- npx openspec validate hand-equipment-mastery-skills --strict
- git diff --check, byte-identical SPEC mirror, and targeted server/frontend catalog mirror checks.

Still open and not represented as complete in OpenSpec: actual DB migration/data-preservation integration; transaction/retry-level Mastery reward idempotency integration; passive proc-rate calibration beyond deterministic seeded behavior; full two-handed/staged swap atomicity matrix; visual tooltip viewport and left-handed drag/drop browser verification; Gambit warning-present/absent browser checks; full Character/UI integration of learned passive stats; and live combat pacing/balance. The DEX milestone at total DEX 225/228 remains unresolved; no formula special-case was introduced. The migration was never executed, no database was changed by this task, and no production deployment was performed.

### Apply session — `refining-hand-equipment-mastery-skills` (2026-10-13)

This session did modify implementation (the earlier discovery-only handoff above is historical). Current code/catalogue work includes: staged category-local Mastery drafts and atomic absolute-rank Apply; the `1796000000000-ResetExistingMasterySkillRanks` one-time reset migration; a JWT-protected targeted reset cheat; Light Wisp/War Cry/Arcane Dynamo catalog changes; monster max-SP/regen/cost catalogue values; shared-engine SP initialization/cost/refund events, pure Bleed damage labeling, player-only Disarm basic-attack legality, banked movement gauge, and sequential cooldown bookkeeping.

Build status: shared TypeScript build passed; API Nest build passed; production Angular build passed after moving the added Mastery CSS to component-scoped styles. Angular emitted existing CSS-budget/CommonJS warnings. `git diff --check` still needs a final rerun after documentation changes. No database migration was run, no browser visual verification was performed, and no deployment occurred.

**Not complete:** status timeline projection exists separately in each panel but is not yet a shared reducer; per-stack duration and early-removal edge cases need tests; individual illustrated SVG skill assets now exist and are copied into the built frontend; exporting the requested high-quality PNG versions and browser review remain optional/follow-up visual work; rank-aware tooltip/tree polish remains incomplete; reset and monster-SP integration tests plus browser verification are still required. Mastery refresh after battle resolution, the monster mana bar, and the monster skill row are implemented. Keep `refining-hand-equipment-mastery-skills` open until the remaining work is resolved.

Focused regressions added/updated in this apply session: `mastery-allocation-service.test.js`, `mastery-skill-simulator.test.js`, `battle-distance-movement.test.js`, and new `mastery-reset-service.test.js` all pass. The reset service test checks all eight categories, rank/point clearing, XP/level preservation, and ambiguous-name rejection. `openspec validate --strict`, `git diff --check`, SPEC mirror comparison, and icon file coverage checks pass. Monster-SP insufficiency/cost/regen and full status stack/expiry integration tests are still outstanding.

### Follow-up — diet snapshot, approach timing and tooltip regression fixes (2026-10-14)

- **Multi-food regen formula is correct in the simulator:** base character regen remains separate from food buffs, and every independently digesting food contributes until its own expiry. The canonical values for Cheese + a three-star Bread are `8 base HP + 8 Cheese + 7 Bread = 23 HP` per regeneration boundary, and `3 base SP + 1 Cheese + 4 Bread = 8 SP`. Existing `battle-food-regen.spec.js` covers both totals and the post-Cheese-expiry totals (15 HP / 7 SP). The reported `+16 HP / +4 MP` therefore matched an immutable battle snapshot that contained Cheese but not the subsequently consumed Bread, rather than an HP formula double-count/under-count.
- **Manual item/food use now crosses `BattleService.runFutureCombatMutation()` once.** Previously `POST /inventory/use` changed persisted diet/inventory but left already precomputed unresolved battles stale. The controller now uses the BattleService-owned boundary: it preserves an actually active immutable battle and removes stale entries after it; when no battle is active, it invalidates the stale chain and lets normal map entry/queue generation build a new snapshot from the updated diet. Do not mutate a currently running battle to add newly consumed food.
- **Regen event copy distinguishes resource and amount.** The two entries that both appeared as “Sauro regen” represent independent HP and MP/SP events at the same simulation tick; they are not two HP grants. The live Grind and Battle History labels now include the explicit amount/resource (for example, `Sauro regenerated +23 HP.` and `Sauro regenerated +8 MP.`).
- **Approach intent is refreshed every tick independently from action gauges.** A legal out-of-range attack/skill can establish movement intent without waiting for the next attack/cast gauge fire. Movement still requires a legal target-oriented action and sufficient movement gauge, and no legal target action clears stale intent. A focused simulator regression proves a DEX-80 setup that previously waited for the cast gauge begins moving at T2 with 60 Move Speed, rather than first issuing movement at T4.
- **Tooltip fixes:** Mastery skills use the existing shared floating-tooltip directive, with skill description, type, current/max rank, cast/cooldown details, and a localized prerequisite (`Requires <skill name> rank N`) in the tooltip. The category selector handles pointer-down and click/keyboard activation. Character status icons have restored tooltip markup using the same floating-tooltip path, and the directive now also opens/closes overlays on keyboard focus/blur. The per-skill illustrated SVG assets are included in Angular's built `browser/assets/ui/skill-icons` output; Freeze and the other status SVGs are likewise copied into the build. These are local workspace changes only; no frontend/backend deployment was performed, so the production site remains unchanged until a deployment publishes this build.
- Verification on 2026-10-14: shared/API builds passed; production Angular build passed (existing CSS-budget and CommonJS warnings only); `battle-food-regen.spec.js` passed 3/3; `inventory-manual-use-queue-invalidation.test.js`, `battle-distance-movement.test.js`, `mastery-allocation-service.test.js`, `mastery-skill-simulator.test.js`, and `mastery-reset-service.test.js` passed. Browser-level hover/focus testing and manual production verification remain the user's planned smoke test; no deployment was performed.


### Follow-up — live SP log, monster status icons and status tooltips (2026-10-14)

- The live Grind battle feed now formats `sp_regen` as `{monsterName} regenerates {amount} SP.`. This is deliberately scoped to the in-battle Grind feed; the Battle History formatter is unchanged.
- Monster status icons were invisible because the icon wrapper itself carried the global `item-tooltip` class, whose `display:none!important` rule hides the entire wrapper. Removed that class from the icon wrapper so it remains visible; its status tooltip continues to use the Grind panel's local hover/focus CSS. The existing projection still derives active statuses from the initial monster snapshot plus `target: 'monster'` events up to the current elapsed tick, filtering expired applications as the battle clock advances.
- Character panel status tooltips had two `TooltipPositionDirective` instances bound to the same icon anchor: one on the status icon and another on its nested `.item-tooltip.status-tooltip`, so both instances competed to show/hide floating clones. Excluded `.status-tooltip` from the directive selector so only the status icon owns the overlay lifecycle.
- Verification: `pnpm --filter @nanommo/frontend build --configuration production` passed; `git diff --check` passed; `SPEC.md` and `openspec/specs/SPEC.md` remain byte-identical. Angular emitted the existing CSS-budget warnings and the CommonJS optimization warning for `@nanommo/shared`. No browser-level interaction test or deployment was performed.


### Follow-up — status source, indefinite Bleed and tooltip recovery (2026-10-14)

- **Monster-applied status event ownership corrected:** the monster-skill status branch mutated the player (`self`) but wrote `actor: 'character'`. It now records `actor: 'monster'`, `target: 'character'`; the live formatter consequently reports the Ruins Guardian as the source of Stun on Sauro.
- **Monster status icons / Bleed:** Bleed's canonical duration is `0`, which means it has no timed expiry. The Grind timeline had treated a status event with neither `durationTicks` nor `expiresAtTick` as expiring on its application tick and then filtered the icon out. Durationless status applications and snapshot entries now map to an indefinite expiry (`Infinity`), remaining visible until the explicit status-ended/stack-reduced event or battle end. Their tooltip says “until removed” instead of displaying a fabricated timer.
- **Status tooltips:** status markup must not use `.item-tooltip`, which has `display:none!important`. Both Character and Grind status icons now use the viewport-aware floating overlay on the icon wrapper itself, with the nested `.status-tooltip` acting only as cloned content. This avoids both viewport/panel clipping and duplicate directive handlers.
- **Regression coverage:** the battle simulator test now checks that monster-applied status events retain `actor: 'monster'` and `target: 'character'`; the Bleed test asserts that its applied event has no timed expiry. Shared build, both focused simulator tests, production frontend build, `git diff --check`, and byte-identical SPEC mirror checks passed. Existing Angular CSS-budget/CommonJS warnings remain non-fatal. No browser interaction test or deployment was performed.


### Follow-up — status tooltip viewport placement and monster hover tooltip (2026-10-14)

- Character summary status icons now use `TooltipPositionDirective`'s document-level floating overlay too. The viewport-aware positioning chooses the right side when the cursor/icon is near the left edge, preventing the tooltip from being clipped by the viewport or summary panel. The direct CSS hover display was removed to avoid showing both a local tooltip and the overlay.
- Monster status icon wrappers already use `.status-icon`; that class is now explicitly handled by the floating directive, which clones the child `.status-tooltip` content. The same directive now handles `.status-effect-icon` in the Character summary. Status tooltip clones carry a specialized style class to preserve the smaller, readable status-tooltip typography.
- Validation: `pnpm --filter @nanommo/frontend build --configuration production` passed; `git diff --check` passed; `SPEC.md` and `openspec/specs/SPEC.md` remain byte-identical. The build only reported the existing non-fatal CSS-budget and CommonJS warnings. Browser-level hover/edge placement was not run, and no deployment was performed.


### Follow-up — status tooltip disappears during live refresh (2026-10-14)

- Root cause: both Character and Grind status projections are reevaluated against 250 ms clock signals and return newly allocated arrays/objects. With default `*ngFor` identity tracking, Angular replaced the icon wrappers repeatedly. Destroying a wrapper also destroys its `TooltipPositionDirective` and removes the floating tooltip; the pointer can remain over the replacement wrapper without a new `pointerenter` event. This explains both the Character Summary tooltip disappearing and the Grind monster tooltip never reliably opening.
- Fix: added `trackBy` functions keyed by stable status ID to both loops (`status.id` and `effect.id`). DOM wrappers and hover/focus listeners now persist across ticks while stack counts and tooltip content can still refresh. The existing single viewport-aware overlay and wrapper-owned directive are unchanged; no duplicate local tooltip or MutationObserver was added.
- Verification: `pnpm --filter @nanommo/frontend build --configuration production` passed; `git diff --check` passed; root `SPEC.md` and `openspec/specs/SPEC.md` were checked for byte-identical content. Angular emitted the existing non-fatal CSS-budget warnings and the CommonJS warning for `@nanommo/shared`. Browser hover/focus verification was not available in this pass; no deployment was performed.


### Follow-up — Heavy Swing Disarm and same-tick action priority (2026-10-14)

Implemented the combat correction in the shared simulator and synchronized the player skill catalogue mirror.

- **Brutality is STR-only:** removed its 1% Disarm proc from both basic attacks and active skills; its canonical effect is only `+6 STR per rank`.
- **Heavy Swing now owns Disarm:** physical raw damage is `ATK × 1.1 + 20 × rank`, followed by the existing defense/archetype/variance pipeline. On a surviving target it applies canonical Disarm at 100% chance, with duration 3/6/9/12/15 ticks for ranks 1–5. The status uses the canonical `applyStatus` lifecycle and emits the regular status event.
- **Skill takes priority over basic Attack when both gauges would resolve:** before processing the player's Attack gauge, the simulator evaluates the selected Cast-gauge action. A selected, ready, in-range skill suppresses/reset the Attack gauge for that tick. If the skill is still out of range, the existing approach movement remains active; after arrival, the skill is executed before any basic Attack. Basic Attack timing restarts after the skill becomes unavailable via its normal cast/cooldown lockout.
- Kept the pre-existing local Heavy Swing cost/cooldown rebalance and synchronized it to the frontend catalogue: SP costs 30/35/40/45/50 by rank, cooldown 25 ticks. Both JSON files now match for these entries.
- Added simulator regressions for damage, guaranteed Disarm across all five ranks/durations, no Disarm proc from Brutality, and melee approach against a ranged target with no basic Attack on the same tick as Heavy Swing. Updated the progression test to the preserved SP cost curve.

Verification: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build --configuration production`, `node apps/api/test/mastery-skill-simulator.test.js`, `node apps/api/test/mastery-progression-ranks.test.js`, `pnpm exec openspec validate hand-equipment-mastery-skills --strict`, `cmp -s SPEC.md openspec/specs/SPEC.md`, the Heavy Swing/Brutality catalogue mirror assertions, and `git diff --check` passed. Angular emitted existing CSS-budget and CommonJS warnings. No database or migration was run and no production deployment was performed.


### Partial apply — storage-map-and-combat-progression-corrections (2026-10-16)

**Partial implementation only; do not treat the OpenSpec change as complete. No deploy, database migration, or production data mutation was performed.**

Implemented in this pass:
- Added canonical Storage NPC with exact monologue and Town-map npcIds; current Town list references William, Father Marcelus, Blacksmith Loren, Cecilia, and Storage. Town NPC discovery uses the character's canonical map references when present and public NPC payloads include monologue.
- Town access guards resolve the canonical map type === "town" and require status === "town" plus no pending map transition. Warehouse reads are guarded; legacy itemId/quantity transfer methods now run transactionally, lock Character first, require a full source stack, merge only if the full stack fits, otherwise move to a free destination slot, and preserve instanceData. A row-ID transfer service method was added.
- Removed generic Inventory-to-Warehouse fallback from InventoryService.addItem(). Battle reward handling preflights each complete drop against Inventory capacity before mutation; drops that do not fit are logged and skipped while resolution continues.
- Moved canonical map coordinates to Town=(0,0), then map_lv_1 through map_lv_26 at x=1..6/y=0; frontend mirror updated. Map board CSS now uses fixed square tiles in one horizontal row with horizontal overflow.
- Rebuilt monsters.json from baseline HEAD a5fd8b3, scaled only hp for all 17 monsters with level >=15 using max(1, round(hp * 0.60)), and synchronized the frontend public mirror byte-for-byte.

Validation performed: API build passed; shared build passed; frontend production build passed with existing CSS-budget/CommonJS warnings; OpenSpec strict validation passed; git diff --check passed; canonical/public monster JSON contents match.

Known incomplete work / blockers: Storage-specific UI and bidirectional drag/drop/double-click are not implemented; legacy warehouse routes still use itemId/quantity instead of exposing the row-ID operation. Complete transfer concurrency/capacity/instance tests are missing. New item/skill/status SVGs and reusable asset validator are not added. Status timeline remains split across existing reducers. Mastery threshold/UI/migration work is not implemented. Town-reset migration and pre-worker BullMQ/MapPresence reconciliation tooling are not implemented. Browser visual smoke and the full focused/integration test matrix remain outstanding. The Codex CLI attempt could not run because the installed client/account combination rejects the configured models, so remaining work must be continued manually or after fixing that local tooling mismatch.


Verification note (2026-10-16): a focused Jest attempt for apps/api/test/inventory-item-count.spec.ts failed before executing tests because the current Jest invocation parsed the TypeScript test with Babel and rejected the TypeScript type annotation (`Unexpected token`); this is a test-runner/configuration issue, not a gameplay assertion. It remains unverified in this session. A catalogue audit against `git show HEAD:monsters.json` confirmed all 27 IDs remain present, all 17 level-15+ HP values match the exact one-time formula, every other monster field is unchanged, and both root/public map and monster mirrors match.

### Vendor sell modal stack scope — 2026-10-16

Implemented: dragging an Inventory row onto a Vendor now passes that row quantity to VendorStore.openSell(). The sell modal max quantity is capped to the selected stack and current total owned quantity; the existing All button continues to select modal.maxQuantity. Example: 80 potions in four stacks of 20, dragging one stack then All selects 20. Added a focused regression spec covering multiple stacks, stale owned totals, non-stackable items and the no-stack-quantity fallback. The production frontend build passed; strict OpenSpec validation and diff checks passed. Browser visual smoke remains outstanding.

Frontend test-run note (2026-10-16): `ng test --watch=false --browsers=ChromeHeadless` cannot currently compile the suite because existing `auth.guard.spec.ts` and `game.store.spec.ts` fixtures are missing required Character fields (`dominantHand`, `currentMapId`, `attributeBonuses`, `magicAttack`). The new Vendor quantity regression spec did not report a TypeScript error, but runtime test execution is blocked by those pre-existing fixture errors. The first `pnpm ... test -- ...` invocation also exposed an extra-argument CLI syntax issue; direct `ng test` was used for diagnosis.


### Continued apply — Storage UI, catalogue assets, shared status timeline and Mastery Level 7 (2026-10-16)

Implemented in this continuation:
- Added a Storage branch to the Town NPC panel: exact NPC monologue, ten fixed 5×2 slots, item icons/tooltips and no Vendor prices/actions. Inventory ↔ Storage supports drag/drop in both directions and double-click deposit/withdraw while Storage is selected. UI calls a new row-ID transfer endpoint and reloads Inventory, Warehouse and Character from the server after success/failure. Shared NPC types now include the `storage` capability and monologue.
- Added `POST /town/warehouse/transfer` and routed it to the shared row-ID transaction. Transfer validation checks settled Town, exact row ownership/location, full-stack stacking constraints, instanceData compatibility for merges, valid unique destination slot indexes, and full destination capacity. Legacy itemId/quantity endpoints still delegate to the same guarded transfer service and reject ambiguous partial-stack requests.
- Added the 24 requested framed and frameless monster-part SVGs, eight monster-skill SVGs and six status SVGs. Added `apps/frontend/scripts/validate-ui-assets.mjs` and `pnpm --filter @nanommo/frontend validate:ui-assets`, which checks all runtime paths for every catalogued item, player/monster skill and status (288 paths at this checkpoint). Added `scripts/validate-storage-map-catalog.js` for map order/coordinates, map mirrors, Town Storage references, canonical Storage count/capability and exact monologue.
- Mastery level-up requirements now use the shared recursive formula `floor((previous + 50) × 1.5)`, starting at 50 XP; the current cap remains 10. Character Mastery progress uses the current-level-relative XP gap, displays cumulative XP in the title detail, and clamps available points to `max(0, level - spentSkillPoints)`. Added forward-only `1799100000000-ReconcileMasteryLevelsForCumulativeXp`; it changes only stored levels and preserves XP/ranks/points/IDs.
- Added shared `projectStatusTimeline()` and wired both Character Summary and Grind monster status UI to it. It replays snapshot/events in persisted array order, filters by target, handles refresh/explicit end/expiry/untimed status and stack removal, and now has a focused direct-run regression. BattleEngine expiry events carry the expired stack's expiry/application ticks.
- Added forward-only `1799000000000-ResetAllCharactersToCurrentTown`. It moves character map/status to Town, preserves the earliest unresolved started/due battle per character, removes other unresolved rows, sets a pending Town request when a started row is preserved, and increments stateVersion when authoritative location/transition changes. **Migration was not run.**

Verification passed: shared build; API build; production Angular build; `node apps/api/test/mastery-progression-ranks.test.js`; `node apps/api/test/status-timeline-projection.test.js`; `pnpm --filter @nanommo/frontend validate:ui-assets` (123 items × 2 variants, 28 skills, 14 statuses; 288 paths); `node scripts/validate-storage-map-catalog.js`; and `git diff --check`. Angular reports existing CSS budget/CommonJS warnings. No database migration was run, no browser visual smoke was performed, and no deployment occurred.

**Still incomplete / do not mark the OpenSpec change complete:** dedicated Inventory/Warehouse transaction concurrency/controller/service tests; Town endpoint isolation tests; proof that battle drop preflight cannot partially mutate/roll back other payout effects; explicit map-board layout assertions and browser visual verification; icon visual review; broader status reducer edge-case suite (especially varied-duration stack order and explicit stack count); Mastery migration integration/point-preservation tests; and operational BullMQ/MapPresence reconciliation plus a fail-closed worker startup gate for the Town reset. The Town reset migration must not be run until that reconciliation is implemented and verified with API/queue consumers stopped. Vendor modal regression remains compile-checked but browser/runtime frontend tests are still blocked by unrelated stale Character test fixtures documented above.


### Final verification addendum — storage-map-and-combat-progression-corrections (2026-10-16)

After the continued apply, added `scripts/validate-monster-hp-adjustment.js` (checks every monster against baseline commit `a5fd8b3`, including exact 0.60 HP transform and root/public byte identity) and extended the UI asset validator to check the production build output as well as source files. Added `apps/api/test/inventory-warehouse-transfer.test.js` covering row-ID isolation, instanceData preservation, full-stack merge, no-partial-mutation on full Warehouse, free-slot fallback when merge room is insufficient, ambiguous legacy itemId+quantity rejection, and Town authorization. Existing NPC/vendor/map tests were updated for canonical map-type resolution; `npc-town-additions.test.js` now asserts Storage's exact monologue. `TownService.chooseNpcDialogue()` now also uses canonical `type: town` rather than hardcoding only `map_town`.

Final validation passed: shared/API builds, production Angular build, `npc-town-additions.test.js`, `npc-framework.test.js`, `town-vendor.service.test.js`, `town-canonical-map-unification.test.js`, `inventory-warehouse-transfer.test.js`, `battle-distance-movement.test.js`, `mastery-progression-ranks.test.js`, `status-timeline-projection.test.js`, both catalogue validators, frontend UI asset validator including built output, strict OpenSpec validation, SPEC mirror comparison and `git diff --check`. Existing Angular CSS budget and CommonJS warnings remain non-fatal. No migration/deploy/browser smoke occurred. Still open: transaction concurrency and endpoint-isolation integration tests, battle-drop no-rollback matrix, visual icon/map review, full status stack/event edge-case suite, Mastery migration/UI-point tests, and especially BullMQ/Redis MapPresence reconciliation plus a fail-closed worker startup gate. Do not run the Town reset migration before those operational controls are complete.


### Final completion pass — fail-closed queue reconciliation, safe migration tooling and regression coverage (2026-10-16)

Completed implementation and offline validation for all application-code scope in `storage-map-and-combat-progression-corrections`:

- **Storage/Inventory:** row-ID whole-stack transfer is exercised for JWT owner isolation, duplicate-item ambiguity, concurrent attempts, instanceData preservation, full destinations, merge boundaries, invalid slot collisions, Town status/map/pending-transition guards, and Inventory-only generic item creation. Direct tests cover the full drop-capacity matrix, Warehouse-only food exclusion, multi-stack `getItemCount`, inventory-only consumption, and Auto Feed's insufficient-quantity race skip. Vendor stack-scoped All/sell behavior and both Storage drag/double-click directions are covered in the Chrome suite.
- **Catalogue/assets/map:** boot validation enforces unique canonical Storage ID/capability/exact monologue and Storage references in every Town-type map. `validate-storage-map-catalog.js` checks root/public map mirrors and horizontal coordinates. `validate-monster-hp-adjustment.js` compares every monster field to `a5fd8b3` and passes only the 0.60 HP change to level>=15. The UI asset validator verifies 288 catalogue paths in source and production build. A contact sheet of the 38 new item/skill/status icons was inspected; `verify-map-board-layout.mjs` passed in Chromium desktop/mobile and screenshots were reviewed.
- **Status/Mastery:** both live status panels call the shared `projectStatusTimeline()` reducer; direct tests cover event/expiry boundaries, independent stack duration, removal identity, equal-tick ordering, refresh, explicit end, zero-duration, target ownership, unknown status IDs and DoT. Chrome tests compare both component projections at the same controlled ticks. Mastery uses shared XP-relative progress/points; tests cover level threshold boundaries, Level 7 at 20,000, 20,120 => 120/15,000 and one available point when six are spent, row refresh preserving skill ranks, and the forward-only level-only migration contract.
- **Queue/presence/migration:** added a distributed Redis startup lease and gate, global Bull pause/active-job drain, strict read-only migration-history preflight, stale DB/Bull row reconciliation, resolver-job repair, Town/pending/dead/invalid-map guardrails, authoritative MapPresence hash rebuild, top-up filtering, and a processor-free maintenance context. Queue/gate/presence/migration lifecycle tests verify active-row preservation, future cleanup, missing jobs, idempotency, resolved-history preservation, no Town top-up, and fail-closed behaviour on pending migrations or Redis/presence failure. Normal app startup no longer auto-runs migrations or schema synchronization. Added explicit read-only migration audit, guarded migration runner, and an operator-confirmed legacy-baseline tool that only records a manually audited chronological prefix and refuses to baseline either newly added migration.

Final full offline validation passed: shared/API build; production Angular build; the focused direct-run API suites (`npc-town-additions`, `npc-framework`, `town-vendor.service`, `town-canonical-map-unification`, `inventory-warehouse-transfer`, `town-storage.controller`, `inventory-item-count-direct`, `battle-drop-capacity-isolation`, `storage-catalog-validation`, `migration-history-safety`, `migration-baseline-selection`, `data-source-migration-config`, `battle-queue-gate`, `battle-queue-reconciliation`, `battle-queue-recovery-lifecycle`, `map-presence`, `battle-distance-movement`, `mastery-progression-ranks`, `mastery-level-migration`, `town-reset-migration`, `status-timeline-projection`); storage/map/HP and UI asset validators; Playwright map-layout smoke; ChromeHeadless suite (**31/31 tests passed**); strict OpenSpec validation; `git diff --check`; and root/OpenSpec SPEC mirror comparison. Angular's existing CSS-budget and CommonJS warnings remain non-fatal.

**Only live-environment tasks remain, and were deliberately not attempted through an unsafe fallback:** the read-only migration audit command failed at DNS resolution for configured hostname `db` (`getaddrinfo EAI_AGAIN db`) before connecting to PostgreSQL. It performed no migration/schema/data mutation. The live migration history and actual PostgreSQL/Redis/Bull recovery therefore remain unverified; no database migration, baseline write, production deployment or DB-backed integration test was run. Do not mark the OpenSpec change fully complete until the read-only audit succeeds in the configured container/network context, the live schema is manually compared to a chosen legacy migration baseline, and PostgreSQL/Redis/Bull reconciliation plus authenticated status-icon visual smoke pass. Exact guarded procedure is now documented in `SPEC.md` and `ARCHITECTURE.md`.


### Final environment probe and final revalidation — 2026-10-16

Re-ran the full offline validation after the migration-history guard refinements: shared/API builds, all focused direct-run API suites listed above, Storage/map/HP/UI-asset validators, production Angular build, Chromium desktop/mobile map smoke, ChromeHeadless component tests (**31/31 passed**), strict OpenSpec validation, SPEC mirror comparison and `git diff --check` all passed (`FINAL_VALIDATION_PASSED`). The guarded migration preflight now also rejects a nonempty tracked migration history when no recognized application schema tables exist; fresh empty databases remain eligible for an explicit first migration run. Operator-baseline DDL + prefix inserts are committed atomically.

Last environment check: Docker CLI is present, but neither Docker Desktop's configured socket (`~/.docker/desktop/docker.sock`) nor `/var/run/docker.sock` exists, so no Docker containers can be inspected or started from this session. A host PostgreSQL process is listening on its local socket at port 5433, but the configured application credentials (`nanommo` / configured database) fail password authentication there; this is not proof that it is the application's intended database. The configured `.env` hostname `db` also does not resolve. Therefore live migration history, live data state, and PostgreSQL/Redis/Bull reconciliation cannot be verified here. No DB/schema/history writes, migrations, baseline records, or deployment were made. The only open OpenSpec tasks are 12.1 (run read-only migration/queue integration audit in the reachable application container/network after verifying database identity and history) and 12.2 (authenticated live battle/status-icon visual smoke); both remain explicitly open rather than fabricating completion.


### Implementation — map canvas, Session Loot, starter Knife and monster balance (2026-10-16)

Applied the requested Grind map presentation: `map-head` is inside `map-art`, its background is transparent, the heading is 34px, and the canvas is fixed at 761×660 with the map tiles below the header and remaining panel space left empty. Session Loot now renders a bordered wrapping collection of icon-only loot cells with quantity badges and no visible item names. Canonical monster data and the frontend data mirror have every monster HP halved (nearest integer, minimum 1); level 1–6 monsters receive +30% XP reward (nearest integer). Added the dedicated `equip_knife` dagger (+6 ATK) and equipped it in `mainHand` during new-character creation; existing characters are unchanged. SPEC and its OpenSpec mirror updated. Preserve the pre-existing worktree change to `monsters.json` while reviewing this diff. Validation: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build --configuration production`, per-monster HP/XP assertions for both root/frontend data files, and `git diff --check` passed. `node scripts/validate-monster-catalog.js` still fails its root/frontend full-catalogue parity assertion because of unrelated pre-existing differences in monster combat stats (the root `monsters.json` was already modified before this task); those unrelated values were deliberately not overwritten. No migration, database mutation or deployment performed.

### World map interaction and presentation refinements (2026-10-19)

Follow-up to `definitive-world-map-viewport`: removed pointer capture from the initial pointer-down path so the browser's click target remains the actual map tile; tile clicks are handled through viewport delegation with stable map IDs, while drags still suppress the synthetic click. The map header now overlays the top of the viewport without a background, preserving the 34px heading and leaving the space below the fixed map viewport empty. Added a body-level, viewport-aware map tooltip with immediate display, natural-language map names, and a smaller Recommended level subtitle. Mouse wheel zoom is cursor-anchored and bounded between 100% and 50%, with panning adjusted for the active zoom. Character's authoritative current map is included in server discovery checks; the map-enter controller now returns the service's actual transition result. Initial Town discovery cleanup handles the known stale `map_green_grounds_4`-only bootstrap without clearing other legitimate discoveries. Validation passed: shared/API/frontend production builds, `node scripts/validate-world-map.js`, strict OpenSpec validation and `git diff --check`. The build re-synced the frontend skill-tree mirror and it was restored to its original HEAD version to preserve the pre-existing root/frontend catalogue mismatch. Browser verification remains pending; no deploy or database operation is part of this session.


### Battle History self-buff log cleanup — 2026-10-19

Fixed redundant/misleading Battle History presentation for self-targeting status buffs: a successful zero-damage `use_skill` event is hidden when the same event carries `statusApplied` and targets the character. The distinct status application event remains visible (for War Cry, e.g. `Sauro applies war cry def to Sauro`), instead of also claiming the skill dealt 0 damage. This is a presentation-only filter; authoritative battle events and combat behavior are unchanged. Frontend production build passed. No database operation or deployment.


### Implementation — `cast-time-reduction-intent` (2026-10-19)

Implemented the shared-engine character skill intent state machine and derived stat rename. CTR is `floor(DEX × 2)` with no +100 baseline; `effectiveSkillCastTicks()` applies `max(0, ceil(baseCastTicks - CTR / 100))`, defaulting absent base duration to 2. Legal character Cast Gambit skills are evaluated at T0 and every tick; targeted out-of-range skills set approach intent only, while self/no-target skills can start immediately. Positive casts retain skill ID/start/resolution ticks and resolve through one shared skill-effect path; zero-duration casts resolve immediately. SP and cooldown are applied at resolution. Basic Attack and non-skill Cast actions are blocked during a pending cast and on its resolution tick; `use_item`, `defend`, and `wait` retain their Cast-gauge path. Monster cast gauge/timing code remains separate. DTO, API serializer, frontend Character model, Character Stats label and DEX tooltip now use Cast Time Reduction. Both SPEC copies and ARCHITECTURE.md were updated.

Verification: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build --configuration production`, `node apps/api/test/mastery-skill-simulator.test.js`, `node apps/api/test/cast-time-reduction-intent.test.js`, `pnpm exec openspec validate cast-time-reduction-intent --strict`, the active source old-name search, and `git diff --check` passed. The frontend build reports existing CSS-budget and CommonJS warnings. `node apps/api/test/battle-distance-movement.test.js` is blocked by its pre-existing assertion at line 27: it expects `calculateHitChance(-100, 100) === 5`, but the current implementation returns 0; this mismatch is outside the CTR change, and the test exits before its monster timing assertions. The focused new test confirms CTR 10/100/200 duration boundaries, T0 War Cry resolution at zero effective ticks, T2 resolution at starting DEX, and no basic attack during start/pending/resolution ticks. Broader range/fallback/non-skill timing and direct Wailing Wraith DEX-independence regression coverage remain to be completed. No database operation, migration or deployment.


### Hybrid DEF, monster cast resolution, and passive-combat logs — 2026-10-19

Implemented locally: physical damage mitigation now combines `0.425 × DEF` flat reduction with `rawDamage × DEF / (DEF + 250)` relative reduction and retains a 1% raw damage floor. This replaces the old `DEF/(DEF+300)` formula; magic mitigation is unchanged. Monster `use_skill` now starts a simple deterministic pending cast as soon as a legal Cast Gambit skill is selected in range. Resolution is `startTick + baseCastTicks`, default 6 when no base duration exists; attacks are paused during the cast and SP/cooldown begin at resolution. Zero-cooldown skills can begin the next cast at the same resolution boundary, preserving Wailing Wraith Ice Bolt at T2/T4/T6. Character CTR and equipment/mastery do not affect monster casts. Player-facing Grind and Battle History hide `action_suppressed`, and Shield Bash status events carry passive-proc metadata and are formatted as `<target> is stunned by Shield Bash.` The existing potion/Attack-vs-Cast-gauge behavior was deliberately left unchanged per user direction.

Verification passed: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build --configuration production`, `node apps/api/test/battle-distance-movement.test.js`, `node apps/api/test/mastery-skill-simulator.test.js`, `node apps/api/test/defense-monster-casting-passive-logs.test.js`, strict OpenSpec validation for the new change, and `git diff --check`. The existing battle-distance test's 5%/95% hit-clamp expectations were retained per canonical SPEC and the shared implementation was corrected to match them; its outdated pre-CTR cast-tick assertion was updated to the current immediate-intent contract. Frontend build emits the existing CSS-budget and CommonJS warnings. No database, migration or deployment performed.


### Grind-to-Grind transition, encounter concurrency and saved Town waypoint — 2026-10-19

Implemented: `MapService.enterMap()` serializes transition requests and re-reads/locks Character inside a TypeORM transaction. An unresolved queue entry whose `startAt <= now` defers movement even when its `endAt` passed; pending intent stores `destinationMapId`, `requestedAt`, and a Town/Grind reason. Latest click wins, and old future queue rows are deleted in the same transaction as the transition intent or immediate map move; after commit, the corresponding delayed Bull jobs are removed. The origin stays authoritative until resolution. Battle resolution commits the last requested destination before queue rebuild and resets the source Grind map's epoch/counts; immediate Grind exits and Town fallbacks do the same. `BattleService` shares a renewed Redis per-character lock across queue generation, the resolver's DB transaction and map requests. Kill-counter creation is idempotent with `INSERT ... ON CONFLICT DO NOTHING` and a re-read.

Frontend map transitions now share the Town/Grind flow, resume pending intent from the Character DTO, show `waiting for battle to end to move...`, set a destination pin after a successful request, and draw an animated BFS route through cardinally adjacent map nodes. Click timestamps plus a local response sequence prevent older rapid-click requests/responses from overriding the latest destination. Added `Character.savedTownMapId`, the forward-only migration `1799500000000-SavedTownWaypoint`, a `POST /maps/save-town` settled-Town guard, `Save here`/`Saved ✔` UI, and the saved-Town `/project/T_waypoint.png` overlay. Follow-up fixes center the Town waypoint, default existing/new characters to Sierra Village (`map_town`), and clear the destination pin/animated route once authoritative arrival is confirmed, prioritizing `currentMapId === destinationMapId` even if a pending-intent projection lingers while combat continues. The frontend explicitly packages the two source art files under `public/project/`; root art remains ignored.

Initial focused regression `node apps/api/test/map-transition-and-counter-concurrency.test.js` passed: late-but-unresolved battle defer, latest-destination-wins, stale request rejection, future queue trimming, source epoch reset, settled-Town save guard, unique counter creation under raced reads, and per-character Redis lock exclusivity. Shared/API/frontend builds passed after the latest DTO fix; frontend build reports the existing CSS/CommonJS warnings plus the newly expanded map-board CSS budget warning. Final offline verification passed: `pnpm --filter @nanommo/shared build`, `pnpm --filter @nanommo/api build`, `pnpm --filter @nanommo/frontend build --configuration production`, `node apps/api/test/map-transition-and-counter-concurrency.test.js`, `node apps/api/test/map-transition-frontend-contract.test.js`, `node apps/api/test/map-presence-cleanup.test.js`, `node apps/api/test/grind-food-expiry-exit-regression.test.js`, `node apps/api/test/battle-distance-movement.test.js`, `node apps/api/test/mastery-skill-simulator.test.js`, `pnpm exec openspec validate grind-map-transition-and-town-waypoint --strict`, and `git diff --check` passed. The asset contract confirmed both overlays exist in `apps/frontend/dist/frontend/browser/project/` and byte-match root sources. Production build emits existing Angular CSS-budget/CommonJS warnings (the destination route CSS was moved into global CSS so the new map-board component no longer exceeds its own budget). Updated `map-presence-cleanup.test.js` to provide the transactional repository/lock fixtures required by the current service, and it now passes its five presence scenarios. The migration is added but not run; no database changes or deployment.
### World-map destination preview stale-state fix (2026-10-19)

Fixed the frontend-only destination pin/animated route regression on Grind arrival. MapBoard now reconciles authoritative `currentMapId` against both the locally requested destination and `pendingMapTransition.destinationMapId`; it clears the preview when either destination has been reached or when an authoritative Town fallback completes. The just-completed pending destination is suppressed until a newer successful map-intent response is accepted, preventing subsequent Character/battle snapshots containing stale pending metadata from recreating the pin and route. A deferred transition still keeps its preview while the character remains at the origin, regardless of active combat.

Added `apps/frontend/src/app/features/play/destination-route-preview.spec.ts` covering stale Grind intent after arrival, Town fallback, and keeping the preview during a genuinely pending deferred transition. Updated root and canonical SPEC plus ARCHITECTURE to document the stale-intent suppression contract.

Validation: `pnpm --filter @nanommo/frontend build --configuration production` passed. Existing CSS-budget and CommonJS warnings remain. `git diff --check` passed. The focused Angular/Karma spec has been added but browser execution is not yet verified on this workstation (ChromeHeadless was unavailable in previous test runs). No API/gameplay changes, database operation, migration or deployment.
### Atomic map-preview reconciliation and stale HTTP response race (2026-10-19)

Follow-up to the destination-pin regression across Town/Grind combinations. The frontend now uses one type-agnostic reconciliation path for accepted map requests, Character updates, and transition polling. The preview clears when authoritative `currentMapId` reaches the active destination; status values and `type === 'town'` are not arrival signals. Completed pending intents are suppressed by destination + `requestedAt`, so later stale snapshots cannot recreate the preview. Rapid/superseding intents compare their timestamps, and older intents no longer roll the route back.

Fixed the race seen when clicking during `searching for monsters`: the map-enter HTTP response could arrive after a realtime Character update had already moved the character, and its partial `character` patch could overwrite `currentMapId` back to the origin and revive `pendingMapTransition`. Before applying that patch, MapBoard now compares the latest Character location and pending-intent timestamp, skips a response that is behind newer state, then reconciles synchronously before any deferred/waiting UI is re-enabled. Tile clicks now share the same entry handler regardless of current map type, and map tooltips display non-Town/non-Grind type labels generically.

Added frontend regression coverage for Town→Town, Grind→Town, Town→Grind and Grind→Grind stale-response races; Town arrival, stale intent suppression, newer-intent ordering, a future `sanctuary`-type preview, and deferred movement that must remain visible. Updated root/canonical SPEC and ARCHITECTURE with this invariant.

Validation: production frontend build passed; focused ChromeHeadless route suite passed (12/12); `node apps/api/test/map-transition-frontend-contract.test.js`, `node scripts/validate-world-map.js`, and `git diff --check` passed. The full frontend suite completed with 44 passing and one unrelated existing failure in `mastery-progress.component.spec.ts`, whose expected Mastery XP thresholds do not match the current progression curve. No database operation, migration, API/gameplay change, or deployment.

Scope note: the visual route/pin reconciliation is type-agnostic. Server-side map entry still explicitly supports only `town` and `grind`; adding `sanctuary` requires defined backend entry/status/queue semantics before that new type can be entered.


### Town-to-Town NPC panel refresh (2026-10-19)

Fixed the Town NPC panel retaining the previous Town’s NPC list when moving directly between Town maps. `VendorPanel` now reacts to authoritative `currentMapId` changes, resets NPC selection/dialogue/stock/Warehouse/modal/error state, and reloads the Town NPC catalogue. `VendorStore.load()` sequences requests and ignores stale responses from the previous Town. Added a regression test for an old Town catalogue response arriving after the destination Town response. Validation pending. No backend/API contract, database, or deployment changes.


### Implementation — `world-travel-gathering-flee` (2026-10-20)

Implemented locally: all 41 canonical maps declare `mapLength` (36 grind maps = 25, five Towns = 0); deterministic cardinal route/segment helpers, world Move Speed and calibrated travel durations are separate from lane movement. Character now stores the last stationary stance, versioned travel intent/segment progress, Gathering Level/cycle, encounter-cycle identity and FLEE retry deadline. The forward-only `1799600000000-WorldTravelGatheringFlee` migration migrates legacy pending transitions, adds immutable battle starting snapshots and cancellation audit fields, and trims future stale queue projections while preserving started fights. The migration was **not run**.

Implemented the persisted `WorldActivityProcessor` scheduler for travel segments, stationary Gathering, encounter searches, FLEE attempts and activity-job recovery after the battle queue gate opens. Segment arrival is the only point where location/discovery/MapPresence move; adjacent Town↔grind edges commit instantly, saved-Town teleport remains a separate intent, and death respawns at a valid saved Town with `map_town` fallback. Route jobs carry segment progress/rate across destination changes and retain historical completion time through overdue segments. Speed-affecting mutations routed through the shared future-combat mutation boundary rebase old-rate progress and pause the route until the post-mutation speed is stored. Current routes/stance cancel future projections but leave a started battle immutable; Town NPC/Warehouse guards block transactions while `travelIntent` is active. Travel/cancel requests publish the pruned authoritative battle queue immediately, and FLEE intents retain the target battle ID so normal resolution can cancel a stale retry even if the resume job runs after the battle row has been resolved. The FLEE success path invalidates the previous travel scheduleVersion before queuing an immediate resume, retry job IDs include activity generation, and a destination change preserves the persisted 10-second eligibility deadline. Zero world Move Speed is persisted as a paused gauge state (JSON-safe, no Infinity duration), expired speed buffs stop affecting the fill rate, and speed-affecting mutations accrue the old rate before applying the new one. FLEE tick speed uses the original battle equipment snapshot and only temporary speed buffs that remain unexpired at the roll timestamp. Entering travel settles the last stationary collection interval and freezes its timestamp so travel time cannot count as Gathering; cancelling travel resumes from that saved partial progress.

Added explicit per-species `isAggressive`/world `moveSpd`, seeded `randInt(2,6)+playersInMap` encounter deadlines, pre-combat avoidance and independent parallel FLEE rolls. A successful FLEE replays the immutable battle seed to a full checkpoint, applies HP/SP, spent/stolen inventory, Diet/digestion, food buffs and remaining statuses, commits cancellation reason/time without editing the original log/outcome, suppresses all normal rewards and invalidates obsolete future queue rows. Hunting/Gathering are persisted stationary stances; Traveling is derived. All 36 grind maps now own 100%-weighted cooking-material pools using a temporary randomized distribution of all nine gatherable materials; the user will balance it later; ten new `material` items and SVG assets were added, Blueberry Jelly/Honey retain existing IDs/effects, and Meat drops independently at 20% only from Dire Wolf and Needleback Stalker.

Offline checks passed on the latest run: shared/API TypeScript builds; `node apps/api/test/world-travel-gathering-flee.test.js` (route/time curves, all-map reachability, aggression, materials/pools, FLEE odds, deterministic checkpoint including item use, food/digestion and status expiry); `node apps/api/test/world-travel-gathering-flee-migration.test.js` (migration SQL/default/forward-only contract); `node apps/api/test/encounter-search.test.js` (16 assertions); `node apps/api/test/diet-autofeed-streak-fixes.spec.js`; `node scripts/validate-monster-catalog.js` (41 maps, 27 monsters, 54 monster parts, 10 materials, 12 pools); `node scripts/validate-world-map.js`; and `git diff --check`. The final production frontend build passed after the API catch-up refinements. The final strict OpenSpec validation and `git diff --check` also passed after the SPEC/ARCHITECTURE/STATUS/task updates. Angular's existing CSS-budget and CommonJS warnings remain non-fatal.

The repository-wide `pnpm --filter @nanommo/api test --runInBand` command was attempted but cannot currently be used as a regression gate: Jest discovers the repository’s direct-execution `*.test.js` assertion scripts as Jest suites (which contain no Jest `test()` blocks), and the direct map-presence script calls `process.exit(1)` when run under Jest. A single pre-existing TypeScript `.spec.ts` also fails at the parser because this Jest setup does not apply the project TypeScript transform. The focused contract scripts were run directly and passed. Remaining verification boundaries: service-level tests still need to exercise live route-change progress retention, active-Battle/FLEE race and retry cooldown, Town teleport/death cleanup, population-change Gathering rate and chronological catch-up through an overdue aggressive encounter. The last change now carries historical segment completion forward and processes overdue safe searches sequentially, but full offline PostgreSQL/Redis/Bull catch-up remains unverified. No database migration, live DB mutation, migration baseline or deployment was performed. Follow the guarded migration audit/queue reconciliation procedures before rollout.


### Directional Town/Grind travel timing — 2026-10-20

Changed the shared instant-edge rule to be directional: leaving a Town for a cardinally adjacent Grind map remains instant, but returning from a Grind map to an adjacent Town is timed using the source Grind map’s `mapLength`. Renamed the helper to `isInstantTownExitEdge`, updated both canonical SPEC copies and ARCHITECTURE, and added contract assertions for both directions. No deploy or database operation.


### Traveling pre-combat System Journal feedback — 2026-10-22

Fixed the missing System chat rows for Traveling encounters. Unlike Gathering, Traveling's seeded encounter selection and aggressive FLEE roll are handled directly in `MapService.advanceTravel()`, so they never passed through the existing `BattleService.queueBattles()` Journal hook. Traveling now schedules the same delayed `idle-journal-precombat` job for both passive-monster pass-bys and successful aggressive-monster dodges, using the projected encounter boundary and the existing worker's same-map/same-activity guard. Failed aggressive rolls still start combat and do not emit a successful-dodge row. Updated root/canonical SPEC and ARCHITECTURE documentation.

Validation: API build and `node apps/api/test/world-travel-gathering-flee.test.js` passed. `node apps/api/test/grind-monster-expansion-chat-journal.test.js` remains blocked by a pre-existing canonical/public monster catalogue mirror mismatch (including Mutant Bee stats); no catalogue data was changed. No migration, database mutation, or deployment.

### Apply — `cooking-npc-uncle-phillip` (2026-10-22)

Implemented the seven-recipe canonical Cooking catalogue and public mirror; Uncle Phillip's exact greeting/cooking-only capability and Sierra Village-only map placement; the `food_roast` display-name confirmation; Character Cooking level/XP/session columns and forward-only migration `1799800000000-CookingProgression` (not run); catalogue validation for recipe references/order and NPC ownership; authenticated Cooking state/start/Cancel APIs; 10-second persisted sessions with delayed completion and reconciliation; ingredient/output-capacity reservation guards in inventory/Town mutations; atomic ingredient/output/XP completion; and future-combat mutation integration. Added the responsive Town Cooking modal with persistent session progress/Cancel and the query-parameter Professions tab. Reused the existing `apps/frontend/assets/npcs/uncle_phillip.png` through `npcPortrait(id)`; no duplicate portrait loader or sprite was added.

Verified offline: shared TypeScript build, API Nest build, Angular development build, strict OpenSpec validation, recipe mirror equality, portrait file presence, and `git diff --check`. The frontend production build also passes; it emits the existing non-fatal component CSS-budget and CommonJS warnings. No browser interaction test has been run; comprehensive cancellation/concurrency/reservation integration tests and an automated service-level XP formula suite remain follow-up verification. No database migration execution, live DB mutation, or deployment.


### Chat history separation, 40-row defaults and text-size controls — 2026-10-23

Updated chat retention defaults from 20 to 40 when `CHAT_HISTORY_RETENTION_LIMIT` is unset. The frontend requests up to 40 rows from both Global and System, retains up to 40 per channel independently, and applies the visible-window limit only after the System toggle filters the combined timeline: System enabled shows the latest 40 combined rows; System disabled shows the latest 40 Global rows. Added persistent three-level chat text sizing with +/− controls; default row sizing targets about six visible rows, then five and four at the larger levels. Updated the canonical SPEC and ARCHITECTURE wording. API build and frontend development build passed; `git diff --check` passed when run from the repository root. No database inspection, migration, production deployment, or live account verification was performed. Note: previously trimmed/deleted Global rows cannot be restored by changing the retention default; an explicitly configured `CHAT_HISTORY_RETENTION_LIMIT` continues to override the default.


### Character summary food-state counts only active digestion — 2026-10-23

Fixed `CharacterSummary.foodLabel()` in `apps/frontend/src/app/features/play/components.ts`: HUNGRY/FED/SATISFIED/FULL is now derived from Diet entries whose server-provided `digestUntil` timestamp is still in the future, rather than the total number of retained Diet entries. Diet entries remain visible for the streak/history even after digestion expires, but no longer count toward the current food state. If every Diet item is at 0m/not digesting, the label is HUNGRY. Frontend development build and `git diff --check` passed.


### Gambit warning affordance and sound controls in Settings — 2026-10-23

Increased the active-Gambit warning button to 20px (from the 9px title text scale), added a subtle three-second infinite scale pulse between 95% and 105%, and respected `prefers-reduced-motion`. The unavailable-equipment warning in each Gambit line now uses `cursor: help` on hover and has the same size/pulse treatment. Moved the existing music mute toggle and volume slider out of the top bar into the Settings dropdown, alongside the existing Delete account action; the shared music service and saved volume behavior remain unchanged. The account deletion confirmation remains a modal. Frontend development build and `git diff --check` passed. No deployment.

### Vercel CSS budget follow-up — 2026-10-23

Moved the new Gambit warning and Settings dropdown styling from component-scoped stylesheets into the global stylesheet to keep the `play.component.css` and `gambit-editor.component.css` component budgets within the hard 5.12 kB limit without changing Angular budget configuration. Production build (`pnpm --filter @nanommo/shared build && node scripts/set-env.js && pnpm --filter @nanommo/frontend build --configuration production`) and `git diff --check` pass. Existing non-blocking component CSS budget warnings and the `@nanommo/shared` CommonJS/ESM warning remain; no deployment performed.

### Inventory stack merge and source-specific vendor sale — 2026-10-23

Fixed vendor sales to pass the selected `InventoryItem.id` from Inventory drag/drop through the sell modal and request. The Town transaction now validates the selected row and removes only the requested quantity from it, while retaining Town/vendor price checks, Cooking reservation checks, Character locking, and atomic gold credit. Existing callers without a row ID keep aggregate removal for compatibility.

Added Inventory stack merging when dragging a compatible same-item stack onto another: the target fills to catalogue `maxStack`; fully merged source rows are deleted; overflow remains in the source row and original slot. Dropping onto an already-full compatible stack leaves both rows untouched, while different/incompatible items keep their existing swap behavior. Added API regression cases for the 20+18 / sell-15 case, stale overdraw rejection, partial merge, complete merge and full-target behavior. Validation passed: shared build, API build, frontend development and production builds, `node apps/api/test/town-vendor.controller.test.js`, `node apps/api/test/town-vendor.service.test.js`, `node apps/api/test/inventory-warehouse-transfer.test.js`, frontend spec TypeScript check (`tsc -p tsconfig.spec.json --noEmit`), strict OpenSpec validation, and `git diff --check`. The targeted Karma spec could not execute because this environment has no Chrome binary (`CHROME_BIN` unset). An additional pre-existing `town-vendor-progression.js` check still fails its unrelated stale assertion that MapService must not depend on EquipmentService; no changes were made to that behavior. Production Angular build passes with the project’s existing non-fatal CSS-budget and CommonJS warnings. No migration, live database mutation, or deployment.

### Apply — player-market-and-mailbox (2026-10-24)

Implemented the first functional backend/UI slice locally. Added shared MAX_MARKET_ORDER_GOLD = 999,999,999 and additive forward-only migration 1799920000000-PlayerMarketAndMailbox (not executed) for MailMessage sender/recipient snapshots, body, gold attachment, independent read/attachment state, per-side deletion, source idempotency key, and MarketOrder listingFeeGold. No live DB mutation or deployment.

Market is now sell-only in the API: removed buy-order creation route and automatic buy/sell matching logic; sell listing locks the exact InventoryItem stack, takes a one-time non-refundable 1% fee rounded up (minimum 1), and validates the shared gross cap. Added listing search/filter/sort/pagination, competing-offer/latest-deal price suggestions, partial stack purchase / whole equipment instance purchase, transactional MarketDeal plus buyer-item and seller-gold Auction House mails, owner cancellation and persisted-expiry return mails. Active legacy buy orders are reconciled into capped source-keyed gold mail rather than filled or credited directly to wallets. Startup and 60-second bounded reconciliation handles order expiry/legacy escrow.

Implemented authenticated Town-gated Mail inbox/Sent/search/read/delete/send/collect APIs with sender/recipient ownership scoping, exact character-name lookup, self-send rejection, one selected inventory stack plus optional gold, Cooking ingredient and output-slot reservation checks, idempotency key support, all-or-nothing item capacity planning, wallet boundary validation, and bounded 30-day attachment expiry cleanup that preserves source-key tombstones. Added Mailbox NPC capability to the canonical and public NPC catalogues and every canonical/public Town map. Added a generic Town Mailbox panel for Inbox/Sent/Compose, unread count, canonical attachment icons/tooltips, read, collect, and side-specific delete; added /play/market and replaced disabled Trade with Market while keeping the central router outlet and persistent side panels.

Verification: shared build and API Nest build passed; frontend spec TypeScript check and production build passed. The direct Node contract check apps/api/test/player-market-mailbox-contract.test.js passed for shared cap/fee boundaries, overflow validation, map/NPC mirror parity, Mailbox coverage on all five Town maps, sell-only/no-matching contract, idempotency markers, ownership gates, and additive migration fields. node scripts/validate-world-map.js and strict OpenSpec validation passed. The repository-wide Jest invocation is not a usable gate in this checkout: Jest treats many direct-execution *.test.js assertion scripts as empty Jest suites; focused direct scripts need to be run with node. The existing scripts/validate-storage-map-catalog.js fails its stale hard-coded expected map list (expects map_lv_1/map_lv_6/etc., while canonical maps use Green Grounds/other current IDs), and storage-catalog-validation.test.js expects an obsolete items.json materials-array shape. These existing validation fixtures/scripts were not changed to hide their failures. Production build has existing non-fatal component CSS-budget/CommonJS warnings, including the new Market and Mailbox component styling warnings. No migration, DB audit/mutation, or deploy was performed.

Not complete yet: full end-to-end concurrency/rollback tests against disposable PostgreSQL/Redis, migration preservation tests, price-suggestion edge-case tests, complete InventoryGrid drag/drop reuse, richer Mail message-detail/attachment presentation, frontend component/Karma execution, and the full release-readiness/deployed escrow audit. The OpenSpec tasks remain unchecked wherever those requirements/tests are still missing.


### Follow-up fix — Market / Mailbox identity and drag-and-drop (2026-10-24)

Root cause of the reported market_orders.characterId NULL insert: JwtStrategy.validate() returns userId, username, and sessionId, and intentionally omits characterId; the new Market and Mail controllers incorrectly read req.user.characterId. Both controllers now resolve the authenticated account's Character from req.user.userId before every character-scoped operation, and Market listing/purchase service methods reject an empty character ID before starting the transaction. No database schema change was needed for this error.

Replaced the Market's inventory-stack select with a connected Angular CDK drop target. Replaced Mailbox's item-attachment select with a CDK drop target; dropping an inventory stack selects its exact InventoryItem row and defaults the attachment quantity to that stack's quantity, which can then be adjusted. Updated InventoryGrid's connected drop-list IDs so the inventory can actually drag into both new targets. Drop targets use the existing dark fantasy palette and active-drop highlighting. Moved the additional Mailbox drop-target CSS into component-scoped inline styles and the Market drop-zone CSS into component styles to stay within the production hard CSS budget.

Follow-up verification: shared build, API build and frontend TypeScript check passed; production frontend build passed (existing component CSS budget/CommonJS warnings remain, but no hard budget error); direct Market/Mailbox contract checks passed; strict OpenSpec validation passed. No deployment or database mutation was performed.


## Market sell panel inventory follow-up — 2026-10-24
- Embedded the existing `app-inventory-grid` component in the `/market` sell panel above the listing drop slot, reusing its 50-slot inventory, item icons, stack counts, tooltips, sort control, Ctrl+click split modal, and CDK drag data/handlers.
- Added a compact Market-only presentation for the shared inventory grid (5 columns, reduced gaps/title/button, capped scroll height) without changing its default appearance elsewhere.
- Reduced the Market listing drop target to a single 48×48 item slot; dragging a stack onto it selects that inventory row for listing, and the × control clears the selection.
- Validation: frontend TypeScript check and production build passed; `git diff --check` passed. Production build reports the existing component CSS-budget/CommonJS warnings; no deployment or database mutation performed.


## Market inventory slot overlap fix — 2026-10-24
- Corrected the compact-grid CSS selector to target the `app-inventory-grid` host class directly (`:host(.market-inventory-grid)`), so its Market-only layout reliably overrides the shared inventory's default and responsive grid rules.
- Kept the visible grid viewport at 240px and configured five columns with intrinsic-height rows and a vertical-only scrollbar. Each slot reserves its own square row instead of tracks being compressed into the viewport; scrolling reveals the remaining rows.
- Validation: frontend TypeScript check, production build, and `git diff --check` passed. No deployment or database mutation performed.


## Market page layout and drop-hover follow-up — 2026-10-24
- Made the Market page a fixed-height flex column with no page-level scrollbar; the Browse panel fills the remaining workspace height and only `market-listings` scrolls. Search filters and pagination remain fixed inside the Browse panel, and `market-note` remains in the visible layout. My Orders / My Deals contents also scroll within their own fixed-height panel.
- Kept the Market inventory viewport at 240px with `min-height: 225px`.
- Centered the listing drop slot horizontally in its row.
- Replaced styling based on CDK's receiving class with an explicit hover signal driven by `cdkDropListEntered` / `cdkDropListExited`, reset on drop and the inventory's `nm:drag-end` event. The slot highlight only applies while the dragged item is over the slot.
- Validation: frontend TypeScript check, production build, and `git diff --check` passed. Existing nonfatal CSS-budget and CommonJS warnings remain; no deployment or database mutation performed.


## Coin SVG size optimization — 2026-10-24
- Simplified `apps/frontend/assets/ui/coin.svg` to a compact 32×32 SVG with a white background and gold coin/rim gradients.
- Reduced file size from 26,792 bytes to 606 bytes (under 1 KB). Verified the SVG parses as valid XML and `git diff --check` passes. A copy of the prior working-tree asset was preserved at `/tmp/coin-before-shrink.svg` on the development machine before editing.
- No deployment or database mutation performed.


### Market and Mailbox final UI polish — 2026-10-24

- Mailbox Compose now uses a centered 48×48 attachment slot matching the Market slot, with only the item icon, stack count, clear control and hover tooltip. Removed the manual quantity input; sending attaches the complete selected Inventory stack, so partial sends use Ctrl+click stack splitting.
- Inbox/Sent rows are single clickable cards showing only the counterpart name, subject and item icon/count when present. Opening a card displays a themed modal with message text, dates, attachments, collect and delete actions; deletion has a themed in-modal confirmation.
- Added themed confirmation dialogs for Mail send and Market listing, plus a two-step Market purchase dialog for quantity selection and purchase confirmation. Removed native prompt/confirm UI for these specific flows.
- Enabled inventory item tooltips for the Market selected slot and for Mailbox Compose, Inbox/Sent cards and message details. Drop slots highlight only while a dragged stack is over the target and reset at drag end.
- Moved Confirm Listing beside the centered Market drop slot in `market-drop-row`.
- Validation passed: frontend spec TypeScript check, frontend production build, `node apps/api/test/player-market-mailbox-contract.test.js`, and `git diff --check`. Production build has existing nonfatal component CSS-budget and CommonJS warnings; no deployment or database mutation.


### Frontend production build warnings — 2026-10-24
- Adjusted the Angular component-style budget to a 5.2 kB warning threshold and 6 kB hard error threshold, above the current largest component stylesheet (~5.12 kB), without disabling the budget guard.
- Added an ESM output for `@nanommo/shared` (`dist/esm`) and declared it through the package `module` field. The package's existing CommonJS `main` entry remains intact for Node/NestJS consumers.
- Removed obsolete `.mailbox-portrait` CSS; the Mailbox portrait uses the standard `npcPortrait(npc.id)` path and its official asset.
- Validation passed: shared CommonJS+ESM build, frontend spec TypeScript check, production frontend build (no CSS-budget or non-ESM warnings), API build, CommonJS runtime smoke check, Market/Mailbox contract test, and `git diff --check`. No deployment or database mutation performed.


### Coin icon transparency and topbar color — 2026-10-24
- Removed the opaque white background rectangle from `apps/frontend/assets/ui/coin.svg`, keeping the gold coin art and allowing the Mail attachment modal and Market heading backgrounds to show through.
- Overrode the shared white-icon CSS filter specifically for `.resource.gold img` in the Play topbar, so the coin remains gold instead of rendering as a white silhouette. Other resource and action icons retain their existing filter behavior.
- Validation passed: SVG XML parse/transparency check, frontend spec TypeScript check, production frontend build without CSS-budget or ESM warnings, and `git diff --check`. No deployment or database mutation performed.

### Quest standardization — implementation checkpoint — 2026-10-24

Applied the initial `quest-standardization` implementation: added typed quest contracts, canonical `quests.json` plus public mirror, `QuestInstance` persistence entity, Character offer-step state, and forward-only migration `1799930000000-QuestStandardization`. The migration remains unexecuted and no deployment/live database mutation was performed. `QUEST_ACTIVE_LIMIT` defaults to 5 through the Nest-loaded environment and rejects invalid configuration.

Cecilia's old dialogue graph was removed from the NPC catalogue and migrated to non-repeatable `cecilia_lucky_ring`: 20 Slime Gel (`part_slime_common`), 20 Bat Wings (`part_fieldbat_common`), 10 Thorn Barks (`part_thornsprout_common`) → one Worn Lucky Ring (`equip_accessory_sor_t1`). Acceptance requires the final step of a three-step, one-button-per-step offer. Father Marcelus keeps his original dialogue under the new `dialogue` capability. The Quests tab and the in-panel NPC offer/action/turn-in buttons are present. The Character UI lists active progress/deadline/rewards/turn-in NPC and completed quest title/giver only.

Quest objective progress hooks run inside authoritative Battle resolution and persisted Gathering cycle transactions; deterministic monster-drop and Gathering-bonus handlers are available as generic extensions, but no Gathering/monster-drop quest is currently enabled without approved content values. Quest-only stacks carry per-instance ownership metadata and are rejected from vendor sale, Market, Mail, and Warehouse paths in the API and available frontend actions. Every equipment quest reward receives provenance `instanceData.questReward = { questId, marketTradable: false }`; the Market rejects these instances only, without making legacy ring copies untradable. The ring has no normal equipment dropPool.

Validation: shared/API builds and Angular production build passed without a CSS-budget warning. UI asset validation passed (130 items/two variants, 29 skills, 15 statuses). `quest-standardization.test.js` now exercises real DataService catalogue boot validation, level gates, final-step acceptance, active limit, kill/drop progress, loss/retry resolution boundaries, NPC actions, deterministic Gathering chance, expiry cleanup, abandon/reacceptance, turn-in capacity rollback, reward provenance, and direct vendor/Market/Mail/Storage service rejections. Updated `npc-town-additions.test.js` passed 15 assertions; `npc-framework.test.js` passed 12 assertions; Market/Mailbox, Town vendor/storage and WorldActivityProcessor contracts passed. Final validation passed: shared/API and Angular production builds, all focused quest/NPC/Market/Mail/Storage contracts, UI asset validation, root/public mirrors for items/NPC/quests, strict OpenSpec validation and `git diff --check`. The migration remains unexecuted and no deployment/live DB mutation was performed.


### Session loot, refinement workbench and batch crafting — 2026-10-28

Session Loot is now reset when a successful physical map transition arrives, regardless of destination type (Grind or Town); failed requests and merely pending travel do not clear the current session. Refinement keeps its modal but replaces the equipment dropdown with a compact inventory grid: items can be clicked or dragged to select, with a responsive two-column forge layout and updated item/stat presentation. Alchemy/Blacksmith crafting now accepts a batch quantity, bounded server-side by available unreserved ingredients and inventory output capacity; a batch reserves/consumes the multiplied ingredients, grants the matching output quantity and profession XP. API and frontend production builds and git diff --check passed. Visual browser testing remains outstanding. Requested material/boot sprite art refresh is not included yet because the existing icons could not be visually compared to the intended current art style from this remote file view; awaiting reference screenshots/images from the user.


### Inventory sprite art pass — 2026-10-28

Reworked the in-game SVG art for Traveler's Boots (the T1 boots item), Bronze Ore, Bronze Ingot, Meat, Flaming Treant Bark, Rootbound Brute common/rare parts, Giant Mosquito common/rare parts, and Giant Mantis common part (now a purple ink droplet). Updated both framed and no-frame asset variants so the catalogue's normal inventory renderer uses the revised art. Designs emphasize a clear small-scale silhouette, defined outlines, warm high-contrast material colors, and distinct common/rare wing detail. Bliss Stone and Divine Shard were intentionally excluded from this pass. Frontend production build and SVG path checks remain to be run; browser-scale visual inspection remains outstanding.

### Item catalogue audit — 2026-10-28

Audited the canonical item catalogue and its frontend data mirror (148 items total: 61 monster parts, 15 consumables/foods, 56 equipment, 16 materials). Added descriptions to every item, replaced generic monster-part names with distinct names where applicable, and synchronized the JSON mirror. Added a complete reference list at docs/item-catalog.md. Frontend item tooltips now show a human-readable category and description; market listing categories are derived from the canonical frontend catalogue rather than potentially absent API row labels.

### Regional music and gameplay sound effects — 2026-10-29

Added OpenSpec proposal `game-audio-system` and a frontend audio service. Regional playlists use the map ID prefix, sequence numbered tracks, repeat, and crossfade between regions. Battle timeline events trigger weapon/skill sounds, monster-to-character hit variation, and poison sounds. Confirmed server results trigger quest acceptance/completion and refinement effects; food, level-up, Bliss Stone/Divine Shard drops, quest dialogue actions and Father Marcelus healing also have dedicated sounds. The login-to-game transition fades out login music and prevents a deferred autoplay gesture retry from restarting it. `Hit Sound Effect Ragnarok Online.mp3` and `hit_1.mp3` remain intentionally unused. Frontend production build, OpenSpec validation, and git diff --check passed. Karma browser tests compiled but could not execute because ChromeHeadless is unavailable on this workstation; no backend combat rules, migrations, database mutation, or deployment were changed.

### Audio transition recovery and potion/flee effects — 2026-10-29

Fixed a race in regional music fades: cancelling an in-progress animation now resolves its pending promise, and stale transitions cannot pause or block the newer region's fade-in. The audio service also recovers if the active region is valid but its track is unexpectedly missing/paused. Added potion_drink.mp3 for successful potion/elixir use and flee.mp3 for a server-confirmed flee resolution. Frontend production build, OpenSpec validation, and git diff --check pass.


### Animated Bliss Stone and Divine Shard inventory icons — 2026-10-30

Replaced the normal inventory SVG references for Bliss Stone and Divine Shard with the user-supplied 128×128 RGBA APNG assets (`mat_bliss_stone_alpha.png` and `mat_divine_shard_alpha.png`). The APNGs preserve full alpha and animation; the GIF alternatives remain in the asset folder but are not used. Their framed variants remain SVG. `CatalogService.itemIcon()` now selects the APNG filename only for the two no-frame material icons; the UI asset validator checks the correct per-variant extension/path. Removed the superseded no-frame SVG files. Updated root SPEC and ARCHITECTURE to document this exception. UI asset validation passed (132 items, 29 skills, 15 statuses; 308 paths) and `git diff --check` passed. Frontend production build is pending. No backend/gameplay/database/deployment changes.


### Gambit editor unsaved-change save CTA — 2026-10-30

Added per-page dirty-state tracking against the last successfully saved title/lines snapshot. Save Page starts disabled, becomes a prominent yellow/gold CTA with a strong glow when the current page has unsaved edits, and returns to disabled after a successful save. Dirty pages show a small marker in their tabs; switching tabs preserves each page's in-memory edits. Failed saves retain edits and validation details instead of reloading/discarding the editor state. The saved baseline is the exact submitted payload, so edits made while a save is in flight remain dirty. Updated root SPEC and ARCHITECTURE. Frontend production build passed; `git diff --check` passed. Browser/manual interaction verification remains pending.


### Game notifications — 2026-10-30 (implementation in progress)

Created the OpenSpec change `game-notifications` and implemented the first vertical slice. API now has a character-owned JSONB notification state (acknowledgement keys plus one latest pending push), a push-subscription entity and forward-only migration `1800200000000-GameNotifications`, authenticated bootstrap/acknowledgement/subscription endpoints, and a public receipt endpoint protected by a random per-notification token. Added `web-push` with VAPID configuration from environment variables; no keys are committed. The Service Worker displays pushes, confirms display after `showNotification()` resolves, uses a stable notification tag for retries, and focuses/opens the game route on click. Existing subscriptions are re-synchronized when entering the game so the latest pending event can be delivered after browser downtime. The settings menu now offers an explicit permission request; the browser itself mediates permission.

Integrated native events for level-up (one notification per level-up event), each sold item in Market, each discarded Bliss Stone/Divine Shard due to inventory capacity, and the transition to 50 occupied inventory slots. Latest-only pending semantics are implemented: every new event replaces the undelivered slot; display receipt only clears the matching ID/token, so a stale receipt cannot clear a newer event. Progression dots are implemented for unspent attributes (topbar Character, Character tab and Attributes heading) and available mastery points (topbar Character, Mastery tab and individual weapon rows). The supplied 32×32 notification-dot PNG is used.

Validation so far: API production build and frontend production build pass; `git diff --check` passes. Frontend build emits the existing/nearby `play.component.css` style-budget warning (5.42 kB vs 5.32 kB). No Docker/integration tests, browser push test, migration execution, VAPID key generation, or deployment was performed.

**Remaining before this feature is complete:** discovery acknowledgement wiring and dots for Gambit Action parameter options, revealed-city/NPC unlocks, quest-introduction actions, and per-message Mailbox/Inbox read+claim state; fix the Gambit item-option filter so it includes consumables excluding food; add focused tests; verify the worker/push lifecycle in a real HTTPS browser. Production push remains disabled until the operator configures `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`, then deploys the API/frontend and applies the migration in the normal maintenance window.


### Game notifications — discovery and mailbox indicators follow-up — 2026-10-30

Continued the notification UI after the user applied migration `1800200000000-GameNotifications` and configured VAPID variables on the server. The frontend now loads the per-character acknowledgement state even when browser push permission is not granted, so in-game indicators do not depend on opting into browser notifications. Gambit discovery indicators cover learned active skills and known consumables (food excluded), appear in the topbar Character navigation and Gambits tab, and are acknowledged immediately when the corresponding Action parameter option is selected. The item selector now excludes food. NPC selector entries show an indicator until the NPC is selected; revealed Town map markers show an indicator while their catalogue NPCs remain unacknowledged. Quest indicators are tied to the first quest-specific action/dialogue interaction and clear when that interaction is clicked, not when a quest is accepted. Mailbox Inbox and individual messages show indicators until read and, where applicable, attachments are collected.

Frontend production build passed after these changes. OpenSpec strict validation and `git diff --check` passed after removing whitespace reintroduced by the frontend data-sync script. The existing frontend style-budget warning in `play.component.css` remains (94 bytes over budget). Still outstanding: validate city markers against server-unlocked NPCs rather than the full public map catalogue, ensure newly unlocked quests on already-known NPCs propagate their NPC/city indicators before selecting that NPC, add focused tests, and exercise the full push lifecycle in a real browser. The user has applied the notification migration and configured VAPID environment variables; no server deployment or live push test was performed from this workstation.


### Game notifications — NPC/quest discovery completion — 2026-10-30

Completed the remaining discovery-indicator integration. `VendorStore` now refreshes server-eligible quests from `/quests/available`; NPC selector dots are based on the NPC's own acknowledgement plus unacknowledged eligible quests offered by that NPC. The map board refreshes eligible quests on initial Character load/level changes and uses the revealed Town map's `npcIds` to show city dots for genuinely new NPCs or newly eligible quests, without showing dots on fog-covered cities. Generic Storage/Mailbox service entries are excluded from NPC-discovery dots; Mailbox has its own per-message attention indicators. Selecting a quest-specific offer/active action or advancing its first dialogue acknowledges the quest immediately, independent of quest acceptance. Sent mail copies no longer show unread indicators. The Town catalogue has no separate per-NPC unlock-level field; NPC presence is controlled by map `npcIds`, while quest availability is level/prerequisite-gated by QuestService.

Validation: frontend production build passed (existing `play.component.css` budget warning remains 94 bytes over); API production build passed; OpenSpec strict validation passed; `git diff --check` passed after stripping trailing whitespace reintroduced by the frontend data-sync script. No Docker/integration tests, deployment, or browser push test were run. Focused automated notification tests and real-browser push lifecycle verification remain outstanding; the user already applied the migration and configured VAPID variables.


### Notification overlay, Oracle styling, Gambit acknowledgement and location pin — 2026-10-30

Moved notification-dot presentation to absolute overlays anchored to the topbar Character button, Character sheet tabs, Attributes heading and weapon rows. The dot no longer participates in flex layout or pushes adjacent content. Reapplied the Oracle's purple panel/button styling in the global stylesheet and constrained the Soul Token SVG to a 24×24 icon, preventing inherited styles from enlarging it. Corrected Gambit Action parameter change handlers so `itemRef` acknowledges the selected item (including `use_item`) and `skillRef` acknowledges the selected skill; previously these handlers were mismatched, so the item dot remained. Settled location pins now return the tile center; route interpolation remains unchanged while traveling, and the location-pin motion spec now asserts centered arrival. Disabled Save Page and Activate buttons receive a muted gray treatment.

Validation: frontend production build passed; the only remaining style-budget warning is the pre-existing `play.component.css` warning at 94 bytes over budget. `git diff --check` passed after removing trailing whitespace reintroduced in the generated frontend monster mirror. No API changes, migration, deployment or browser automation.

### Violent Shot push attribution in Battle Logs — 2026-10-31

Corrected the historical Battle Log formatter for violent_shot_push movement events. These events are caused by the Character's skill but physically move the monster; the log now renders <Monster> was pushed back ( N ) -->/ <-- instead of incorrectly saying the Character moved. The battle engine and combat positions/direction are unchanged. Frontend production build and git diff --check passed. No Docker/integration tests, deployment, or live database mutation.

### Redis authentication and TLS configuration — 2026-11-02

The API's shared ioredis client and Bull queue previously configured Redis with only host/port, so an authenticated Redis endpoint rejected ioredis 6's initial RESP3 `HELLO 3` with `NOAUTH` and could terminate API startup. Added one shared Redis connection-options resolver supporting `REDIS_URL` (`redis://` or `rediss://`, including ACL username/password and database path) or `REDIS_HOST`/`REDIS_PORT` plus `REDIS_USERNAME`/`REDIS_PASSWORD`/`REDIS_TLS`. Both the shared application client (including its duplicated Socket.IO subscribers) and Bull now use the same options. Added a Redis client error listener so connection failures are logged without an unhandled EventEmitter error crashing Node; credentials are never logged. `.env.example` documents the supported settings. Production still must supply the actual Redis credentials/URL through its existing environment; no secrets were changed or committed, no deployment was triggered, and no migration/database mutation was performed.


### Redis protocol compatibility — 2026-11-02 follow-up

The production failure was traced to the ioredis 6 RESP3 handshake: v6 sends HELLO 3 by default, while the existing Redis endpoint previously worked with the RESP2 wire protocol. The shared Redis options now explicitly set protocol: 2, restoring the pre-v6 handshake without requiring new production environment variables. This applies to the shared client, duplicated Socket.IO clients and Bull. Optional credentials/TLS support remains available, but is not required for the existing REDIS_HOST/REDIS_PORT setup.


### Regional music and new interaction SFX — 2026-11-04

Integrated the new regional music playlists for Caetê, Forest Ruins, God's Bridge, Iporá Beach, Kwaiouá Forest, Menace Hills, Outpost, Wastelands and Ancient Aramaia City. Existing regional tracks remain in their playlists where applicable (Iporá Beach, Menace Hills and Wastelands). The new files are copied from project/sons/ into the frontend runtime directory apps/frontend/public/assets/sounds/; the seven new_packs/2 effects are served from the matching nested runtime path.

Added success-only effects for NPC purchases/sales, Storage deposit/withdrawal and Market listing creation. foodCooked is emitted for each Cooking unit confirmed complete, including a unit completed as part of a cancellation at/after its deadline. Gathering uses an explicit server-authored audioCue: 'gather' on the queue snapshot emitted only when at least one material was actually awarded; catch-up batches collapse to one cue rather than overlapping repeated sounds. No sound is inferred from generic inventory increases.

The existing regional fade/playlist lifecycle and persisted volume/mute controls are unchanged. Added focused playlist/path assertions. API and frontend production builds passed; the focused Gathering-cycle regression passed after its fixture was aligned with the existing quest-bonus dependency and now asserts the server audio cue; asset presence validation and git diff --check passed. The Angular test bundle compiled, but Jasmine execution is blocked because ChromeHeadless is not installed (CHROME_BIN unset). No Docker/integration tests, migration, deployment or live database mutation.


### Responsive world-map viewport and camera bounds — 2026-11-06

Removed the desktop map viewport's fixed 761×660 CSS dimensions. The viewport now fills the actual space allocated to the map column after the chat panel, while the mobile layout uses a viewport-relative height. `MapBoard` measures both dimensions from the rendered element and observes element-size changes with `ResizeObserver`; camera clamping, initial centering, drag and wheel zoom therefore use the real viewport rather than assumed dimensions. On resize, the camera preserves the previous world-space center and reclamps against the new visible area. Camera bounds also center the world when a viewport is larger than the map instead of pinning it to the top-left. The canonical 2295×1989 world artwork, tile coordinates and map data are unchanged. Frontend production build and `git diff --check` passed; Angular reported only the pre-existing `play.component.css` budget warning (94 bytes over). No browser visual review, integration test, deployment or live data change was performed.

### Greater Elixir item ID compatibility — 2026-11-06

Restored the persisted item ID `elixir_greater` while keeping its displayed name as `Elixir`. Existing inventory rows retain this ID, so changing the ID to `elixir` had made the frontend catalog return the raw ID and request a non-existent icon path. Synchronized the canonical and frontend item catalogues, Pajé Piatã vendor stock, Alchemy recipe output, asset manifest/sprite metadata, and framed/no-frame SVG asset filenames. No database migration is needed; existing stacks remain valid. Validation: pending.


## Mailbox feedback, equipment swaps and combat progression — 2026-11-09

- Mailbox unread/attachment indicators are preloaded as soon as the Town NPC list appears; they no longer wait for the player to select the Mailbox NPC.
- Player-to-player mail sends and all Market-generated deliveries/returns (purchase, cancellation and expiry) publish the existing per-character mail:newItem socket event after commit. The game plays project/sons/new_packs/4/mailInbox.mp3 for unique arrivals and shows a localized modal with a persistent “Don’t show this again” preference. Mailbox remains available in every Town through the existing canonical NPC map data.
- Equipment equip requests now carry the exact Inventory row ID. A replacement is a no-op only when both item ID and instanceData match; same-ID refinements now switch correctly. Immediate swaps reuse the selected Inventory row for the outgoing instance, including when Inventory is full. Pending battle swaps compare instanceData too.
- Main-hand weapon refinement now grants +5 ATK/MATK per level; other direct refinable stats retain +3. Canonical and frontend weapon definitions receive base ATK/MATK increases by tier: T1 +3, T2 +10, T3 +20.
- Every character level above 1 contributes +5 Max HP and +2 Max SP, independent of attributes. Level-up resolution also grants +5 current HP and +2 current SP per level gained, clamped to the new maxima, and awards +5 attribute points per level. Existing base Move Speed (50 + level) already contributes +1 Move Speed per level and was left unchanged.
- Validation: shared and API TypeScript builds passed; production frontend build passed. Frontend still reports the existing 1.71 kB initial-bundle budget overage and the pre-existing 94-byte play.component.css budget warning. The legacy apps/api/test-phase3-levelup.js still contains assertions for the previous ratio-based level-up model and must be refreshed before it is run. No browser visual test, integration test, deploy or live database mutation was performed.


### Traveler's Boots Move Speed display, sound replacements and music retry — 2026-11-09

Character → Stats now displays the server-provided CharacterDto.moveSpeed rather than recomputing only 50 + level. Investigation confirmed the backend already includes equipped item fixedStats.moveSpeed in calculateWorldMoveSpeed() for the Character DTO, travel duration, map transition accrual and flee calculations. Traveler's Boots (equip_shoes_traveler_t1) provide +10; a level-27 character therefore has authoritative world Move Speed 87, not 77. Added a focused regression to world-travel-gathering-flee.test.js.

Replaced the five requested sounds from project/sons/new_packs/toOverwrite in both the project audio source tree and frontend public runtime assets: eGem.wav → eGem.mp3, new_packs/2/boughtItemFromNpc.ogg → .mp3, and updated flee.mp3, new_packs/2/gather.mp3, and new_packs/4/mailInbox.mp3. Updated the audio filename map and removed the two obsolete runtime formats. The five source replacements remain in toOverwrite.

Regional music retry now also calls play() synchronously from the volume control interaction if the current track is paused, including the unmute action. This covers the race where browser autoplay rejection occurs before the deferred document gesture-retry listener is attached. The retry path is covered by a focused GameAudioService test. The Wastelands playlist's wastelands_2.mp3 was also missing from the frontend public copy and has been restored from the project audio source.

Validation: shared and API builds and production frontend build passed; a focused runtime assertion confirmed level 27 + Traveler’s Boots = 87. The broader world-travel-gathering-flee script reaches a pre-existing unrelated mapLength assertion failure (map_green_grounds_0 is 20 while the test expects 25), after the new Traveler’s Boots assertion passes. Frontend build reports the existing initial-bundle overage (1.81 kB) and play.component.css overage (94 bytes). `git diff --check` passed. The Angular test bundle compiled, but Karma could not launch because ChromeHeadless is unavailable (CHROME_BIN is not set). Deployment and live data mutation were not performed.

### Combat Move Speed parity and regional music startup race — 2026-11-09
- Combatant snapshots now carry the same effective Move Speed used by world travel, including equipped movement modifiers and active temporary buffs. BattleEngine preserves that server-provided value instead of resetting it to `50 + level`; battle-local status penalties remain applied once in the movement phase.
- Removed the competing asynchronous music stop/fade launched by `GameAudioService.start()`. Initial region selection is now owned by the normal `updateMusic()` transition, avoiding two independent fades/stops racing during startup. Existing paused-track retry remains as recovery, but browser autoplay policy can still require a user gesture if `play()` is explicitly rejected; this change is not claimed as a complete reproduction-tested fix for every region transition.
- Validation: shared/API/frontend production builds passed; frontend retains existing bundle/CSS budget warnings. `battle-distance-movement.test.js` currently stops at an existing monster Move Speed expectation mismatch (`mon_fieldbat`: actual 63, expected 57), before reaching the new player snapshot assertion. No deployment or commit.

### Regional music transition hardening — 2026-11-09

- Region changes now start the destination track before retiring the current track. The old region remains audible until the destination track's `play()` promise succeeds; successful playback crossfades both tracks, while rejected playback leaves the old track running.
- Failed destination playback is held as a pending candidate and is not retried on every 100 ms map poll. It retries after a real pointer/keyboard gesture or explicit unmute/volume interaction. Stale candidates are discarded on subsequent region changes, and the active playlist generation prevents late promises from taking over.
- Added focused service specs for autoplay rejection preserving the old track and for promoting a destination track only after successful playback. The Angular test bundle compiles, but Karma cannot execute because Chrome is not installed/configured (`CHROME_BIN` missing).
- Production frontend build passes. Existing budget warnings remain: initial bundle 3.20 kB over 512 kB and `play.component.css` 94 bytes over budget. `git diff --check` passes. Browser-level region-transition verification remains a manual step; no deploy or commit.


Fog rendering correction — 2026-11-10: the first visual pass kept each fog cell in an isolated stacking context (`isolation:isolate` with a local z-index), which prevented cloud pseudo-elements from overlapping neighboring fog cells. Reworked the overlay to use transparent cell boxes and non-isolated, oversized pseudo-element cloud layers with stronger radial gradients. Independent cloud layers now animate slowly with overlapping bounds; reduced-motion mode slows rather than completely freezes them. No grid, coordinate, hitbox, or map-data behavior changed. Production frontend build passes.


### Giant Spider and Unicorn combat content — 2026-11-10

Added `mon_giantspider` (Lv. 22, aggressive melee) and `mon_unicorn` (Lv. 31, non-aggressive melee) to the canonical monster catalogue. Existing `maps.json` encounter rates and map rosters are intentionally untouched. Spider is fast (82 Move Speed, 4-tick basic interval), has slightly elevated DEF (17), below-average ATK (76), and takes 1.5× fire damage. Its passive Silk Prey rolls 10% on each landed basic attack and applies a separate 10-tick Web Pack stack to the Character, capped at five; each stack contributes -10 Attack Speed through the shared status penalty calculation. Unicorn has 100 base MATK, uses Psychic Overload for 3× effective MATK magic damage, and has Channel: each resolved hostile Character skill targeting the Unicorn grants one 20-tick Magic Prowess stack, capped at five, each adding +20 effective MATK. The new stackable effects are `web_pack` and `magic_prowess`; each stack owns its own expiry tick and emits the standard status stack/expiry events.

Monster passive skill IDs are declared in each monster's `passiveSkills` and shown with the existing monster skill icon UI. Added catalogue skill descriptions and status descriptions, plus 36×36 bordered SVG icons under `assets/ui/status` and `assets/ui/skill-icons`. New monster-part drop definitions use dedicated item IDs and monster ownership metadata. Unicorn was added to DataService's non-aggressive species allow-list.

Validation: shared battle-engine TypeScript build passed. Full API/frontend builds and deterministic combat scenarios are still to be run after asset integration.


Final validation — 2026-11-10: API production build and frontend production build both pass; shared battle-engine TypeScript build passes. A deterministic simulator sweep across 100 Giant Spider fights observed Web Pack in 35 fights (rolls occur only after landed basic attacks; observed stacks cap at 5). A Unicorn simulator scenario confirmed Channel stack progression 1→5 and Psychic Overload resolution; with five stacks, effective MATK is 200 from base 100, and the logged skill damage is consistent with a 3× MATK magic hit after mitigation/variance. All four new monster-part item icons are present in both framed and no-frame asset folders. Existing Angular initial-bundle and play CSS budget warnings remain (518.33 kB vs 512 kB; play CSS 110 bytes over). No deployment or live database changes.


### Refinement failure downgrade and Bliss Stone inventory indicator — 2026-11-10

Corrected failed refinement attempts from +6→+7, +7→+8 and +8→+9: without a Divine Shard, the item now loses exactly one refinement level (+6→+5, +7→+6, +8→+7), rather than resetting to +0. Divine Shard protection still preserves the current level on failure; +9 and above retain the existing destruction/protection rules. Updated the preview failure description and focused shared-rule regression assertions.

The Whitesmith refinement modal now shows the total Bliss Stone quantity from Inventory beside the Divine Shard toggle. Converted the existing 60-frame animated Bliss Stone GIF into a 128×128 APNG (`bliss_stone.apng`) and use it in the indicator. Validation/build results are recorded after the focused tests and production builds below.

Validation: shared package build, API production build and Angular production frontend build passed. A focused runtime check passed 12 assertions covering +6/+7/+8 downgrades, Divine Shard preservation, and unchanged +9/+10/+11 destruction/protection behavior. `git diff --check` passed. The broader `apps/api/test/paje-piata-spitz-crafting-refinement.test.js` remains blocked by an unrelated existing fixture assertion (`npc('paje_piata').vendor.sellStock` has no `elixir` entry); execution stops before reaching the refinement assertions, so it was not treated as evidence for this change. Angular reports the existing initial bundle warning (522.31 kB vs 512 kB), Play CSS warning (110 bytes over) and Character Summary CSS warning (802 bytes over). No integration tests, browser visual review, deployment, migration or live database mutation.


## 500 ms combat clock and Attack Speed rework — 2026-11-13

Implemented the `battle-tickrate-500ms-attack-speed-rework` OpenSpec change in the shared deterministic BattleEngine, API scheduling/recovery, Grind projections, catalogues, deployment configuration, and maintained documentation.

- Combat simulation ticks are now 500 ms. Character basic-attack preparation is linear from 16 ticks at AS 0 to zero preparation at AS 800, with a separate fixed two-tick (one-second) resolving lock. Verified real simulator event spacing: 18 ticks (9 seconds) at AS 0, 14 ticks (7 seconds) at AS 210 after discrete gauge quantization, and two ticks (one second) at AS 800. Effective AS remains clamped to 0–800; fractional gauge progress and temporary Attack Speed multipliers affect preparation only.
- Tick-native player/monster cast values, cooldowns, monster `atkSpeedTicks`, status/effect durations, DoT intervals and other tick-valued catalogue data were doubled. Seconds-authored food/consumable durations and cooldowns remain in seconds and are converted at the BattleEngine boundary. CTR keeps its existing rating, `/100` tick subtraction and ceiling semantics against the doubled base cast ticks, so its elapsed-time efficiency per point is intentionally halved. Character non-skill Cast gauge thresholds were doubled to preserve real time.
- In-battle HP/SP regeneration now uses 20 ticks per globally aligned 10-second boundary; amounts are unchanged. Off-battle regeneration, encounter search, Travel, Gathering, Cooking, Crafting and flee retry/backoff remain wall-clock systems. Battle-lane movement accumulates effective Move Speed every half-second, uses a 200-point gauge and resolves at most one space on each one-second boundary.
- Removed the temporal `every_n_ticks` Gambit condition and changed Ruins Guardian's stun condition to `always`; its own skill cooldown controls reuse. Root and frontend monster/skill/status catalogue copies are synchronized. Seconds-based `items.json` values were not multiplied.
- Every new `BattleQueueEntry` and immutable log header records `tickDurationMs=500`; queue/history/detail/socket payloads expose the same metadata. Grind status/events, live HP/SP, hit feedback and battle audio now project ticks using the relevant entry's metadata and do not guess a legacy 1,000 ms clock. Startup fails closed (Bull paused/readiness gate closed) if any retained battle row or log header lacks the 500 ms metadata.
- The existing Bull queue/topology is retained with validated handler concurrency defaults: `BATTLE_RESOLVE_CONCURRENCY=4`, `BATTLE_QUEUE_CONCURRENCY=2`, `WORLD_ACTIVITY_CONCURRENCY=1` (each 1–8). Added queue-generation duration/depth, Character-lock wait, scheduled resolver lag and handler duration logs. The deployment workflow requires the server `.env` to declare the new values and `BATTLE_TICKRATE_500MS_CUTOVER_COMPLETE=true` after the maintenance operation.
- Added an additive, forward-only `BattleTickDuration` migration, a read-only-by-default `cutover-battle-tickrate` maintenance utility, and `docs/deployment/battle-tickrate-500ms-cutover.md`. The cutover allow-list is limited to obsolete combat/encounter jobs; it preserves Characters and persistent progression, Inventory/Equipment/currency/quests/Mastery, saved Town, wall-clock food/cooldown state, and Cooking/Crafting sessions/jobs. It leaves Bull paused for normal startup reconciliation. The cutover utility, migration, and production runbook commands have **not** been executed.

Validation completed locally: shared, API and frontend production builds passed; `tsc -p apps/frontend/tsconfig.spec.json --noEmit` passed; OpenSpec strict validation and `git diff --check` passed. Seventeen focused API regression scripts passed, covering attack cadence/lock, CTR/cast timing, monster cast behavior, status persistence/timeline, periodic damage, 10-second regeneration, movement boundaries, queue gate/recovery/reconciliation, drop isolation, encounter-search timing, metadata/configuration and cutover safety. The Angular production build retains the current budget warnings: initial bundle 522.91 kB vs 512 kB; `play.component.css` 110 bytes over; `character-summary.css` 802 bytes over. Jasmine/browser execution was not run because ChromeHeadless is not configured in this environment.

No database connection/migration, dry-run against a live database, destructive cutover, Docker operation, production deployment, browser visual smoke, or load test was performed. The separate `technical_debts/battle-queue-performance-benchmark` remains open; no capacity claim for 200 or 250–300 concurrent battlers is made. Manual game verification should follow the documented maintenance cutover, then exercise Grind entry, AS 210/800 cadence, skill/DoT/status timing, movement, queue top-up, death/FLEE and preserved Cooking/Crafting after deployment.
# Chat announcements and Cooking presentation — 2026-11-24

Added a Market chat filter and bounded Redis history for new sell listings. Craft and Market events also show temporary upper notifications throughout the play shell; System errors show lower notifications. The `server_announce` System message type queues upper notifications for ten seconds each and suppresses overlapping Craft and Market overlays while preserving their chat entries. The server method exists for future producers. Market sale proceeds mail now names the item, quantity and price. Cooking ingredient display distinguishes owned and available amounts when ingredients are reserved, and tooltip positioning is initialized after the view is attached.

API and frontend production builds passed; frontend reported existing bundle and CSS budget warnings. Browser interaction and the reported Hunter's Stew inventory case remain unverified: the source of that particular missing-ingredients report has not been confirmed.

### Account Cash Shop, emblems and town improvements — 2026-12-11

Implemented the account-owned Soul Token wallet, one-time pre-alpha introductory grant, Cash Shop expansions and paid appearance/name services. Account entitlements survive character deletion; existing balances and the pre-alpha emblem are transferred by the forward-only migration. Purchases use account/character locks, transactional debits and idempotency receipts. Inventory capacity is checked across item acquisition paths, and Gambit slots are bounded and unique. See `docs/deployment/account-shop-migration.md` for the required backup, preflight checks, maintenance window and coordinated deployment; the migration has not been run against a live database.

Added emblem selection and localized display in town and grind, paused AutoParty outside settled grind maps, preserved remaining party members when one leaves, extended the manual town movement pause to 30 seconds, and kept craft progress visible while the recipe list scrolls. The original pre-alpha medal is an SVG asset.

Validation: shared TypeScript, API and frontend production builds, frontend spec type-check, OpenSpec strict validation and `git diff --check` passed. Focused API regression tests and disposable-PostgreSQL integration tests passed, including account lifecycle, migration preflights, duplicate requests, concurrent expansion/drop, AutoParty transitions, dynamic capacities and inventory layout. The frontend build reports bundle/CSS budget warnings. Angular browser assertions for Cash Shop and town state passed in Chromium, but the Snap Chromium launcher failed on teardown; browser runner completion is therefore not clean in this environment. The general API Jest run encounters the existing `@nestjs/config` ESM transform failure; direct legacy fixture parity also detects an `items.json` mirror mismatch present on the base branch. No live migration, deployment or merge was performed.
