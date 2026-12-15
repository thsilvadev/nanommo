# Arena do torneio: acabamento — design

Data: 2026-12-15. Branch `worktree-arena-polish` (saída da `develop` em `3df24b23`).
Antecedentes: `2026-12-15-tournament-spectacle-design.md` e os pacotes A–E/C2 em `STATUS.md`.

## Por quê

O usuário gostou da arena do torneio e quer fechar o acabamento: a pose e o golpe do espadão (pacote E), que ficaram pela metade; a música da rádio visível no topo, como nas rádios de streaming; uma noite mais bonita e bem iluminada; o ringue com o tamanho real da grade; o som que não pode morrer ao trocar de aba; e o Double Attack da adaga, que soa como dois golpes e precisa parecer dois golpes.

**Não é objetivo:** mexer em regras de combate, no servidor ou nas animações de outras armas.
**Anti-objetivo:** qualquer coisa na área de luta que esconda ou atravesse lutadores (por isso as tochas não vão para o meio dos quadrantes).

Itens pedidos depois, na mesma conversa: equipamento no desfile (9), ícone de "Desarmado" (10), maestria do grind (11), túnica dos bots (12), timer e amanhecer (13), bombas na morte súbita (14) e "Gear influence" no card (15).

## Os itens

### 1. Espadão (`shared/character-viewer/greatsword-pose.ts`)

Evidência: vídeo do usuário (BOT Carter 3, 2,1 s / 8,7 s): na espera as duas mãos ficam no meio da barriga; a lâmina sai quase horizontal para a esquerda dele, cruzando a coxa, sem tocar o chão; a mão secundária não chega no cabo. A pose "na cintura com a ponta no chão" aprovada no pacote E não aparece no jogo (postura de combate agachada, `CombatIdle`).

- **a) Golpe sem parada no meio.** Hoje cada trecho entre chaves usa seu próprio `smoothstep`, então a velocidade zera em toda chave (carga 6%, golpe 18%, topo 32%). Trocar por uma curva contínua pelas chaves (Catmull-Rom na posição da mão, direção da lâmina e torção), com desaceleração só na partida, no topo (segurar 32–55% fica, é a "parada do fim" que o usuário aceita) e no retorno. A trajetória (de baixo para cima na diagonal) não muda.
- **b) Braços.** A mão principal não pode entrar na barriga: a pegada fica de fato ao lado do quadril oposto, à frente da coxa, com o cotovelo para fora. A mão secundária pega o cabo, logo acima da principal, sempre que estiver livre — inclusive na espera. Diagnosticar no harness por que hoje ela não chega (peso, alvo ou polo do IK) e corrigir a causa.
- **c) Tronco torcido.** Na espera, o tronco gira um pouco para o lado da bainha (cintura oposta à mão dominante), o suficiente para o braço chegar no cabo de forma natural. A torção é distribuída entre `spine_01..03`, e não só no `spine_03`, para não quebrar o tronco num ponto.
- **d) A lâmina não atravessa a perna.** Na espera, a lâmina sai para trás e para fora da coxa até a ponta tocar o chão. Isso vale de pé, andando e na postura agachada de combate. O teste mede a distância da lâmina às coxas.
- Segue valendo para destros e canhotos, no retrato, na arena e na cidade. A espada sai da pose nos mesmos casos de hoje.

### 2. Música atual no cabeçalho do torneio

- A rádio é o stream do Rainwave, canal de jogos (`TOURNAMENT_RADIO`). O "agora tocando" vem de `https://rainwave.cc/api4/info?sid=1` (CORS `*`, sem autenticação): `sched_current.songs[0].albums[0].name` (o jogo) + `title` (a faixa), e `sched_current.end` (epoch, em segundos) diz quando a faixa acaba.
- Texto: `♫ {jogo} - {faixa}`, numa caixa de largura fixa à **esquerda do saldo de ST**. Se o texto não cabe, ele rola da direita para a esquerda, em loop contínuo, como um letreiro de rádio. Se cabe, fica parado. Com o pedido de menos movimento do sistema, não rola: o texto é cortado com "…" e o nome completo fica no `title`.
- Na tela de campeões (`champions.mp3`), o letreiro **continua mostrando a faixa da rádio**.
- Atualização: nova consulta quando `end` passa (+2 s de folga, porque o stream chega uns segundos atrasado), com teto de 60 s e mínimo de 10 s entre consultas. Só consulta com a página do torneio aberta e o torneio ativo. Se a consulta falhar, o letreiro some (não fica um texto velho e errado).
- **Minha decisão:** largura de ~22ch no desktop. Em telas estreitas a caixa encolhe ou some antes de empurrar o resto do cabeçalho. Velocidade de ~40 px/s, com uma pausa curta entre voltas.

