# Cidades vivas + refinamentos de UI (design)

Data: 2026-12-11 · Status: aguardando aprovação do usuário.
Pedido do usuário e respostas dele estão marcados como **(usuário)**; o resto é **decisão do Claude**, revisável.
Referências visuais: `assets/2026-12-11-cidades-vivas/`.

Este documento cobre um pacote grande, executado em **12 sessões independentes** (§13). Cada sessão terá o próprio plano em `docs/superpowers/plans/`.

---

## 1. Intenção

As cidades são "o lar digital dos nossos pequenos lordes ociosos (e dos seus mestres)" **(usuário)**. É ali que o jogador idle mais olha. Depois do refinamento das arenas de grind (padrão Caeté, ver `docs/superpowers/plans/2026-11-25-arena-v2.md` e a memória *arena-v2-standard*), as cidades precisam ficar **bonitas**, cada uma com identidade própria, sem mostrar o "fundo" liso em volta do losango.

Junto vêm pequenos refinamentos de UI e duas novidades de cultura de jogo: a **lojinha** (título de mercador sobre a cabeça, com humor e sem competir com o Market) e **animaizinhos** com personalidade em cada cidade.

### Metas
- Nenhuma cidade mostra fundo vazio: o 3D preenche toda a tela em qualquer zoom e posição permitidos.
- Cada cidade tem identidade (§5–§9) e todo NPC tem lugar com sentido.
- Construções com interior: chegar perto da porta revela o que tem dentro.
- **Até 200 personagens** na mesma cidade, mantendo fluidez **(usuário)**.
- UI: tooltips mais densas e mais bonitas, ilustração em todo item.

### Fora de escopo / anti-metas
- **Não** mudar a regra de servidor: clicar num NPC abre o menu dele na hora, ande o personagem ou não. A cidade 3D é ilustrativa **(usuário)**.
- **Não** usar o balão da lojinha como canal de vendas que concorra com o Market.
- **Não** mexer no world map. Os pontos cardeais deste documento são **da tela** **(usuário)**.
- Não executar migrações nem fazer deploy (regra do repo). As migrações são escritas, não rodadas.
- Caelum: "o resto fica para depois" **(usuário)**. Nada além do que está em §9.

---

## 2. Convenções que valem para todo o documento

### 2.1 Direções = tela **(usuário)**
A câmera da cidade tem yaw fixo de 45° (`town-camera.ts`). Mapeamento tela → mundo (catálogo `x`, `z`, mapa 72×72):

| Tela | Direção no mundo | Canto do losango |
|---|---|---|
| Norte (topo) | `(-x, -z)` | `(0, 0)` |
| Sul (baixo) | `(+x, +z)` | `(72, 72)` |
| Oeste (esquerda) | `(-x, +z)` | `(0, 72)` |
| Leste (direita) | `(+x, -z)` | `(72, 0)` |

Um "retângulo alinhado à tela" é, no mundo, um retângulo girado 45° (`rot: 45` no catálogo). **Toda porta de construção com interior fica na face sul da tela** (virada para a câmera) **(usuário)**. Uma porta virada para cima ficaria escondida.

O plano de cada sessão deve trazer um helper `screenToWorld(sx, sy)` / `worldToScreen` (ou constantes equivalentes) em `packages/shared/src/town/`, para o layout ser escrito em coordenadas de tela e convertido. É mais fácil de revisar.

### 2.2 Losango jogável × retângulo visível
- A área onde se anda continua sendo o quadrado 72×72 do catálogo (o "losango" na tela) **(usuário)**.
- Em volta dele há a **borda decorativa** (`decor`, §5.1): chão contínuo e cenário que preenchem todo o canvas. Ninguém anda na borda.
- Medida: no zoom máximo (distância 70, FOV 30°, pitch 55°) e com o alvo da câmera no canto do quadrado, a tela alcança ~60 m além da borda. A borda deve cobrir pelo menos **64 m** em volta em toda direção, com a neblina terminando o resto. O plano da sessão-base mede isso com print nos 4 cantos e no zoom máximo, em proporção 16:9 e em 21:9.

### 2.3 Visibilidade de NPC (revisão da regra antiga)
**(usuário):** NPCs e personagens **não** precisam ficar sempre visíveis. Alguns ficam dentro de construções; para vê-los o jogador anda até a porta. É uma pequena exploração, uma surpresa. Todo NPC continua acessível pelo seletor **"Talk to:"** do painel lateral direito, então esconder um NPC nunca bloqueia o acesso ao menu dele.

**Quem pode ficar dentro (usuário):** só **NPCs com quest**, mesmo que também sejam vendedores (por exemplo, o Pajé). Hoje são `cecilia` e `paje_piata`, segundo os `giverNpcId` de `quests.json`. O **Storage fica sempre fora** de estruturas, porque é o NPC mais usado. O validador compartilhado garante isso: `npcSpots.<id>.interior` só é aceito se `<id>` for doador de alguma quest em `quests.json`, e nunca para `storage`. O teste `npc-occlusion.spec.ts` (que hoje reprova qualquer NPC escondido) muda: NPC fora de construção continua sem poder ficar escondido; NPC marcado como "interior" é testado com o teto aberto (§5.3). Animais contam como NPCs.

