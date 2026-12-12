# Efeitos visuais de combate — design

Data: 2026-12-12 · Branch: `worktree-combat-vfx` · Status: aprovado em 2026-12-12 (inclusive Burn em todos, Stun só no alvo, torneio a 1,8 s)

Marcação: **[U]** decidido pelo usuário; **[P]** proposta minha, aberta a correção.

## Intenção

**[U]** Quem olha a arena deve sentir a luta: "a energia, as intenções, a chama". Direção: simples e
oldschool, cheia de charme, entre WoW, OSRS e Dark Age of Camelot. Entrega rápida.

Critério que decide dúvidas: **quem quer fazer o quê, com quem, tem de ser lido antes de o golpe cair.**
Preparo e viagem valem tanto quanto o impacto.

## Objetivos

- Toda skill (jogador e monstro), todo consumível de batalha e todo status com visual próprio na arena.
- Origem, alvo, trajetória e área sempre fiéis ao que o servidor calculou.
- Skill, item ou status novo já chega com visual no mesmo padrão, cobrado por verificação automática.
- **[U]** Fire Blast e Ground Slam passam a ser ataques em área.

## Fora do escopo

- Sons novos; efeitos nos retratos laterais (lá não há alvo nem trajetória); clipes de animação novos;
  sacudir a câmera; itens `fx` do manifesto dos monstros.
- Fazer alguma coisa aplicar Slow ou Silence (hoje nada aplica; só o visual fica pronto).
- Corrigir a duração do Disarm do Heavy Swing (o motor aplica 1,5–7,5 s; a descrição diz 3–15 s).
- Mudar dano, custo, recarga ou conjuração.

## O que seria fracasso

- Sugerir área onde só um alvo é atingido, ou esconder quem foi atingido.
- O projétil chegar depois do número de dano.
- O cliente simular combate ou usar `Math.random()`.
- Um 5×10 virar sopa de partículas ou engasgar.
- Alguém criar uma skill e ela sair muda sem ninguém perceber.

## Fatos em que o design se apoia

- A arena é uma projeção pura do log (`arena-actions.ts`, `arena-positions.ts`) desenhada por
  `arena-runtime.ts` e `arena-actor-views.ts`. Tick de 500 ms, célula de 2,4 m, grade 10×10.
- `cast_start` traz skill, alvo e `resolvesAtTick`; `use_skill`, `attack`, `use_item`, `splash`,
  `status_apply`, `status_tick`, `reflect`, `revive`, `sp_refund`, `item_stolen` e `cast_fizzle` trazem
  quem faz e em quem. `actorStates` traz os status ativos, com stacks e `expiresAtTick`.
- Solo e grupo recebem o log inteiro, então dá para lançar antes do dano (a flecha já faz isso).
  **O torneio só revela eventos até o tick atual** (consulta a cada 850 ms, reprodução 600 ms atrasada).
- A arena só dispara flecha em `attack` de quem usa arco. Violent Shot, Dune Raider, Giant Mosquito e
  Moonleaf Arcanist não têm projétil. SP recuperado não mostra nada.
- Status que a arena desenha hoje: `stun`, `freeze` e `sleep`. Freeze congela a pose, embora no motor só
  reduza velocidade (25% por stack, até 3).
- `effect.areaRadius` já existe (Heavy Swing): mesmo dano bruto, com rolagem própria, em cada outro
  inimigo a até N células **de quem conjura**, via evento `splash`.
- Itens podem mirar em si, aliado ou inimigo (`params.target`).
- A câmera fica a 12° do chão: marcas rasteiras somem, área precisa de elementos em pé.

## Caminhos considerados

| | Caminho | Troca |
|---|---|---|
| **A (escolhido)** | Peças reutilizáveis + receitas em dados | Assinatura única e conteúdo novo barato; efeito exótico pede peça nova |
| B | Código próprio por efeito | Liberdade total; mais de 60 efeitos avulsos, lento e sem padrão |
| C | Sprites prontos ou biblioteca de partículas | Detalhe pronto; estilo destoa, mais peso e licenças |

O usuário delegou a direção e pediu rapidez; A foi anunciado e adotado.

## Assinatura visual

**Três tempos.** Preparo (na mão, durante a conjuração) → viagem → impacto (no alvo, no instante do evento).
O que fica depois é aura.