### 3. Entardecer mais longo e noite iluminada (`stadium-daylight.ts`, `stadium-torches.ts`, `tournament-stadium.ts`)

- Dia até 90 s; o sol se põe de **90 s a 150 s**; noite aos 150 s, e as tochas acendem a partir daí (a mesma sequência de hoje, só que mais tarde). O amanhecer está no item 13.
- **Tochas** (luz quente): ficam na borda do ringue, nos 4 cantos e no meio das bordas de trás, da esquerda e da direita. A borda da frente fica livre por causa da câmera. As 2 do portão continuam. As posições acompanham o ringue menor (item 7), e as luzes quentes de ponto continuam nos 4 cantos.
- **Lua** (luz fria): a luz de cima à noite vem da lua. A luz direcional da cena passa a ser o luar à noite, fria, mais forte que hoje e vinda de onde a lua está, com intensidade ajustada para os lutadores ficarem legíveis no centro. A lua aparece no céu do fundo, atrás do portão: um disco grande e brilhante com halo, que nasce durante o entardecer e fica nítida à noite.
- **Minha decisão:** a lua é desenhada no shader do domo do céu (`arenaSkyDome`), com direção e brilho como uniforms, em vez de um objeto separado. Assim ela fica sempre atrás de tudo e não custa mais uma chamada de desenho.

### 4. Tochas: ver item 3

O usuário recusou as tochas no centro dos quadrantes (iam ficar feias e no caminho dos lutadores). O que ele quer é luz, e isso foi resolvido no item 3.

### 5. Cabeçalho

`Back to Grind` → `← Grind`, em en e pt. A chave antiga sai do `locale.service.ts`.

### 6. Som do torneio com a aba escondida

Hoje, `tournament.component.ts` desliga a música e os efeitos de propósito (`onVisibilityChange`) e para a consulta da partida. Além disso, os sons dos eventos e da plateia saem do laço de desenho (rAF), que o navegador congela com a aba escondida.

- A música (rádio ou campeões) continua tocando com a aba escondida.
- A consulta da partida (`TOURNAMENT_POLL_MS`) continua rodando com a aba escondida.
- Os sons dos eventos (golpes, skills, Burn), o murmúrio, as reações e a torcida passam a ser disparados por um timer próprio (como o `setInterval` de 100 ms do grind), a partir do relógio da partida, sem depender do desenho. O navegador limita esse timer a ~1 por segundo com a aba escondida. Nesse caso o som sai no lote de cada segundo; não é para recuperar som perdido, só não deixar morrer. A regra atual de pular a torcida atrasada continua.
- Ao voltar para a aba, nada toca duas vezes.
- Ao sair da página do torneio (rota), tudo para, como hoje.

### 7. Ringue 10×10 (`stadium-layout.ts`, `stadium-textures.ts`, `stadium-geometry.ts`)

- O ringue é exatamente a grade de luta: 10 lajes por lado (24 m), e a última junta fica na borda da grade.
- Depois da última junta, uma faixa lisa de ~25 cm (o "espacinho") e então o meio-fio (a borda de pedra de hoje), com o mesmo acabamento.
- Mesmo número de rachaduras, marcas de desgaste, lascas e sujeira da borda, redistribuídos no piso menor. A faixa de desgaste continua atravessando o meio.
- O espaço que sobrou vira gramado. O que é medido a partir da borda do ringue (escombros, guarda-sóis, caminho e degraus do portão, sombra entre ringue e grama) acompanha a borda nova. Arquibancadas, muros e portão não mudam.
- **Minha decisão:** a textura do piso continua com 2048 px, e cada laje fica com mais pixels.

### 8. Double Attack com dois golpes

- **Abordagem escolhida pelo usuário: espelhar o clipe `Attack`.** Ao carregar as animações, uma vez, gerar `AttackMirror`: troca as trilhas `_l`/`_r` e reflete as rotações no plano do meio do corpo, convertendo pela pose de repouso (os eixos locais dos ossos esquerdos e direitos não são espelhos simples).
- Quando o ataque básico tem dois componentes de dano (`damageComponents.length > 1`, o mesmo sinal que os efeitos visuais já usam), o primeiro golpe sai com a mão principal e o segundo, espelhado, sai com a outra mão ~0,25 s depois (o mesmo ritmo dos dois cortes visuais, `double_strike`). Os dois são acelerados para caber na janela do ataque.
- Do golpe espelhado, só valem braços, mãos e tronco. Pernas e quadril continuam no primeiro golpe, para a base não trocar e os pés não pularem.
- Se a mão secundária tiver escudo ou runa, ela "ataca" mesmo assim.
- Vale no grind e no torneio (mesmo rig e mesmo estado de animação). Arco e espadão não são afetados, porque já têm pose própria e o Double Attack é passiva de adaga.

