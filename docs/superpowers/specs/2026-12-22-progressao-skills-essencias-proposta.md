# Progressão, skills e essências: proposta para discussão

**Status:** rascunho de brainstorming (2026-12-22). Nada aprovado, nada implementado.
Marcação: **[seu]** veio dos rabiscos do Thiago; **[proposta]** é ideia minha, para aceitar, mudar ou jogar fora.

> **Atualização (2026-12-23), depois da conversa:** a fundação está em `2026-12-23-fundacao-progressao-design.md`, que substitui as seções 2.2 e 2.3 e os tempos da seção 1 (cajado e arco estavam errados na simulação antiga).
> Decidido: pão = 1 trigo; coleta não muda; nível 5 em ~10 min, 10 em ~1h, 15 em ~4h; Lifesteal fora da Dagger; Giant Mosquito vira **Giant Carapanã**; respec grátis de maestria junto com as árvores novas.
> Para a etapa de monstros: barreiras que façam o jogador alternar entre norte e sul, atravessáveis por builds de começo forte. Hoje elas não existem.

## 1. O que o jogo faz hoje

Medido no motor real (`simulateBattleV2Solo`), 4 armas (adaga, espada de duas mãos, arco, cajado), lutas em sequência.

| Achado | Número | Efeito no seu plano |
|---|---|---|
| Nível 5 chega rápido demais | 2 a 4 min (182 XP no total; um Slime paga 14) | A meta é 2h |
| Personagem novo não toma poção sozinho | Em 6h: 112 a 142 mortes | O gambit inicial usa uma condição aposentada (`self_hp_below_percent`). Dura até o jogador abrir e salvar a página |
| Quatro monstros nunca usam a habilidade | Venom Viper, Bandit, Dire Wolf, Bone Knight | Mesma causa. **Hoje nenhum monstro envenena nem rouba** |
| Green Grounds 0 é o mapa que mais dá gold | ~22 a 28 mil/h no NPC; Wastelands 1 dá ~4 mil/h | O núcleo raro do Slime cai a 2% (os outros raros, 0,1 a 0,2%). Ninguém sente falta de dinheiro |
| Antídoto não compensa | Custa 350g; o veneno da Viper tira ~150 HP no total | Uma poção grande (450 HP) custa 90g. Ignorar o veneno é o certo |
| Green Grounds 1 paga menos XP que o 0 | Thornsprout (nv 6) dá 15 XP; o Mutant Bee (nv 5) dá 112 | O jogador que avança é punido |
| Maestria 20 é inalcançável | ~2.000h pela fórmula atual (maestria 10: ~33h) | Precisa de curva nova do 11 ao 20 |

O bug das condições está em `technical_debts/retired-gambit-conditions-in-data/`, aberto desde 17/11. **É o primeiro passo de tudo:** sem ele, veneno, bandido e a lição das poções não existem.

**Limites da medição:** poções infinitas, equipamento simplificado, sem party, sem essências. A adaga foi simulada com uma só.

## 2. Progressão

### 2.1 Suas faixas cabem no mundo atual [proposta]

Não é preciso mapa novo: os níveis recomendados já quase coincidem. Se as cores forem de um mapa que você está desenhando, a tabela vira só referência.

| Faixa | Mapas atuais | O jogador aprende | O que muda |
|---|---|---|---|
| Iniciais (1+) | Green Grounds 0, 3 | Comer | Field Bat deixa de ser agressivo; trigo já existe nos dois |
| Iniciais 2 (5+) | Green Grounds 1, 2, 4, 5 | Vender, comprar poção, cozinhar | Mutant Bee passivo; óleo em todos; pão = 1 trigo + 1 óleo; XP do Thornsprout 15 → ~110 |
| Amarelos (10+) | Menace Hills 0–2, Gods Bridge | Fugir | Primeira patrulha; coleta de bronze e **madeira** (hoje madeira só cai de monstro) |
| Amarelos 2 (15+) | Menace Hills 3, Iporá 0–1 | Antídoto no gambit | Sand Scorpion envenena; couro e seda; leite e amora |
| Pastel (20+) | Wastelands 0 (lento e forte), Kwaiouá 0–3 (rápido e agressivo) | Escolher o mapa pela build | Giant Spider já é rápida (82) |
| Pastel 2 (25+) | Wastelands 1–2, Kwaiouá 4 | Guardar skill para o fim | Bandits fogem; coleta como está |
| Laranja (30+) | Caetê 3, 4, 5, 7, Kwaiouá 6–7 | Montar gambit de resposta | Brute com Rage; Moonleaf Arcanist que silencia |