| Parâmetro | Valor [P] |
|---|---|
| Viagem | 450 ms; meteoro 600 ms; nunca começa antes do fim da ação anterior de quem lança |
| Impacto | até 600 ms; área até 800 ms |
| Quadros | partículas a 12 quadros/s; posição de projétil contínua |
| Texturas | 32×32, sem suavização, desenhadas em canvas e compartilhadas |
| Pulso de corpo | 1 vez por segundo **[U]** |
| Auras por corpo | no máximo 2 contínuas: controle > dano contínuo > buff |

Auras escondidas pelo limite reaparecem quando há vaga. Ícones sobre a cabeça, gelo e pulso do corpo não
contam no limite. Havendo dois ícones, ficam lado a lado.

**Cor = elemento da skill:** fogo laranja, sagrado dourado, água azul-gelo, terra ocre, vento menta, sombra
violeta, físico branco-aço. Exceções: veneno verde, cura de HP vermelho-rosado, SP azul, sangue vermelho-escuro,
teia branco-suja.

## Como é construído

1. **Receitas** (`arena/vfx/vfx-recipes.ts`): só dados. Uma entrada por id de skill, item e status, mais ataques
   básicos por espécie. Cada uma lista as peças do preparo, da viagem, do impacto e da aura. `none` exige um
   motivo escrito (por exemplo, "só atributo").
2. **Projeção** (`arena/vfx/vfx-projection.ts`): função pura `(batalha, agora) → efeitos vivos`, indexada uma vez
   por batalha como o resto da arena. Abrir no meio da luta mostra o estado certo. Variação (ângulo, espalhamento)
   sai de uma semente feita do id da batalha e do índice do evento.
3. **Desenho** (`arena/vfx/vfx-layer.ts`): peças em pools, chamado pelo runtime a cada quadro. Flecha e faísca
   atuais passam para cá.

**Peças:** projétil (reto, arco, zigue-zague, queda diagonal), estouro, anel, feixe, corte, marca no chão,
partículas do corpo (subir, pingar, girar), casca/bolha, pulso do corpo, ícone sobre a cabeça, estilhaços.

**Regras de alvo**
- A origem é a mão/boca de quem faz; o destino é o corpo do `targetIds[0]`, na posição do momento. Quem morre
  ou é empurrado no mesmo tick recebe o impacto onde estava ao ser atingido.
- Área: o efeito cobre exatamente o 3×3 do motor, cortado na borda da grade, e cada `splash` ganha seu próprio
  impacto. Aliados dentro da área não mostram impacto.
- Erro: o projétil passa ao lado e segue por uma célula. Corpo a corpo: risco no ar, sem faísca.
- `cast_fizzle`: o preparo vira fumaça; nada é lançado.
- Reflexão: um raio sai de quem refletiu e volta a quem bateu.
- Item em si mesmo: frasco na mão e efeito no corpo. Em outro: frasco em arco que quebra no alvo.
- Skill ou item sem receita em tempo de execução usa um padrão por elemento e alvo (nunca quebra a arena).

**Torneio [U]:** a reprodução passa de 600 ms para 1,8 s de atraso, para o projétil sair antes do dano. O fim da
luta e o resultado precisam respeitar o mesmo atraso. Se ainda faltar o evento, o projétil é omitido e o impacto
toca na hora.

**Desempenho:** meta de 5×10 sem queda perceptível: projeção total abaixo dos 0,15 ms por quadro do teste atual,
até 300 partículas vivas (as auras cedem primeiro) e até 12 chamadas de desenho extras por efeito agrupado.
Com movimento reduzido no sistema, o pulso vira brilho fixo.

## Mudança de jogo: áreas

- **[U] Fire Blast:** 3×3 ao redor **do alvo**. **[U] Ground Slam:** 3×3 ao redor **de quem bate**.
- `effect.areaCenter: 'caster' | 'target'`, padrão `caster` (Heavy Swing não muda). O centro é a célula do alvo no
  momento do golpe.
- Segue a regra do Heavy Swing: dano cheio com rolagem própria, só inimigos vivos, evento `splash`, um único
  custo, recarga e ganho de maestria. O alcance da conjuração não muda.
