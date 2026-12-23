# Entrega 2: monstros com comportamento (design)

**Objetivo:** cada monstro ensina uma resposta nova no Gambit, do nível 7 ao 41, e o mapa leva o jogador a alternar norte e sul. Sem monstro novo, sem mexer em coleta, sem migration.

## O que cada um passa a fazer
- **Mudcrawler (7), Sticky Mud:** cada golpe tem 50% de chance de tirar 10 de Attack Speed por 10s; acumula até 5. Como ele bate a cada 7s, na prática fica em 1 ou 2.
- **Dire Wolf (9):** em Menace Hills 3, quem chega na raid é outro Dire Wolf. Mesmos 5%.
- **Giant Spider (22), Silk Snare:** ao ser acertada de 2 ou mais células, 20% de chance de puxar você para o lado dela, no máximo uma vez a cada 10s. Substitui a Silk Prey.
- **Venom Viper (25), Greater Poison:** ao levar golpe corpo a corpo, 15% de chance de aplicar 30 de dano a cada 5s por 30s. Substitui o Poison Sting. O Antídoto cura e protege dos dois venenos.
- **Bandit (25), fuga:** com HP abaixo de **10%**, prepara a fuga por 4s, uma vez por luta. Stun, silence ou empurrão cancelam. No fim, vale a mesma conta de velocidade da sua fuga: ~35% de chance contra nível 27 com bota T2.
- Se ele escapa, você não ganha nada dele (XP, item, quest). Aprovado.
- **Kwaiouá Ranger (33):** mesma fuga, abaixo de **15%**.
- Os 4s foram medidos com equipamento bom demais. Medido de novo no nível 27 com T2 (2.000 a 3.000 lutas por arma): a preparação fica em **8s (16 ticks)**, a mesma para o Ranger. Em 16 ticks o Bandit morre durante a preparação em 69% das vezes com Dagger, 63% com Espada e 68% com Greatsword (meta 40 a 70%). Com 14 ou 15 ticks a Greatsword fica em 36%; com 8 ticks ninguém passa de 15%. Também: Bow 55%, Rod 43%, Staff 100%.
- **Rootbound Brute (29):** `atacar`, depois `Rage`, com a regra que você descreveu. O Rage limpa o disarm e gasta quase todo o SP, então na prática é uma vez por luta.
- **Flaming Treant (38), Flaming Pound: "lento, mas se te pega você não sai".** Quando acerta, dá Burn **e** um Slow forte (-70 de velocidade, contra -50 do Slow comum), os dois por 25s. A velocidade dele não muda (81).
  - **Chance: 30%** por golpe (hoje 20%). Ele chega em você e bate pela primeira vez entre 8s e 16s; em três golpes, pega 66% dos jogadores. Dá tempo de fugir se decidir cedo.
  - Nível 36 com bota T3: 91% de chance de fugir antes do Slow, 9% depois.
  - Em grupo, a fuga hoje ignora o Slow da luta. Passa a contar.
- **Moonleaf Arcanist (41), Moonhush:** conjura por 2s e tem 50% de chance de silenciar por 5s; recarga de 20s. Se o conjurador for interrompido, falha.

## Equipamento: nível e STR (sua ideia)
**Nível mínimo:** T2 no 18, T3 no 35, T4 no 50 (hoje 8, 15 e 22). Combina com os drops: T2 cai de monstros do 18 em diante e T3 do 31 em diante. E o Market deixa de furar as passagens.

**STR mínimo na roupa pesada** (capacete, armadura e capa físicos, e escudo). Medi o Staff, que é quem mais ganha:

| Nível e mapa | Roupa de mago | Pesada de graça (hoje) | Pesada com STR 9 / 30 / 60 |
|---|---|---|---|
| 20, Wastelands 0 | 16 mortes/h | 1 morte/h | 5 mortes/h, 16% menos XP |
| 28, Caetê 7 | 22 mortes/h | nenhuma | 1 morte/h, 4% menos XP |
| 37, Caetê 3 | 11 mortes/h | nenhuma | 1 morte/h, 20% menos XP |

