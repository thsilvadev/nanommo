type Copy = readonly [en: string, pt: string];
type Topic = readonly [title: Copy, answer: Copy];

export const GUIDE: readonly { title: Copy; topics: readonly Topic[] }[] = [
  {
    title: ['First steps', 'Primeiros passos'],
    topics: [
      [['How do I move?', 'Como eu ando?'], ['Click the ground to walk around town. To leave town, open Map in the lower right and select a revealed destination. Green Grounds 0 is a good first hunt.', 'Clique no chão para andar dentro da cidade. Para sair, abra Mapa no canto inferior direito e escolha um destino revelado. Green Grounds 0 é uma boa primeira caçada.']],
      [['Fog and recommended level', 'Névoa e nível recomendado'], ['Visiting a location reveals its neighbors. Check a revealed destination for its recommended level and gathering materials.', 'Visitar um local revela os arredores. Consulte o nível recomendado e os materiais de coleta nos destinos revelados.']],
      [['Automatic hunting', 'Caça automática'], ['Your character fights automatically in the Hunting stance. Hunting can continue with the browser closed while your character is outside town and has food.', 'Seu personagem luta sozinho na postura Caça. A caça pode continuar com o navegador fechado enquanto você estiver fora da cidade e tiver comida.']],
      [['Why am I hungry?', 'Por que estou com fome?'], ['Eat before leaving town. If food runs out during a hunt and Auto Feed cannot replenish it, you return to town. Use food from your inventory outside combat. Cooking your first food unlocks Auto Feed.', 'Coma antes de sair da cidade. Se a comida acabar durante a caça e a Alimentação automática (Auto Feed) não conseguir repor, você volta à cidade. Use comida do inventário fora de combate. A primeira comida que você cozinhar destrava a Alimentação automática.']],
      [['Hunting and Gathering', 'Caça e Coleta'], ['Hunting seeks fights. Gathering avoids them when possible, but aggressive monsters may still catch you. Both stances can gather while stationary between battles.', 'Caça procura combates. Coleta os evita quando possível, mas monstros agressivos ainda podem alcançar você. As duas posturas podem coletar quando você está parado entre uma luta e outra.']],
      [['Travel and escape', 'Viagem e fuga'], ['You can request a destination during combat. Travel may wait for the current fight to resolve or for a successful escape. The map shows where you are headed.', 'Você pode escolher um destino durante o combate. A viagem pode aguardar o fim da luta ou uma fuga bem-sucedida. O mapa mostra para onde você vai.']],
      [['Saved town', 'Cidade salva'], ['Save a town from its town panel. Its map marker lets you teleport back, and it becomes your respawn point.', 'Salve uma cidade pelo painel dela. O marcador no mapa permite teleportar de volta, e essa cidade vira seu ponto de retorno após a derrota.']],
      [['Defeat', 'Derrota'], ['Defeat sends you to your saved town and costs up to 2% of the XP needed for your next level. You keep your current level.', 'Uma derrota manda você à cidade salva e custa até 2% do XP exigido para o próximo nível. Você mantém o seu nível atual.']],
    ],
  },
  {
    title: ['Character and combat', 'Personagem e combate'],
    topics: [
      [['Gambit priority', 'Prioridade dos Gambits'], ['The active page checks enabled rules from top to bottom and takes the first available action. Put emergency actions before a basic attack.', 'A página ativa avalia as regras ligadas de cima para baixo e executa a primeira ação disponível. Coloque ações de emergência antes do ataque básico.']],
      [['Using potions', 'Como usar poções'], ['Choose an item action in Gambit to use a potion during a fight. Outside battle, use it from your inventory. Stock and cooldowns apply in both cases.', 'Escolha uma ação de item no Gambit para usar uma poção durante a luta. Fora dela, use pelo inventário. Estoque e recarga valem nos dois casos.']],
      [['When changes take effect', 'Quando as mudanças valem'], ['The current battle uses the setup it started with. Equipment, attribute and Gambit changes can take effect from the next fight.', 'A batalha em andamento usa a configuração com que começou. Mudanças de equipamento, atributos e Gambit podem valer a partir da próxima luta.']],
      [['Diet and Auto Feed', 'Dieta e Alimentação automática (Auto Feed)'], ['The Diet keeps up to three foods. Each digests separately. Auto Feed uses eligible foods from your inventory as digestion ends. Repeating a retained food can raise its stars. Cooking your first food unlocks Auto Feed.', 'A Dieta guarda até três comidas. Cada uma tem sua própria digestão. A Alimentação automática usa comidas disponíveis na bolsa quando ficam elegíveis. Repetir uma comida que segue na Dieta pode aumentar suas estrelas. A primeira comida que você cozinhar destrava a Alimentação automática.']],
      [['Allocating attributes', 'Distribuir atributos'], ['Use the plus and minus controls to try an allocation. Stats previews the changed values at your current equipment. Apply when you are ready.', 'Use mais e menos para experimentar uma distribuição. Stats mostra o que muda com o equipamento atual. Aplique quando estiver pronto.']],
      [['Mastery and equipment', 'Maestria e equipamento'], ['Earn Mastery through eligible actions with the corresponding equipment and spend points to learn skills. The required equipment must be present for those skills to work.', 'Ganhe Maestria por ações elegíveis com o equipamento correspondente e gaste pontos para aprender habilidades. Equipe o item exigido para usar a habilidade.']],
    ],
  },
  {
    title: ['Towns and other players', 'Cidades e outros jogadores'],
    topics: [
      [['Party travel and stance', 'Viagem e postura em grupo'], ['The leader of a regular party chooses travel and stance for the group. Check the party panel to see who is leading.', 'Em um grupo normal, o líder escolhe a viagem e a postura do grupo. Veja no painel quem está na liderança.']],
      [['NPCs, quests and professions', 'NPCs, missões e profissões'], ['An exclamation mark over an NPC points to a new option. Talk to town specialists for services such as Cooking, Alchemy and Blacksmithing.', 'Uma exclamação sobre um NPC indica uma opção nova. Converse com especialistas para encontrar serviços como Culinária, Alquimia e Forja.']],
      [['Market and Mailbox', 'Mercado e Correio'], ['Collect Market purchases and sale proceeds from the Mailbox. Its indicator also draws attention to unclaimed attachments.', 'Retire compras e ganhos de vendas do Mercado no Correio. O indicador também sinaliza anexos ainda não coletados.']],
    ],
  },
  {
    title: ['Idle Lords', 'Idle Lords'],
    topics: [
      [['What gear contributes', 'O que o equipamento concede'], ['Rolled equipment attributes reserve points from the tournament draw. The remaining points are distributed at random. Direct equipment stats, such as ATK and DEF, are ignored.', 'Atributos rolados dos equipamentos reservam pontos do sorteio. Os pontos que sobram são distribuídos aleatoriamente. Bônus diretos de equipamento, como ATK e DEF, ficam fora do cálculo.']],
      [['Battle Setup and locking', 'Preparo de batalha e cadeado'], ['Idle Lords has its own Gear and Gambit, along with courtesy consumables and Diet. Changes save automatically. When selected, edits also affect the current tournament until your setup locks.', 'Idle Lords tem Equipamento e Gambit próprios, além de consumíveis e Dieta de cortesia. Mudanças salvam automaticamente. Se você foi sorteado, elas valem para o torneio atual até travar a configuração.']],
      [['Wagers', 'Apostas'], ['Bets use Soul Tokens and close before the fight. Winning payouts depend on wagers on both teams. Check the result for your payout.', 'Apostas usam Soul Tokens e fecham antes da luta. O pagamento aos vencedores depende das apostas nos dois times. Consulte o resultado para ver o pagamento.']],
    ],
  },
];
