# Entrega 3: Maestria 20, Dagger, Staff e duas condições (design)

**Objetivo:** cada ponto de maestria abre uma decisão no Gambit, e as skills novas chegam enquanto o jogador ainda está subindo de nível.

Suas árvores e regras estão como você desenhou. O que é ideia minha está marcado com **[proposta]**. Custos de SP são ponto de partida para você ajustar.

## 1. Curva da maestria [proposta]
Hoje a maestria 10 só chega entre os níveis **42 e 49** do personagem. Com a curva que eu tinha sugerido antes (123 mil de XP), as skills novas ficariam para depois do 50. Nova curva, com 37.987 de XP até o 20 (o 5 não muda):

| Maestria | Horas caçando | Nível do personagem |
|---|---|---|
| 5 | 2 a 7h | 13 a 16 |
| 10 | 10 a 26h | 22 a 32 |
| 15 | 23 a 68h | 39 a 49 |
| 20 | 42 a 85h | 49 em diante |

- Quase não muda o ritmo de XP até o 50 (até 3% mais rápido na mediana).
- A Espada é a mais lenta em todas as faixas; Greatsword e Espada ainda não chegam ao 20 no nível 50.
- **Quem já joga fica travado no nível de hoje.** O XP guardado é convertido para o mesmo ponto da régua nova: maestria 10 vira 8.037, o começo exato da 10. Quem está no meio de um nível mantém a mesma porcentagem.
- **No nível máximo do servidor, a maestria para de ganhar XP** e a tela mostra "Nível máximo" em vez de "19012/0". Quando o limite subir, todos partem do mesmo ponto.

## 2. Duas condições por linha
- O editor ganha o botão **"E"**: até 2 condições por linha. Uma só continua igual a hoje.
- Duas condições sobre o inimigo valem para o **mesmo** inimigo.
- Condições novas **[proposta]**: "Inimigo está conjurando", "Não consigo atacar" e "2 ou mais inimigos colados em mim".
- Exemplo: `Inimigo com 3 Freeze` **E** `HP do inimigo > 30%` → Blizzard.

## 3. Dagger
```
Double Strike 5 ─5→ Blink Strike 5 ─┬3→ Shadow Step 5 ─3→ Venom Blade 5
                                    └3→ Steal 4 ─┬3→ Throatchaser 3
                                                 └3→ Sand in the Eyes 3
```
São 30 pontos. Assassino completo gasta 18; ladrão completo, 18. Ninguém leva tudo com 20.

- **Blink Strike:** recarga 30/25/20/15/10s, SP 10/20/30/40/50 (seus números). Sem poção de SP, a Dagger perde de 0 a 20% de XP; com ela, empata ou passa de hoje. Escolher o nível da skill no Gambit passa a importar.
- **Shadow Step:** invisível por 3/6/9/12/15s. Não ataca nem usa skill, mas usa poções. Afasta-se do alvo até a borda. Sozinho, o monstro fica parado; em grupo, ele troca de alvo. SP 20/25/30/35/40, recarga de 60s contada do fim.
  - Dano em área acerta e revela. Veneno e Burn continuam tirando HP, sem revelar.
  - **[proposta]** O primeiro golpe ao sair é crítico garantido: vira defesa e ataque.
- **Venom Blade:** gasta 1 **Deadly Poison** e envenena a arma por 5 minutos. Cada golpe tem 30% de chance de causar 10/18/26/34/42 de dano a cada 5s, por 30s.
  - Deadly Poison também funciona sozinho, usado no inimigo (dano do nível 1). Craft de Alchemy: 4 Herbs + 2 Viper Fangs rendem 10, ~79g cada. O Venom Sac que eu tinha sugerido vale 13.500g; ficaria caro demais.
- **Steal:** 2/3/4/5% + 1% a cada 20 de vantagem em velocidade, teto de 10%. Recarga 90/80/70/60s (medido em 2026-12-23: com 60/50/40/30s o rank 4 somava 13 a 17% de ouro/h, acima do teto de 10%), uma vez por monstro. Não pega equipamento nem essência, e não mexe no drop normal. O item roubado é seu se você não morrer, mesmo que o monstro fuja.
  - O item é sorteado com a mesma raridade do drop, para não virar fábrica de item raro.
- **Throatchaser:** 40/55/70% de Silence por 5s. **Sand in the Eyes:** 40/55/70% de Blind (-40 de precisão) por 6s. 40 SP cada, recarga de 20s.

## 4. Staff
```
Fire Ball 5 ─5→ Fire Blast 5 ─┬5→ Blink 2
                              ├5→ Fire Wall 4
                              └1→ Ice Bolt 5 ─5→ Frost Heart 5 ─5→ Blizzard 4
```
São 30 pontos. Gelo completo gasta 20; fogo completo, 16.

- **Fire Ball e Fire Blast:** como estão, com o nerf da fundação na Fire Ball.
- **Ice Bolt:** dano de Water e 1 Freeze por acerto (menos velocidade e ataque, até 3), que dura **15s** cada um (decidido em 23/12/2026; o Ice Bolt dos monstros segue com 5s). Cast um pouco menor que o da Fire Ball; mesmo SP, dano menor (0,6 × MATK + 15 por nível).
- **Blink:** vai para a célula livre mais longe dos inimigos. Cast 0, recarga **30/20s**, 30 SP.
- **Fire Wall:** parede 1×3 na sua frente. Quem encosta toma dano e é empurrado 2 células; vale também para quem já está colado em você.
  - Dura **8/9/10/11s**, recarga **40s**. Dano 0,2 × MATK + 10 por nível. Cast de 3s, SP 40/50/60/70.
  - No protótipo, cada parede empurra 2 a 3 vezes. Não segura quem ataca de longe.