### 2.4 Determinismo e autoridade
- Posições de personagens seguem como hoje: derivadas do relógio do servidor (`town-wander.ts`), iguais em todo cliente.
- **Animais: o servidor decide** (§10). É a escolha B1 do usuário.
- `town_scenes.json` é lido pela API (validação, `TownNav`, vasos do evento, roster). Toda mudança de layout precisa passar no validador compartilhado e nos testes de contrato, e o espelho em `apps/frontend/public/data/` é atualizado via `node scripts/sync-frontend-data.js`.

### 2.5 Orçamento de desempenho
- Meta **(usuário)**: até **200 personagens** numa cidade. O servidor já limita o roster a 200 (`TOWN_ROSTER_CAP`); o comentário do runtime (`town-runtime.ts`) ainda diz "até 100" e nunca foi medido com 200.
- Orçamento proposto (Claude), herdado das arenas: cenário ≤ ~400 mil triângulos medidos, **uma** luz com sombra (mapa de 1024 px), draw calls do cenário ≤ ~150 (instanciamento), 60 fps em desktop médio sem nenhum personagem, ≥ 30 fps com 200.
- A sessão-base (S5) cria uma **cena de estresse** (roster falso com 200 entradas, só no dev/teste) e registra fps, draw calls e triângulos de cada cidade no `STATUS.md`.
- **Aparelhos (usuário aceitou a recomendação):** a meta de fps vale para desktop médio. Em celular ou GPU fraca, um limite automático de personagens desenhados (os mais próximos da câmera e do próprio jogador primeiro; os demais não aparecem) mantém o jogo fluido. A máquina de dev é a referência de medição.
- Se 200 não couber no desktop, a S5 introduz LOD de personagens: personagens longe da câmera ou fora do frustum atualizam a animação em taxa reduzida, sem sombra; abaixo de certo tamanho na tela usam um pose congelado. A escolha exata fica com o construtor, desde que os números fechem.
- Luz da fogueira e de lampiões: **sem sombra** (sombra de luz pontual custa 6 passes).

---

## 3. UI rápida (sessão S1)

### 3.1 Tooltip de skill: métricas em linha + ícone grande
Arquivo: `apps/frontend/src/app/shared/skill-tooltip.component.ts` (+ estilos). Referência: `ref-skill-tooltip-atual.png`.

- As métricas **SP, Cooldown, Base cast time e Range** passam a ocupar uma linha cada, com chave e valor juntos: `[ícone] SP  5 / 10 / 15 / 20 / 25` **(usuário)**. O valor do rank atual continua destacado.
- O espaço liberado à direita do bloco de métricas recebe o **ícone da skill grande e nítido** (`/assets/ui/skill-icons/<id>.svg`), alinhado ao canto inferior direito do bloco **(usuário)**. Claude: ~72 px, sem esticar a tooltip, com `image-rendering` padrão (é SVG).
- Vale para todos os usos do componente (aba Mastery, skills de monstro no grind-info). Se o ícone não existir (`onerror`), o espaço some.

### 3.2 Ícones das passivas sem moldura
Arquivos: `apps/frontend/assets/ui/skill-icons/*.svg` com `kind: 'passive'` em `skill_trees.json` (inclusive as de monstro): hoje `arcane_dynamo, brutality, double_strike, fearless_focus, monster_skill_channel, monster_skill_flaming_pound, monster_skill_physical_reflection, monster_skill_prowess, monster_skill_silk_prey`, além de `shield_bash, stored_essence, swordsmanship` se os SVGs existirem. O plano lista a partir do catálogo, não desta lista.

- Remover a moldura atual: o traço dourado do retângulo externo, o retângulo interno colorido e os traços de canto **(usuário)**.
- O contorno vira **uma linha preta de 2 px no quadrado** **(usuário)**. Claude: `stroke="#000" stroke-width="2" vector-effect="non-scaling-stroke"` no retângulo externo, para dar 2 px na tela em qualquer tamanho.
- As **ativas ficam como estão** **(usuário)**.
- Fazer com um script reprodutível (`tools/` ou `scripts/`), não à mão: ele lê `skill_trees.json`, acha as passivas e reescreve os SVGs.

### 3.3 Tooltips de profissão
Local: Personagem → aba **Profissões**, ao passar o mouse (ou focar) em cada linha `profession-row` **(usuário)**.

- **Cooking / Blacksmith / Alchemy:** título "You can cook:" / "You can forge:" / "You can brew:" (pt: "Você sabe cozinhar:", "Você sabe forjar:", "Você sabe preparar:"). Abaixo, **todas** as receitas da profissão (`cooking_recipes.json`, `blacksmith_recipes.json`, `alchemy_recipes.json`), na ordem `order`, **só os ícones dos itens de saída, em grade, bem pequenos** **(usuário)**. Liberadas (`requiredLevel ≤ nível`) em cores; travadas em **preto e branco** **(usuário)** (Claude: `filter: grayscale(1)` + opacidade 0,55). Claude: 24 px por ícone, `title`/aria com nome e nível exigido.
- **Gathering:** **sem** mostrar velocidade **(usuário)**. Texto: "Roughly one resource per {mm:ss} in an empty 25-sized map. The bigger and more crowded the map, the longer it takes." (pt equivalente). `{mm:ss}` = `calculateGatheringBaseDurationSeconds(25, 1, gatheringLevel)` de `@nanommo/shared` (hoje `300 − (nível − 1)` s), formatado.
- Reusar o `TooltipPositionDirective` existente para não sair da tela.

