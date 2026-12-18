# Desempenho das cidades — 200 personagens (S5, 2026-12-11)

Meta do spec (§2.5): 60 fps sem personagens e ≥ 30 fps com 200 num desktop médio; em celular / GPU fraca,
limite automático de personagens desenhados.

## Método

- **Não é a página Angular do app.** Abrir o app exigiria uma conta posicionada em cada cidade (sem login como
  GM, sem mexer em banco). As medições usam o harness de prints (`tools/town-assets/preview/shoot-town.mjs`), que
  empacota o `TownRuntime` de verdade com esbuild e o roda numa página mínima (sem Angular, sem socket, sem HUD).
- `--gpu --perf`, viewport 1600×900, pixel ratio 1. Depois de montar o shot, o relógio passa a andar em tempo real
  (agora fixo + tempo decorrido: os andarilhos andam), o loop de `requestAnimationFrame` do próprio runtime roda ~2 s
  de aquecimento (descartados) e ~5 s medidos com o `TownPerfMeter` (`town-perf.ts`, o mesmo do overlay
  `?townPerf=1`).
- **GPU:** Intel UHD Graphics (TGL GT1) via ANGLE/OpenGL ES 3.2 (Mesa), Chromium do snap em headless
  (`--enable-gpu --ignore-gpu-blocklist --use-angle=gl`). É a iGPU do notebook de dev: um substituto
  **conservador** do "desktop médio" (a NVIDIA do notebook não é alcançável pelo Chromium do snap; Vulkan fica sem
  WebGL). O rAF do headless é limitado a 60 Hz, então 60 é o teto.
- **Personagens:** o seu personagem parado no spawn + N andarilhos do gerador do `?townStress=` (`town-stress.ts`):
  aparência sorteada dentro do catálogo e equipamento aleatório do `items.json` (slots visíveis), com semente por
  índice. Todos online, andando.
- **Shots:** `default` = câmera no spawn, distância 40 (zoom padrão); `max` = câmera no spawn, distância 70 (zoom
  máximo). Escolhi `max` centrado em vez de um `max_*` de canto: é o zoom máximo com o maior número de personagens
  na tela.
- **Colunas:** `fps` médio; `cpu` = tempo médio do tick no thread principal (poses, mixers, render); `render` = só a
  chamada `renderer.render` (com o passe de sombra); `calls` / `tris` = passe principal (`renderer.info.render`,
  o que o overlay mostra — o three zera o `info` depois do passe de sombra); `sombra` = calls / triângulos do passe
  de sombra; `desenhados` = personagens desenhados / total (inclui o seu).
- Logs brutos: `debug-logs/cidades-vivas/s05/perf/{before,after,final}.log` (não versionados).

## Resultado final (com o LOD estendido)

