# Fundação da progressão (níveis 1 a 15): design

**Status:** aprovado pelo Thiago em 2026-12-23. Nada implementado ainda.
**Vem de:** `2026-12-22-progressao-skills-essencias-proposta.md` (banco de ideias). Onde os dois divergem, vale este.
**Marcação:** [T] decisão do Thiago; [C] escolha minha, para ele conferir.

## Por quê

O começo do jogo deve ser rápido e cheio de descobertas: a progressão inicial é de **conhecimento**, e o grind vem depois [T]. Hoje o ritmo é irregular, a poção automática não funciona, o dinheiro sobra e o veneno não existe. Nenhuma lição chega na hora.

## Metas

| Nível | Tempo caçando (mediana das 6 armas) | O jogador aprende |
|---|---|---|
| 5 | ~10 min | Comer; coletar trigo; fazer pão; AutoFeed |
| 10 | ~1h | As poções iniciais acabam: vender partes, comprar poção |
| 15 | ~4h | Monstros agressivos e fuga (10+); veneno e antídoto (14+) |

**Fora deste projeto:** skills novas, essências, monstros novos, patrulhas, monstro que foge, barreiras entre norte e sul, preço e consumo de SP, distribuição de coleta.
**Seria um fracasso se:** alguém perdesse nível; o novato ficasse preso em grind antes do 10; o Rod ficasse sem causar dano no começo.

## O que muda

### 1. Condições de gambit aposentadas voltam a funcionar
- `self_hp_below_percent`, `self_sp_below_percent` e `foe_hp_below_percent` viram `self_hp` / `self_sp` / `foe_hp` com `{comparator:'lt', unit:'percent', value}`.
- Os dados são corrigidos na origem: gambit inicial (`character.service.ts`) e as 5 linhas em `monsters.json`: Dire Wolf, Venom Viper, Bandit, Bone Knight e a fuga do Kwaiouá Ranger, que continua desligada até a etapa de monstros.
- Páginas antigas já salvas são convertidas **ao serem lidas** pela API, por uma função única em `packages/shared`, usada em solo, party, torneio e no editor (substitui `migrateLegacyLine`). Sem migration.
- Efeito colateral aceito: esses monstros voltam a usar a habilidade.

### 2. Curva de XP [T]
Só os níveis 1 a 14 mudam em `char_xp_curve.json`. Do 15 em diante, nada.

| Nível | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Hoje | 17 | 25 | 40 | 100 | 300 | 500 | 1000 | 1800 | 3000 | 5000 | 6000 | 7000 | 9000 | 9350 |
| Novo | 45 | 95 | 145 | 195 | 470 | 725 | 915 | 1075 | 1445 | 1700 | 1950 | 2350 | 3100 | 3900 |

- Todos mantêm o nível [T]. O XP guardado é o do nível atual, então nada precisa ser convertido; quem já tiver mais do que o novo custo sobe na próxima vitória.
- Os campos derivados do arquivo (acumulado e estimativas) são recalculados.
- Thornsprout: 15 → **110 XP**.

### 3. Economia e monstros do começo
- Núcleo raro do Slime (`part_slime_rare`): 2% → **0,2%**, como os outros raros.
- Field Bat e Mutant Bee deixam de ser agressivos. Os primeiros agressivos ficam em Green Grounds 2 (Dire Wolf) e Menace Hills.
- Pão continua 1 trigo [T]. Nenhuma coleta muda [T].

### 4. AutoFeed se conquista
- Ligar exige ter cozinhado qualquer comida (`cookingXp > 0`). O servidor recusa com mensagem clara; o botão aparece travado com a dica "Cozinhe um pão para destravar".
- Hoje o AutoFeed não tem trava, então personagens antigos podem estar com ele ligado sem nunca ter cozinhado. Para esses, ele continua ligado; a trava vale para quem for ligar daqui em diante. [C]

### 5. Veneno e antídoto
- **Veneno do Sand Scorpion: 55 de dano a cada 5s, por 30s (330 no total), valor absoluto** [T]. Passa do HP inteiro de um personagem de nível 14 com pouca VIT (313 de HP); quem investe em VIT (547) sente ~60%. Defesa mágica reduz, como hoje.
  - Nota de 2026-12-23, decisão do Thiago em 23/12/2026: antídoto continua 60g e 3 min; veneno forte o bastante para o antídoto ser praticamente obrigatório perto do nível do monstro; medido: sem tratar, o veneno tira mais que os 313 de HP de um nível 14 com pouca VIT; o da loja poupa de ~710 a ~1.070 g/h líquidos na rota nova (dano 13: perdia de 111 a 212).
- O dano e a duração vêm de campos novos no efeito da skill; sem eles vale a fórmula antiga, então batalhas já geradas não mudam.
- **O Sand Scorpion é quem ensina o antídoto** [T]: usa um Poison Sting próprio quando o alvo não está envenenado (50% de chance, cooldown de 10s). No simulador, envenena 5 das 6 armas mais de 100 vezes por hora; o cajado, só ~10, porque mata antes do contato.
- **Venom Viper** volta a usar o Poison Sting que já tem, sem outra mudança aqui. O Greater Poison é da etapa de monstros.
- **Antídoto vira tônico** [T]: compartilha o cooldown com os tônicos, não com as poções. O próprio cooldown continua 10s. [C]
- **Imunidade a veneno por 3 min depois de tomar** [T]. Status com efeito visual próprio, que continua entre as lutas. Medido nas 4 armas físicas, em três cenários dos níveis 14 a 17 (gold por hora, só em poções poupadas):

