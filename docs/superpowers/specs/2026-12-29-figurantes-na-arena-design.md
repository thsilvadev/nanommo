# Figurantes: outros jogadores passam pela sua arena

**Por quê:** ver gente de verdade no cenário enquanto se caça.

## O que o jogador vê
- De tempos em tempos (20 a 40 s), alguém que está **no mesmo mapa** passa correndo, com o próprio corpo, equipamento e nome. Grupos passam juntos.
- **Onde:** numa faixa de chão atrás da luta. Em Gods' Bridge, sem fundo, correm pela borda de trás da ponte. Nunca pela frente nem entre os lutadores.
- **Clicar** abre nome, nível, PM, convite e amizade.
- No máximo 3 na tela, sem sombra. Aparelho fraco: 1. Opção "Outros jogadores na arena" nas configurações.
- São cena, não informação: não lutam, não tapam barras e não mudam a batalha.

## Como funciona
- Usa a lista de jogadores do mapa, mais a aparência e o equipamento que a cidade já envia.
- Quem passa, quando e em que direção sai de uma semente (mapa + minuto): dois jogadores no mesmo mapa veem a mesma pessoa passar.
- O corpo é o mesmo da cidade (`TownCharacter`), criado fora do quadro e reaproveitado. A luta tem prioridade: se o quadro cair abaixo de 30 fps, eles deixam de aparecer.

## Abordagens
1. **Só passam correndo.** **Recomendada para a primeira versão.**
2. Param no fundo e enfrentam um monstro do mapa, em luta de mentira: mais vivo, porém dobra modelos e efeitos e pode confundir com a sua luta. Fica fácil de somar depois.
3. Pintar silhuetas no fundo: barato, mas não é "gente de verdade".

## Em aberto
1. Só correr na primeira versão, ou já com lutas no fundo?
2. Quem está offline também passa? Proposta: sim, sem clique, para o mapa não parecer vazio.
