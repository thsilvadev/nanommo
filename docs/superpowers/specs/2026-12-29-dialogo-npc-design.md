# Diálogo do NPC em caixa própria

**Por quê:** a fala cresce e empurra os botões do painel; o da quest aparece cortado (card "Quest escondida no NPC").

## O que o jogador vê
- **Caixa** no centro, embaixo, logo acima do chat. Maquete: `mockups/2026-12-29-dialogo-npc.html`.
- **Estilo:** pergaminho escuro com moldura dourada dupla e cantos ornados. Nome do NPC em Cinzel numa placa sobre a borda; fala em serifada antiga, letra a letra, com nomes de itens e lugares em destaque. Brilho leve atrás, para separar do cenário.
- **Respostas à direita da caixa**, em coluna, com cursor na opção atual. Já aparecem durante a fala, apagadas, e acendem no fim. Clicar na fala ou apertar Espaço a completa. Setas e Enter escolhem; Esc encerra.
- **Painel direito:** avatar, loja, venda e craft, no mesmo lugar desde o início.
- **Encerrar:** clicar no chão tira a seleção, fecha a caixa e volta o seletor para "Choose NPC to interact".
- **Escolher no seletor** faz o personagem andar até o NPC, como já acontece ao clicar nele.
- **Janela Quests:** sai "Turn in". Com tudo pronto, mostra "Vá entregar os itens ao {NPC}." (ou "Vá falar com {NPC}.", se não houver itens).
- **Tela estreita:** caixa na largura toda, respostas embaixo.

## Como funciona
Um componente novo lê o que o `VendorStore` já expõe (fala, escolhas, quest). A API não muda. A rota de entrega continua, agora usada só pelo diálogo.

## Abordagens
1. **Caixa embaixo no centro.** **Escolhida:** não cobre menu nem mochila.
2. Balão ao lado do avatar: cobre os botões de menu ou a mochila, usada na venda.
3. Balão sobre o NPC na cena 3D: some quando a câmera sai dele.
