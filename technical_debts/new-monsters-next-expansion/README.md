# Monstros novos para a próxima expansão

**Status:** adiado por decisão do Thiago (2026-12-23). Nenhum entra nesta versão.
**Por quê:** cada monstro novo custa achar e preparar asset 3D. A progressão dos níveis 1 a 50 precisa se sustentar com os monstros de hoje.

## Prontos, faltando só mapa (modelo 3D e drops existem)
| Monstro | Papel previsto |
|---|---|
| Dune Raider (23) | Patrulha: agressivo, forte, à distância |
| Mirage Stalker (45) | Fica invisível com HP baixo; pede invisibilidade e revelação |
| Cinder Golem (70) | Patrulha lenta com Rage |

## Ainda sem asset
| Ideia | Papel | Quem cobre hoje |
|---|---|---|
| Zumbi | Lento e forte; o vômito dá Slow + Poison | Ninguém; ver Mapinguari abaixo |
| Silenciador | Frágil, bate forte, silencia | Moonleaf Arcanist |
| Lobo de nível 30 | Alcateia rápida | Dire Wolf com Raid |

## Patrulhas (desenho inicial, 2026-12-23)
Decisão do Thiago: patrulha é sempre **monstro novo**. O Mudflat Crocodile não muda, porque já é bom farm de carne e couro.

**O que é:** agressivo, forte demais para o nível do mapa, lento. Aparece em 5% dos encontros. Ensina a fugir e dá valor à bota. Funciona só com dado de mapa (`presenceRate`), sem código novo.

| Patrulha | Onde | Números iniciais | Comportamento |
|---|---|---|---|
| **Stonehide Tusker**, javali com couro de pedra | Menace Hills 1 e 2 (jogador 10+) | Nível 15; velocidade de fuga 45; ATK ~75, HP ~1.600 (o Dire Wolf tem 44 e 591) | Só ataca. Fugir: 81% sem bota no nível 10, 99% com bota T1 |
| **Mapinguari**, o gigante fedorento da mata | Kwaiouá Forest 3 e Iporá Beach 3 (jogador 27+) | Nível 34; velocidade 60; bate forte e devagar | Primeira ação: fedor com 80% de chance de Slow + Poison. Com bota T2, fugir vai de 99% para ~19% depois do Slow. Ocupa o papel do zumbi |
| **Cinder Golem** (modelo pronto) | A definir, 60+ | Refazer: o `moveSpd` de hoje (104) é rápido demais | `atacar`, depois `Rage` |

**Junto com elas:**
- Botão na Coleta: "Tentar fugir se me pegarem". Hoje quem é pego coletando luta até o fim; só a Viagem tenta fugir.
- Drops próprios, para enfrentar a patrulha valer a pena, sem competir com o Crocodile.
- Decidir modelo 3D, efeitos e som; medir com o simulador antes de fixar os números.

## Como deixar barato depois
O comportamento fica em dados: habilidade no catálogo, linha no gambit do monstro, status e receita visual que já existem. O motor não deve conferir o id do monstro (hoje a Silk Prey confere `mon_giantspider`). Assim, um monstro novo é catálogo, mapa e modelo, sem código de batalha.
