# Luz do equipamento: refino e essências

Data: 2026-12-28 · Branch: `feat/city-pose` · Estado: aprovado em 2026-12-28, sobre protótipo com imagens

## Intenção

Quanto maior o refino, mais impressionante a peça, sem suprimir o que ela tem de bonito. Um set com várias essências precisa continuar parecendo um set. Coesão e harmonia vêm antes de brilho.

## Desenho

| | O que aparece |
|---|---|
| +10 | só o reflexo que cruza a peça |
| +11 | reflexo e contorno fino |
| +12 | contorno com o dobro da largura, brasa, fagulhas e estrelas nas pontas |
| Essência | correntes finas na cor dela, subindo por dentro da peça |
| Ícone com essência | contorno e centelhas na cor dela; com duas, as cores se alternam |

- **Cor do refino:** uma luz por modelo, tirada da paleta da peça (`gear-lights.ts`). Modelo novo traz a sua.
- **Estrelas:** cada peça +12 tem a sua, sempre em outra ponta. T3 ou mais tem uma segunda e, já no +11, uma rara.
- **Fora do escopo:** regras de refino e de essência, API, banco.

## Alternativas

1. **Cor por tier, mais forte a cada nível** (como estava): brigava com a cor da peça e escondia os detalhes. Recusada.
2. **Fios de luz nas quinas, na cor do tier:** feios no +11 e no +12, sobretudo nas roupas mágicas. Recusada.
3. **Contorno na cor da essência, com as cores do set misturadas:** colorido e sólido demais. Recusada.
4. **Refino no contorno, na luz da peça; essência em ondas por dentro:** escolhida.
