# Chat e amigos: PM, grupo, item no chat, bloqueio e janela Friends

**Por quê:** a socialização é um pilar do MMORPG e hoje só existe o chat Global. Vem antes da lista de jogadores, que usa o PM e o bloqueio.

**Fora:** PM para quem está offline, canais de cidade ou guilda, denúncia.

## O que o jogador vê
- **PM:** `/pm Nome mensagem`. Assim que o nome e um espaço são digitados, o campo fica rosa. Os botões de PM já preenchem o nome. As linhas são rosa: "Para Fulano:" e "De Fulano:". Offline: aviso no System, nada é guardado para entrega.
- **`/r mensagem`** responde a quem mandou o último PM.
- **Grupo:** ao entrar em um grupo (AutoParty também), aparece ao lado do campo a escolha **Global | Grupo**. Ao sair, some e volta para Global.
- **Item no chat:** CTRL+clique ou "Mostrar no chat" no menu põe `[Nome do item]` no texto em escrita, sem enviar. Vale para mochila e itens vestidos. Até 3 por mensagem. Quem lê passa o mouse e vê o card real (refino, essências, atributos sorteados).
- **Dividir pilha** passa para SHIFT+clique e continua no menu.
- **Leitura tranquila:** com o chat rolado para cima, nada o desce sozinho, nem erro do System nem a saída de linhas antigas; aparece "novas mensagens ↓".
- **Janela Friends [F]:** nível, arma, online/offline, mapa atual e PM. Aba **Block**: nomes bloqueados, campo para bloquear e botão para desbloquear.
- **Amizade:** precisa ser aceita. O pedido usa o mesmo popup do convite de grupo. Os dois convites valem 60 s, sem barra de tempo (decisão de 2026-12-29).
- **Bloquear:** `/block Nome`, pela janela ou pelo card do jogador na cidade. Você não vê o que a pessoa escreve em nenhum canal; ela não manda PM, amizade nem convite. Bloquear desfaz a amizade. Ela não é avisada: num convite recebe a mensagem de "ocupado"; num PM, a de offline.
- **Guia:** tópico "Atalhos" em Primeiros passos, com as teclas das janelas, CTRL/SHIFT+clique, Enter, `/pm`, `/r` e `/block`.

## Como funciona
- **Servidor decide tudo.** O cliente manda o texto com marcas de posição e os ids das linhas; o servidor confere que o item é do personagem e congela `{ itemId, instanceData }` na mensagem. Vender o item depois não muda o link.
- **Entrega:** PM na sala `char:<id>` dos dois; grupo para os membros atuais. O bloqueio filtra no servidor, também no histórico.
- **Histórico:** Redis, 40 linhas por personagem (PM) e por grupo, 7 dias. Nada no PostgreSQL.
- **Limites:** o Global continua em 1 a cada 5 s; PM e Grupo, 1 por segundo. Filtro de linguagem em todos.
- **Um popup por vez:** trava Redis de 60 s por destinatário, solta na resposta, única para grupo, amizade e pedido de entrada. Ocupado: "Fulano está ocupado. Tente de novo em instantes." O AutoParty não usa popup e não muda.
- **Tabelas novas** `friendships` e `character_blocks`: migration escrita, não executada. Limites: 100 amigos e 200 bloqueados.

## Abordagens
1. **Estender o chat atual** (Redis + gateway), com tabelas só para amigos e bloqueio. **Escolhida.**
2. Mensagens no PostgreSQL: histórico eterno, mas cresce sem limite e contraria a decisão atual do chat.
3. Uma janela por conversa: melhor para muitas conversas, mais tela e código; pode vir depois.

## Pronto quando
Dois navegadores trocam PM, `/r` e mensagens de grupo; um item +10 com essência aparece igual para quem lê; um bloqueado some de todos os canais e dos convites; dois convites simultâneos dão um popup e um "ocupado".