### 3.4 Cabeçalho do mapa
`apps/frontend/src/app/features/play/map-board.html`: `Currently in: {{mapName()}}` vira só `{{mapName()}}` **(usuário)**. Testes que buscam o texto antigo são atualizados.

---

## 4. Lojinha (sessão S2)

**(usuário)** Cada jogador pode escrever um **título de lojinha** na página **Market** e apertar **OK**. Com o personagem numa cidade, aparece um balão sobre a cabeça dele com o título. Em branco, sem balão. O objetivo é trazer a cultura de mercador com humor, sem atrapalhar nem competir com o Market.

### Regras
- **Quando aparece (usuário):** personagem na cena da cidade, offline (dormindo) **ou** online, e com **pelo menos um anúncio ativo** no Market (`expiresAt` no futuro e `escrowedItemQuantity > 0`).
- **Some momentaneamente** enquanto houver balão de chat daquele personagem (`town-speech-bubble.ts`) e volta quando o de chat some **(usuário)**.
- Claude: aparece também enquanto o personagem anda. Esconder ao andar faria o balão piscar, porque os passeios alternam andar e parar a cada 24 s.
- **Visual (usuário):** estética diferente do balão de chat, **maior**, de outra cor, com um **cifrãozinho**. Claude: pergaminho/placa dourada (`#f1d18c` sobre `#3a2712`, borda `#c59a52`), cifrão estilizado à esquerda, fonte Georgia, no máximo 2 linhas.
- **Clique no balão (usuário):** abre o Market filtrado pelos anúncios daquele vendedor. Se o Market não tiver filtro por vendedor, a S2 adiciona: query `sellerCharacterId` no endpoint de listagem e um chip "Loja de {nome} ×" que remove o filtro.
- **Limite e filtro (usuário aceitou a recomendação):** até **40 caracteres**, trim, sem quebra de linha. Texto com linguagem proibida é **recusado ao salvar** (`containsProhibitedLanguage` de `apps/api/src/modules/moderation/language-filter.ts`, o mesmo do chat), com mensagem localizada. Vazio = remove o título.

### Implementação (Claude)
- Coluna `shopTitle varchar(40) NULL` em `Character`. Migração forward-only **escrita, não executada**.
- Endpoint autenticado, por exemplo `PUT /market/shop-title { title }`, com DTO class-validator. O personagem é resolvido por `userId`, nunca por `characterId` vindo do cliente.
- `TownRosterEntry` ganha `shop?: { title: string; until: number } | null`, onde `until` é o maior `expiresAt` dos anúncios ativos. Assim o cliente esconde o balão quando os anúncios vencem sem evento. O servidor só preenche `shop` se houver título **e** anúncio ativo.
- Republicar a entrada do roster (`TownRosterService.refresh`) quando: o título muda, um anúncio é criado, cancelado ou esgota por compra. Expiração por tempo é coberta por `until`.
- Página Market: campo "Título da sua lojinha" + **OK**, com contador 0/40 e prévia do balão.

---

## 5. Base das cidades (sessão S5, piloto em Aramaia)

Tudo o que as cidades seguintes reutilizam. Aramaia é o piloto porque o pedido dela é só "estender o chão, que já é escuro, para esconder o fundo" **(usuário)**.

### 5.1 `decor`: cenário que não bloqueia
Nova seção opcional por cidade em `town_scenes.json`:

```jsonc
"decor": {
  "skirt": { "extent": 64, "ground": { /* mesmo formato de `ground`, para a borda */ }, "fadeTo": "#0d1a10" },
  "zones": [
    { "id": "west-forest", "shape": { "poly": [[x,z], ...] }, "seed": "kw:w",
      "scatter": [ { "kind": "giant_trunk", "density": 0.02, "scale": [0.8, 1.3], "minGap": 6 }, ... ] }
  ],
  "props": [ { "kind": "...", "x": 0, "z": 0, "rot": 0, "scale": 1 } ]
}
```

- **Só visual:** a API ignora `decor` (não entra em `TownNav`, POIs nem vasos). O validador compartilhado (`town-scene-validate.ts`) checa o formato e recusa decor **dentro** do quadrado jogável quando o kind é alto (para não esconder a cidade). Props baixos (flores, pedrinhas) podem entrar.
- **Chão contínuo:** o plano do chão vai de `-extent` a `72 + extent`. A textura do quadrado jogável continua a mesma e a borda usa o `skirt.ground`, com transição suave de cor até `fadeTo` nas extremidades (Kwaiouá: "verde cada vez mais escuro") **(usuário)**.
- **Instanciamento obrigatório:** cada `kind` de decor vira um `InstancedMesh` (ou geometria mesclada) por cidade. A posição de cada instância vem de `Mulberry32(seed)`, igual em todo cliente.
- **Biblioteca de props:** reaproveitar os construtores procedurais das arenas (`apps/frontend/src/app/features/play/arena/arena-props.ts`: `trunk` das sapopemas, `bigleaf`, `sprout`, `bush`, `fern`, `tree`, `fence`, `rock`, `crag`, `snow`, `puddle`, `peak` etc.) e os modelos de `/assets/arena/props.glb` (`prop_fern, prop_shrub, prop_tuft, prop_flowers, prop_stump, prop_deadtree, prop_mossrock`). Extrair um módulo comum (por exemplo `shared/scenery/`) usado pela arena e pela cidade, sem duplicar código. A arena precisa continuar idêntica, conferida com print antes e depois.
- Novos assets só de fontes grátis. Licença não-CC0 é registrada em `UNLICENSED_ASSETS_README.txt` e CC-BY em `CREDITS.md` (memória *asset-sourcing-policy*).

