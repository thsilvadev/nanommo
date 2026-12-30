# Botão "Players in map" e lista de jogadores

**Por quê:** ver que há gente ali e falar com ela, sem sair do mapa. Depende do PM, do bloqueio e do popup único (chat e amigos).

**Fora:** assistir lutas. Decidido em 2026-12-29: é invasivo, e as streams devem ocupar esse espaço.

## O que o jogador vê
- **Botão** no lugar do texto, com o acabamento dos botões da tela: ícone de pessoas e o número, que conta você. Com 1 fica apagado e não abre; com 2 ou mais acende. Funciona em grind e cidade.
- **Lista:** nome, nível, ícone da arma, "Solo" ou "Em grupo", balão (PM) e aperto de mãos (convite). Você não aparece. Online primeiro, em branco e com botões; offline depois, acinzentado e sem botões. Grupos ficam juntos.
- **Aperto de mãos:** ícone próprio, no estilo da referência (duas mãos que se seguram, traço de gravura).
- **Convites:** em grind ou cidade, sempre no mesmo mapa.
  - Pessoa sem grupo: convite normal.
  - Pessoa com grupo e você sem: o **líder** recebe "Fulano quer entrar no grupo". Líder offline ou grupo cheio: aviso no System.
  - Você já em grupo e a pessoa em outro: botão apagado, com o motivo.
- **Card na cidade:** ganha PM, amizade e bloquear.

## Como funciona
- `GET /maps/current/players`: só o mapa do próprio personagem, até 100, sem quem você bloqueou. Relê quando a contagem do mapa muda e a cada 10 s enquanto a lista está aberta.
- O pedido ao líder é uma linha de `party_invites` com `mode = 'request'`: candidato é quem pede, e quem responde é o líder. As regras de entrada continuam em `assertPartyJoin`.

## Abordagens
1. **Painel que abre do botão**, sobre o canvas, fecha ao clicar fora. **Escolhida:** uso rápido e ligado ao mapa.
2. Janela com tecla: mais permanente, mas ocupa outra tecla e outro botão da coluna.
3. Aba no painel esquerdo: disputa espaço com o grupo.
