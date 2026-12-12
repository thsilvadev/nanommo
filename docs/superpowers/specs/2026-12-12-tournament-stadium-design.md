# Estádio do torneio — design e plano

## Pedido

A luta do torneio acontece num plano cinza sobre fundo preto. A referência do Thiago é um estádio de artes
marciais: ringue de pedra rachada sobre gramado, muretas de tijolo, arquibancadas lotadas dos dois lados e, ao
fundo, um salão de telhado de palha com placa, portal, arbustos redondos, palmeiras, velas roxas e laranja e céu
azul. Ele pediu etapas deployáveis e a implementação inteira sem perguntas; este documento registra as decisões.

## Limites

- Só apresentação, só frontend, só o modo espectador da arena. Regras de batalha, API e arenas do grind não mudam.
- O texto e os símbolos da referência são de uma franquia: a placa diz **IDLE LORDS** e o medalhão tem espadas.
- Os lutadores e as barras continuam legíveis e o chat não cobre as fileiras em que se luta.
- Orçamento: até ~400 mil triângulos (o mesmo das regiões), sem download novo.

## Abordagens

1. **Estádio 3D procedural (escolhida):** geometria e texturas geradas no navegador. Sem asset para licenciar, gira
   com a câmera, segue o padrão das arenas v2.
2. Imagem pintada ao fundo: mais parecida parada, mas quebra ao girar a câmera (camadas pintadas já foram
   rejeitadas nas arenas).
3. Modelos baixados: estilos diferentes entre si, licença e peso.

## Desenho

`arena/stadium/`: `stadium-layout` (medidas, semente, plateia), `stadium-camera` (enquadramento), `stadium-textures`
(canvas), `stadium-geometry` (construtores), `stadium-crowd` (plateia instanciada) e `tournament-stadium` (monta a
cena). O runtime troca `plainFloor` por `stadium`.

- Topo do ringue em y = 0: 12 × 12 lajotas de 2,4 m, alinhadas às células do grid 10 × 10 com uma de borda.
- Câmera fixa e centrada, 17° de inclinação, com a imagem deslocada para baixo o quanto o chat permitir, para o
  salão caber em cima. Abre se
  um lutador sair do quadro. Zoom, giro e teclas de foco continuam; girando, a câmera não entra nas arquibancadas.
- Sombras do cenário calculadas uma única vez (nada ali se move). A plateia se mexe no vertex shader.

## Etapas (um commit funcional cada)

1. Ringue, gramado, céu e câmera de transmissão.
2. Muretas, portal, salão de palha e placa.
3. Arquibancadas com plateia animada.
4. Decoração: arbustos, palmeiras, velas, guarda-sóis, cidade, mar, entulho.
5. Verificação de desempenho e registro em `STATUS.md`.