### 5.2 Transparência de oclusão (genérica)
Qualquer obstáculo alto (casa, muro, torre) que fique entre a câmera e o **seu** personagem fica translúcido enquanto isso acontecer. Isso resolve o pedido de Sierra (casas viradas para a praça, com as de baixo tampando a parte sul da praça) sem prender o layout.

- Vale para construções sem interior (casas-fachada, muros, a torre fora do raio da porta). Teste por quadro barato: raio da câmera ao personagem local contra as caixas envolventes dos obstáculos marcados `fadeable`. Nada de raycast em malha.
- Transição suave (~200 ms) até ~0,25 de opacidade. Claude: preferir *dithering* (`alphaTest` com padrão de Bayer no shader) a `transparent: true`, para evitar o bug de ordenação já visto nas arenas.

### 5.3 Construções com interior
**(usuário):** algumas estruturas têm interior com NPCs e outros jogadores dentro. A porta fica **sempre virada para baixo na tela**. Quando o seu personagem está **perto da entrada** (ou dentro), o **teto fica translúcido** e revela o interior. Vale para quem estiver dentro, inclusive outros jogadores e animais.

- Novo kind de obstáculo, por exemplo `building`, com: footprint retangular, `door` (largura, posição na face sul da tela), `interior` (retângulo andável), `roof` (estilo/cor) e `wallHeight`.
- **Navegação:** as paredes viram obstáculos finos em `TownNav`, com vão na porta. O interior é chão andável normal. A API usa o mesmo `TownNav`, então o click-to-move até o interior funciona igual nos dois lados.
- **Revelação:** quando o personagem local está a ≤ ~4 m da porta ou dentro do `interior`, o teto **e a parede do lado da câmera** somem com *dithering*. Sem a parede, a de 5 m ainda esconderia o interior a 55° de pitch. Ao sair do raio, fecham. Só o seu personagem ativa isso; os outros veem o próprio.
- NPCs de interior ganham `npcSpots.<id>.interior: "<buildingId>"`. O teste de oclusão passa a renderizar esses NPCs com o teto aberto.
- **Clique (usuário, opção b):** com o teto fechado, o NPC de dentro **não** é clicável na cena (o raio bate no teto ou na parede). O jogador clica perto da porta, anda até lá, o teto abre e aí clica no NPC. O seletor "Talk to:" continua abrindo qualquer NPC a qualquer momento.
- POIs de passeio podem ficar dentro de construções (Claude: peso baixo), para haver gente lá dentro às vezes.

### 5.4 Andarilho: William
**(usuário):** em toda cidade onde está (Sierra, Outpost, Aramaia, Caelum), William **anda e para como os personagens dos jogadores**. Clicar nele abre o menu na hora (nada muda no servidor).

- Claude: o William vira um "personagem" do roster no cliente, com `seed` fixo derivado de `npc:william:<mapId>` e o mesmo `town-wander.ts`. Não precisa de backend: ele é determinístico pelo relógio.
- Remover `william` de `npcSpots` e dos POIs `npc_william`. O alvo de clique continua sendo o NPC `william` (o pick devolve `kind: 'npc'`).
- O teste de oclusão o ignora (ele anda).

### 5.5 Aramaia (entrega da S5)
- Estender o chão escuro existente com o `skirt` até o retângulo visível. Só isso **(usuário)**. Claude: sem props novos.

---

## 6. Kwaiouá Taba (sessão S7)

**(usuário)** Muito mais árvores, mata densa e diversa ("use a criatividade e se supere mais uma vez"). Chão verde que **escurece cada vez mais** para as bordas. Luz global **mais branca, de luar**. Fogueira **4× maior, no mesmo ponto**, com luz própria cobrindo quase a cidade toda, a ponto de mal se notar o luar nos 80% centrais. Só a parte não-andável fica nas árvores escuras. Aposentar as `tall_tree` low poly em favor das árvores bonitas que já temos.

Decisões (Claude):
- **Luz:** preset `night`. Luar `#dfe8ff`, direcional fraco com a única sombra; hemisfério frio. Fundo e neblina azul-esverdeados quase pretos (`#06100c`).
- **Fogueira:** escala 4× (chamas, pedras, lenha) e uma `PointLight` quente (`#ffb060`) com alcance ≈ 0,8 × meia-diagonal do quadrado (~40 m), decaimento suave, **sem sombra**, mantendo a tremulação determinística (`campfireFlicker`). Brasas subindo, como as motes das arenas (`arena-atmosphere.ts`).
- **Mata (borda):** camadas da cidade para fora: (1) logo além do quadrado, sub-bosque baixo (sprout, samambaia, folhas gigantes `bigleaf`, flores); (2) sapopemas gigantes (`trunk`) intercaladas com árvores de copa (variações de `tree` com copas escuras) e arbustos; (3) no fundo, silhuetas que somem na neblina. Diversidade mínima: 6 kinds na borda.
- **Oca do Pajé (Claude, pela regra de §2.3):** o Pajé Piatã dá quest, então fica **dentro da maior oca** (`building`, porta na face sul da tela), com a mesa de cuias e ervas. Os outros NPCs do Kwaiouá ficam fora, perto da fogueira.
- **Dentro do quadrado:** as 34 `tall_tree` são trocadas por árvores bonitas em menor número. Ocas continuam onde estão, e bloqueios de navegação seguem as novas árvores. NPCs continuam visíveis (exceto o Pajé, dentro da oca).
- Paleta do chão: verde médio no centro, escurecendo radialmente até `fadeTo` na borda.