**Nenhum monstro novo nesta versão** [decisão do Thiago]. Dune Raider, Mirage Stalker, Cinder Golem, zumbi, silenciador e lobo de nível 30 ficam para a próxima expansão: `technical_debts/new-monsters-next-expansion/`.

### 2.2 Ritmo

| Marco | Hoje (com poção) | Meta | Medido com a curva proposta |
|---|---|---|---|
| Nível 5 | 2–4 min | 2h **[seu]** | 1,7–2,8h |
| Nível 10 | 0,9–2,6h | 8h | 4,4–11h |
| Nível 15 | 2,6–10h | 20h | 12–25h (a adaga não chegou em 22h) |
| Nível 20 | 4–17h | 40h | não medido |
| Nível 30 | 7h a 20h+ | 110h | não medido |

- XP para subir, níveis 1 a 4: **600, 1.300, 2.550, 4.320**. O nível 2 chega em ~10 min: 2h sem nenhuma recompensa espantaria jogador novo.
- Quem já tem personagem mantém o nível. A curva do 30 em diante também precisa subir, senão 30→45 vira o trecho mais rápido do jogo.
- O cajado sobe 2 a 3 vezes mais rápido que a adaga, gastando ~150 poções/h contra ~45. Vale decidir se isso é identidade ou desequilíbrio.

### 2.3 Fazer cada lição doer na medida

- **Dinheiro:** núcleo raro do Slime de 2% para 0,2%. Aí vender para comprar poção vira necessidade, como você quer no nível 5.
- **Veneno [proposta]:** tirar 2% do HP máximo a cada 5s por 30s (12% no total), para ser forte em qualquer nível. Antídoto de 350g para ~60g, com cooldown próprio: hoje ele trava a poção de HP por 10s.
- **AutoFeed [seu]:** destrava ao cozinhar o primeiro pão. Quem já usa continua com ele.
- **Fuga [seu]:** a fórmula atual já entrega as fantasias, só ajustando a velocidade do monstro:

| Situação | Chance de escapar |
|---|---|
| Patrulha lenta (vel. 45), nível 10 sem bota / com bota T1 | 81% / 99% |
| Pastel rápido (vel. 110), nível 20 sem bota / com bota T2 | 16% / 29% |
| Monstro lento (vel. 60), nível 25 com bota T2, antes de te pegar | 99% |
| O mesmo monstro depois de aplicar Slow | 19% |
| Lobo (vel. 130), nível 30 com bota T3 | 36% |

- **Auto-flee:** na Coleta, hoje, quem é pego luta até o fim; só Viagem tenta fugir. Para a sua ideia do zumbi existir, a Coleta precisa de um botão **"Tentar fugir se me pegarem"**. **[proposta]**

### 2.4 Cada lição com os monstros de hoje

| Lição | Quem ensina | O que muda nele |
|---|---|---|
| Primeiro debuff (7+) | Mudcrawler | Sticky Mud (2.5) |
| Primeiro agressivo (8+) | Dire Wolf | Nada; volta a usar Enraged Strike |
| Fugir do lento e forte (jogador 10+) | **Mudflat Crocodile** (nível 12, agressivo) como patrulha | Proposta: 5% dos encontros em Menace Hills 1 e 2, mapas de nível 10. Velocidade de fuga 36, a menor entre os candidatos vistos. O Sand Scorpion (nível 14) não serve: na fuga vale `moveSpd` 61, não os 48 da arena, e ele traria veneno cedo demais. Só dado de mapa |
| **Raid** (14+) | Dire Wolf em Menace Hills 3 | Quem chega passa a ser **outro Dire Wolf**, não o Field Bat. Mesmos 5%, mesmo mapa |
| Veneno e antídoto (14+) | Sand Scorpion | Poison Sting próprio (fundação) |
| Lento, mas se te pega você não sai (18+) | Saltfang Crab | Primeira ação: 80% de chance de Slow |
| Distância (22+) | Venom Viper e Giant Spider | Seção 2.5 |
| Guardar skill para o fim (25+) | Bandit | Foge com HP < 15% |
| Desarmar pode ser má ideia (29+) | Rootbound Brute | Rage quando não consegue atacar: desarmado **ou** com o alvo invisível |
| Silence (41+) | Moonleaf Arcanist | Ganha uma skill que silencia; o status já existe |