- **Status na área [U]:** Burn do Fire Blast rola em cada atingido (50% cada). Stun do Ground Slam
  (5 s) fica **só no alvo principal**; os outros levam dano. Motivo: atordoar um grupo inteiro por 5 s pode decidir
  a luta sozinho. `effect.areaStatus: 'target' | 'all'`, padrão `target`.
- Batalhas já geradas guardam a definição antiga no próprio log e não mudam. Sem migração.
- Descrições em inglês e português, espelho dos catálogos e `SPEC.md` acompanham.

## Receitas

### Ataques básicos
| Quem | Efeito |
|---|---|
| Corpo a corpo (todos) | Risco branco curto; crítico maior e amarelo |
| Arco, Kwaioua Ranger | Flecha **[U: já existe]**; agora passa direto no erro |
| Dune Raider / Giant Mosquito / Moonleaf Arcanist | Faca girando / ferrão fino / dardo lunar |

### Skills do jogador
| Id | Preparo | Viagem | Impacto / aura |
|---|---|---|---|
| `swordsmanship` | — | — | Corte vermelho quando aplica Bleed |
| `power_strike` | Lâmina acende | — | Corte vertical grande |
| `brutality` | `none`: só atributo | | |
| `heavy_swing` | Poeira nos pés | — | Arco de 360° em quem bate; poeira em cada atingido |
| `double_strike` | — | — | Dois cortes em X quando há 2 componentes |
| `blinkstrike` | Corpo treme | Fumaça na origem e rastro | Corte no alvo |
| `fearless_focus` | Brilho na ponta da flecha, maior com a distância | junto da flecha | — |
| `violent_shot` | Anel de vento no arco | Flecha grossa com anéis de ar | Estouro de ar; poeira enquanto o alvo desliza |
| `fire_ball` | Chama cresce na mão | Bola de fogo com rastro de brasas | Estouro pequeno |
| `fire_blast` | Círculo de brasas sob quem conjura e aviso 3×3 sob o alvo no último 1 s | Meteoro em diagonal, 600 ms | Colunas de fogo no 3×3 |
| `light_of_heaven` | Mãos douradas | — | Feixe do céu no curado; em Shadow, feixe branco que queima |
| `wisp_flow` | Orbe dourado na mão | Orbe em zigue-zague | Brilho dourado |
| `shield_bash` | — | — | Clarão no escudo e estrela no atacante |
| `war_cry` | Peito acende | — | Onda dourada curta |
| `arcane_dynamo` | — | — | Faísca azul volta à mão em `sp_refund` |
| `magic_barrier` | Runa na mão | — | Bolha azul sobe dos pés |
| `stored_essence` | `none`: legada e indisponível | | |

### Skills dos monstros (sufixo de `monster_skill_`)
| Id | Preparo | Viagem | Impacto |
|---|---|---|---|
| `massive_damage` | Brilho vermelho no rosto | — | Três garras no alvo |
| `self_heal` | Brilho verde nos pés | — | Fagulhas verdes sobem |
| `stun` (Ground Slam) | Terra treme nos pés e aviso 3×3 no último 1 s | — | Rachaduras e pedras saltam no 3×3 de quem bate |
| `ice_bolt` | Lasca se forma na mão | Lasca girando | Estilhaços de gelo |
| `pickpocket` | Mão fantasma aparece | Mão vai ao alvo | Em `item_stolen`, uma bolsinha voa até o ladrão; senão, a mão volta vazia |
| `poison_sting` | Ferrão verde | Ferroada curta | Gotas verdes |
| `opening_spear` | Lança de luz ocre na mão | Lança | Atravessa o alvo |
| `arcane_surge` | Três orbes dourados girando | Os três em sequência, o último no dano | Estouro dourado |
| `psychic_overload` | Anéis na própria cabeça | — | Anéis dourados fecham na cabeça do alvo |
| `sting` | Ferrão acende | — | Aura `tip_of_pain` |
| `rage` | Vapor na cabeça | — | Aura `rage` |
| `silk_prey` | — | Jato de teia | Aura `web_pack` |
| `flaming_pound` | — | — | Brasas no alvo quando aplica Burn |
| `prowess` / `channel` | — | — | Um orbe a mais gira no corpo |
| `physical_reflection` / `magic_reflection` | — | — | Placas de aço / espelho violeta surgem |

