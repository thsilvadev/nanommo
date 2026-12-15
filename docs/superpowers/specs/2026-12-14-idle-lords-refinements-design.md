# Refinamentos Idle Lords (Sierra + Torneio) — design

## Por quê

O torneio (v0.3.0 "Idle Tournament") e a Sierra (Cidades vivas S8) acabaram de entrar. Jogando, o Thiago achou
arestas: na Sierra, o chão engole a bandeira do destino, há objetos sumindo no zoom e o sino está no lugar
errado. No torneio, o espectador não vê com clareza o que importa (apostas, resultado, onde está a luta), o setup só
existe quando se é sorteado, os lutadores saem todos parecidos e quem aposta sozinho não tem contra quem apostar.
Sucesso é o torneio ficar mais legível e mais vivo para quem assiste, e a Sierra mais bonita, sem regressão no
grind nem nas outras cidades.

## Fora do escopo

- Arenas sorteadas com elemento diferencial (vão mudar a luta; outra implementação). Fica só o estádio atual.
- Torneio de fim de temporada e o título "Almighty Emperor" (outra implementação). Agora só os rankings.
- Mudanças de balanceamento além da distribuição de atributos.

## Abordagens consideradas

**Entrega:** (a) três branches/PRs em sequência, um por bloco; (b) um branch com tudo. **Escolhida (a)**: cada bloco é
testado e deployado sozinho, e a Sierra não espera as mudanças de servidor do torneio.

**Histórico para Rankings:** (a) tabela nova de títulos/defesas com data, preenchida a cada resultado e com backfill
dos torneios existentes; (b) calcular na hora a partir de `tournaments`. **Escolhida (a)**: hoje `tournaments` guarda
só o campeão final e o `streak`, sem a data de cada defesa, então a temporada sairia imprecisa e as consultas pesadas.

Sem alternativa real (decisões do builder já fixadas): setup salvo em tabela própria por personagem; câmera
automática calculada no cliente a partir do log da luta que já chega; aposta da casa e resultado de 15 s no acerto
do servidor, com as mesmas garantias de hoje (transação, idempotência em retry).

## Bloco A — Sierra (branch próprio, só frontend + layout)

Arquivos de referência: `scripts/town-layouts/sierra.mjs` (layout), `features/play/town-scene/town-world.ts`
(poço com sino em ~linha 750, pêndulo em ~linha 18), `town-paving`, `town-decor`.

1. **Chão da praça** mais escuro e puxado para o cinza. Critério: a bandeira de destino (move target) bem visível
   sobre ele nos prints. Só a praça da Sierra; outras cidades não mudam.
2. **Meio-fio** de pedra contornando as bordas da praça, um pouco acima do chão. Não pode bloquear a caminhada
   para dentro/fora da praça nem cobrir os caminhos de terra (ou interrompe-se onde eles entram; decisão do builder).
3. **Moinho** mais perto do centro (hoje em `W(62, -18)`), ainda fora da área andável 72×72 e sem tampar a praça
   na câmera padrão.
4. **Bug: elementos que somem no zoom alto** (flores, poço, possivelmente outros). Investigar a causa (culling,
   fade de oclusão, near plane, LOD) e corrigir na raiz; vale para todos os elementos afetados, não só os citados.
5. **Sino vai para a igreja.** Um sino no campanário/fachada da igreja. A cada hora cheia **do horário do servidor**
   ele balança e toca **uma badalada por hora do relógio** (3 h → 3, 15 h → 3, 0 h → 12; formato 12 h). Fora disso
   fica parado. O relógio vem do servidor (o cliente já tem offset de tempo do servidor; usar o mesmo), não do
   computador do jogador. Som: não existe asset de sino; o builder escolhe entre som CC0 ou síntese WebAudio,
   respeitando a política de assets (CC0 preferido; não-CC0 registrado em `UNLICENSED_ASSETS_README.txt`). O som
   segue o canal de volume/mudo de efeitos do jogo e é posicional/atenuado como os outros sons da cidade (se houver
   padrão; senão volume fixo moderado). Quem entra na cidade no meio da badalada não precisa ouvi-la.
6. **Cata-vento de brinquedo colorido** no lugar do sino, no topo do poço, girando continuamente. Os cordões de
   bandeirinhas, que hoje saem do topo do poço, passam a sair do topo do cata-vento (decisão minha).

Respeitar orçamento de triângulos/calls da Sierra (já no limite: ver `docs/validation/2026-12-town-perf.md`) e os
testes de layout/catálogo (`town-sierra-layout`, `town-scenes-catalog`, `validate-town-scenes.js`).