**Raid não é habilidade:** é um mecanismo do jogo (`2026-12-22-raids-design.md`), elemento surpresa de 5%, um mapa por raid. Nada aqui cria outra forma de chamar monstro.

Simulação do segundo lobo (60 lutas por caso, HP cheio): no nível 14, recomendado do mapa, todas as armas vencem 100% com poção, gastando 0 a 4. Sem poção, adaga, arco e cajado quase sempre perdem. No nível 10 com poção, só o Rod perde mais da metade (43% de vitórias). É exceção à regra de o ajudante ser mais fraco que o principal, a confirmar com o Thiago.

### 2.5 Viper, aranha e Mudcrawler [Viper: ideia do Thiago; Silk Snare aprovada por ele; Mudcrawler é proposta]

As duas já dividem Kwaiouá Forest 0, 1 e 2 (Viper 50–60%, Giant Spider 30–40%).

- **Venom Viper pune quem encosta:** ao levar golpe corpo a corpo, 15% de chance de aplicar **Greater Poison** (30 de dano a cada 5s por 30s, ~40% do HP de quem tem pouca VIT no nível 25). O antídoto cura os dois venenos. Substitui o Poison Sting dela.
- **Giant Spider pune quem fica longe: Silk Snare** (passiva, no lugar de Silk Prey, com o ícone dela). Ao ser acertada a 2 ou mais células, 20% de chance de puxar o atacante para a célula ao lado; no máximo uma vez a cada 10s. Não cancela o cast em andamento e não aplica mais nada. Resposta do arco: Violent Shot, que empurra de volta. Dá ao cajado a fragilidade que falta.
- **Mudcrawler herda a lentidão cumulativa: Sticky Mud** (passiva). Cada golpe que acerta tem 50% de chance de tirar 10 de Attack Speed por 10s, até 5 vezes. Mesmos números e mesma regra do Web Pack; a chance sobe de 10% para 50% porque ele bate a cada 7s, contra 3s da aranha. O status ganha nome e ícone de lama. Afeta o ritmo dos níveis 7 a 14: medir junto com a etapa.
- As duas pedem a mesma peça de motor (reagir ao ser atingido), que várias essências também usam.

## 3. Skills

### 3.1 Suas árvores fecham a conta

As três somam **30 pontos cada** (a Dagger, sem Lifesteal; com ele, 33). Com 20 pontos, um ramo completo custa quase exatamente tudo:

- **Rod:** curandeiro completo 20, necromante completo 20.
- **Staff:** gelo completo 20 (com Fire Blast 1); fogo + Blink 16, sobram 4.
- **Dagger:** ladrão completo 20; assassino 18, sobram 2.

Então: **tirar o Lifesteal da Dagger** é o certo, e **30 pontos por árvore, ramo de até 20** vira a regra das outras cinco.

**Maestria 11 a 20:** manter 1–10 como está; cada nível seguinte custa 8.000 XP, +500 por nível (total 123.652). No ritmo medido: maestria 15 em ~100h, 20 em ~190h.

### 3.2 O princípio

Gambit é divertido quando a linha tem um *se*. Cada skill nova deve ser uma destas quatro coisas; dano puro fica só no primeiro nó.

- **Preparar:** cria uma condição (Freeze, Bleed, Mark).
- **Cobrar:** rende mais se a condição existe.
- **Responder:** anula algo do inimigo (Dispel, Null Rune, Reveal).
- **Arriscar:** troca segurança por poder (Madness, Blood Rage).

Duas mudanças no editor multiplicam tudo isso:

1. **Duas condições por linha (E).** O motor já avalia várias; só a validação e o editor limitam a uma. "Inimigo congelado **e** HP < 30% → Execute" é onde nasce a build.
2. **Condições novas:** inimigo conjurando; 2+ inimigos em volta; não consigo atacar; tenho alma guardada.

### 3.3 "Se não consigo atacar, faço a próxima linha" [seu]

Dá para voltar à sua ideia. O Brute dava Rage sempre porque ataque e skill rodam em **duas filas paralelas**: um `always → attack` em cima nunca segura a skill de baixo.

- **Monstros [recomendado]:** passam a ler uma lista só, em ordem. Atacar, andar até o alvo ou esperar o golpe conta como "consegui"; desarmado ou sem enxergar o alvo, desce para a próxima linha. Nos demais monstros a linha de ataque já é a última, então a leitura dá no mesmo; muda só o Brute, que volta a ser `attack` / `Rage`.
- **Jogadores:** continuam com duas filas. Se mudasse para eles, toda página com `attack` acima de uma skill pararia de usar a skill. Eles ganham a condição "não consigo atacar".