| Cidade | Personagens | Zoom | fps | cpu ms | render ms | calls | tris | sombra calls / tris | desenhados |
|---|---|---|---|---|---|---|---|---|---|
| Sierra (`map_town`) | 0 | padrão | 59.9 | 2.7 | 2.5 | 155 | 201k | 266 / 134k | 1/1 |
| Sierra | 0 | máx | 60.0 | 3.1 | 2.8 | 248 | 215k | 311 / 216k | 1/1 |
| Sierra | 200 | padrão | **29.9** | 32.9 | 27.9 | 1177 | 3.49M | 924 / 2.62M | 200/201 |
| Sierra | 200 | máx | **29.1** | 33.8 | 28.6 | 1300 | 3.51M | 1107 / 3.23M | 200/201 |
| Caelum (`map_emperial_capital_caelum`) | 0 | padrão | 59.8 | 2.3 | 2.2 | 117 | 137k | 313 / 48k | 1/1 |
| Caelum | 0 | máx | 60.0 | 2.8 | 2.7 | 251 | 146k | 362 / 131k | 1/1 |
| Caelum | 200 | padrão | 38.1 | 22.7 | 19.3 | 1043 | 3.43M | 549 / 959k | 200/201 |
| Caelum | 200 | máx | 32.3 | 30.3 | 25.7 | 1263 | 3.44M | 975 / 2.49M | 200/201 |
| Kwaiouá (`map_kwaioua_taba`) | 0 | padrão | 59.9 | 2.1 | 1.9 | 133 | 120k | 152 / 78k | 1/1 |
| Kwaiouá | 0 | máx | 59.9 | 2.3 | 2.2 | 179 | 127k | 198 / 128k | 1/1 |
| Kwaiouá | 200 | padrão | 34.3 | 24.6 | 20.4 | 1100 | 3.42M | 572 / 1.69M | 200/201 |
| Kwaiouá | 200 | máx | 30.6 | 32.0 | 26.8 | 1228 | 3.43M | 973 / 3.07M | 200/201 |
| Aramaia (`map_aramaia_city`) | 0 | padrão | 60.0 | 1.9 | 1.7 | 120 | 118k | 127 / 64k | 1/1 |
| Aramaia | 0 | máx | 59.8 | 2.0 | 1.9 | 158 | 126k | 146 / 96k | 1/1 |
| Aramaia | 200 | padrão | 37.1 | 22.8 | 19.1 | 1062 | 3.41M | 437 / 1.25M | 200/201 |
| Aramaia | 200 | máx | 32.3 | 30.4 | 25.4 | 1191 | 3.42M | 855 / 2.80M | 200/201 |
| Outpost (`map_outpost`) | 0 | padrão | 60.0 | 1.7 | 1.5 | 100 | 86k | 204 / 59k | 1/1 |
| Outpost | 0 | máx | 59.9 | 1.8 | 1.6 | 143 | 89k | 218 / 90k | 1/1 |
| Outpost | 200 | padrão | 36.7 | 23.5 | 19.3 | 1060 | 3.38M | 594 / 1.49M | 200/201 |
| Outpost | 200 | máx | 33.0 | 29.7 | 24.8 | 1181 | 3.38M | 950 / 2.83M | 200/201 |

**Limite do celular** (forçado com `--cap=60`, Sierra, 200 no roster):

| Cidade | Personagens | Zoom | fps | cpu ms | render ms | calls | tris | sombra calls / tris | desenhados |
|---|---|---|---|---|---|---|---|---|---|
| Sierra | 200 (limite 60) | padrão | 54.2 | 13.3 | 11.1 | 472 | 1.20M | 524 / 1.14M | 60/201 |
| Sierra | 200 (limite 60) | máx | 55.0 | 13.8 | 11.7 | 563 | 1.21M | 567 / 1.22M | 60/201 |

Sem personagens, todas as cidades ficam a 60 fps com ≤ 215k triângulos. A coluna de calls inclui os NPCs e o
próprio personagem: no zoom padrão são ≤ 155, mas no zoom máximo Sierra e Caelum chegam a 248–251, acima dos ~150 da
spec §2.5 para o cenário. O excesso vem sobretudo das malhas de NPCs e de personagens, que já existiam antes da S5; o
decor em si é um `InstancedMesh` por kind.

## Antes e depois do LOD estendido (passo 6)

Com 200, Sierra ficou abaixo de 30 fps na primeira medição, então o LOD foi estendido como o plano manda:
personagens em LOD baixo (fora do frustum ou a mais de `TOWN_LOD_DISTANCE` = 45 m do alvo da câmera) **deixam de
projetar sombra**, e além de 2 × 45 = 90 m **congelam o pose** (o mixer para). A primeira medição não tinha a
divisão render / sombra (só fps, cpu, calls e tris do passe principal, que não mudam com o LOD: o passe principal
desenha todos os personagens porque as malhas skinned usam `frustumCulled = false`).

| Cidade | Zoom | fps antes | fps depois | cpu ms antes → depois |
|---|---|---|---|---|
| Sierra | padrão | 28.4 | 29.9 | 34.6 → 32.9 |
| Sierra | máx | 29.1 | 29.1 | 33.7 → 33.8 |
| Caelum | padrão | 31.7 | 38.1 | 30.9 → 22.7 |
| Caelum | máx | 31.1 | 32.3 | 31.5 → 30.3 |
| Kwaiouá | padrão | 30.8 | 34.3 | 31.8 → 24.6 |
| Kwaiouá | máx | 31.3 | 30.6 | 31.2 → 32.0 |
| Aramaia | padrão | 31.6 | 37.1 | 31.0 → 22.8 |
| Aramaia | máx | 31.9 | 32.3 | 30.7 → 30.4 |
| Outpost | padrão | 32.3 | 36.7 | 30.3 → 23.5 |
| Outpost | máx | 32.9 | 33.0 | 29.9 → 29.7 |
| Sierra, limite 60 | padrão / máx | 54.6 / 56.1 | 54.2 / 55.0 | ≈ 13 → 13 |

