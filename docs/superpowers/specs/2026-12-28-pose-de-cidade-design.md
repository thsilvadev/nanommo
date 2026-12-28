# Pose de cidade, armas guardadas, capas sobre mantos e runa flutuante

Data: 2026-12-28 · Branch: `feat/city-pose` (a partir do `develop` local) · Estado: aprovado em 2026-12-28

## Intenção

A cidade é o momento de mostrar o equipamento, ficar à vontade e socializar. O jogador deve sentir
**orgulho do personagem e do equipamento**. Hoje o personagem fica na cidade com a mesma postura de
batalha (curvado, olhando para baixo, arma na mão), e isso quebra a imersão.

Referências do usuário: MU Online (corpo ereto, armas nas costas) e Lineage 2 (pose feminina: uma perna
cruzada à frente da outra, peito aberto, braços soltos).

## Objetivos

1. Na cidade, jogadores ficam eretos e elegantes, com pose masculina e feminina próprias, e andam eretos.
2. Na cidade, itens de mão ficam guardados: nas costas ou na cintura.
3. Mantos mágicos não atravessam a capa.
4. A runa flutua sobre a palma aberta, em vez de substituir a mão.
5. A praça de Sierra perde as bandeirinhas em X.

**Fora do escopo:** NPCs; pose, golpes e armas na batalha (exceto a runa); a postura dos outros retratos;
novos modelos de arma, bainhas ou suportes; capa com física. Nenhuma mudança de API, banco ou regra de jogo.

**Seria um fracasso se:** a pose parecesse rígida ou de manequim; a arma escondesse o personagem visto de
frente; o equipamento atravessasse o corpo nas poses comuns; a cidade cheia perdesse desempenho.

## 1. Poses

Três animações novas em `animations.glb`, geradas por `tools/character-assets/build.mjs`:

| Animação | Uso | Aparência |
|---|---|---|
| `CityIdleMale` | parado, homens | pés na largura dos ombros, tronco reto, ombros para trás, queixo nivelado, braços soltos um pouco afastados do corpo, mãos relaxadas |
| `CityIdleFemale` | parada, mulheres | peso em uma perna, a outra cruzada à frente, quadril levemente deslocado, peito aberto, braços soltos, queixo nivelado |
| `CityWalk` | andando, ambos | tronco reto e olhar à frente, com balanço natural dos braços |

- As poses paradas têm respiração leve e repetem sem salto. Os pés não deslizam.
- Cada personagem começa em um ponto diferente do ciclo, como hoje.
- Dançar, sentar e dormir mantêm as animações atuais.
- **Aprovação visual:** as imagens das duas poses (frente, lado, costas e câmera da cidade) vão para o
  usuário **antes** da integração no jogo.

Ponto de partida sugerido para o andar: `Walk_Formal_Loop`, da biblioteca CC0 já usada. Se não servir,
corrigir o tronco e a cabeça do `Walk`.

## 2. Armas guardadas na cidade

O lugar depende do **tipo** do item:

| Item | Lugar |
|---|---|
| Espada, espada de duas mãos, cajado, arco | costas, em diagonal, cabo (ou topo) no ombro da mão dominante |
| Escudo | centro das costas; a espada passa entre o escudo e o corpo |
| Duas espadas, se houver | costas, cruzadas |
| Adaga, varinha, runa | cintura, na lateral da mão que segura o item |

- A arma nas costas fica **por cima da capa**. A distância considera a roupa e a capa usadas; na cintura,
  considera o volume do manto.
- Vale para parado, andando, sentado e dançando. Sentado, a ponta de armas longas não pode atravessar o chão.
- **Dormindo:** a arma volta para a mão, como hoje. O personagem deita de costas e ela afundaria no chão.
- **Quebrar vaso:** um soco (`Punch_Cross`, mesma biblioteca) no lugar do golpe de espada; a arma continua guardada.
- A pose de segurar a espada de duas mãos na cintura deixa de valer na cidade.
- Brilho de refino e aura de essência acompanham a arma guardada.
- O **cartão do jogador** aberto na cidade mostra a mesma pose e as armas guardadas. Resumo do Personagem,
  criador, torneio, Soul Shop e painel do adversário ficam como estão.