### 3.4 Rod

```
Light of Heaven 5 ─1→ Light Wisp 5
   ├─ Wisp 3 + LoH 5 → Dispel 2 ─2→ Savior's Martyr 3 ─2→ Life Blow 5
   └─ Wisp 5 + LoH 5 → Madness 5 ─3→ Necromastery 2 ─2→ Necromancer 3
```

- **Dispel:** em aliado tira debuffs; em inimigo tira buffs (Rage, reflexos). É a resposta ao Enrage. O nível 2 lança mais rápido.
- **Savior's Martyr:** cura todos os aliados; 12/16/20% do HP máximo. **[proposta]** O nome pede um preço: custa 10% do seu HP.
- **Life Blow:** revive com 20 a 60% do HP; cast de 8s a 4s.
- **Madness:** com −5 de DEF, o dano físico sobe só ~4%, e o Rod causa dano **mágico**, que ignora DEF: solo, você só perderia. **[proposta]** −4 DEF **e** −3 pontos de MDEF por nível (no 5: ~+15% de dano dos dois tipos); custo de −3 DEF por inimigo afetado. Regras da aura como você escreveu.
- **Necromastery:** dispara na morte do inimigo, instantânea, antes de a luta acabar. O motor já faz isso com a Fairy. +5 MATK e +5 MDEF por alma.
- **Necromancer:** 40% dos stats, configurável em um campo só. **[proposta]** O servo atrai inimigos por ser o mais próximo, então protege o mago; o HP dele não regenera entre lutas; não invoca alma mais de 5 níveis acima do dono.

### 3.5 Dagger

```
Double Strike 5 ─5→ Blink Strike 5 ─┬3→ Shadow Step 5 ─3→ Venom Blade 5
                                    └3→ Steal 4 ─┬3→ Throatchaser 3
                                                 └3→ Sand in the Eyes 3
```

- **Blink Strike:** CD 30→10s, SP 10→50 (hoje 50→20s, sem custo).
- **Shadow Step:** 15s sem atacar pode piorar a skill ao subir. O gambit já deixa escolher o nível usado, então o jogador decide entre 3s e 15s. **[proposta]** Ao sair da invisibilidade, o próximo golpe é crítico garantido: vira ataque e defesa. O cooldown precisa ser maior que a duração. Skill em área ainda acerta e revela.
- **Venom Blade:** consome 1 **Deadly Poison** (tônico de Alchemy: 4 Herbs + 1 Venom Sac) e envenena a arma por 60s. Dá demanda a um raro do Sand Scorpion.
- **Steal:** 2/3/4/5% + 1% a cada 20 de vantagem em velocidade, teto de 10%. CD 60→30s, uma vez por monstro. Nunca equipamento nem essência.
- **Sand in the Eyes:** Blind, −40 de precisão por 6s; chance 40/55/70%.
- **Throatchaser:** Silence por 5s; mesmas chances. Cancela cast.

### 3.6 Staff

```
Fire Ball 5 ─5→ Fire Blast 5 ─┬5→ Blink 2
                              ├5→ Fire Wall 4
                              └1→ Ice Bolt 5 ─5→ Frost Heart 5 ─→ Freezing Field 4
```

- **Fire Wall:** 3 células entre você e o alvo por 8s; quem cruza toma dano e Burn. Monstro lento sofre mais: combina com Ice Bolt.
- **Ice Bolt:** dano de Water + 1 Freeze (acumula até 3, já existe).
- **Frost Heart [proposta, você não descreveu]:** aura de 30s; quem te bate de perto ganha 1 Freeze. Com 3, fica congelado por 2s.
- **Freezing Field:** 5×5 em volta do mago, canalizado por até 6s. Dano dobrado em quem está com 3 Freeze. Stun ou empurrão interrompem.
- **Blink:** salta para a célula livre mais distante. Linha típica: "inimigo a 0 de distância → Blink".
- Fogo derrete: Fire Ball em alvo congelado remove o Freeze e causa +30%. Preparar e cobrar na mesma árvore.

### 3.7 Bow, Sword e Greatsword [proposta]