- **Você está certo:** hoje a roupa pesada é melhor para o mago em tudo.
- **14 / 24 / 37 pesa pouco:** no 30 custa 19 dos 145 pontos, e o Staff não perdeu XP. Fica **T1 = 9, T2 = 30, T3 = 60, T4 = 90**. As armas físicas passam disso na distribuição normal.
- **Só o STR não resolve:** mesmo pagando, a pesada continua melhor. Decisão do Thiago: a roupa de mago **não muda**. O mago que caça sozinho investe em STR, ou só no capacete.
- **Capacete pesado pede bem menos STR: 7 / 14 / 26 / 38.** Cada refino dá +3 de DEF fixo, então um capacete refinado segura bem. A capa pesada pede o mesmo que o capacete por enquanto: o papel dela vai mudar numa entrega futura, junto com armadura de couro e colar.

**O que acarreta:**
- Vale só o STR base, sem bônus de item, para uma peça não liberar outra.
- Quem já está vestido continua vestido; a regra vale ao equipar.
- No respec do Oracle, as peças pesadas (no máximo 4) vão para a mochila. Sem espaço para todas, o respec não acontece, não cobra Soul Tokens e avisa quantos espaços faltam. O resto continua vestido.
- Híbridos e Rod de roupa pesada perdem um pouco de dano.
- Receitas de T2 e T3 que pedem peça de Dune Raider ou Mirage Stalker são impossíveis hoje, porque eles não estão em nenhum mapa. Troco pela peça de um monstro da mesma faixa.
- A quest do nível 35 dá uma bota T2; passa a dar uma T3.

## Poção com nível mínimo
Bandit no 11: com poção pequena **ninguém de arma física vence**. Com a média, todas vencem, mas gastam de 11 a 22 por luta (420 a 860g) para ganhar ~155g. A simulação deixava comprar sem limite.
- **Pequena no 1, média no 13, grande no 30**. Vale para HP e SP.
- O nível 15 passa a levar ~4h55. XP dos níveis 10 a 14 recalibrado para 1.700, 1.950, 2.350, 3.100 e 3.900: o 15 volta a **4h02**.

## A rota nova: o monstro forte é recorrente e o mapa seguinte é mais difícil
Só muda quem aparece em cada mapa. "Mortes" são por hora, caçando sem parar.

**1. Green Grounds (1 a 8).**

**PASSAGEM: Gods Bridge.** Bandit **35%**, Crocodile 65%.
- Até o 12, todas as armas morrem 11 vezes ou mais. No 13, com poção média, as físicas param de morrer.

**2. Menace Hills (8 a 13).** Não muda.

**PASSAGEM: Wastelands 0.** Giant Carapanã **35%**, Ridgebreaker 35%, Needleback 30%.
- No 17, com T1, Dagger, Greatsword, Bow e Rod ainda morrem de 6 a 9 vezes; Espada e Escudo aguenta, gastando muito. No 20, com T2, as físicas não morrem.

**3. Desce: Iporá (13 a 18).**
- Iporá 0: Scorpion 45%, Bandit 35%, Crocodile 20%.
- Iporá 1: Bandit 45%, Saltfang Crab 35%, Scorpion 20%. **É aqui que começa a cair T2**, a chave para voltar e passar em Wastelands.

**4. Sobe: Wastelands (18 a 27).**
- Wastelands 1: Bandit 50%, Carapanã 40%, Needleback 10%.
- Wastelands 2: Brute 35%, Carapanã 35%, Bandit 20%, Ridgebreaker 10%.