- **Frost Heart:** você se envolve num bloco de gelo, imune a todo dano por **4/6/8/10/12s**. Completamente parado: não age, não anda, não bebe poção. As recargas continuam rodando.
  - Cast 0, SP 20/25/30/35/40, recarga 60s.
  - **[proposta]** Também não pode ser empurrado nem puxado. Veneno e Burn não tiram HP, mas o tempo deles corre.
  - No 37, com ele no 3, as mortes caem de 9 para 5 por hora. No 45, com ele no 4, de 4 para 1.
- **Blizzard:** a primeira skill canalizada. Nevasca 3×3 em volta do alvo por **10s**, com uma explosão **a cada 2 ticks** (10 no total). Dentro dela, -25% de ataque, CTR e movimento.
  - Dano por explosão: **0,6 × MATK + 72 por nível**. SP **500/550/600/650**, cobrado no início e perdido se ela for interrompida; recarga 60s. É a skill mais cara, acima da Fire Blast (500), que não muda.
  - A área fica parada no chão: quem sai dela para de tomar dano.
  - Stun, silence, empurrão e puxão interrompem. **[decidido pelo usuário em 23/12/2026]** O Gambit não interrompe: a nevasca é uma ação como qualquer outra. Quando uma ação começa (ataque, cast, qualquer uma), o Gambit para de ler as linhas e espera ela terminar. Uma linha acima (ex.: `HP < 30% → Blink`, ou a de poção) só age depois da última explosão.
- **Fogo derrete [decidido pelo usuário em 23/12/2026]:** cada Freeze no alvo quando a Fire Ball acerta aumenta o dano dela em 10% (1 = +10%, 2 = +20%, 3 = +30%), e todos somem.

**A Blizzard compensa?** Só em 2 alvos ou mais por pelo menos 5s. Dano por SP, personagem 45 (MATK 360), com a Fire Ball valendo 1:

| Nível | Explosão | SP | 1 alvo 4s | 1 alvo 5s | 2 alvos 4s | 2 alvos 5s | 2 alvos 10s | 3 alvos 5s | 3 alvos 10s |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 288 | 500 | 0,30 | 0,37 | 0,59 | 0,74 | 1,5 | 1,1 | 2,2 |
| 2 | 360 | 550 | 0,34 | 0,42 | 0,67 | 0,84 | 1,7 | 1,3 | 2,5 |
| 3 | 432 | 600 | 0,37 | 0,46 | 0,74 | 0,93 | 1,9 | 1,4 | 2,8 |
| 4 | 504 | 650 | 0,40 | 0,50 | 0,80 | **1,0** | **2,0** | 1,5 | 3,0 |

Um alvo preso pelos 10s inteiros também empata, mas isso quase nunca acontece: na caça, só 4 a 5 das 10 explosões acertam.

| Um mago 45 contra | Sem Blizzard | Com Blizzard |
|---|---|---|
| 2 Rootbound Brutes | 37s | 17s |
| Flaming Treant + Ranger | 92s | 57s |
| Ranger + Viper | 55s | 52s |

O Ranger ataca de longe e não fica na área: contra ele, a nevasca é desperdício. Caçando sozinho em Kwaiouá 7, no 49, o XP vai de ~25 para ~30 mil por hora, com 1 a 3 mortes a mais.

## 5. O mago solo: STR no capacete (sua ideia)
A roupa de mago não muda. **O capacete pesado passa a pedir só 7 / 14 / 26 / 38 de STR**, contra 9 / 30 / 60 / 90 da armadura e do escudo. Cada refino dá +3 de DEF, então um capacete T2 +5 (24 de DEF) defende mais que uma armadura T2 sem refino (18).

| Staff com o resto de mago | Sem capacete pesado | Capacete +5 | Capacete +7 |
|---|---|---|---|
| Nível 20, Wastelands 0, fogo | 17 mortes/h | 8 | 4 |
| Nível 28, Caetê 7, fogo | 21 mortes/h | 4 | 5 |
| Nível 28, Caetê 7, gelo | 17 mortes/h | 4 | — |

- Sem refino, o capacete quase não ajuda (20 mortes no 28). O refino é que segura: já é a corrida do gear.
- A capa pesada pede o mesmo que o capacete, até você mudar o papel dela. Armadura de couro e colar ficam para depois.

## 6. Pegadinhas novas
- **Rootbound Brute (29):** se você some com Shadow Step, ele não consegue atacar e usa Rage. Sai do nosso combinado, sem código extra.
- **Aramaian Warden (55), Reveal [proposta]:** se não consegue atacar, revela invisíveis em 3×3 em volta dele. É a sua "Revelação", num monstro que hoje só ataca. Quem fugiu para longe escapa.
- **Flaming Treant (38) passa a ser Fire:** toma metade do dano de fogo e 50% a mais de gelo. Combina com a quest de "apagar" o sofrimento dele. Em Caetê 3, no 37, a build de gelo faz 23 mil de XP/h com 5 mortes; a de fogo, 14 mil com 12.

## Por baixo
- O motor já avalia várias condições; só o editor e a validação limitam a uma.
- Peças novas: invisibilidade, chão em chamas e skill canalizada. Necromancer, Bow e outras entregas reaproveitam.
- Batalhas já geradas não mudam. Cada skill e status sai com efeito visual, ícone e texto nos dois idiomas. A tela da árvore passa a mostrar ramos, **só com ícones**: a primeira skill centralizada no topo, a árvore simétrica abaixo com linhas ligando as skills, e nome e rank só ao passar o mouse.

## Situação
Aprovado em 23/12/2026, com os números da Blizzard acima. As skills da Dagger ainda não foram simuladas; o plano mede antes de fechar.
