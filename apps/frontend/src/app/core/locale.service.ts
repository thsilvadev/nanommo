import { Injectable, signal } from '@angular/core';

export type GameLocale = 'pt-BR' | 'en-US';

const TRANSLATIONS: Record<GameLocale, Record<string, string>> = {
  'pt-BR': {
    "Camera": "Câmera",
    "Automatic camera": "Câmera automática",
    "Follow character": "Seguir personagem",
    "Number keys or a click on a fighter follow that fighter.": "As teclas numéricas ou um clique num lutador seguem esse lutador.",
    "Live tournament": "Torneio ao vivo",
    "Battle Setup": "Battle Setup",
    "Gear": "Gear",
    "All changes saved": "Tudo salvo",
    "Not saved. Change something to try again.": "Não salvou. Altere algo para tentar de novo.",
    "Changes save automatically": "As alterações são salvas automaticamente",
    "Rankings": "Rankings",
    "Preparation open": "Preparação aberta",
    "Changes apply from the next tournament. While you are drawn and have not locked, they also apply to the current one.": "As alterações valem a partir do próximo torneio. Se você foi sorteado e ainda não travou, valem também para o atual.",
    "Only during tournament preparation": "Apenas durante a preparação do torneio",
    "Setup locked for this tournament": "Setup travado para este torneio",
    "Fix the Gambit alerts before locking": "Corrija os alertas do Gambit antes de travar",
    "The tournament request failed.": "A operação do torneio falhou.",
    "Courtesy Diet": "Diet de cortesia",
    "Three foods, active at three stars for the whole battle.": "Três comidas, ativas com três estrelas durante toda a batalha.",
    "Food": "Comida",
    "Tournament Mastery": "Mastery do torneio",
    "Teams": "Times",
    "Players": "Jogadores",
    "Champions since": "Campeões desde",
    "No champions yet.": "Ainda sem campeões.",
    "title": "título",
    "titles": "títulos",
    "Ranked by title defenses. The season is the calendar month (UTC).": "Classificação por defesas de título. A temporada é o mês do calendário (UTC).",
    "Top 8 of the season": "Top 8 da temporada",
    "Top 8 of all time": "Top 8 de todos os tempos",
    "The house": "A casa",
    "the house": "a casa",
    "Wager results": "Resultado das apostas",
    "Bettor": "Apostador",
    "Bet": "Aposta",
    "Result": "Resultado",
    "Teams are setting up their builds.": "Os times estão preparando suas builds.",
    "Open Battle Setup": "Abrir Battle Setup",
    "Setup locked": "Setup travado",
    "Still preparing": "Ainda preparando",
    "Head": "Cabeça",
    "Cape": "Capa",
    "Boots": "Botas",
    "Main hand": "Mão principal",
    "Off hand": "Mão secundária",
    "Left accessory": "Acessório esquerdo",
    "Right accessory": "Acessório direito",
    "Potion 1": "Poção 1",
    "Potion 2": "Poção 2",
    "Tonic": "Tônico",
    "Super tonic": "Super tônico",
    "You defend the title for {team} with the winning build.": "Você defende o título por {team} com a configuração campeã.",
    "Row {row} has an unavailable action": "A linha {row} tem uma ação indisponível",
    "Rows {rows} have unavailable actions": "As linhas {rows} têm ações indisponíveis",
    "Confirmed": "Confirmado",
    "Empty": "Vazio",
    "Unarmed": "Desarmado",
    "Skills": "Habilidades",
    "Consumables per battle": "Consumíveis por batalha",
    "Tournament": "Torneio",
    "Preparation": "Preparação",
    "Back to Grind": "Voltar ao Grind",
    "Tournament teams": "Equipes do torneio",
    "Tournament arena": "Arena do torneio",
    "Bracket": "Chaveamento",
    "Next match": "Próxima luta",
    "To be decided": "A definir",
    "Tournament wagers": "Apostas do torneio",
    "Wagers": "Apostas",
    "Amount": "Valor",
    "Bet on": "Apostar em",
    "Betting closes in": "Apostas fecham em",
    "Preparing the battle…": "Preparando a batalha…",
    "Your wager": "Sua aposta",
    "on team": "no time",
    "Payout": "Retorno",
    "Winner": "Vencedor",
    "Match cancelled. Wagers refunded.": "Partida cancelada. Apostas devolvidas.",
    "Focused fighter": "Lutador em foco",
    "Press a number key to focus a fighter": "Aperte nos números do teclado para focar em um personagem",
    "Tournament unavailable.": "Torneio indisponível.",
    "Waiting for the next draw…": "Aguardando o próximo sorteio…",
    "See the champions": "Ver equipe campeã",
    "Your character was not drawn for this tournament. You can watch the teams and bet on matches.": "Seu personagem não foi sorteado para este torneio. Você pode acompanhar as equipes e apostar nas partidas.",
    "Your character": "Seu personagem",
    "Setup confirmed.": "Configuração confirmada.",
    "Clear slot": "Esvaziar posição",
    "Eligible equipment": "Equipamentos elegíveis",
    "Drag an item to a slot, or select the slot and click the item.": "Arraste para uma posição ou selecione a posição e clique no item.",
    "Courtesy consumables per battle": "Consumíveis de cortesia por batalha",
    "None": "Nenhum",
    "Tournament Gambit": "Gambit do torneio",
    "Save preparation": "Salvar preparação",
    "Lock in": "Confirmar",
    "Quarterfinals": "Quartas de final",
    "Semifinals": "Semifinais",
    "Title defense": "Defesa do título",
    "This permanently deletes your character, inventory, equipment, progression and account data.": "Isso exclui permanentemente seu personagem, inventário, equipamentos, progresso e dados da conta.",
    "Type DELETE to confirm.": "Digite DELETE para confirmar.",
    "Unable to delete account": "Não foi possível excluir a conta",
    "Tournament Champions": "Campeões do torneio",
    'You can cook:':'Você sabe cozinhar:', 'You can forge:':'Você sabe forjar:', 'You can brew:':'Você sabe preparar:', 'Roughly one resource per {time} in an empty 25-sized map. The bigger and more crowded the map, the longer it takes.':'Cerca de um recurso a cada {time} num mapa vazio de tamanho 25. Quanto maior e mais cheio o mapa, mais demora.',
    'Base cast time':'Conjuração base', 'Physical damage':'Dano físico', 'Magic damage':'Dano mágico', 'Requires':'Requer', 'Rank':'Rank', 'Active':'Ativa', 'Passive':'Passiva', 'Self':'Você', 'Ally':'Aliado', 'Foe':'Inimigo', 'Self, ally or foe':'Você, aliado ou inimigo',
    'Your shop title': 'Título da sua lojinha', 'e.g. Fresh potions!': 'ex.: Poções fresquinhas!',
    'Shown over your head in town while you have an active listing.': 'Aparece sobre sua cabeça na cidade enquanto você tiver um anúncio ativo.',
    'Shop title saved.': 'Título da lojinha salvo.', 'Shop title removed.': 'Título da lojinha removido.',
    'That shop title uses prohibited language.': 'Esse título usa linguagem proibida. Escolha outro.',
    'The shop title can have at most 40 characters.': 'O título da lojinha pode ter no máximo 40 caracteres.',
    'The shop title must be a single line of text.': 'O título da lojinha deve ter uma linha só.',
    'Unable to save the shop title.': 'Não foi possível salvar o título da lojinha.',
    "{name}'s shop": 'Loja de {name}', 'Remove seller filter': 'Remover filtro de vendedor',
    'Patch Notes': 'Notas de atualização', 'No patch notes yet.': 'Nenhuma nota de atualização ainda.',
    'Buy': 'Comprar', 'Unit price': 'Preço unitário', 'Confirm purchase?': 'Confirmar compra?',
    'Quantity': 'Quantidade', 'Total': 'Total', 'All': 'Tudo', 'Processing…': 'Processando…',
    'Inventory': 'Inventário', 'Warehouse is full': 'O armazém está cheio.',
    'Inventory is full': 'O inventário está cheio.',
    'Notifications': 'Notificações', 'Browser notifications enabled': 'Notificações do navegador ativadas',
    'Enable browser notifications': 'Ativar notificações do navegador',
    'Permission denied in browser settings.': 'Permissão negada nas configurações do navegador.',
    'Browser notifications are not configured on this server.': 'As notificações do navegador não estão configuradas neste servidor.',
    'This browser does not support push notifications.': 'Este navegador não oferece suporte a notificações push.',
    'Item actions': 'Menu de Ações', 'Use item': 'Usar item', 'Equip': 'Equipar',
    'Split stack': 'Separar pilha', 'Split {item}': 'Separar {item}', 'Split': 'Separar',
    'Quantity to split': 'Quantidade a separar',
    'Current stack: {count}. Choose how many items to move into a new stack.': 'Pilha atual: {count}. Escolha quantos itens vão para uma nova pilha.',
    'Sell': 'Vender', 'Store': 'Armazenar', 'Items for sale': 'À venda pelo mercador',
    'Items to sell': 'Itens para vender', 'Gold to receive': 'Ouro a receber',
    'Confirm sale': 'Confirmar venda', 'Sold items cannot be recovered.': 'Itens vendidos não podem ser recuperados.',
    'Remove this stack from the sale before moving it.': 'Retire esta pilha da venda antes de movê-la.',
    'Remove {item} from sale': 'Retirar {item} da venda', 'Settings': 'Configurações', 'split_stack': 'Separar pilha',
    'Inventory is full; free a slot before splitting a stack': 'O inventário está cheio. Libere um espaço para separar a pilha.',
    'Inventory space is reserved for your active crafting session': 'O espaço no inventário está reservado para a fabricação em andamento.',
    'Items are reserved for your active crafting session': 'Alguns itens estão reservados para a fabricação em andamento.',
    'This item cannot be split': 'Não é possível separar este item.',
    'Quest-only items cannot be sold': 'Itens de missão não podem ser vendidos.',
    'Quest-only items cannot be discarded': 'Itens de missão não podem ser descartados.',
    'Quest-only items cannot be split': 'Itens de missão não podem ser separados.',
    'Quest-only items cannot be stored in the Warehouse': 'Itens de missão não podem ser armazenados.',
    'Could not complete the operation due to a connection error.': 'Não foi possível realizar operação por erro de conexão',
    'You can sell up to 12 stacks at once.': 'Você pode vender até 12 pilhas de uma vez.',
    'This vendor cannot buy this item': 'Este mercador não pode comprar este item.',
    'Vendor does not buy items': 'Este mercador não compra itens.',
    'Vendor is unavailable in this town': 'O mercador não está disponível nesta cidade.',
    'Vendor transaction rejected': 'A venda foi rejeitada.',
    'Town transactions are only available in Town': 'Você precisa estar na cidade para negociar.',
    'A selected stack changed. Review the sale and try again.': 'Uma pilha selecionada mudou. Revise a venda e tente novamente.',
    'The sale total changed. Review the sale and try again.': 'O total da venda mudou. Revise a venda e tente novamente.',
    'You have reached the gold limit.': 'Você atingiu o limite de ouro.',
    'Select between 1 and 12 different stacks': 'Selecione de 1 a 12 pilhas diferentes.',
    'Storage transfer rejected': 'A transferência para o armazém foi rejeitada.',
    'Unable to move inventory item': 'Não foi possível mover o item no inventário.',
    'Unable to use item': 'Não foi possível usar o item.',
    'Unable to equip item': 'Não foi possível equipar o item.',
    'A word for the road':'Uma palavra para a jornada', 'Traveler’s tip':'Dica de viajante',
    'Change cancelled':'Alteração cancelada', 'Sending':'Enviando', 'Queued':'Na fila', 'Not applied':'Não aplicado', 'Confirming':'Confirmando', 'Sending change':'Enviando alteração', 'Change rejected':'Alteração rejeitada',
    'Waiting for a window outside combat. The current battle is unchanged.':'Aguardando uma janela fora de combate. A batalha atual não muda.',
    'Confirming the change with the server.':'Confirmando a alteração com o servidor.',

    'Status and cooldowns':'Status e recargas', 'Duration':'Duração', 'Cooldown':'Recarga', 'Until removed':'Até ser removido', 'Stacks':'Acúmulos',
    'Elemental Affinity':'Afinidade Elemental', 'Attack Element':'Elemento do Ataque', 'Neutral':'Neutro', 'Earth':'Terra', 'Water':'Água', 'Fire':'Fogo', 'Wind':'Vento', 'Holy':'Sagrado', 'Shadow':'Sombras', 'Earth Resistance':'Resistência à Terra', 'Water Resistance':'Resistência à Água', 'Fire Resistance':'Resistência ao Fogo', 'Wind Resistance':'Resistência ao Vento', 'Holy Resistance':'Resistência Sagrada', 'Shadow Resistance':'Resistência Sombria',
    "PARTY_LEADER_REQUIRED":"Somente o líder pode fazer isso.", "INVITE_ALREADY_PENDING":"Você já tem um convite pendente para este personagem.", "ALREADY_PARTY_LEADER":"Você já é o líder.", "MEMBER_LEAVING":"Este membro está saindo do grupo.", "PARTY_ACTIVITY_IN_PROGRESS":"Aguarde a viagem ou o teleporte do grupo terminar.", "Make leader":"Tornar líder", "{name} invites you to a group.":"{name} convida você para um grupo.", "PARTY_SAME_MAP_REQUIRED":"Os personagens precisam estar no mesmo mapa.", "CANDIDATE_ALREADY_IN_PARTY":"Este personagem já está em um grupo.", "CANNOT_INVITE_SELF":"Escolha outro personagem para convidar.", "PARTY_BUSY":"Aguarde o fim da batalha atual.", "QUEST_REWARD_NO_SPACE":"Libere espaço para receber a recompensa.", "INVITE_EXPIRED":"Este convite expirou.", "INVALID_PARTY_ORDER":"O grupo mudou. Tente ordenar novamente.", "AUTO_PARTY_UNAVAILABLE":"AutoParty indisponível.", "APPEARANCE_REQUIRED":"Termine de criar a aparência do personagem.", "INVALID_SAVEPOINT":"Salve uma cidade antes de teleportar.", "USE_PARTY_TELEPORT":"O líder deve iniciar o teleporte do grupo.", "equip":"Equipar item", "unequip":"Desequipar item", "use_item":"Usar item", "gambit_update":"Atualizar gambit", "gambit_activate":"Ativar gambit", "attributes":"Atualizar atributos",
    "CHARACTER":"PERSONAGEM", "GROUP":"GRUPO", "Character and group":"Personagem e grupo", "Group members":"Membros do grupo", "Group controls":"Controles do grupo", "Manual":"Manual", "Leader":"Líder", "Leaving after battle":"Saída após a batalha", "Move up":"Mover para cima", "Move down":"Mover para baixo", "Remove":"Remover", "Cancel leaving":"Cancelar saída", "Leave group":"Sair do grupo", "The leader controls stance and travel.":"O líder controla a postura e a viagem.", "Character name":"Nome do personagem", "Invite":"Convidar", "Invite to group":"Convidar para o grupo", "Waiting for a safe battle boundary":"Aguardando o fim da batalha", "Group invitation":"Convite para grupo", "Invitation pending":"Convite pendente", "Accept":"Aceitar", "Decline":"Recusar", "Reconnecting group…":"Reconectando grupo…", "Retry":"Tentar novamente", "pending":"pendente", "applied":"aplicado", "failed":"falhou", "cancelled":"cancelado", "Shared battle":"Batalha compartilhada", "Current target":"Alvo atual", "Waiting for battle events.":"Aguardando eventos da batalha.", "Shared battle log":"Registro de batalha compartilhada", "Teleporting…":"Teleportando…", "Paused during battle":"Pausado durante a batalha", "started":"iniciada", "scheduled":"agendada", "resolved":"resolvida", "fled":"fugiu", "attack":"ataque", "use skill":"usa habilidade", "target changed":"troca de alvo", "cast start":"inicia conjuração", "move":"move", "use item":"usa item", "Flee":"Fugir",
    "Wash your mouth out with soap!":"Lave sua boca com sabão!", "This character name is not allowed.":"Este nome de personagem não é permitido.",
    // Character creator
    "STR":"FOR", "LUK":"SOR", "Character preview":"Pré-visualização do personagem", "The 3D preview is not available on this device.":"A pré-visualização 3D não está disponível neste dispositivo.", "Try again":"Tentar novamente", "Drag to rotate":"Arraste para girar", "Create your look":"Crie sua aparência", "Create your character":"Crie seu personagem", "Your character now has a 3D body. Choose its look to continue playing — nothing else changes.":"Seu personagem agora tem um corpo 3D. Escolha a aparência para continuar jogando — nada mais muda.", "3–16 letters or numbers":"3–16 letras ou números", "Use 3 to 16 letters or numbers":"Use de 3 a 16 letras ou números", "Dominant hand":"Mão dominante", "Right":"Direita", "Left":"Esquerda", "Sex":"Sexo", "Male":"Masculino", "Female":"Feminino", "Height":"Altura", "(at creation)":"(na criação)", "Body":"Corpo", "Face":"Rosto", "Hair":"Cabelo", "Details":"Detalhes", "Hairstyle":"Cabelo", "Hair colour":"Cor do cabelo", "Skin tone":"Cor da pele", "Face shape":"Formato do rosto", "Nose":"Nariz", "Mouth":"Boca", "Mouth details":"Detalhes da boca", "Chest":"Peito", "Eyebrows":"Sobrancelhas", "Facial hair":"Pelos faciais", "Piercing":"Piercing", "Tattoo":"Tatuagem", "Previous":"Anterior", "Next":"Próximo", "Save look":"Salvar aparência", "Create character":"Criar personagem", "This choice is permanent":"Esta escolha é definitiva", "Your look and height cannot be changed later. Height also adjusts your attributes:":"A aparência e a altura não poderão ser alteradas depois. A altura também ajusta seus atributos:", "Keep editing":"Continuar editando", "Saving…":"Salvando…", "Name already in use":"Nome já em uso", "Could not save the character. Try again.":"Não foi possível salvar o personagem. Tente novamente.", "Could not load the character options. Reload the page to try again.":"Não foi possível carregar as opções de personagem. Recarregue a página para tentar novamente.", "Create your 3D character before playing":"Crie seu personagem 3D antes de jogar",
    "Stance":"Postura","Hunting":"Caça","Gathering":"Coleta","Traveling":"Viagem",
    "While hunting, you fight every monster you encounter, whether aggressive or not.":"Enquanto estiver caçando, você enfrentará todos os monstros que encontrar, sejam agressivos ou não.",
    "While gathering, you avoid combat whenever possible. You pass non-aggressive monsters freely, but aggressive ones may catch you if you are not fast enough. If they do, you will fight until the battle ends. This is the most efficient stance for gathering map resources.":"Enquanto coleta, você evita combates sempre que possível. Passa livremente por monstros não agressivos, mas os agressivos podem alcançá-lo se você não for rápido o bastante. Se isso acontecer, lutará até o fim da batalha. Esta é a postura mais eficiente para coletar recursos do mapa.",
    "While traveling, you avoid combat at all costs. If an aggressive monster catches you, you still try to flee every 10 seconds. Your chance of escape is higher against slower monsters. With enough Move Speed and a little luck, you can escape and continue toward your destination.":"Durante a viagem, você evita combates a todo custo. Se um monstro agressivo alcançar você, ainda tentará fugir a cada 10 segundos. Sua chance de escapar é maior contra monstros mais lentos. Com Velocidade de Movimento suficiente e um pouco de sorte, você conseguirá fugir e continuar até seu destino.",
    "Letters, parcels, and Market deliveries are waiting here.":"Cartas, encomendas e entregas do Mercado esperam aqui.","A new letter has arrived.":"Uma nova carta chegou.","Visit the Mailbox NPC in any city to read your letter.":"Visite o NPC Caixa de Correio em qualquer cidade para ler sua carta.","Don’t show this again":"Não mostrar novamente","Go to Mailbox":"Ir para a Caixa de Correio","Mail delivery":"Entrega de correspondência","Sound":"Som","General":"Geral","Effects":"Efeitos","Music":"Música","Only one city can be saved in at a time. Clicking your saved city teleports you there. If you are in battle, you will try to escape first and teleport afterward. If you die, you will respawn in your saved city.":"Só é possível salvar em uma cidade por vez. Clicar na cidade salva teletransportará você para lá. Se estiver em batalha, você tentará fugir primeiro e, em seguida, será teletransportado. Em caso de morte, você renascerá na cidade salva.","Saved here — click to teleport here":"Salvo aqui — clique para se teletransportar para cá","Gold":"Ouro","Soul Tokens":"Tokens de Alma","Request respec":"Solicitar reset","Reset all six attributes to 5 and refund spent points for 600 Soul Tokens?":"Redefinir os seis atributos para 5 e devolver os pontos gastos por 600 Soul Tokens?","Confirm respec":"Confirmar reset","Cancel":"Cancelar","Working...":"Processando...","Not enough Soul Tokens.":"Tokens de Alma insuficientes.","MDEF":"Defesa Mágica","Move Speed":"Velocidade de Movimento","Attack":"Ataque","Magic ATK":"Ataque Mágico","Cast Time Reduction":"Redução do Tempo de Conjuração","Accuracy":"Precisão","Critical Chance":"Chance Crítica","Attack Speed":"Velocidade de Ataque","Max HP":"HP Máximo","Max SP":"SP Máximo","Evasion":"Esquiva","Defense":"Defesa","atk":"Ataque","matk":"Ataque Mágico","mdefPercent":"Defesa Mágica","def":"Defesa","hp":"HP Máximo","sp":"SP Máximo","accuracy":"Precisão","criticalPercent":"Chance Crítica","atkSpeed":"Velocidade de Ataque","castTimeReduction":"Redução do Tempo de Conjuração","evasion":"Esquiva","defense":"Defesa","str":"FOR","agi":"AGI","dex":"DES","vit":"VIT","int":"INT","luk":"SOR","Ok I'll be back":"Já volto","[Handle items]":"[Entregar itens]","Thank you.":"Obrigado.","Language":"Idioma","Loading…":"Carregando…","Professions":"Profissões","Quests":"Missões",
    "Active Quests":"Missões Ativas","Completed":"Concluídas","Rewards":"Recompensas","Character XP":"XP de Personagem",
    "Turn in":"Entregar","Abandon":"Abandonar","No completed quests.":"Nenhuma missão concluída.","Deadline:":"Prazo:","Given by":"Recebida de",
    "Português (Brasil)":"Português (Brasil)","English (US)":"Inglês (EUA)","Delete account":"Excluir conta",
    "Cooking":"Culinária","Level":"Nível","XP":"XP","Close":"Fechar",
    "Bows reduce precision by a half":"Arcos reduzem a precisão pela metade","Can also be equipped in the off hand, where its weapon ATK is halved":"Também pode ser equipada na mão secundária, onde o ATK da arma cai pela metade",
    "Discard items":"Descartar itens","Are you sure you want to discard these items?":"Tem certeza de que deseja se desfazer destes itens?","Are you sure you want to discard this item?":"Tem certeza de que deseja se desfazer deste item?","This cannot be undone.":"Esta ação não pode ser desfeita.","Unable to discard item":"Não foi possível descartar o item","Inventory stack not found; reload and retry":"Pilha não encontrada; recarregue e tente novamente",
    "Alchemy":"Alquimia","Blacksmith":"Ferreiro","Refinement":"Refinamento","Potions":"Poções","Tonics":"Tônicos","Super Tonics":"Super Tônicos",
    "Brew a potion":"Preparar uma poção","I want to brew a potion":"Quero preparar uma poção","Craft equipment":"Fabricar equipamento","Refine equipment":"Refinar equipamento",
    "Page":"Página", "Default Gambit":"Gambit padrão",
    "AutoParty is paused until you reach a grind map.":"O AutoParty fica pausado até você chegar a um mapa de grind.",
    "Automatic combat rules let your character act without manual commands.":"Regras automáticas de combate permitem que seu personagem aja sem comandos manuais.", "Each line combines a condition and action; higher lines have priority.":"Cada linha combina uma condição e uma ação; as linhas de cima têm prioridade.", "Available pages:":"Páginas disponíveis:", "Edit lines and activate a page for combat.":"Edite as linhas e ative uma página para o combate.",
    "Cash Shop":"Loja de ST", "Permanent account upgrades and character services":"Melhorias permanentes para a conta e serviços para o personagem", "Inventory expansion":"Expandir inventário", "Warehouse expansion":"Expandir armazém", "Gambit page":"Página de Gambit", "Add 5 inventory slots to your account.":"Adicione 5 espaços de inventário à sua conta.", "Add 5 warehouse slots to your account.":"Adicione 5 espaços de armazém à sua conta.", "Add one Gambit page to your account.":"Adicione uma página de Gambit à sua conta.", "pages":"páginas", "Maximum reached":"Limite atingido", "Change name":"Trocar nome", "Choose a new name for your character.":"Escolha um novo nome para seu personagem.", "Stylist":"Estilista", "Change your hairstyle and hair colour.":"Altere seu cabelo e a cor do cabelo.", "New name":"Novo nome", "After purchase":"Após a compra", "Confirm purchase":"Confirmar compra", "Purchase completed":"Compra concluída", "Purchase failed. Please try again.":"Não foi possível concluir a compra. Tente novamente.", "Not enough Soul Tokens":"Soul Tokens insuficientes", "Expansion limit reached":"Limite de expansão atingido", "Character name already in use":"Esse nome já está em uso", "Name is unchanged":"O nome não foi alterado", "Appearance is unchanged":"A aparência não foi alterada", "PROHIBITED_CHARACTER_NAME":"O nome contém linguagem proibida", "Character name must be 3-16 alphanumeric characters":"O nome deve ter de 3 a 16 letras ou números", "Invalid character appearance":"Aparência inválida", "Emblems":"Emblemas", "Pre-Alpha Troop":"Tropa do Pré-Alpha", "Idle Lords Pre-Alpha":"Pré-Alpha do Idle Lords", "No emblem":"Sem emblema", "Select emblem":"Selecionar emblema", "Emblem selection failed":"Não foi possível selecionar o emblema",
    "slots":"espaços", "Double-click to withdraw · Drag to Inventory to withdraw":"Clique duas vezes para retirar · Arraste para o inventário para retirar",
    "Available":"Disponível","Missing ingredients":"Faltam ingredientes","Not enough inventory space":"Espaço insuficiente no inventário",
    "Start crafting":"Começar fabricação","Craft":"Fabricar","Refine":"Refinar","Select equipment":"Selecionar equipamento",
    "Bliss Stone":"Pedra da Bem-Aventurança","Divine Shard":"Fragmento Divino","Use Divine Shard":"Usar Fragmento Divino",
    "Chance":"Chance","Failure effect":"Efeito da falha","Current refinement":"Refinamento atual","Next refinement":"Próximo refinamento",
    "Current stats":"Atributos atuais","Stat gain":"Ganho de atributo","Confirm refinement":"Confirmar refino","Confirm attempt":"Confirmar tentativa","Confirm refinement attempt?":"Confirmar tentativa de refino?","Refinement succeeded":"Refino concluído","Refinement failed":"Falha no refino","Equipment destroyed":"Equipamento destruído","Confirm":"Confirmar","The equipment and current refinement level will be preserved if this attempt fails.":"O equipamento e o nível de refino atual serão preservados se esta tentativa falhar.","The equipment will survive failure but lose one refinement level.":"O equipamento sobreviverá à falha, mas perderá um nível de refino.","Not enough Bliss Stones":"Pedras da Bem-Aventurança insuficientes",
    "Not enough Divine Shards":"Fragmentos Divinos insuficientes",
    "Another crafting session is already active. Return to the NPC who started it to cancel it":"Já há outra fabricação em andamento. Volte ao NPC que a iniciou para cancelá-la.","Equipment will be destroyed on failure":"O equipamento será destruído em caso de falha",
    "No failure at this chance":"Não há falha com esta chance",
    "The Bliss Stone is lost; equipment refinement stays unchanged":"A Pedra da Bem-Aventurança é perdida; o refino do equipamento permanece igual",
    "The Bliss Stone and Divine Shard are lost; refinement stays unchanged":"A Pedra da Bem-Aventurança e o Fragmento Divino são perdidos; o refino permanece igual",
    "The Bliss Stone is lost; refinement resets to +0":"A Pedra da Bem-Aventurança é perdida; o refino volta a +0",
    "The Bliss Stone and Divine Shard are lost; refinement decreases by one":"A Pedra da Bem-Aventurança e o Fragmento Divino são perdidos; o refino diminui em um nível",
    "The equipment is destroyed":"O equipamento é destruído",
    "Quest · Offer":"Missão · Oferta","Quest · Complete":"Missão · Concluída","Quest · In Progress":"Missão · Em andamento",
    "Talk":"Conversar","Continue":"Continuar","Offer the five tears":"Entregar as cinco lágrimas","I will help.":"Eu vou ajudar.",
    "Why do you need them?":"Por que você precisa delas?","Not now.":"Agora não.","I am going to help.":"Vou ajudar.",
    "The forest is growing weak. I need five of the ancient’s tears. Will you help?":"A floresta está enfraquecendo. Preciso de cinco lágrimas do ancião. Você me ajudará?",
    "The Flaming Treant is bound to the old forest. Its tears carry the memory of the land. Five will be enough.":"O Treant Flamejante está ligado à floresta ancestral. Suas lágrimas guardam a memória desta terra. Cinco serão suficientes.",
    "You honored the forest. Take these boots; may they guide you safely.":"Você honrou a floresta. Fique com estas botas; que elas guiem seus passos em segurança.",
    "I trade in useful remedies and supplies. Take what you need.":"Troco remédios e suprimentos úteis. Pegue o que precisar.",
    "Good steel, sound temper, precise work. What can I do for your equipment?":"Aço de qualidade, têmpera firme e trabalho preciso. Como posso ajudar seu equipamento?",
    "Aruandê, traveler. The forest has many gifts, and many stories still to tell.":"Aruandê, viajante. A floresta guarda muitos presentes e histórias.",
    "Aruandê, traveler. What brings you to Kwaiouá-Taba?":"Aruandê, viajante. O que traz você a Kwaiouá-Taba?",
    "I would like to brew a potion.":"Quero preparar uma poção.","I came to ask about the forest.":"Vim perguntar sobre a floresta.",
    "Nothing for now.":"Nada por enquanto","I'd like to cook":"Quero cozinhar","COOK":"COZINHAR","UNCLE PHILLIP'S KITCHEN":"COZINHA DO TIO PHILLIP",
    "You can only sleep in town.":"Você só pode dormir na cidade.","You can only do that in town.":"Você só pode fazer isso na cidade.","Unknown command.":"Comando desconhecido.","{name} declined the invite.":"{name} recusou o convite.","{name} did not answer the invite.":"{name} não respondeu ao convite.","The character is already in a group.":"O personagem já está em um grupo.","offline":"offline","Town":"Cidade","Map":"Mapa","Arena":"Arena","Character":"Personagem","Miss":"Errou","The arena needs WebGL, which this browser cannot provide.":"A arena precisa de WebGL, que este navegador não oferece.",
    "monster drop":"item de monstro","deliver items":"entregar itens","kill monster":"derrotar monstro","objective":"objetivo","Type":"Tipo","Effect":"Efeito","Equipment":"Equipamento","Monster Part":"Parte de Monstro","Material":"Material","Consumable":"Consumível","Item":"Item"
  },
  'en-US': { 'A word for the road':'A word for the road', 'You can cook:':'You can cook:', 'You can forge:':'You can forge:', 'You can brew:':'You can brew:', 'Roughly one resource per {time} in an empty 25-sized map. The bigger and more crowded the map, the longer it takes.':'Roughly one resource per {time} in an empty 25-sized map. The bigger and more crowded the map, the longer it takes.', 'Traveler’s tip':'Traveler’s tip',"PARTY_LEADER_REQUIRED":"Only the leader can do this.", "INVITE_ALREADY_PENDING":"You already have a pending invitation for this character.", "ALREADY_PARTY_LEADER":"You are already the leader.", "MEMBER_LEAVING":"This member is leaving the group.", "PARTY_ACTIVITY_IN_PROGRESS":"Wait for the group trip or teleport to finish.", "Make leader":"Make leader", "{name} invites you to a group.":"{name} invites you to a group.", "PARTY_SAME_MAP_REQUIRED":"Both characters must be on the same map.", "CANDIDATE_ALREADY_IN_PARTY":"This character already belongs to a group.", "CANNOT_INVITE_SELF":"Choose another character to invite.", "PARTY_BUSY":"Wait for the current battle to finish.", "QUEST_REWARD_NO_SPACE":"Free up space to receive your reward.", "INVITE_EXPIRED":"This invitation has expired.", "INVALID_PARTY_ORDER":"Group membership changed. Try ordering again.", "AUTO_PARTY_UNAVAILABLE":"AutoParty is unavailable.", "APPEARANCE_REQUIRED":"Finish creating your character appearance first.", "INVALID_SAVEPOINT":"Save a town before teleporting.", "USE_PARTY_TELEPORT":"The leader must start the group teleport.", "equip":"Equip item", "unequip":"Unequip item", "use_item":"Use item", "gambit_update":"Update gambit", "gambit_activate":"Activate gambit", "attributes":"Update attributes"}
};