---

## 7. Outpost (sessão S6, introduz §5.3)

**(usuário)** Estender o chão. A torre fica **bem mais larga**, com interior, e usa o sistema de vista interna. **O Storage fica dentro da torre.**

- Torre redonda ou octogonal, com ~12–14 m de diâmetro (hoje ~3 m), ainda alta o bastante para o topo nunca aparecer (≥ 80, ver o spec da parte 2). É o primeiro `building` (§5.3): porta em arco na face sul da tela, interior com piso de tábuas, escada em espiral decorativa, barris e caixotes, um braseiro (luz quente sem sombra).
- **Storage fora (usuário, revisão de 2026-12-11):** o pedido original era o Storage dentro da torre, mas o usuário decidiu que ele fica sempre fora de estruturas. Fica ao lado da porta da torre, com o baú. O Outpost não tem NPC com quest, então por enquanto o interior da torre não tem NPC: é espaço de exploração e de passeio.
- Ao revelar, a casca acima de ~1 m do lado da câmera some com dithering. O resto da torre continua opaco, para ela não parecer cortada.
- Chão: estender com `skirt` (terra batida do Outpost → campo ralo). Claude: alguns props de acampamento militar na borda (paliçada, tendas, carroça), sem exagero.
- Mailbox e Father Marcelus ficam fora, perto da porta; William anda.

---

## 8. Sierra Village (sessão S8)

**(usuário)** Precisa de "cuidado especial". O chão atual é horrível: trazer o **chão do Green Grounds** (a campina da arena, `green_grounds` em `arena-scenery.ts`, textura `assets/arena/green_grounds/ground.webp` + manchas douradas `meadow`). No centro, uma **praça**: um quadrado de verdade, alinhado com a tela, com os **vértices nas diagonais e as arestas nos pontos cardeais**. Casas em volta, com a **frente virada para a praça**, cada uma com uma **cor de telhado diferente**: coloridas mas **pastel**, sem chamar atenção (amarelo, vermelho, verde, azul, roxo…). Piso da praça: blocos retangulares **cremosos/pastel** em espinha de peixe (`ref-sierra-piso-praca.png`).

### Layout (tela)
- **Praça:** quadrado alinhado à tela (`rot: 45` no mundo), centrado em (36,36). Claude: ~26 m de lado na tela, ajustado para caber as quatro zonas e as casas.
- **Norte da praça:** **igreja**, onde fica **Father Marcelus** **(usuário)**. É um `building` (porta virada para a praça = para baixo na tela ✓). Father Marcelus não dá quest, então fica **fora**, na escadaria da porta (Claude); o interior (bancos, altar, vitrais) é exploração.
- **Sudoeste:** **bar**, com **Cecília** e **Storage** **(usuário)**, e **muitas mesas com cadeiras** nessa parte da praça **(usuário)**. Cecília dá quest, então fica **dentro do bar** (`building`, porta na face sul da tela; Claude: uma janela/balcão aberto para a praça dá o charme). O **Storage fica fora**, no terraço de mesas, com o baú **(usuário)**.
- **Nordeste:** **jardinzinho** com **bancos de praça tradicionais e flores**. O **Oráculo** fica lá **(usuário)**.
- **Sudeste:** **Tio Phillip**, com **mesas e cadeiras diferentes, com toalha** **(usuário)**. Claude: bistrô ao ar livre, com o balcão de cozinha do Phillip e mesas redondas com toalha xadrez.
- **Noroeste:** **Loren** e o **Correio** **(usuário)**. Claude: a forja da Loren é um telheiro aberto (bigorna, forja), com a caixa de correio ao lado.
- **William** anda (§5.4).
- **Extras escolhidos pelo usuário:** (a) **o poço com sino no centro da praça**, mantendo a animação do sino; (b) **bandeirinhas** cruzando a praça; (c) **floreiras** nas janelas e **varais** entre casas; (d) **campos de trigo e um moinho** do lado de fora; (e) um **riacho com ponte de madeira**. Claude: o riacho corre na borda decorativa, ou cruza um canto do quadrado com a ponte andável; o moinho e o trigo ficam no `decor`, na borda.
- **Casas:** todas com a frente para a praça. As casas do lado sul da praça ficam de costas para a câmera e são as que mais tampam a vista; a transparência de oclusão (§5.2) resolve, e a altura delas fica ≤ 4,5 m. Paleta de telhados (Claude): `#e8cf7a` amarelo, `#d98c7f` vermelho, `#9cc79a` verde, `#8fb3d9` azul, `#b59ad1` roxo, `#e8a96b` laranja, `#7fc4bf` turquesa, `#d9a3bd` rosa, sem repetir cor em casas vizinhas.
- **Chão:** a praça com blocos creme em espinha de peixe (textura de canvas procedural, tons `#efe3c8` / `#e6d6b4` / `#d9c7a1`, junta fina). Fora da praça, a campina do Green Grounds, no quadrado e na borda, com caminhos de terra levando às saídas.
- Fence, árvores e pedras atuais são revistos para combinar. O que sobrar e não fizer sentido sai.