("Depois" é a rodada `final`; uma rodada intermediária idêntica no código deu 29.8 / 29.2 em Sierra.)

## Análise: Sierra com 200 ainda fica em ~29–30 fps nessa iGPU

Registrado como está, sem mais remendos nesta sessão:

- **É o envio do render, não a lógica do jogo.** De ~33 ms de tick, ~28 ms são `renderer.render`; poses, mixers e
  efeitos somam ~5 ms. O fps acompanha `1000 / cpu` em todas as linhas: o thread principal fica preso no envio de
  ~1200 calls do passe principal + ~900–1100 do passe de sombra (ANGLE sobre GL, uma iGPU que também bloqueia o envio
  quando está cheia).
- **Os triângulos são dos personagens.** O cenário tem 86–215k; cada personagem ~17k (corpo + equipamento fundido),
  então 200 dão ~3.3M no passe principal e até ~3M na sombra: ~6M por quadro numa GT1. Com 60 personagens (limite do
  celular) são 1.2M + 1.1M e o fps vai a ~55.
- **Por que Sierra e o zoom máximo ganham menos com o LOD:** no zoom máximo quase todos estão a < 45 m e dentro do
  frustum (LOD cheio: animam a cada quadro e projetam sombra); numa cidade de 72 m a diagonal tem ~102 m, então só com o alvo
  da câmera num canto o canto oposto passa de 2 × `TOWN_LOD_DISTANCE` (90 m), onde os personagens congelados continuam
  andando num pose parado; fora isso o pose congelado quase nunca entra. O spawn de Sierra fica no meio da praça: mesmo no zoom padrão, 924 calls de sombra
  contra 437–594 nas outras cidades.
- **O que falta é o passe principal desenhar quem está fora da tela.** As malhas skinned têm
  `frustumCulled = false` (padrão para skinned: a caixa de culling não acompanha a animação), então os ~200 personagens entram no passe
  principal mesmo fora do quadro. Próximos passos sugeridos, em ordem de ganho esperado: (1) esconder do passe
  principal quem o `lodOf` já sabe que está fora do frustum (com margem), mantendo a sombra; (2) uma malha de menos
  triângulos para o LOD baixo; (3) desligar a sombra dos personagens quando o roster passa de ~120 (o
  `TOWN_CHARACTER_SHADOWS` já existe). Num desktop com GPU dedicada a meta deve fechar; não foi possível medir aqui.
- Nas outras quatro cidades, 200 personagens ficam em 30.6–38.1 fps no pior caso de cada uma.

## Outpost reconstruído (S6, 2026-12-11)

Mesmo método e mesma máquina (harness `shoot-town.mjs --gpu --perf`, Intel UHD Graphics TGL GT1 via ANGLE/GL, 1600×900,
rAF limitado a 60), **não** a página do app com `?townPerf=1`. Torre `building` (r 6,5, casca oca, interior com
braseiro) e `decor` (saia de 64 m, tufos, pedras, tocos, árvores secas, paliçada, 2 barracas, carroça).
Logs brutos: `debug-logs/cidades-vivas/s06-perf/{stress0,stress200}.log` (não versionados).

| Cidade | Personagens | Zoom | fps | cpu ms | render ms | calls | tris | sombra calls / tris | desenhados |
|---|---|---|---|---|---|---|---|---|---|
| Outpost (S6) | 0 | padrão | 59.9 | 2.2 | 1.9 | 145 | 245k | 257 / 90k | 1/1 |
| Outpost (S6) | 0 | máx | 60.0 | 2.1 | 1.9 | 205 | 246k | 257 / 90k | 1/1 |
| Outpost (S6) | 200 | padrão | 32.0 | 27.2 | 22.6 | 1108 | 3.54M | 660 / 1.59M | 200/201 |
| Outpost (S6) | 200 | máx | 30.5 | 32.2 | 27.1 | 1239 | 3.54M | 971 / 2.80M | 200/201 |