## Bloco B — Torneio: interface e câmera (branch próprio, frontend; usa API do bloco C só para Build setup e Rankings)

Ordem sugerida: B pode ir antes de C para tudo que não depende de API nova; as abas Build setup e Rankings ficam
prontas junto com C (ou B e C num mesmo PR se o builder achar melhor; manter a separação de commits).

### Abas

A página do torneio ganha três abas: **Live tournament** (o que existe hoje), **Build setup** e **Rankings**.
Disponíveis para todos, sempre, em qualquer fase.

- **Build setup**: o editor de setup de hoje (gear, consumíveis de cortesia, Gambit do torneio), mas salvo
  permanentemente por personagem. Editar aqui vale para o **próximo sorteio**; não altera uma preparação em curso
  nem um clone travado. Durante a preparação de quem foi sorteado, a tela de preparação continua na aba Live, como
  hoje (já pré-preenchida pelo setup salvo).
- **Rankings**: duas sub-abas, **Times** e **Jogadores**, cada uma com **Top 8 da temporada** e **Top 8 de todos os
  tempos** (definições no bloco C). Mostra nome/time, defesas, títulos; times mostram os 5 membros (bots com o
  rótulo/cor de bot de sempre).

### Live tournament

1. **Apostas centralizadas no pré-batalha**: na fase de apostas o painel de apostas fica no centro da tela, em
   destaque; quando a luta começa volta para a lateral como hoje.
2. **Lock in vira cadeado**: o botão "Lock in" passa a ser um ícone de cadeado (aberto → fechado ao travar), com
   `aria-label`/tooltip "Lock in" localizado, mantendo o comportamento atual (desabilitado com item indisponível).
3. **Tooltips no modal do header**: o preview de time no header (`team-preview`, hoje `readOnly`) mostra as mesmas
   tooltips de gear, consumíveis e skills que os cards expandidos mostram. O modal precisa continuar aberto
   enquanto o mouse está sobre ele/sua tooltip.
4. **Resultado de 15 s** (dados do bloco C): após a luta, 15 s mostrando vencedor e o acerto de apostas de todos:
   cada apostador (nome) com quanto apostou e quanto ganhou/perdeu, mais a aposta da casa quando existir. Visível
   para todo mundo.
5. **Números de dano sem sobreposição**: os números que pulam não se sobrepõem quando vários saem no mesmo alvo ou
   em alvos vizinhos ao mesmo tempo (empilhar/deslocar/espaçar no tempo; método do builder). Vale para arena do
   grind e do torneio (é o mesmo código).

### Câmera: seletor "Câmera automática" / "Seguir personagem" (torneio e grind)

No lugar da dica "Press a number key to focus a fighter" entra um seletor discreto, no estilo do `team-tab` dos
rosters (só um triângulo ▾/▴ que expande e recolhe), com duas opções: **Câmera automática** e **Seguir
personagem**. O mesmo seletor aparece na arena do **grind**.

- **Câmera automática**: enquadra e se move suavemente para onde está saindo mais dano agora (janela deslizante
  curta sobre os eventos de dano/cura do log em reprodução; pesos e suavização a critério do builder, sem
  tremedeira nem cortes bruscos). Sem dano recente, volta ao enquadramento geral atual. Determinada pelo log que o
  cliente já recebe; nada novo no servidor.
- **Seguir personagem**: comportamento atual de foco. Ao escolher essa opção, segue **o personagem do usuário** no
  grind e **o personagem 1 da batalha** no torneio. Teclas numéricas e **clique num personagem** (novo, nos dois
  modos de jogo) mudam quem é seguido; fazer isso estando em Câmera automática troca o modo para Seguir personagem.
- Zoom e giro manuais continuam funcionando nos dois modos.
- A escolha do modo é salva no `localStorage` e vale nas próximas batalhas, no grind e no torneio (uma preferência
  só; decisão minha). Quem é seguido não é salvo (sempre começa no padrão de cada modo de jogo).
- A câmera do estádio hoje é fixa e centrada (`arena/stadium/stadium-camera`); no torneio, Câmera automática
  substitui esse enquadramento fixo, sem entrar nas arquibancadas e sem deixar fileira de luta atrás do chat.

## Bloco C — Torneio: regras e dados (branch próprio, API + frontend do que consome)

Migrations: escritas, forward-only, **não executadas**. Seguir as regras de `ENGINEERING_NOTES.md` (colunas
camelCase quando entidade TypeORM; tabelas do torneio hoje usam snake_case em SQL cru — seguir o padrão das tabelas
de torneio existentes).

### 1. Setup salvo (Build setup)