---

## 9. Caelum (sessões S9 e S10)

**(usuário)** Cercar a cidade com **muralhas medievais altíssimas e grossas**, o que esconde naturalmente o fundo norte. No **sul**, **parapeito baixo, mas bem largo**. Do lado de fora, ao **sudoeste**, **neve e pinheiros nevados ao pé de um morro**; ao **sudeste**, algo como as **wastelands** (barracões, poças de lama preta). Tudo isso é não-andável: só se anda dentro da cidade. Dentro: uma **avenida de cima a baixo** e uma **rua menor de oeste a leste**, cruzando no centro, com a **fonte no centro de tudo**. **Casas nas calçadas** da avenida e da rua, como Prontera (`ref-caelum-prontera-*.png`, só inspiração). "O resto fica para depois."

**(usuário, muralha andável):** os muros são tão largos que há uma **entrada** num deles. O jogador sobe uma **escadaria interna enorme** e aparece **em cima do muro**, que é de fortaleza mesmo, com espaço para arqueiros.

### S9: layout, muralhas e arredores
- **Avenida:** diagonal do mundo de (0,0) a (72,72), vertical na tela, ~10 m de largura, com piso de pedra clara (cobblestone creme, como na referência). **Rua:** de (0,72) a (72,0), ~6 m. **Fonte** em (36,36), redesenhada mais nobre (bacia octogonal, estátua, canteiros de flores com gradil em volta, como na referência), ocupando o cruzamento sem fechar a passagem.
- **Casas** alinhadas às calçadas, com as frentes viradas para a via. Telhados azul-ardósia (o tom da referência), paredes de pedra creme, algumas com torreões cônicos. Lampiões e postes de bandeira ao longo da avenida.
- **Muralhas dentro do quadrado 72×72** (Claude): a muralha ocupa a faixa de borda do quadrado jogável (bloqueio em `TownNav`), e o topo dela vira o deck andável da S10 sem que a navegação nem o clamp de movimento da API (`def.size`) precisem aceitar pontos fora do quadrado. Caelum perde ~6 m de chão nas duas bordas de cima; NPCs, POIs e spawn são reposicionados na S9.
- **Muralhas altas** (~14 m, ~6 m de espessura, ameias) nas duas bordas **de cima** da tela (as faces `x = 0` e `z = 0` do mundo), com torres nos cantos. **Parapeito sul**: nas duas bordas de baixo (`x = 72`, `z = 72`), muro baixo (≤ 1,5 m) e **largo** (~4 m), com o topo legível.
- **Fora (decor):** sudoeste (além da borda inferior esquerda), neve, pinheiros nevados e um morro. Sudeste (além da borda inferior direita), terra escura, barracões em ruínas e poças de lama preta (`puddle` das wastelands recolorido). Ao norte, atrás das muralhas altas, só neblina/céu e topos de torres distantes.
- **NPCs atuais (Claude):** reposicionar Storage, Mailbox, Father Marcelus, Spitz e o Oráculo ao longo da avenida e da rua, cada um numa "esquina" com sentido (Spitz numa ferraria de esquina com forja, Father Marcelus na escadaria de uma capela, Oráculo numa tenda roxa). As varandas atuais saem.

### S10: muralha andável
A grade de navegação hoje é 2D e "ninguém sobe" (spec da parte 2). A S10 introduz **níveis**:

- `TownNav` ganha **decks elevados**: retângulos andáveis com altura `y` (o topo da muralha), ligados ao chão por um **portal de escada** (porta na face interna da muralha alta, virada para baixo na tela ✓ ↔ patamar no topo).
- **Movimento:** um click-to-move para um ponto no topo vira um caminho "andar até a porta → sumir na escada por um tempo fixo, proporcional à altura (~4 s) → aparecer no patamar → andar até o destino", e o inverso. O `TownMove` (e `town-wander`) ganha o nível. A API valida destinos com o mesmo `TownNav`, então a mudança é compartilhada e coberta por testes de contrato.
- **Passeio:** alguns POIs no topo da muralha (peso baixo), "postos de arqueiro" com `lookAt` para fora.
- **Visual:** ameias, ganchos para tochas, aljavas e alvos de palha num trecho. A entrada da escada é um arco grande na base interna da muralha.
- Sobre a transparência: o topo do muro fica *abaixo* da câmera, então personagens lá em cima ficam visíveis. Dentro da escada, o personagem fica escondido, e isso é aceitável.

---

## 10. Animais (sessões S11 e S12)

Todos os jogadores veem o **mesmo** animal, no **mesmo** lugar **(usuário, B1)**. Animais contam como NPCs para a transparência (§5.3). **Clicar** no gato, no cachorro, na galinha ou nas araras **não faz nada** **(usuário)**. Só o macaco reage ao clique, e **todo mundo vê** a reação **(usuário)**.