```
BOW    Fearless Focus 5 ─5→ Violent Shot 5 ─┬3→ Concentration 3 ─2→ Arrow Rain 5
                                            └3→ Pinning Shot 4 ─3→ Hunter's Mark 3 ─2→ Piercing Shot 5

SWORD  Swordsmanship 5 ─5→ Power Strike 5 ─┬3→ Riposte 4 ─3→ Rupture 5
                                           └3→ Sunder 4 ─3→ Execute 4 ─2→ Rally 3

GREATSWORD  Brutality 5 ─5→ Heavy Swing 5 ─┬5→ Whirlwind 5 ─3→ Earthbreaker 4
                                           └3→ Blood Rage 5 ─3→ Last Stand 2 ─2→ Reaper 4
```

| Skill | O que faz | Para que serve |
|---|---|---|
| Concentration **[seu]** | +3/4/5 DEX e AGI na party por 5 min; revela invisíveis em 3×3; 50/100/150 SP | Suporte, contra Mirage Stalker |
| Arrow Rain | Área 3×3 à distância | Alcateia |
| Pinning Shot | Prende no lugar por 2–5s; ainda ataca se você estiver perto | Segurar quem foge |
| Hunter's Mark | Alvo marcado toma +8/12/16% de todos | Party foca o marcado |
| Piercing Shot | Atravessa a linha; +10% por célula de distância | Premia Violent Shot |
| Riposte | Por 8s, cada ataque básico que errar você devolve | Contra monstro rápido |
| Rupture | Consome os Bleeds do alvo e causa tudo de uma vez | Cobra Swordsmanship |
| Sunder | −DEF por 10s | Contra Sentinel e Warden |
| Execute | Até 3× o dano em alvo com HP < 20% | A lição do Bandit |
| Rally | Party: +ATK por 15s após você matar | Ritmo em party |
| Whirlwind | 3 golpes em 3×3 durante 3s; não pode ser empurrado | Limpar grupo |
| Earthbreaker | Stun de 2s em 3×3; cancela casts | Resposta |
| Blood Rage | Quanto menos HP, mais ataque; toma +15% de dano | Risco |
| Last Stand | Uma vez por luta, segura com 1 HP por 3/5s | Janela para a poção |
| Reaper | Dano alto; se matar, cura 15% do HP | Prêmio do risco |

### 3.8 Shield e Rune [proposta]

```
SHIELD  Shield Bash 5 ─5→ War Cry 5 ─┬3→ Provoke 3 ─3→ Guardian Link 4 ─3→ Bulwark 3
                                     └3→ Spiked Shield 5 ─3→ Shield Throw 5

RUNE    Arcane Dynamo 5 ─5→ Magic Barrier 5 ─┬3→ Null Rune 3 ─2→ Mana Burn 4
                                             ├3→ Elemental Infusion 4 ─3→ Runic Echo 4
                                             └5→ Time Rune 5
```

| Skill | O que faz |
|---|---|
| Provoke | Inimigos em 3×3 miram em você por 4/6/8s. Primeiro jeito de um tanque existir |
| Guardian Link | Você recebe 10–40% do dano de um aliado |
| Bulwark | Imune a Stun e empurrão por 4/6/8s |
| Spiked Shield | Devolve parte do dano físico |
| Shield Throw | Dano à distância que cancela cast |
| **Null Rune** | A sua BKB: imune a dano mágico, Silence e debuffs por 4/6/8s; CD 60s. Pune o silenciador |
| Mana Burn | Queima SP do inimigo e causa dano igual |
| Elemental Infusion | Dá um elemento à arma por 60s (o motor já suporta arma encantada) |
| Runic Echo | 10–40% de chance de a próxima skill sair duas vezes |
| Time Rune | Reduz em 2–10s os cooldowns correntes |

## 4. Essências

### 4.1 Regras

- **Um encaixe por equipamento**, e cada essência só entra em um tipo de peça **[seu]**. A mesma essência não acumula.
- Encaixe permanente: trocar destrói a antiga. Refino que quebra a peça leva a essência junto, o que torna o +9 uma decisão de verdade.
- **Chance:** 0,01% em Slime e Field Bat, 0,04% nos demais. Dá ~50 a 70h caçando no mapa certo (poucos dias de idle). Vendável no Market; não pode ser roubada.
- Quase todas em %, para a essência de nível 1 ainda ter comprador no nível 50.
- **Não precisa de migration:** cabe no `instanceData` da peça, como o refino.
- **Nome:** já existe um item comum "Wraith Essence". Renomear para "Wraith Shroud" antes.

### 4.2 As 32

"★" = o monstro já faz isso hoje, ou fará com o bug corrigido. As outras derivam de stat ou tema dele.