@Injectable({ providedIn: 'root' })
export class LocaleService {
  readonly locale = signal<GameLocale>(this.readSavedLocale());

  private readSavedLocale(): GameLocale {
    try { return localStorage.getItem('nanommo.locale') === 'pt-BR' ? 'pt-BR' : 'en-US'; }
    catch { return 'en-US'; }
  }

  setLocale(locale: GameLocale): void {
    this.locale.set(locale);
    try { localStorage.setItem('nanommo.locale', locale); } catch { /* Storage may be disabled by browser policy. */ }
  }

  t(text: string | null | undefined): string {
    if (!text) return '';
    return TRANSLATIONS[this.locale()]?.[text] ?? text;
  }

  journalText(message: string): string {
    const splitPrefix = 'Inventory split failed: ';
    if (this.locale() === 'en-US' || !message.startsWith(splitPrefix)) return message;
    const reason = message.slice(splitPrefix.length);
    const range = reason.match(/^Split quantity must be between 1 and (\d+)$/);
    return 'Não foi possível separar a pilha. ' +
      (range ? `Escolha uma quantidade entre 1 e ${range[1]}.` : this.t(reason));
  }

  localized(record: any, field: string, fallback?: string): string {
    const locale = this.locale();
    const fieldValue = record?.[field];
    const value = fieldValue?.locales?.[locale]
      ?? record?.locales?.[locale]?.[field]
      ?? record?.[field + 'Locales']?.[locale]
      ?? (typeof fieldValue === 'string' ? fieldValue : undefined)
      ?? fallback
      ?? '';
    return typeof value === 'string' ? value : '';
  }
}