O cenário passou de 86–89k para ~245k triângulos (dentro dos ~400k da spec §2.5): ~150k são o decor (tufos 172 × 330,
tocos 41 × 1178, árvores secas 27 × 1486, um `InstancedMesh` por kind, desenhado inteiro mesmo fora da tela) e o
resto a torre maior. Uma primeira versão com tufos a 0,03/m² num anel de 60 m passava de 480k e foi reduzida antes
desta medição. Com 200 personagens o Outpost caiu de 36,7 / 33,0 fps (S5) para 32,0 / 30,5, ainda ≥ 30 nessa iGPU.

## Kwaiouá ao luar (S7, 2026-12-11)

Mesmo harness (`shoot-town.mjs --gpu --perf`, Intel UHD iGPU via ANGLE/GL, 1600×900), **não** o `?townPerf=1` do app.
Cena nova: fogueira r 4,8 com brasas, 14 `giant_tree`, `oca_paje`, `ground.edge` e `decor` (saia de 64 m; sub-bosque
0–10 m: bigleaf, fern, sprout, flowers, tuft; mata 6–40 m: sapopema, tree, bush, shrub, mossrock, stump, bigleaf
grande; silhuetas 36–64 m: sapopema e tree; 6 árvores-poleiro). Logs: `debug-logs/cidades-vivas/s07-perf/` (não versionados).

| Cidade | Personagens | Zoom | fps | cpu ms | render ms | calls | tris | sombra calls / tris | desenhados |
|---|---|---|---|---|---|---|---|---|---|
| Kwaiouá (S7) | 0 | padrão | 60.0 | 2.1 | 1.9 | 126 | 490k | 119 / 89k | 1/1 |
| Kwaiouá (S7) | 0 | máx | 59.6 | 2.6 | 2.4 | 166 | 499k | 138 / 121k | 1/1 |
| Kwaiouá (S7) | 200 | padrão | 29.2 | 25.9 | 21.2 | 1090 | 3.79M | 527 / 1.67M | 200/201 |
| Kwaiouá (S7) | 200 | máx | 22.0 | 44.5 | 38.5 | 1206 | 3.80M | 872 / 2.92M | 200/201 |

Triângulos sem personagens: 490k contra 120k antes; tirando o próprio personagem e os 5 NPCs (~100k), o cenário fica em
~390k, no limite dos ~400k da spec §2.5. O decor medido por kind (Karma, `InstancedMesh.count` × triângulos, antes do
corte final de shrub/fern e da troca `trunk` → `sapopema`): bigleaf 44k, fern 47k, shrub 66k, tree 56k (48 × 1176),
bush 35k, flowers 26k, trunk 23k, tuft 21k, stump 21k, mossrock 17k; a primeira versão (árvores 0,004/m², arbustos
0,008) passava de 550k e foi cortada.

**A medição com 200 personagens não é confiável nesta sessão:** a máquina estava dividida (VM do Docker e navegadores de
outros agentes). A mesma cena repetida deu 22,0, 13,2, 11,6 e 20,7 fps. Comparação A/B intercalada, mesmo código, só
trocando o catálogo (zoom máx, 200): **antes (catálogo do develop)** 17,3 / 17,1 / 20,4 fps, **depois** 19,4 / 11,5 / 14,1.
Na terceira rodada o cpu ms foi igual (41,3 vs 41,4). Não dá para afirmar regressão nem ausência dela: refazer a medição
com a máquina livre (antes da S7 a tabela da S5 dava 34,3 / 30,6 fps).

## Sierra com praça (S8, 2026-12-11)

Mesmo harness (`shoot-town.mjs --gpu --perf`, Intel UHD iGPU via ANGLE/GL, 1600×900), **não** o `?townPerf=1` do app.
Medido com 0 e 100 personagens (o `TOWN_RENDER_CAP` de produção fica em 100), duas rodadas com 100.
Cena nova: praça em espinha de peixe, 9 casas com janelas e floreiras, igreja e bar mobiliados, 11 mesas, canteiros,
bancos, telheiro da forja, riacho com ponte, bandeirinhas, saia de campina com 3 campos de trigo, moinho, galinheiro e
árvores. Logs: `debug-logs/cidades-vivas/s08/perf*` (não versionados).