## 3. Capas sobre mantos

Defeito reproduzido: `body-red-robe` (T2) atravessa na gola; `body-purple-mage` (T3 e T4), nas costas e
nos ombros. `body-peasant` (T1) está limpo. Causa: toda capa usa a mesma distância do corpo.

- Afastar um pouco a capa quando a roupa for um desses mantos.
- Se algo ainda vazar, retirar só esses pedaços, e **somente enquanto a capa estiver equipada**.
- A capa não pode parecer solta dos ombros.
- Conferir todas as roupas com todas as capas nas poses novas: o tronco reto aproxima a capa das pernas.

A correção vale em todo lugar onde o personagem aparece.

## 4. Runa flutuante

Vale fora da cidade: batalha, torneio e retratos.

- O braço da runa fica estendido à frente e um pouco para o lado, palma para cima, dedos abertos.
- A runa flutua alguns centímetros acima da palma, com um sobe e desce lento. A mão aparece inteira.
- Vale parado, andando e em guarda. O braço volta à animação normal, com transição suave, ao lançar magia,
  coletar, ficar atordoado, usar o golpe da outra mão e morrer. Se um golpe da mão principal girar o tronco,
  o braço da runa acompanha.
- Funciona para destros e canhotos. A aura de essência e o brilho de refino acompanham a runa.

## 5. Bandeirinhas

Em `scripts/town-layouts/sierra.mjs`, remover as quatro linhas que ligam o poço aos postes. Ficam as linhas
norte e sul e o cata-vento do poço. Regerar `town_scenes.json`, sincronizar o espelho do frontend e ajustar
o teste que hoje espera quatro linhas saindo do poço.

## Restrições

- A roupa de cada personagem continua sendo **uma única malha**, com geometria compartilhada: guardar as
  armas não pode criar mais uma chamada de desenho por jogador na cidade.
- Só entram animações próprias ou CC0.
- `animations.glb` é gerado pelo pipeline, nunca editado à mão.
- A mudança é especificada em OpenSpec, com `STATUS.md` e `ARCHITECTURE.md` atualizados.
- Entrega por merge no `develop` local, sem push.

## Abordagens consideradas

- **A) Animações próprias para o nosso esqueleto — escolhida pelo usuário.** Controle total da pose e
  nenhuma licença nova. Custo: pode exigir mais de uma rodada de ajuste visual.
- **B) Adaptar animações prontas da internet.** Movimento mais natural, mas é difícil achar uma pose igual à
  do Lineage, e cada arquivo traz uma licença.
- **C) Endireitar a animação atual por código.** Mais simples, mas não chega na pose feminina.

## Como saber que está pronto

- O usuário aprovou as imagens das poses.
- Folhas de imagens, para os dois sexos: cada tipo de arma guardada, com e sem capa; cada manto com cada
  capa; runa em destro e canhoto.
- Testes: lugar de cada tipo de item; pose por sexo; dormir e quebrar vaso; arena sem mudança além da runa;
  braço da runa cedendo às outras animações.
- Teste de carga da cidade dentro do limite atual (`preview/gear-stress.mjs`).
- Build de produção do frontend passa.

## Decisões minhas, para o usuário conferir

- Dormindo, a arma volta para a mão.
- Na cintura, a runa pode aparecer um pouco menor, para não parecer uma bola presa ao quadril.
- O sono, a dança e o sentar não ganham animação nova.

## A critério de quem constrói

Ângulos exatos das juntas, duração do ciclo, distâncias por roupa, altura e ritmo da flutuação, tempo das
transições e a forma de gerar as animações no pipeline.