| Imunidade | Antídotos/h | Poupa/h | Preço em que empata |
|---|---|---|---|
| Nenhuma | ~45 | ~400 | ~10g |
| 2 min | ~12 | ~680 | ~54g |
| **3 min** | **~10** | **~760** | **~72g** |
| 4 min | ~9 | ~795 | ~88g |
| 5 min | ~8 | ~840 | ~105g |

  Com 3 min, o da loja (60g) compensa por pouco e o fabricado (~31g em ingredientes) compensa bem: sobra espaço para o alquimista vender entre 35 e 55g. Preço das poções não muda.
- **Craft de Alchemy rende 10** [T], com os mesmos ingredientes: 2 Herbs + 1 Venom Sac. Entra o campo `outputQuantity` na receita (padrão 1), respeitado no espaço da mochila, na entrega, no aviso e na tela.
- **Loja: 350g → 60g** [T]. O NPC compra por 20g, e vender os 10 (200g) rende menos que vender a parte da Viper (260g): sem lucro infinito. Fabricar sai por cerca de metade do preço da loja, então a receita vale a pena.
  - Nota de 2026-12-23: um antídoto fabricado é recomprado pelo NPC por 5g, pela regra de item fabricado (50g por lote de 10); só o comprado na loja volta por 20g.
- No torneio, o antídoto passa a contar no limite de tônicos.

### 6. Cajado e Rod
- O golpe normal dos dois passa a ser **físico** (ATK contra DEF), alcance 0, sem bônus [T]. Vale em solo, party e torneio.
- **Fire Ball:** 80% do MATK + 20 por nível (hoje 100% + 30). O multiplicador é um campo novo no motor, com padrão 1, para batalhas já geradas não mudarem. Fire Blast não muda.
- **Light Wisp** passa a exigir Light of Heaven **1** (hoje 5) [T]. Dispel e Madness, que exigirão também LoH 5, chegam com as skills novas, junto com o suporte a duas exigências.

### 7. Giant Mosquito → Giant Carapanã [T]
Só o nome visível, no monstro, nas partes e nas descrições. Os ids internos e os registros históricos de recompensa não mudam.

### 8. Dicas na hora certa [T]
Quatro avisos curtos, cada um aparece uma vez: primeira fome, poções abaixo de 10, primeiro agressivo durante a coleta e primeiro envenenamento. Cada um diz o que houve e onde resolver. Português falado e inglês. É a peça que mais transforma "10 minutos" em "10 minutos de descobertas"; se preferir sem, sai sem afetar o resto.

## Reset de maestria [T]

Não é uma funcionalidade: é uma migration na entrega das **árvores novas**, que zera os pontos gastos de todos e preserva XP e nível de maestria. Já houve duas iguais (`1796000000000`, para todos, e `1800900000000`, só do Rod). Nada aqui.

## Abordagens consideradas

1. **Dados + conversão na leitura (escolhida).** Quase tudo é catálogo; sem migration.
2. **Traduzir as condições antigas dentro do motor.** Menos lugares para tocar, mas ressuscita de vez um formato aposentado de propósito.
3. **Migration que reescreve as páginas salvas.** Deixa o banco limpo, mas exige um corte cuidadoso em produção para o mesmo resultado.

Para o ritmo, segurar o jogador com muito mais XP (nível 5 em 2h) foi descartado pelo Thiago.

## Tempos esperados (minutos, só caçando)

| Nível | Adaga | Espada+Escudo | Espada 2M | Arco | Cajado | Rod+Runa |
|---|---|---|---|---|---|---|
| 5 | 9 | 10 | 9 | 13 | 14 | 31 |
| 10 | 60 | 65 | 49 | 65 | 36 | 99 |
| 15 | 223 | 280 | 196 | 264 | 115 | 284 |
| 30 | 820 | 1188 | 851 | 1263 | 424 | 893 |

Coluna do Rod refeita em 2026-12-23: a primeira conta só entregava os pontos de maestria ao subir de nível. Ele aprende LoH 1, maximiza o Light Wisp e depois volta ao LoH. Fica mais lento por ser suporte, sem compensação além do SP barato (decisão do Thiago).

Simulação com o motor real, mapa recomendado, poção à vontade e equipamento em dia. Não inclui o veneno novo, que no simulador não causou nenhuma morte e não mudou o ritmo de XP.

## Como saber que ficou pronto

- Personagem novo toma poção sozinho; página antiga salva volta a funcionar sem abrir o editor.
- Viper, Bandit, Dire Wolf e Bone Knight usam a habilidade em batalha simulada.
- Replay de batalha gerada antes da mudança dá o mesmo resultado.
- Cajado e Rod batem com ATK contra DEF nos três modos.
- Rod com 1 ponto em LoH consegue aprender Light Wisp; builds antigas continuam válidas.
- Antídoto e poção de HP não travam um ao outro; um craft entrega 10, inclusive com a mochila quase cheia.
- AutoFeed recusado antes de cozinhar, aceito depois; quem já usava não perde.
- Simulação refeita: mediana do nível 5 entre 8 e 13 min, 10 entre 50 e 75 min, 15 entre 3h30 e 4h45 (`node scripts/measure-progression.js`).
- Validadores de catálogo, espelhos do frontend e builds passam.

## A cargo de quem implementa

Onde as dicas aparecem na tela, onde guardar quais já foram vistas (sem migration, se possível), nomes de campos e a ordem dos commits. SPEC, STATUS e ARCHITECTURE acompanham.