### 9. Equipamento no desfile da preparação (`tournament/prep-showcase.ts`, `tournament.service.ts`)

Hoje o desfile mostra os aliados com o equipamento real e os adversários **sem armadura**, só com a arma comum da maestria principal. É que, durante a preparação, a API esconde a build dos adversários (`publicFighter` → `visibleBuild`). Na prática, quase todo mundo aparece pelado.

- Todos os lutadores aparecem com equipamento no desfile.
- **Aliados:** o equipamento ao vivo, como hoje.
- **Adversários:** o equipamento que o lutador tinha **no sorteio**, ou seja, o `gear` do roster no momento do sorteio (o setup salvo do torneio anterior ou, sem ele, o equipado no grind). Vale mesmo que ele ainda não tenha travado. Mudanças feitas durante a preparação continuam secretas até o fim dela.
- **Minha decisão:** a API passa a mandar, na preparação, um campo `showcaseGear` só com `slot` e `itemId` (sem `instanceData`, atributos, maestria ou cortesia), gravado no roster no sorteio e nunca atualizado depois. O desfile usa `gear` quando existir (aliados) e `showcaseGear` nos outros casos. A arma comum da maestria principal fica só como último recurso.
- **Bots:** ver o item 12.

### 10. Ícone de "Desarmado"

- Novo `apps/frontend/assets/ui/weapon-types/unarmed.svg`: um punho fechado no mesmo traço de linha dos outros 8 ícones de tipo de arma.
- `weaponTypeIcon('unarmed')` devolve esse ícone. No card do torneio, o texto "Desarmado" (`@empty`) vira o ícone, com "Desarmado"/"Unarmed" no `title` e no `aria-label`. Onde mais o tipo de arma aparece como ícone e o lutador está sem arma (por exemplo, o desfile), entra o mesmo punho.

### 11. Maestria do grind, sem sorteio (`tournament-loadout.ts`, `tournament.service.ts`)

Hoje, no sorteio, `rollTournamentMastery` redistribui ao acaso os pontos de cada categoria, inclusive os não gastos (regra do `2026-12-12-tournament-alpha-design.md`, §"Immediately after selection…").

- **Novo:** o jogador luta com a maestria que tem no grind. Por categoria, `level` e `ranks` vêm de `weapon_proficiencies` (`level`, `skillRanks`). Pontos não gastos no grind continuam não gastos no torneio.
- A regra é a do snapshot de batalha do grind (`battle.service.ts`), para não haver duas: só valem ranks de skills que ainda estão na árvore da categoria (`getSkillsForWeapon`), com `rank = floor(número)` e mínimo 0.
- **Quando é lida (minha decisão):** no sorteio. Depois, de novo quando o jogador salva ou trava o preparo, e no fechamento da preparação para quem não travou. É o mesmo ritmo do equipamento: o que vale é a maestria do momento em que a build congela. Depois disso, ela fica congelada pelo torneio inteiro, inclusive nas defesas do campeão.
- O alerta de Gambit (`gambitAlert`) e os Gambits padrão (`fighterDefaultGambits`) passam a usar essa maestria. Uma skill que o jogador não aprendeu no grind gera alerta.
- **Bots:** não têm grind, então continuam com a maestria sorteada com semente (nível 10 na categoria da arma), igual a hoje.
- O `rollTournamentMastery` fica só para os bots.
- Torneios já sorteados não mudam: a regra vale a partir do próximo sorteio.
- Sem migration: a coluna `skillRanks` já existe.

### 12. Armadura dos bots

- Cada bot recebe só uma **Scholar's Tunic** (`equip_body_magic_t1`), base, sem atributo sorteado, sem bota e sem capacete. Isso foi decidido pelo usuário (no catálogo não existe túnica tier 0; esta é a túnica mais fraca).
- A túnica entra no `gear` de verdade do bot. Aparece no desfile, na arena e no card. O único efeito em combate é o da própria peça, porque os bônus fixos são zerados nos clones do torneio.
- Vale a partir do próximo sorteio.

### 13. Timer do tempo normal e amanhecer

- **Tempo normal: 240 s** (era 300 s). Ao fim dele começa a morte súbita.
- Um timer no alto da arena faz a contagem regressiva do tempo normal (4:00 → 0:00), pelo relógio da batalha, igual para todos os espectadores. Ao zerar, vira **"Morte súbita"** / **"Sudden death"** em vermelho, contando o tempo extra (+0:12).
- Relógio da luz: dia até 90 s, pôr do sol de 90 s a 150 s, noite de 150 s a 210 s, **amanhecer de 210 s a 240 s** e dia pleno na morte súbita. Ao amanhecer, as tochas se apagam (na ordem inversa) e a lua some.

