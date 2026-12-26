# Tooltips de item: cartão único (aprovado em 2026-12-26)

**Por quê:** ao bater o olho não se entende o item: texto corrido, repetido e em inglês no jogo em português. As tooltips de habilidade já resolvem isso.

## O que muda

- **Um cartão** (`app-item-tooltip`) em todo lugar que mostra um item, com um só gerador de linhas. Imagem, nome, linha de tipo (tipo, tier, nível, FOR; vermelho no que falta), e abaixo uma linha por dado, com avisos, encaixes e comparação em blocos próprios.
- **Descrições saem**, inclusive as frases de ambientação dos materiais. Ficam só as que dizem algo que os números não dizem (gorro de Natal, prévias de ferro), marcadas no item com `showDescription`.
- **Essência com habilidade:** nome da habilidade e `Nv. N` (sem "de 3"), frase, números, SP, recarga, conjuração e alcance com os ícones das habilidades, e o ícone dela. Sem habilidade: um efeito por linha.
- **Equipamento com essência:** o cartão da essência aparece ao lado do cartão do equipamento. Os dois são uma peça só: vão juntos para o lado onde há espaço, o do equipamento sempre junto ao cursor; sem espaço para os dois lado a lado, empilham.
- **Consumíveis e comidas:** efeito, duração e recarga, um por linha, nos dois idiomas. Fairy in a Bottle diz 0 de SP, como no motor.
- **Materiais:** tipo e onde são usados de verdade (receitas, refino, missões).
- **Borda das essências:** contorno claro de 2 para 3,5 px e o escuro de 5 para 7,5 px (desenho de 128 px); 29 ícones refeitos.
- **Painel de missões:** sem border, border-radius e box-shadow; sem fundo recolhido, com fundo aberto; "Missões" em negrito; borda no botão +/–; encostado nos botões do mapa.
- **Seletor de câmera:** só o ícone; o nome fica na tooltip.

Nomes de itens e habilidades continuam em inglês. Nada muda em regra de jogo, servidor ou banco.

## Caminhos considerados

1. **Cartão único com um gerador (escolhido).** Resolve a leitura e impede que as telas divirjam de novo.
2. Trocar só os textos: mais barato, mas continua uma pilha de "rótulo: valor".
3. Um cartão por tela: mais liberdade, porém volta a divergir, como hoje.