### 10.1 Motor (S11)
- **Servidor decide, cliente desenha.** Módulo novo na API (por exemplo `modules/town-fauna`) com um laço leve (~2 Hz) que só roda para cidades com pelo menos um personagem online no roster. Com várias instâncias, um lock no Redis garante um só "dono" por cidade.
- Estado de cada animal no Redis. Cada decisão publica um **trecho** no socket da cidade: `{ animalId, from, to, startAt, endAt, gait: 'walk'|'run'|'fly'|'climb'|'unicycle'|'hidden'|'idle', sound?: { kind, at } , y? }`. Quem entra recebe um snapshot com o trecho atual de cada animal. O cliente interpola pelo relógio do servidor, como os personagens.
- **Só personagens online contam (usuário)** para fugir, seguir e cutucar, e também na escolha por carne e leite. Offline, dormindo ou passeando, são ignorados.
- Posições dos jogadores para reagir: o servidor já consegue calculá-las (`poseOf` / `town-wander` compartilhado).
- **Inventário (usuário):** só o inventário carregado conta (Storage não). O servidor calcula quem seguir e publica **apenas o id** do seguido, nunca quantidades. A consulta é agregada por cidade, no máximo a cada ~10 s, e não por tick.
- **Sons:** CC0 grátis (registro de licença conforme a política), tocados no cliente com volume pela distância à câmera, respeitando o volume e o mute do `game-audio.service.ts`. Claude: no máximo um som por animal a cada ~20 s, com variação.
- **Modelos:** grátis (Quaternius, Sketchfab, KayKit). Arara e monociclo podem ser montados por código, com visual mais simples **(usuário autorizou)**. Pipeline de conversão nos moldes de `tools/monster-assets/`.

### 10.2 Comportamentos **(usuário)**
- **Sierra, galinha (S11):** sempre foge dos jogadores. Quando fica encurralada (sem rota de fuga a X m dos jogadores ou contra obstáculos), **voa para longe**, entra num **cercadinho inacessível** e só sai depois de **2 minutos**. Claude: o cercado é um galinheiro cercado na borda decorativa de Sierra (§8), fora da navegação.
- **Outpost, cachorro (S11):** **sempre** segue o jogador com **mais carne** (`mat_meat`) no inventário. Se ninguém tem, não segue ninguém (passeia ou deita). **Late** de vez em quando.
- **Caelum, gato (S12):** **às vezes** segue o jogador com **mais leite** (`mat_milk`). Se ninguém tem, não segue ninguém. Depois **muda de ideia** (para de seguir por um tempo) e **mia** de vez em quando.
- **Kwaiouá Taba, araras-azuis (S12):** um **casal**, voando de árvore em árvore (posições das copas vindas do layout §6), com **gritos** de vez em quando. **Às vezes se escondem por horas**, as duas juntas, de forma igual para todos.
- **Aramaia, macaco (S12):** **sobe nas colunas** (`pillar`), **se esconde** por alguns segundos, faz **sons diferentes** (grito, aproximação). Às vezes **segue um jogador aleatório e cutuca**. Se **alguém clicar nele, ele corre para longe e sobe numa coluna**, e todos veem: endpoint autenticado com rate-limit por personagem, que só aceita se o macaco estiver no chão. Às vezes **anda pela cidade num monociclo**.

---

## 11. Ilustrações dos itens (sessões S3 e S4)

**(usuário):** todo item tem uma **ilustração** que aparece nas **tooltips**, muito inspirada no Ragnarok (`ref-ragnarok-tooltip-*.png`): caixa de imagem no canto superior esquerdo, descrição ao lado, atributos abaixo. **Escolha A1 (usuário):** o usuário gera as imagens numa ferramenta de IA de imagem, no mesmo estilo dos sprites de NPC que ele adicionou (`apps/frontend/assets/npcs/*.png`, pixel art rica), e o Claude faz todo o resto, **num script só** **(usuário)**.

### S3: prompts, script e encaixe na UI
- **Prompts:** um arquivo (por exemplo `tools/item-illustrations/prompts.md`) com **12 folhas** de **4×4** (16 itens cada, 187 itens → 12 folhas, a última incompleta). Cada folha traz um prompt-base de estilo fixo (pixel art detalhada estilo Ragnarok/sprites dos NPCs, objeto único centralizado por célula, **fundo transparente** ou cor chave lisa `#ff00ff` se a ferramenta não fizer transparência, sem texto, sem moldura, mesma luz vinda de cima à esquerda) + a lista **numerada** dos 16 itens na ordem das células (nome + descrição curta de `items.json`). Formato pedido: **2048×2048**, grade 4×4 (células de 512 px). Claude: a ordem agrupa itens parecidos (armas juntas, poções juntas) para o estilo ficar coerente dentro da folha.
- **Script único** (`tools/item-illustrations/import.mjs`, com `sharp`, já usado em `tools/`): lê `source/sheet-01.png … sheet-12.png` (gitignored), remove a cor chave se houver, acha cada desenho por componente de alfa (a grade só serve de guia, então o script tolera grade imperfeita), associa ao item pela ordem, recorta, centraliza com margem, exporta **WebP 256×256** em `apps/frontend/public/assets/ui/items/illustrations/<id>.webp`, gera o `manifest.json` e uma **folha de conferência** (`contact.png`) com o id sob cada imagem. **Sobrescrita avulsa:** um `source/override/<itemId>.png` substitui a célula correspondente.
- **UI:** um componente `app-item-illustration` (caixa ~96 px, fundo de pergaminho escuro, moldura fina) usado no topo de **todas** as tooltips de item (inventário, vendedor, market, equipamento, crafting, recompensas). Com a ilustração ausente, mostra o ícone atual (`catalog.itemIcon(id, false)`), então dá para lançar antes das imagens. A imagem carrega com `loading="lazy"`, só quando a tooltip abre.
- **Desempenho:** 187 × ~20 KB ≈ 4 MB no total, baixados sob demanda e guardados pelo cache HTTP (`vercel.json`). Nada entra no preload.

