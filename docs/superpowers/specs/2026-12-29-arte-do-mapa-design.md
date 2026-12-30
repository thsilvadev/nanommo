# Arte do mapa-múndi, casada com a grade

**Por quê:** a arte atual borra no zoom perto e, em alguns quadrados, mostra um lugar diferente do que o jogador encontra. Cada quadrado será explorável no futuro: a pé, atravessando paredes com a capa, de barco e voando.

**Regra central:** 1 quadrado = 1 lugar. Quem olha um quadrado sabe que terreno há ali e se dá para passar.

**Guias:** `mockups/2026-12-29-mapa-grade.jpg` (arte de hoje com a grade e seus níveis) e `mockups/2026-12-29-mapa-alvo.jpg` (o que cada quadrado deve ser). Coluna = x + 7; linha = 6 − y. Nomes já com a numeração do plano `2026-12-29-ipora-e-numeracao.md`.

## O que fica igual
Continente, neve ao norte, ilha ao sul, muralha a leste e nuvens além dela, Caelum, o porto do oeste, estilo e luz. Não invento nome nem cidade em quadrado sem mapa.

## O que muda
| Lugar | Quadrados (x,y) | Passa a mostrar |
|---|---|---|
| Wastelands | (-5,5) (-5,4) (-5,3) | as barracas e os casebres do lado de fora de Caelum **ficam**; o chão seco desce até (-5,3), no lugar da montanha de neve |
| Menace Hills | (-2,2) (-3,2) (-4,2) (-4,3) | como no 3D: terra vermelha, colinas nuas, agulhas de pedra, árvores secas. O verde de Green Grounds acaba em (-2,1) e vai ficando terra na divisa |
| Green Grounds 4 | (0,-2) | campo aberto |
| Forest Ruins | (-5,-1) (-6,-1) (-5,-2) (-6,-2) | como no 3D: clareiras mágicas no meio da floresta, em luz azul de noite, com arcos e colunas quebrados e pó brilhante. Sem praia |
| Iporá Beach 0 a 4 | (-3,-3) (-2,-4) (-2,-5) (-3,-6) (-2,-6) | areia, coqueiros e mar raso, um litoral contínuo ao sul |
| Caetê 0 a 5 | (-6,-5) (-5,-6) (-5,-5) (-4,-5) (-3,-5) (-4,-6) | mata noturna, azulada, com brilhos |
| Rio do oeste | (-6,4) até (-6,0) | rio largo e navegável |
| Faixa de terra | (-7,4) até (-7,0) | terra estreita entre o rio e o mar aberto |
| Rio até a ponte | (-5,0) (-4,0) (-4,-1) (-3,-2) | o mesmo rio, contínuo até a God's Bridge |
| Passagem | (0,1) | penhasco com um arco por onde se passa |
| Barreiras | os cinza-escuros do seu desenho | montanha, paredão ou muralha: intransponível à primeira vista |

**Água:** clara onde é nível 10+, funda onde é 60+, mar aberto e escuro onde é 999+.

## O que se coleta, em detalhes pequenos
Um ou dois detalhes por quadrado, na escala das casas, sem ícone nem texto. Saem do `gatheringPool`:

| Região | Detalhe |
|---|---|
| Green Grounds | 0 trigo e vacas; 1 horta e colmeias; 2 arbustos de mirtilo e colmeias; 3 trigal; 4 canavial e colmeias; 5 canavial e coqueiros de óleo |
| Menace Hills, Wastelands | veios de bronze; carvão onde há |
| Iporá Beach | coqueiros de óleo; canavial em 0 e 1; ervas em 2, 3 e 4 |
| Kwaiouá Forest | ervas; cogumelos cinza ou roxos, guaraná e raízes conforme o mapa |
| Caetê | sapopemas de folhas largas e ervas |
| Forest Ruins | pó místico cintilando |

## Como produzir
1. **Eu gero por API, repintando por blocos.** **Recomendada.** Ninguém precisa explicar o jogo a outra IA. Para cada bloco eu monto um rascunho com cada coisa no quadrado certo (recortes da arte atual e imagens dos cenários 3D do jogo), mando com uma máscara, confiro contra a grade e refaço até acertar.
2. Você gera à mão, com o rascunho e o texto que eu entrego: funciona, mas cada correção passa por você.
3. Montar em 3D com os modelos do jogo: grade exata, porém perde o estilo pintado. É a saída se a amostra falhar.

**Gerador:** Nano Banana 3, do Google (`gemini-nano-banana-3`): edita a partir de imagens de referência, aceita máscara e sai em 2K por cerca de US$ 0,05 (4K custaria US$ 0,11). Em 2K, um bloco de 4 quadrados mais a margem dá uns 410 px por quadrado, contra 153 de hoje; a ampliação local, sem custo, leva a 612. A máscara eu li num resumo da documentação: confirmo na amostra. Orçamento do usuário: US$ 4. Previsão: 9 blocos, média de 6 tentativas, por volta de US$ 3,10 com as imagens de referência. O script para em US$ 3,50. As imagens trazem a marca invisível SynthID.

## Entrega no jogo
> **Como ficou (2026-12-30).** Repintar por blocos foi recusado. O mapa foi desenhado do zero numa imagem só e detalhado em regiões 4K: 66 imagens, US$ 8,85, teto de US$ 12. Mudou em relação a este desenho: Forest Ruins e Caetê ficam de dia, com mata escura e névoa; (0,1) é paredão fechado, sem arco; entraram a caverna da serpente (-4,0), a ilha pirata (0,-5), o templo do mar (1,-6) e o círculo de pedras com escadaria (0,3). Cada quadrado ficou com 918 px e até 200 KB.

- Imagem geral de 2295×1989 (peso de hoje) para os zooms longe e médio.
- Um pedaço de 612×612 por quadrado (4×), baixado só no zoom perto, só para quadrados revelados na tela.
- Os níveis do seu desenho ficam só neste documento e no guia: não entram em `maps.json` nem aparecem para o jogador.