| Cidade | Personagens | Zoom | fps | cpu ms | render ms | calls | tris | sombra calls / tris | desenhados |
|---|---|---|---|---|---|---|---|---|---|
| Sierra (S8) | 0 | padrão | 59.9 | 3.8 | 3.5 | 250 | 437k | 300 / 95k | 1/1 |
| Sierra (S8) | 0 | máx (canto sul) | 59.9 | 2.9 | 2.8 | 121 | 423k | 270 / 30k | 1/1 |
| Sierra (S8) | 100 | padrão | 36.1 / 38.4 | 17.7 / 15.5 | 15.0 / 13.1 | 726 | 2.12M | 486 / 829k | 101/101 |
| Sierra (S8) | 100 | máx (canto sul) | 46.9 / 48.4 | 12.6 / 13.0 | 11.4 / 11.7 | 553 | 2.11M | 270 / 30k | 101/101 |

Triângulos sem personagens: 437k, dos quais ~100k são o próprio personagem e os NPCs, então o cenário fica em ~340k,
dentro dos ~400k. A primeira versão passava de 630k (tufos a 0,05/m² e flores a 0,02/m² no anel de perto, árvores a
0,005/m² no anel de fora) e foi cortada. Draw calls no zoom padrão: 250 contra 155 da Sierra antiga, acima dos ~150 da
spec §2.5, mesmo depois de mesclar as malhas estáticas de cada casa, mesa, banco, canteiro, telheiro e construção por
material (antes da mescla eram 438). Uma mescla entre obstáculos (todas as mesas num mesh) cortaria mais, mas quebra o
esconder por obstáculo do close-up; ficou de fora.

## Caelum murada (S9, 2026-12-11)

Mesmo harness (`shoot-town.mjs --gpu --perf`, Intel UHD iGPU via ANGLE/GL, 1600×900), **não** o `?townPerf=1` do app
(a medição na página precisa do jogo rodando com login; fica para uma sessão com o usuário). Medido com 0 e 100 personagens
(o `TOWN_RENDER_CAP` de produção fica em 100, decisão do usuário), duas rodadas com 100. Cena nova: muralhas altas com
ameias e torres, portão, parapeito, avenida/rua/praça em paralelepípedo, fonte nobre com estátua, canteiros e gradil,
14 casas de pedra (6 com torreão) e a capela com torreão, ferraria, tenda, 14 postes e 6 estandartes; saia com neve e pinheiros
a sudoeste, terra escura com barracões e poças de lama a sudeste, picos ao norte. Logs: `debug-logs/cidades-vivas/s09/perf*`.

| Cidade | Personagens | Zoom / alvo | fps | cpu ms | render ms | calls | tris | sombra calls / tris | desenhados |
|---|---|---|---|---|---|---|---|---|---|
| Caelum (S9) | 0 | padrão (spawn) | 59.8 | 2.3 | 2.1 | 129 | 214k | 240 / 41k | 1/1 |
| Caelum (S9) | 0 | padrão (fonte, 36,36) | 59.9 | 3.0 | 2.8 | 206 | 227k | 276 / 107k | 1/1 |
| Caelum (S9) | 0 | máx (canto norte) | 59.8 | 2.3 | 2.1 | 128 | 211k | 252 / 45k | 1/1 |
| Caelum (S9) | 0 | máx (canto sul) | 60.0 | 2.2 | 2.1 | 122 | 211k | 240 / 41k | 1/1 |
| Caelum (S9) | 100 | padrão (spawn) | 54.4 / 53.7 | 11.7 / 12.0 | 10.2 / 10.5 | 572 | 1.90M | 285 / 235k | 101/101 |
| Caelum (S9) | 100 | máx (canto sul) | 57.5 / 57.1 | 11.5 / 12.0 | 10.2 / 10.6 | 562 | 1.90M | 273 / 180k | 101/101 |

Triângulos sem personagens: ~214k, dos quais ~100k são o próprio personagem e os NPCs, então o cenário fica em ~115k,
bem dentro dos ~400k. Draw calls: 122–129 longe da praça e 206 com o alvo na fonte (15 casas de pedra com portas,
janelas, degraus, cunhais e torreões, mais postes e estandartes), abaixo dos 250 da Sierra mas acima dos ~150 da spec
§2.5. Estandartes e parapeito agora mesclam as malhas estáticas como casas; cada parte da muralha é uma malha só.

## Caelum com muralha andável (S10, 2026-12-11)