### S4: importar e revisar (depois que o usuário gerar)
- Rodar o script, revisar a `contact.png` com o usuário, regenerar o que ele recusar (por override), commitar os WebP.

---

## 12. Abordagens consideradas

| Decisão | Opções | Escolhida | Por quê |
|---|---|---|---|
| Arte dos itens | (1) usuário gera com IA + script do Claude; (2) SVG detalhado do Claude; (3) render 3D + SVG | **(1)**, usuário | Único caminho para o visual dos sprites de NPC que o usuário ama. O Claude não gera raster. |
| Folhas de arte | 6 folhas de ~32; **12 folhas de 16**; 1 imagem por item | **12 × 16**, Claude | Com 32 objetos por imagem os geradores erram e repetem; 1 por item dá 187 gerações manuais. |
| Cérebro dos animais | **(1) servidor decide**; (2) cliente determinístico | **(1)**, usuário | Fugir, seguir e o clique do macaco precisam de reação ao vivo e igual para todos. |
| Arredores | **`decor` no catálogo + instâncias**; meshes únicas por cidade em GLB | **`decor`**, Claude | Editável por dados, determinístico, barato, reaproveita os props das arenas. |
| Oclusão | **dithering por caixa**; transparência real; esconder a malha | **dithering**, Claude | Evita o bug de ordenação já visto; a transição continua suave. |
| Muralha andável | **decks + portal de escada**; navegação 3D completa | **decks + portal**, Claude | Cobre o pedido sem reescrever o `TownNav` inteiro. |

---

## 13. Sessões (uma por plano) **(usuário aprovou a ordem; Claude trocou S6/S7 porque a oca do Pajé precisa do sistema de interiores)**

| # | Sessão | Depende de |
|---|---|---|
| S1 | UI rápida: tooltip de skill, ícones das passivas, tooltips de profissão, "Currently in" | — |
| S2 | Lojinha (migração escrita, roster, balão, Market filtrado por vendedor) | — |
| S3 | Ilustrações: prompts + script + componente com fallback | — |
| S4 | Ilustrações: importar e revisar | S3 + imagens do usuário |
| S5 | Base das cidades: `decor` / skirt / instâncias, oclusão, William andarilho, estresse com 200, Aramaia | — |
| S6 | Construções com interior + Outpost | S5 |
| S7 | Kwaiouá Taba (inclui a oca do Pajé) | S5, S6 |
| S8 | Sierra Village | S5, S6 |
| S9 | Caelum: layout, muralhas, arredores | S5, S6 |
| S10 | Caelum: muralha andável (decks + escada) | S9 |
| S11 | Animais: motor + galinha (Sierra) + cachorro (Outpost) | S6, S8 |
| S12 | Animais: gato (Caelum), araras (Kwaiouá), macaco (Aramaia) | S11, S7, S9 |

Cada sessão termina com: prints (zoom padrão, zoom máximo nos 4 cantos, close-up) em `debug-logs/cidades-vivas/<sessão>/`, números de desempenho medidos, entrada datada no `STATUS.md` com a validação exata, e uma decisão datada no `ARCHITECTURE.md` quando houver (decor, oclusão, interiores, níveis, fauna, lojinha). Armadilhas novas vão para `ENGINEERING_NOTES.md`. Mudanças de comportamento de jogo e de API ganham change no OpenSpec (`openspec/changes/<nome>/`, validada com `--strict`): S2 (lojinha), S10 (níveis de navegação), S11/S12 (fauna). As sessões puramente visuais atualizam o spec de cena existente (`town-living-scene*`).

Documentos a respeitar: `ARCHITECTURE.md` (entradas "Living Town scene" partes 1–3), `SPEC.md`, `FRONTEND_SPEC.md`, `PLAY_WINDOW_SPEC.md`, `docs/superpowers/specs/2026-11-17-cidade-viva-design.md`, `2026-11-18-cidade-viva-parte-2-design.md`, `2026-11-18-npc-visuals-decision.md`, `docs/superpowers/plans/2026-11-25-arena-v2.md`, `docs/handoff/2026-11-27-arena-3d-scenery-v2.md`, `docs/handoff/2026-11-27-performance-e-evento.md`.

## 14. O que fica com o construtor
Medidas exatas (lados, alturas, raios), a contagem de props por zona dentro do orçamento, o shader de dithering, o formato exato dos endpoints e eventos, os nomes de módulos e arquivos, a escolha de modelos e sons dentro da política de licenças e o desenho de cada casa. Tudo isso desde que os pedidos marcados **(usuário)** se cumpram ao pé da letra e os números de desempenho fechem.