- Tabela nova, uma linha por personagem: seleção de gear (referência ao item do jogador, como a preparação faz
  hoje), consumíveis de cortesia e o Gambit do torneio (a página de Gambit do torneio já existe e é persistente:
  reutilizar `tournament_gambit_pages`, não duplicar).
- Endpoints para ler e salvar o setup, com ownership no predicado e 404 (regras do projeto). O editor da aba Build
  setup usa as mesmas validações da preparação (mãos, itens de cortesia válidos, Fairy proibida).
- **No sorteio**, para cada jogador sorteado, a preparação parte do setup salvo: gear que ele não tem mais
  (inventário, storage ou equipado) **sai sem aviso**; o resto segue. Quem nunca salvou setup continua com o padrão
  de hoje. Gear continua copiado no lock-in sem reservar o item, como hoje.
- **Quem não mexe na preparação** (offline ou sem lock-in até o prazo) luta com o setup salvo, filtrado como acima;
  só quem nunca salvou setup cai no padrão de hoje (gear equipado, Gambit/cortesia padrão) (decisão minha: é o
  caminho mais comum dos offline e o motivo de o setup existir).
- Hoje a preparação já grava cortesia em `tournament_courtesy` e edita a página única de `tournament_gambit_pages`,
  e o auto-lock relê essa página. Relação entre a preparação e o setup salvo: ver "Pendente".

### 2. Atributos sem viés

Hoje (`tournament-attributes.ts`) cada ponto restante cai num atributo sorteado, um por um: soma de 490 sorteios
uniformes, que concentra tudo perto de ~82. Novo: as garantias dos equipamentos continuam reservadas como hoje
(incluindo o rateio acima de 490); **os pontos restantes são divididos de forma uniforme entre todas as divisões
possíveis** (cada composição inteira dos pontos restantes em 6 partes tem a mesma chance — ex.: barras e estrelas
com o Mulberry32 e a mesma seed). Base 5 em todos; nada abaixo de 5. Com 490 livres, ~5% dos lutadores terão algum
atributo ≥ 300 (estimativa). Determinístico pela seed como hoje. Bots usam a mesma função.

### 3. Aposta da casa

- Constante de configuração fácil no código: `HOUSE_BET_ST = 20` (um lugar só, documentado).
- Em toda partida, a casa aposta 20 ST em **cada lado** que **não tem** aposta de jogador. Quando um jogador aposta
  num lado, a aposta da casa **daquele lado** é retirada; a do outro lado continua se ninguém apostou lá.
- Os pools mostrados no cliente (e as odds) incluem a casa, identificada como "Casa"/"House".
- A casa não tem carteira: os ST dela são criados e destruídos (sink/fonte explícitos e auditáveis no acerto).
- Acerto, quando a casa participa:
  - **Casa perde:** os 20 ST dela vão para os vencedores proporcionalmente ao que cada um apostou, com **mínimo de
    1 ST por vencedor**. Se houver mais de 20 vencedores, a casa cobre o mínimo de 1 ST de todos (decisão minha). Os
    vencedores recebem a aposta de volta mais essa parte.
  - **Casa ganha:** as apostas dos jogadores do lado perdedor somem (sink); a casa não recebe nada concreto.
  - Sem rake sobre a parte da casa nem quando a casa está envolvida (decisão minha: o rake de 2% só se aplica ao pool
    entre jogadores; com casa num lado, o outro lado só tem jogadores e não há pool entre jogadores dos dois lados).
  - Casa contra casa (ninguém apostou): nada acontece.
- Cancelamento: devolve as apostas dos jogadores; a casa some. A conservação do pool nos testes passa a contar a
  casa como fonte/sink explícita.
- O resultado público (B.4) mostra a casa como uma linha.

### 4. Resultado de 15 s com apostas públicas

- A fase de resultado de uma partida passa de 10 s para **15 s** (hoje `interval '10 seconds'` no settle).
- O estado público da partida, após o acerto, inclui a lista de apostas: nome do personagem, lado, valor apostado e
  quanto recebeu (lucro/prejuízo derivado), mais a linha da casa. Antes do fim da luta, as apostas dos outros
  continuam escondidas como hoje (só os pools agregados); a lista só aparece quando o resultado é exibido.

### 5. Rankings

- **Tabela de títulos**: uma linha por título conquistado e uma por defesa bem-sucedida, com data (do fim da
  partida), id do torneio, identidade do time campeão (o conjunto fixo de 5 clones de um título; a mesma identidade
  continua nas defesas) e os personagens jogadores do time.