### 14. Bombas da plateia na morte súbita (motor, `group-simulator.ts`)

- Valem só para partidas novas, com `tournamentRulesVersion: 2`. Com a versão 1 (replays e partidas antigas) continuam os raios aos 300 s, sem mudança. **O código dos raios fica** para um próximo estágio.
- **Ritmo:** a primeira bomba cai 1 s depois do início da morte súbita. As seguintes vêm depois de 28, 14, 7, 4, 2 e 1 s, e daí em diante uma por segundo, até a luta acabar. Em ticks de 500 ms.
- **Onde cai:** numa casa sorteada entre as 100 da grade, pelo PRNG com semente (`seed + ':bomb:' + n`). As bombas podem se sobrepor.
- **Explosão:** 3 s depois de pousar (6 ticks), 350 de dano **puro** em todos os vivos na área 3×3 centrada na bomba, aliados e adversários.
- **Empurrão:** cada atingido é empurrado 2 casas em linha reta para longe do centro, diagonal incluída. Quem está na casa do centro vai numa direção sorteada com semente. Uma borda ou um lutador no caminho para o empurrão antes. O empurrão interrompe o cast, como os empurrões de hoje.
- **Eventos:** `tournament_bomb_land` (casa e hora da explosão) e `tournament_bomb_explode` (dano por alvo e posições depois do empurrão). Os nomes finais ficam com quem implementa, mas precisam de receita em `vfx-recipes.ts` (regra do repositório). Os lutadores não desviam: os Gambits não mudam.
- **Visual:**
  - a bomba é jogada da arquibancada num arco até a casa e pisca em vermelho cada vez mais rápido por 3 s;
  - a área 3×3 fica marcada no chão;
  - a explosão usa o efeito de explosão do Fire Blast;
  - a plateia reage com o "espanto".
- **Som novo:** pesquisar sons de licença livre (preferência CC0; CC-BY só com crédito em `CREDITS.md`) para o pavio e a explosão. Seguir o processo do pacote D: candidatos numa pasta fora do repositório, aprovação do usuário, depois cortar e codificar com `tools/arena-assets/sounds/prepare-sounds.mjs`. Até a aprovação, nada é ligado.

### 15. "Gear influence" no card do lutador (`tournament-unit-card`)

- O espaço vazio à direita das linhas de ícones (equipamento, consumíveis, dieta e skills) passa a ter um bloco **"Gear influence:"** / **"Influência do equipamento:"**. Abaixo dele vem a lista dos atributos que o equipamento leva para o torneio, como `STR +12`, uma linha por atributo, só os que existem. Sem nenhum, mostra "—".
- Esses números são os atributos sorteados de cada peça (`instanceData.rolledAttribute`/`rolledValue`), que viram pontos garantidos no pool de 490 (com o mesmo corte proporcional se passarem de 490). Os bônus fixos não contam, porque o torneio os zera.
- **Minha decisão:** o servidor calcula, numa função pura compartilhada entre `tournamentActor` e a visão, e manda `gearInfluence` junto com `gear`, sob a mesma regra de visibilidade. Assim o card nunca diverge do que o combate usa.
- Em telas estreitas, o bloco desce para baixo das linhas de ícones.

## Abordagens consideradas

- **Iluminação:** (A, escolhida) tochas na borda + luar de cima + lua no céu; (B) varais de lanternas sobre o ringue, mais trabalho e cruzando a câmera; (C) só clarear a noite, que perde o contraste quente e frio. O usuário escolheu A, trocando a luz quente do alto pela lua fria.
- **Segundo golpe:** (escolhida) espelhar o clipe de ataque, que é mais natural e reaproveita o golpe existente; (alternativa) montar o segundo golpe em código como no espadão, com mais controle e mais cara de "feito à mão".
- **Golpe do espadão:** (escolhida) curva contínua pelas chaves atuais. A alternativa era uma suavização por trecho com velocidades casadas (Hermite com tangentes), que dá no mesmo com mais parâmetros.
- **Letreiro:** (escolhida) consultar a API do Rainwave. Ler os metadados ICY do stream não é possível num `<audio>` do navegador.

## O que fica com quem implementa

- Números finos da pose (distâncias, ângulos, intensidade do luar e das tochas, tamanho da lua): ajustar olhando os prints do harness (`tools/arena-assets/preview`, estádio de dia e de noite, e a espada de frente, de lado e de costas), com antes e depois.
- Testes: specs puras para a curva do golpe (sem velocidade zero fora das partes paradas), a folga lâmina–coxa, o relógio da luz (90/150), a layout 10×10, o espelhamento (o clipe espelhado do espelhado volta ao original) e a temporização do letreiro e dos sons com a aba escondida.
- Validação no jogo, se o Docker estiver de pé. Se não estiver, dizer isso no STATUS.