### Itens
| Id | Efeito |
|---|---|
| `pot_hp_small` / `medium` / `large` | Bolhas vermelhas, mais por tamanho |
| `pot_sp_small` / `medium` / `large` | Bolhas azuis e número azul `+N SP` |
| `antidote` | Fumaça verde sai do corpo e some |
| `elixir`, `elixir_greater` / `greater_elixir` / `mega_elixir` | Espiral vermelha e azul; maior; com anel dourado. Dois números quando cura HP e SP |
| `tonic_fontoura` / `tonic_kombucha` | Casca de pedra / véu violeta sobe uma vez |
| `tonic_haste_shot` / `tonic_capo` | Riscos de vento nos braços / runas nas mãos |
| `fairy_in_a_bottle` | Fada dá uma volta no corpo e o levanta |
| `super_tonic_sapupema_tea` | Frasco no caído; raízes e folhas o erguem |
| 7 `food_*` | `none`: pertencem à Diet, fora da batalha |

### Status
| Id | Visual contínuo |
|---|---|
| `stun` | Estrelas e pose parada (como hoje) |
| `freeze` | **[U]** Gelo nos pés / cintura / peito com 1 / 2 / 3 stacks; o corpo segue se mexendo |
| `slow` / `violent_shot_slow` | Lama nos pés / poeira arrastada |
| `bleed` | Gotas, mais por stack |
| `burn` / `poison` | Chamas baixas / bolhas verdes |
| `disarm` / `silence` | Ícone sobre a cabeça: espada partida / balão riscado |
| `web_pack` | Mais fios por stack |
| `war_cry_def` | Ícone de escudo sobre a cabeça |
| `magic_barrier` | Bolha azul fraca; brilha ao absorver; estoura quando o status termina |
| `rage` | **[U]** Pulso branco 1 vez por segundo, com vapor |
| `prowess` / `magic_prowess` | Um orbe de aço / dourado por stack |
| `physical_reflection` / `magic_reflection` | Placas de aço / espelho violeta girando |
| `tip_of_pain` | Brilho no ferrão até o próximo golpe |
| `fontoura` / `kombucha` / `haste_shot` / `capo` | Brilho discreto: pedra / violeta / menta / ciano |

Status somem no `expiresAtTick`, sem esperar o próximo evento. O brilho de absorção da barreira sai da queda de
`absorbRemaining`.

## Padrão para conteúdo futuro

- **`VISUAL_EFFECTS.md`** na raiz: assinatura, paleta, tempos, peças, regras de alvo e o passo a passo de uma
  receita nova com exemplo.
- **`scripts/validate-visual-effects.js`**: falha se um id de `skill_trees.json`, `status_effects.json` ou consumível
  de `items.json` não tiver receita, se a receita apontar para id inexistente, se `none` não tiver motivo, ou se uma
  skill à distância ou espécie que ataca de longe não tiver viagem (exceção declarada, como `light_of_heaven`).
- O validador também roda antes do `build` do frontend, então esquecer a receita quebra a publicação.
- `CLAUDE.md` e `SPEC.md` ganham a regra: conteúdo novo entra com receita no mesmo commit.
- **Bancada de efeitos [P]:** uma página só de desenvolvimento que toca qualquer receita em loop, com alvo, erro,
  área e 5×10. Serve para aprovar o visual sem caçar o monstro no jogo.

## Verificação

- Testes da projeção sem WebGL: instante de saída e chegada, alvo, erro, fizzle, área, item arremessado, stacks,
  expiração, limite de auras e entrada no meio da luta.
- Motor: Fire Blast e Ground Slam atingem exatamente o 3×3, poupam aliados e quem está fora, seguem a regra de
  status e gastam SP e recarga uma vez; Heavy Swing fica idêntico.
- Desempenho no caso 5×10 existente, agora com efeitos.
- Prints e vídeo curto da bancada para o usuário aprovar em três lotes.

## Ordem de entrega [P]

1. Base, projéteis e ataques básicos, bancada, Fire Ball, Fire Blast e Ground Slam com a área.
2. Demais skills de jogador e monstro.
3. Itens, status, validador, guia e torneio.

## Deixado para quem constrói

Formas e tons exatos das texturas, número de partículas dentro do teto, divisão interna dos arquivos e como a
bancada é aberta, desde que não entre no pacote de produção.
