# Arte do mapa-múndi, casada com a grade

**Por quê:** a arte atual borra no zoom perto e, em alguns quadrados, mostra um lugar diferente do que o jogador encontra. Cada quadrado será explorável no futuro: a pé, atravessando paredes com a capa, de barco e voando.

**Regra central:** 1 quadrado = 1 lugar. Quem olha um quadrado sabe que terreno há ali e se dá para passar.

**Guia:** `mockups/2026-12-29-mapa-grade.jpg` traz a arte atual com a grade, os mapas de hoje e a faixa de nível que você desenhou. Coluna = x + 7; linha = 6 − y.

## O que fica igual
Continente, oceano, montanhas de neve ao norte, ilha ao sul, muralha a leste, nuvens além dela, estilo e luz. Não invento nome, cidade nem construção nos quadrados sem mapa.

## O que já casa
Sierra Village (0,0), Green Grounds, Outpost, God's Bridge, Kwaiouá Taba, Aramaia e a mata de Kwaiouá.

## O que muda
| Lugar | Quadrados (x,y) | Hoje mostra | Passa a mostrar |
|---|---|---|---|
| Wastelands | (-5,3) (-5,4) (-5,5) | neve, praia, pedreira e mercado de Caelum | terra seca e rachada, pedra e ossos, com a estrada até Caelum |
| Caelum | (-6,5) | cidade espalhada por uns 6 quadrados | a capital inteira no seu quadrado, sobre o penhasco |
| Menace Hills | (-2,2) (-3,2) (-4,2) (-4,3) | mata fechada | colinas abertas com a estrada |
| Iporá Beach | (-3,-3) (-2,-4) | mata e rio | areia e mar raso nas duas margens |
| Forest Ruins | (-5,-1) (-6,-1) (-5,-2) (-6,-2) | ruínas só na praia | ruínas tomadas pela mata nos quatro |
| Caetê | os 8 quadrados | igual a Kwaiouá | mata noturna, azulada, com brilhos (o cenário da luta lá) |
| Rio | (-4,0) (-4,-1) (-3,-2) | trecho interrompido pela mata | rio contínuo e navegável do litoral até a God's Bridge |
| Green Grounds 4 | (0,-2) | floresta fechada | campo aberto, como os outros Green Grounds |
| Passagem | (0,1) | penhasco com uma torre | penhasco com um arco por onde se passa |
| Barreiras | cinza-escuro do seu desenho | parte é mata aberta | paredão, muralha ou mata impenetrável: parece "não passa" |

**Água:** rasa e clara onde o barco navega cedo; funda onde é nível 60+; mar aberto e escuro nas bordas 999+.

## Como produzir
1. **Repintar só os quadrados da tabela, por recortes, e ampliar tudo.** **Recomendada.** Preserva o que você já gosta. O gerador de imagem é o que você usou nas ilustrações dos itens: nesta máquina não cabe um bom (6 GB de vídeo, 7 GB livres no disco). Eu preparo recorte, máscara e texto; depois encaixo, corrijo as emendas e amplio.
2. Gerar o mapa inteiro de novo: visual mais uniforme, mas geradores não respeitam a grade e mudariam o que está bom.
3. Montar em 3D com os modelos do jogo: grade exata e fácil de refazer, porém perde o estilo pintado.

## Entrega no jogo
- Imagem geral de 2295×1989 (peso de hoje) para os zooms longe e médio.
- Um pedaço de 612×612 por quadrado (4×), baixado só no zoom perto, só para quadrados revelados na tela.
- Os níveis do seu desenho ficam só neste documento e no guia: não entram em `maps.json` nem aparecem para o jogador.