| Peça | Monstro | Efeito |
|---|---|---|
| **Arma** | Giant Carapanã | **Lifesteal: 3% do dano básico vira HP** (o monstro ganha o mesmo) |
| | Mutant Bee ★ | A cada 15s, o próximo golpe desarma por 2s |
| | Dire Wolf ★ | HP < 30%: +20% de ATK |
| | Sand Scorpion | 8% de chance de Poison |
| | Giant Mantis | Crítico causa +20% |
| | Flaming Treant ★ | 10% de chance de Burn |
| | Sacred Forest Guardian ★ | Primeiro golpe da luta: 2× e 50% de Bleed |
| | Cinder Golem | A arma vira Fire |
| **Cabeça** | Slime ★ | +10% MDEF, mas +5% de dano corpo a corpo recebido |
| | Gravelhorn | Primeiro golpe depois de andar 3 células: +60% |
| | Rootbound Brute ★ | Ao ser desarmado, Rage por 5s |
| | Kwaiouá Ranger | +2% de dano por célula de distância |
| | Moonleaf Arcanist | 6% de chance de a skill não gastar SP |
| **Corpo** | Thornsprout | Devolve 5% do dano corpo a corpo; −5 de velocidade |
| | Ridgebreaker | Não pode ser empurrado; +6 DEF |
| | Aramaian Warden | +12 DEF; dobra com HP > 80% |
| | Bone Knight ★ | **Skill ativa:** Regenerate, cura 10%; CD 30s |
| **Escudo** | Mudflat Crocodile | −30% de dano de críticos |
| | Saltfang Crab | −20% de dano de Fire; +8 DEF |
| | Ruins Guardian ★ | Cada skill inimiga em você: +5 ATK e DEF, até 5× |
| | Broken Sentinel ★ | Desarmado: devolve 30% do dano físico por 6s |
| **Runa** | Wailing Wraith ★ | **Skill ativa:** Ice Bolt nível 1, com qualquer arma |
| **Capa** | Needleback Stalker | 10% de chance de revidar com espinho (40% ATK) |
| | Mirage Stalker | HP < 25%: invisível por 3s, uma vez por luta |
| | Arcane Wisp ★ | **Skill ativa:** Magic Reflection; CD 45s |
| **Botas** | Mudcrawler | Imune a Slow |
| | Dune Raider | +12 de velocidade |
| **Acessório** | Field Bat | Enxerga invisíveis ao lado; +5 de evasão |
| | Giant Spider | Quem te acerta de longe tem 10% de chance de ser puxado até você |
| | Venom Viper | Quem te acerta corpo a corpo tem 10% de chance de pegar Greater Poison |
| | Bandit ★ | 1% por golpe de roubar uma parte comum |
| | Unicorn ★ | Cada skill inimiga em você: +8 MATK, até 5× |

As três **skills ativas** são as mais importantes: ocupam uma linha de gambit e fazem armas diferentes jogarem diferente. Combinações que já surgem: Viper + Scorpion + Venom Blade; Bone Knight + Last Stand; Mudcrawler para coletar em mapa de zumbi.

## 5. Ordem sugerida

São vários projetos. Muitas ideias dependem das mesmas peças de motor, então a ordem importa.

| # | Entrega | Peça de motor | Destrava |
|---|---|---|---|
| 1 | **Fundação:** corrigir condições aposentadas, curva de XP, economia inicial, pão, veneno | — | Níveis 1 a 15 |
| 2 | **Monstros com comportamento:** lista em ordem, patrulha, Raid do lobo, Bandit que foge, aranha, Viper, Rage | Prioridade; fuga de monstro | Níveis 10 a 30 |
| 3 | **Maestria 20 + Dagger e Staff**, 2 condições por linha | Invisibilidade; zonas no chão | Mirage Stalker, Reveal |
| 4 | **Essências** (as passivas simples primeiro) | Gatilhos em golpe | Lifesteal, mercado |
| 5 | **Rod e lobos** | Unidade que entra no meio da luta; auras | Necromancer, alcateia |
| 6 | **Bow, Sword, Greatsword, Shield, Rune** | Provocar | Tanque em party |

Cada skill e status novo leva junto o seu efeito visual (regra do `VISUAL_EFFECTS.md`), e toda regra nova do motor precisa de versão, para batalhas já geradas repetirem igual.

## 6. Em aberto

1. As cores dos mapas são um desenho novo ou uma leitura do mundo atual?
2. Personagens existentes: só a curva nova dali em diante, ou alguma compensação?
3. Frost Heart: a aura proposta é o que você imaginou?