- **Temporada = mês do calendário em UTC.**
- **Defesas = `streak − 1`** (o título conta como streak 1 no código atual e não é defesa; decisão minha). Uma defesa
  cancelada após 3 falhas de simulação **não** conta (não houve luta; decisão minha).
- **Times**: um time campeão vale pelas **defesas seguidas**; na temporada, contam as defesas feitas
  naquele mês; em todos os tempos, o maior streak. Empate: título mais antigo primeiro (decisão minha).
- **Jogadores**: soma das defesas de todos os times campeões de que o jogador fez parte (na temporada: só as do mês);
  desempate pelo número de títulos, depois pelo mais antigo. Bots não entram no ranking de jogadores.
- **Backfill** na migration a partir de `tournaments` completados: título com a data do torneio e o streak gravado;
  como a data de cada defesa antiga não existe, as defesas antigas ficam datadas no torneio em que aconteceram (se
  inferível pela cadeia de `defending`/`champion`) ou no do título. Limitação aceita e registrada.
- Endpoint público de leitura dos rankings (top 8 de cada lista).

## Restrições comuns

- Servidor autoritativo e determinismo: nada de `Math.random()` em lógica; a câmera é só apresentação.
- UI localizada en/pt; textos novos nas duas línguas.
- Testes: os testes de contrato do torneio (`tournament-battle`, `tournament-settlement`, `tournament-lifecycle.postgres`)
  e os Karma da arena/torneio continuam passando; novos testes para distribuição de atributos (uniformidade e
  limites), acerto com casa (todos os casos acima, retry idempotente), setup salvo no sorteio, rankings/backfill,
  seletor de câmera e persistência.
- `STATUS.md` com a entrada de cada bloco e a validação feita; nada de push, deploy ou migration executada sem
  pedido.

## Respostas finais do Thiago (2026-12-14) — prevalecem sobre o texto acima

1. **Aposta da casa, mínimo para ganhar dela:** só ganha a parte da casa quem apostou pelo menos `HOUSE_BET_ST`
   (20) naquele lado. Apostas menores no lado vencedor recebem só a própria aposta de volta (decisão minha: não
   perdem nada além de não ganhar). O mínimo de 1 ST por vencedor vale entre os elegíveis.
2. **Sino:** horário de Brasília (`America/Sao_Paulo`, UTC−3, sem horário de verão hoje), calculado sobre o relógio do
   servidor (epoch com o offset que o cliente já tem). Não depende do TZ do host.
3. **Preparação = Build setup, uma fonte só.** A tela de preparação some do Live tournament. Durante a preparação,
   o Live mostra só os times, atualizando em tempo real com as alterações salvas de quem foi sorteado, e um cadeado
   em quem travou (mantém a regra atual de visibilidade: aliados veem o setup travado; a decisão de mostrar o
   cadeado para todos é minha, porque é só um estado, não a build). Toda a edição (gear, cortesia de itens, Diet
   de cortesia, Gambit) fica na aba **Build setup**. Salvar ali, durante a preparação de quem foi sorteado e ainda
   não travou, atualiza a preparação desse torneio. Nessa janela o cadeado de lock fica ativo; fora dela fica cinza
   e o tooltip diz "Apenas durante a preparação do torneio". A aba deixa claro, num texto fixo, que as mudanças
   valem a partir do próximo torneio (e para o atual, enquanto você estiver em preparação e sem lock).
4. **Fire Blast e Heavy Swing em área** também no torneio (personagem contra personagem): confirmar com teste e
   corrigir se não estiver.
5. **Skills só da arma equipada:** o backend já monta `skillDefs` só das armas em `mainHand`/`offHand`; confirmar com
   teste. O frontend (`tournament-unit-card` e qualquer roster) passa a listar só as skills da mastery das armas
   equipadas (ex.: mago com staff não mostra Double Strike de dagger).
6. **Diet de cortesia:** como a cortesia de itens, o jogador escolhe 3 comidas diferentes entre todas as comidas do
   catálogo (`type: food`). No início de cada batalha do torneio as 3 estão ativas no nível ★★★ (catálogo +3) e
   não expiram durante a luta (decisão minha: a luta máxima é bem menor que os 60 min de uma comida). Faz parte do
   setup salvo, aparece no card/revelação da build e no padrão (decisão minha: sem setup salvo, padrão = as 3
   comidas de maior regen total do catálogo).

## Decisões deixadas ao builder

Método para evitar sobreposição dos números; algoritmo e suavização da câmera automática; geometria e cores do
cata-vento, do meio-fio e do sino; origem do som do sino (respeitando a licença); forma exata das tabelas e
endpoints; como B e C dividem os commits/PRs das abas que dependem de API.
