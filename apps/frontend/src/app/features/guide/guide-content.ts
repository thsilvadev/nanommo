type Copy = readonly [en: string, pt: string];
type Topic = readonly [title: Copy, answer: Copy];
export type GuideChart = 'attributes' | 'cast' | 'elements';

/** Answers use the small notation of `guide-text.ts`. `charts` come right after the section. */
export const GUIDE: readonly { id: string; title: Copy; topics: readonly Topic[]; charts?: readonly GuideChart[] }[] = [
  {
    id: 'first-steps',
    title: ['First steps', 'Primeiros passos'],
    topics: [
      [['How do I move?', 'Como eu ando?'], [
        '**In town:** click the ground.\n**To leave town:**\n1. Open **Map** in the lower right.\n2. Choose a destination that is already revealed.\nGreen Grounds 0 is a good first hunt.',
        '**Na cidade:** clique no chão.\n**Para sair da cidade:**\n1. Abra o **Mapa** no canto inferior direito.\n2. Escolha um destino já revelado.\nGreen Grounds 0 é uma boa primeira caçada.',
      ]],
      [['Shortcuts', 'Atalhos'], [
        '**Windows**\n{windows}\n**Chat**\n`Enter` | Write in the chat\n`Esc` | Leave the chat\n`/pm Name message` | Send a private message\n`/r message` | Answer the last private message\n`/block Name` | Stop reading that player and refuse their messages and invites\n**Items**\n`Ctrl+click` | Show the item in the chat. It also works on what you are wearing\n`Shift+click` | Split a stack',
        '**Janelas**\n{windows}\n**Chat**\n`Enter` | Escrever no chat\n`Esc` | Sair do chat\n`/pm Nome mensagem` | Mandar uma mensagem privada\n`/r mensagem` | Responder à última mensagem privada\n`/block Nome` | Deixar de ler esse jogador e recusar as mensagens e os convites dele\n**Itens**\n`Ctrl+clique` | Mostrar o item no chat. Funciona também com o que você está vestindo\n`Shift+clique` | Dividir uma pilha',
      ]],
      [['Fog and recommended level', 'Névoa e nível recomendado'], [
        'Visiting a place reveals the ones around it. Click a revealed destination to see:\n- its recommended level\n- the materials you can gather there',
        'Visitar um lugar revela os que ficam em volta. Clique em um destino revelado para ver:\n- o nível recomendado\n- os materiais que dá para coletar ali',
      ]],
      [['Automatic hunting', 'Caça automática'], [
        'In the **Hunting** stance your character fights alone. It can go on with the browser closed, as long as you:\n- are outside town\n- have food',
        'Na postura **Caça**, seu personagem luta sozinho. A caça pode continuar com o navegador fechado, desde que você:\n- esteja fora da cidade\n- tenha comida',
      ]],
      [['Why am I hungry?', 'Por que estou com fome?'], [
        '**Eat before leaving town.** If the food runs out during a hunt and Auto Feed has nothing to replace it with, you go back to town.\n- Outside combat, eat from your inventory.\n- The first food you cook unlocks **Auto Feed**.',
        '**Coma antes de sair da cidade.** Se a comida acabar durante a caça e a Alimentação automática não tiver como repor, você volta para a cidade.\n- Fora de combate, coma pelo inventário.\n- A primeira comida que você cozinhar destrava a **Alimentação automática (Auto Feed)**.',
      ]],
      [['Hunting and Gathering', 'Caça e Coleta'], [
        '**Hunting** | Looks for fights\n**Gathering** | Avoids fights when it can, but aggressive monsters may still catch you\nBoth can gather while you stand still between one fight and the next.',
        '**Caça** | Procura combates\n**Coleta** | Evita combates quando dá, mas monstros agressivos ainda podem alcançar você\nAs duas podem coletar enquanto você está parado entre uma luta e outra.',
      ]],
      [['Travel and escape', 'Viagem e fuga'], [
        'You can choose a destination in the middle of a fight. You leave when the fight ends or when you manage to escape. The map shows where you are headed.',
        'Você pode escolher um destino no meio da luta. A viagem começa quando a luta acabar ou quando você conseguir fugir. O mapa mostra para onde você vai.',
      ]],
      [['Saved town', 'Cidade salva'], [
        'Save a town from its own panel. From then on:\n- its marker on the map teleports you back\n- it is where you return after a defeat',
        'Salve uma cidade pelo painel dela. A partir daí:\n- o marcador dela no mapa teleporta você de volta\n- é para lá que você vai depois de uma derrota',
      ]],
      [['Defeat', 'Derrota'], [
        '- You go back to your saved town.\n- You lose up to **2%** of the XP needed for the next level.\n- You never lose a level.',
        '- Você volta para a cidade salva.\n- Você perde até **2%** do XP exigido para o próximo nível.\n- Você nunca perde nível.',
      ]],
    ],
  },
  {
    id: 'combat',
    title: ['Character and combat', 'Personagem e combate'],
    charts: ['attributes', 'cast', 'elements'],
    topics: [
      [['Gambit priority', 'Prioridade dos Gambits'], [
        'The active page reads the enabled lines **from top to bottom** and takes the first action it can. A good order:\n1. Emergencies, such as healing\n2. Your skills\n3. The basic attack, always last',
        'A página ativa lê as linhas ligadas **de cima para baixo** e faz a primeira ação que der. Uma boa ordem:\n1. Emergências, como cura\n2. Suas habilidades\n3. O ataque básico, sempre por último',
      ]],
      [['Which ally does the action go to?', 'Qual aliado recebe a ação?'], [
        'Only allies who meet the conditions of the line count. If there is more than one, it goes to:\n1. the one with the most max HP, usually the tank\n2. on a tie, the one with the lowest HP percentage\n3. on another tie, the furthest\n**To choose another way**, use a condition that already picks someone, such as Ally: lowest HP.\n**To cover everyone**, use Ally: Status NOT Magic Barrier, for example: each ally gets their own, one after the other.\n**Among foes**, the action goes to the nearest.',
        'Só contam os aliados que cumprem as condições da linha. Se sobrar mais de um, recebe:\n1. quem tem o maior HP máximo, que costuma ser o tank\n2. no empate, quem está com a menor porcentagem de HP\n3. em outro empate, o mais distante\n**Para escolher de outro jeito**, use uma condição que já aponta alguém, como Aliado: menor HP.\n**Para atender todo mundo**, use Aliado: sem o status Magic Barrier, por exemplo: cada aliado ganha a sua, um depois do outro.\n**Entre inimigos**, a ação vai no mais perto.',
      ]],
      [['Using potions', 'Como usar poções'], [
        '**During a fight** | Choose an item action in your Gambit\n**Outside a fight** | Use it from your inventory\nStock and cooldown apply in both cases.',
        '**Durante a luta** | Escolha uma ação de item no Gambit\n**Fora da luta** | Use pelo inventário\nEstoque e recarga valem nos dois casos.',
      ]],
      [['When changes take effect', 'Quando as mudanças valem'], [
        'A fight ends with the setup it started with. Changes to equipment, attributes and Gambits can take effect **from the next fight**.',
        'A luta termina com a configuração com que começou. Mudanças de equipamento, atributos e Gambit podem valer **a partir da próxima luta**.',
      ]],
      [['Diet and Auto Feed', 'Dieta e Alimentação automática (Auto Feed)'], [
        '- The Diet holds up to **three foods**, and each digests on its own.\n- Repeating a food that is still in the Diet can raise its stars.\n- **Auto Feed** eats from your inventory as digestion ends. The first food you cook unlocks it.',
        '- A Dieta guarda até **três comidas**, e cada uma tem a própria digestão.\n- Repetir uma comida que ainda está na Dieta pode aumentar as estrelas dela.\n- A **Alimentação automática** come do seu inventário quando a digestão termina. A primeira comida que você cozinhar destrava ela.',
      ]],
      [['Allocating attributes', 'Distribuir atributos'], [
        '1. Use + and − to try things out.\n2. See in Stats what changes with the equipment you are wearing.\n3. Apply when you like the result.\nThe **Attributes** table below shows what each one is good for.',
        '1. Use + e − para experimentar.\n2. Veja em Stats o que muda com o equipamento que você está usando.\n3. Aplique quando gostar do resultado.\nA tabela **Atributos**, logo abaixo, mostra para que serve cada um.',
      ]],
      [['Mastery and equipment', 'Maestria e equipamento'], [
        '- Fight with a type of equipment to earn its Mastery, and spend the points on skills.\n- A skill only works with the equipment it asks for.\n- Mastery goes up to **20** and a whole tree costs **30 points**, so choose the branch you like best.',
        '- Lute com um tipo de equipamento para ganhar Maestria nele, e gaste os pontos em habilidades.\n- A habilidade só funciona com o equipamento que ela pede.\n- A Maestria vai até **20** e a árvore inteira custa **30 pontos**, então escolha o ramo que combina mais com você.',
      ]],
      [['SP potions are not only for mages', 'Poção de SP não é só para magos'], [
        'Sword, Greatsword, Dagger and Bow skills spend SP too, and a character with little INT runs out quickly. In your Gambit:\n- add a line that drinks an SP potion when **Self: SP** falls below 30%\n- keep the basic attack as the last line, for when there is no SP left',
        'As habilidades de Sword, Greatsword, Dagger e Bow também gastam SP, e quem tem pouca INT fica sem ele bem rápido. No seu Gambit:\n- crie uma linha que toma uma poção de SP quando o **seu SP** ficar abaixo de 30%\n- deixe o ataque básico na última linha, para quando o SP acabar',
      ]],
    ],
  },
  {
    id: 'towns',
    title: ['Towns and other players', 'Cidades e outros jogadores'],
    topics: [
      [['Party travel and stance', 'Viagem e postura em grupo'], [
        'In a regular party, the **leader** chooses the travel and the stance for everyone. The party panel shows who is leading.',
        'Em um grupo normal, o **líder** escolhe a viagem e a postura de todos. O painel do grupo mostra quem está na liderança.',
      ]],
      [['NPCs, quests and professions', 'NPCs, missões e profissões'], [
        'An exclamation mark over an NPC means there is something new there. Look for the town specialists for services such as:\n- Cooking\n- Alchemy\n- Blacksmithing',
        'Uma exclamação sobre um NPC indica que há algo novo ali. Procure os especialistas da cidade para serviços como:\n- Culinária\n- Alquimia\n- Forja',
      ]],
      [['Market and Mailbox', 'Mercado e Correio'], [
        'What you buy and what you earn from sales in the Market arrive in the **Mailbox**. Its indicator lights up while there is something to collect.',
        'O que você compra e o que ganha com vendas no Mercado chegam no **Correio**. O indicador dele acende enquanto houver algo para retirar.',
      ]],
    ],
  },
  {
    id: 'idle-lords',
    title: ['Idle Lords', 'Idle Lords'],
    topics: [
      [['What gear contributes', 'O que o equipamento concede'], [
        '**Rolled attributes** | Reserve points from the tournament draw. The remaining points are distributed at random\n**Direct stats, such as ATK and DEF** | Do not count',
        '**Atributos rolados** | Reservam pontos do sorteio. Os pontos que sobram são distribuídos aleatoriamente\n**Bônus diretos, como ATK e DEF** | Não contam',
      ]],
      [['Battle Setup and locking', 'Preparo de batalha e cadeado'], [
        '- Idle Lords has its own Gear and Gambit, with courtesy consumables and Diet.\n- Changes save by themselves.\n- If you were drawn, they also count for the current tournament, until your setup locks.',
        '- Idle Lords tem Equipamento e Gambit próprios, com consumíveis e Dieta de cortesia.\n- As mudanças salvam sozinhas.\n- Se você foi sorteado, elas também valem para o torneio atual, até a configuração travar.',
      ]],
      [['Wagers', 'Apostas'], [
        '- Bets use **Soul Tokens** and close before the fight.\n- The payout depends on what was wagered on both teams.\n- See how much you won in the result.',
        '- As apostas usam **Soul Tokens** e fecham antes da luta.\n- O pagamento depende do que foi apostado nos dois times.\n- Veja no resultado quanto você ganhou.',
      ]],
    ],
  },
];