**PASSAGEM: Kwaiouá 0 e 2** (entrada da floresta).
- Kwaiouá 0: Brute **45%**, Viper 20%, Ranger 20%, Spider 15%.
- Kwaiouá 2: Brute **55%**, Spider 25%, Viper 20%.
- *(2026-12-23, medido no fim da entrega: era Brute 40 / Viper 25 e Brute 40 / Spider 35 / Viper 25. Com Antídoto, o nível 17 passava: Greatsword 3,97 mortes por hora no 0, e só o Bow acima de 4 no 2.)*
- No 17, com T1, mata quase todas as armas de 5 a 11 vezes. No 20, com T2, quase não mata as físicas, mas gasta ~25% mais poção que Wastelands 0.

**5. Desce: Kwaiouá 1, Caetê 7 e Caetê 4 (27 a 33).** Kwaiouá 1: Brute 45%, Ranger 25%, Viper 20%, Spider 10%. Os Caetês não mudam.

**XP (2026-12-23):** Rootbound Brute paga 750 (era 649) e Flaming Treant 975 (era 885). Sem isso, os níveis 35 a 45 ficavam de 10 a 14% mais lentos que antes; o limite era 10%.

## Lacuna do 30 ao 45
- **Achei um buraco na rota:** Kwaiouá 4 (nível 29) só se alcança por mapas de 45 a 70. Ninguém chega lá no nível certo.
- **Kwaiouá 6 vira o mapa do 33:** Brute 35%, Ranger 35%, Giant Mantis 30%. Fica ao lado de Kwaiouá 0 e de Taba.
- **PASSAGEM: Caetê 5 (36).** Flaming Treant **35%**, Ranger 35%, Brute 30%. É a lição do Slow. No 30 não mata as físicas, mas gasta de 40 a 65% mais poção que Caetê 4: aqui a trava é o custo.
- **Caetê 3 (39):** Moonleaf Arcanist 40%, Treant 35%, Ranger 25%. A lição do silence. Mais difícil que Caetê 5; o Staff morre ~13 vezes.
- **Kwaiouá 7 (42):** não muda.
- **Kwaiouá 4 vira o mapa do 45**, com os monstros que hoje estão no 6. Fica na porta de Kwaiouá 5 (50) e das ruínas.

## O que você precisa saber
- **Crocodile fica mais raro no sul:** 65% na ponte, 20% em Iporá 0 e nenhum em Iporá 1. Kwaiouá 3 segue intacto, com 70%, como farm de carne e couro.
- **Seda:** a Spider cai em Kwaiouá 0 e 1; Kwaiouá 2 vira o lugar dela.
- **Kwaiouá 3 é um desvio** sem passagem até o Caetê 4. Deixei assim para não estragar o farm e as Herbs do Antídoto.
- **Os itens da coleta não mudam**, mas coletar nas passagens fica mais perigoso.
- **O Staff morre em quase todos os mapas do 13 ao 30** (16 a 31 vezes por hora com roupa de mago). Fica para a entrega 3.
- Em Kwaiouá 2, no 17, morrem Greatsword (11 por hora), Bow (6) e Rod (9). Dagger e Espada e Escudo passam, gastando muito.
  *(2026-12-23, com os pesos novos e Antídoto: Bow 6,3 por hora, Dagger 4,1, Greatsword 3,3, Espada e Escudo nenhuma.)*
- As habilidades novas ainda não foram simuladas; o plano mede antes de fechar.

## Fica de fora
- Patrulhas: já desenhadas no débito (Stonehide Tusker, Mapinguari e Cinder Golem), com o botão de tentar fugir na Coleta.
- Saltfang Crab com Slow: ele é passivo. A lição ficou com o Flaming Treant.

## Por baixo
- As reações ficam em dados, sem conferir o id do monstro; as essências vão reaproveitar isso. Batalhas já geradas não mudam.
- Cada skill e status novo sai com efeito visual, ícone e texto nos dois idiomas.
- No fim, meço de novo os níveis 7 a 45. Os mapas do 20 em diante ficam mais duros de propósito; se o ritmo cair mais de 10%, ajusto o XP dos monstros da rota.

## Situação
Aprovado em 23/12/2026. A chance de 30% da Flaming Pound é recomendação minha, a pedido dele.