Mesmo harness (`shoot-town.mjs --gpu --perf`, Intel UHD iGPU, 1600×900), duas rodadas com 100 personagens, comparadas no mesmo
momento com o cenário da S9 (`town-world.ts` e `town_scenes.json` de `5dc89540`).

| Cena | Personagens | Alvo | fps | cpu ms | calls | tris | sombra calls / tris |
|---|---|---|---|---|---|---|---|
| S10 | 0 | fonte (36,36) | 59,9 | 3,0 | 205 | 230k | 274 / 110k |
| S10 | 0 | em cima do muro (3,20) | 59,9 | 2,4 | 125 | 214k | 238 / 45k |
| S10 | 0 | padrão (spawn) | 59,9 | 2,3 | 131 | 217k | 254 / 64k |
| S10 | 100 | praça (36,41) | 43,4 / 44,9 | 14,6 / 13,8 | 680 | 1,83M | 518 / 1,04M |
| S10 | 100 | em cima do muro (3,20) | 52,4 / 51,6 | 11,2 / 11,3 | 538 | 1,81M | 251 / 106k |
| S9 (mesmo dia) | 100 | praça (36,41) | 42,7 | 14,7 | 707 | 1,90M | 558 / 1,17M |

A porta, as passagens do portão e os postos de arqueiro são **uma** malha com cor por vértice (1 call); a mureta de dentro
entrou na malha do corpo do muro (−1 call por muralha), então a praça vazia ficou em 205 (206 na S9). O cenário subiu ~3k triângulos.

## Animais da cidade (S11, 2026-12-18)

Mesmo harness (`shoot-town.mjs default --gpu --perf`, Intel UHD iGPU, 1600×900, sem personagens), com os animais parados
em casa e com `--no-fauna` (base), na mesma sessão. Duas rodadas na Sierra.

| Cidade | Animais | fps | cpu ms | render ms | calls | tris | sombra calls / tris |
|---|---|---|---|---|---|---|---|
| Sierra | galinha | 59,9 / 59,8 | 3,95 / 3,88 | 3,61 / 3,56 | 264 | 434,5k | 318 / 95,5k |
| Sierra | nenhum | 59,8 / 59,9 | 3,73 / 3,72 | 3,42 / 3,42 | 257 | 433,7k | 311 / 94,8k |
| Outpost | cachorro | 60,0 | 2,09 | 1,80 | 128 | 246,7k | 228 / 91,3k |
| Outpost | nenhum | 59,9 | 2,00 | 1,72 | 123 | 245,9k | 223 / 90,5k |

A galinha custa 7 calls (as 7 malhas do modelo) e ~0,7k triângulos; o cachorro, 5 calls e ~0,9k. O tick fica ~0,1–0,2 ms
mais caro (mixer + pose). Desprezível perto do orçamento.

## Gato, araras e macaco (S12, 2026-12-18)

Mesmo harness (`shoot-town.mjs default --gpu --perf`, Intel UHD iGPU, 1600×900, sem personagens), com os animais e com
`--no-fauna`, na mesma sessão (uma rodada).

| Cidade | Animais | fps | cpu ms | render ms | calls | tris | sombra calls / tris |
|---|---|---|---|---|---|---|---|
| Caelum | gato | 60,0 | 2,65 | 2,39 | 139 | 223,6k | 262 / 70,1k |
| Caelum | nenhum | 59,9 | 2,48 | 2,28 | 131 | 217,2k | 254 / 63,7k |
| Kwaiouá | par de araras | 59,8 | 2,31 | 2,07 | 130 | 494,3k | 115 / 91,6k |
| Kwaiouá | nenhum | 60,0 | 2,08 | 1,87 | 126 | 489,8k | 113 / 89,3k |
| Aramaia | macaco | 60,0 | 2,17 | 1,92 | 122 | 132,1k | 128 / 75,6k |
| Aramaia | nenhum | 59,9 | 2,18 | 1,95 | 121 | 120,6k | 127 / 64,2k |

O gato custa 8 calls (malhas do modelo) e ~6k triângulos; o par de araras 4 calls (2 modelos) e ~2,3k; o macaco 1 call
e ~11,5k triângulos (o modelo mais pesado; o monociclo só existe nos trechos de monociclo). fps igual em todas.
