# Pose de cidade: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** jogadores eretos e com armas guardadas na cidade, capas sem vazamento, runa flutuante e a praça de Sierra sem o X de bandeirinhas.

**Arquitetura:** as poses são geradas no pipeline e entram em `animations.glb`. As armas guardadas continuam na malha única da roupa, presas ao tronco ou à pélvis em vez da mão. O braço da runa é posado por cima da animação, como já acontece com a espada de duas mãos.

**Tecnologia:** Angular 18, three.js, gltf-transform, Karma/Jasmine, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-28-pose-de-cidade-design.md`

## Regras gerais

- Nenhuma chamada de desenho a mais por jogador na cidade.
- Só animações próprias ou CC0; `animations.glb` nunca é editado à mão.
- Sem mudança de API, banco ou regra de jogo. NPCs não mudam.
- Merge no `develop` local, sem push.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Trocar de arma ou mudar de roupa parado na cidade: a arma nova já aparece guardada (etapa 3).
- Entrar na cidade com alguém já dormindo: arma na mão, sem piscar nas costas (etapa 3).
- Canhoto: cabo no ombro esquerdo e runa na mão direita (etapas 2 e 6).
- Arquivo de animação antigo em cache, sem os clipes novos: usa `Idle` e `Walk`, sem erro (etapa 3).
- Morrer ou lançar magia com runa: o braço cede sem salto (etapa 6).

## Etapa 1: poses e imagens (para aqui até você aprovar)

**Arquivos:** criar `tools/character-assets/city-poses.mjs` e `tools/character-assets/test/city-poses.test.mjs`; modificar `build.mjs`; imagens por `preview/shoot-gear.mjs`.
**Produz:** `cityClips(library, body): Clip[]`, com `CityIdleMale`, `CityIdleFemale` e `CityWalk` (rotações e translação da pélvis).

- [ ] Teste: os três clipes existem; o primeiro e o último quadro são iguais; o olhar fica a até 5° da horizontal; os pés parados se movem menos de 5 mm.
- [ ] Gerar os clipes e rodar `node --test test/city-poses.test.mjs`.
- [ ] Imagens de frente, lado, costas e câmera da cidade, com e sem capa. **Aprovação do usuário.**
- [ ] Integrar em `build.mjs`, regerar `animations.glb`, conferir que os clipes antigos não mudaram. Commit.

## Etapa 2: lugar das armas

**Arquivos:** criar `shared/character-viewer/stow.ts` e `stow.spec.ts`; modificar `gear-merge.ts`.
**Produz:** `stowPlace(type: HandWeaponType): 'back' | 'waist'`; `stowMatrix(body, weapon, plan, dominantHand): { bone: string; matrix: THREE.Matrix4 }`; opção `stowed?: boolean` em `mergedGearGeometry` e `mergedAuraGeometry`, incluída na chave do cache.

- [ ] Testes: adaga, varinha e runa em `waist`, os demais em `back`; a arma das costas fica atrás da capa; a espada fica entre o escudo e o corpo; o cabo muda de ombro para canhoto; guardada e na mão são geometrias diferentes.
- [ ] Implementar, conferir imagens de cada tipo com e sem capa. Commit.

## Etapa 3: cidade

**Arquivos:** modificar `body-asset.ts` (lista de clipes), `town-character.ts` e seu spec; `build.mjs` ganha `Punch_Cross: 'Punch'`.
**Consome:** clipes da etapa 1 e `stowed` da etapa 2.

- [ ] Testes: homem, mulher e andar usam o clipe certo; NPC continua em `Idle`; dormir põe a arma na mão e acordar a guarda; `breakVase` toca `Punch`; sem pose de espada de duas mãos na cidade; uma malha `Gear` só.
- [ ] Implementar, conferir sentado com armas longas. Rodar `node preview/gear-stress.mjs 200 240`. Commit.

## Etapa 4: cartão do jogador

**Arquivos:** modificar `character-viewer.types.ts`, `character-viewer.component.ts`, `character-rig.ts` e `town-player-card.component.ts`.
**Produz:** `ViewerConfig.stance?: 'city'`.

- [ ] Testes: o cartão usa a pose do sexo certo e armas guardadas; os outros retratos continuam em `Idle` com a arma na mão. Commit.

## Etapa 5: capas

**Arquivos:** modificar `gear/gear.config.mjs`, `gear/build-gear.mjs`, `gear/test/build.test.mjs` e `gear-merge.ts`.
**Produz:** no manifesto, `capeOffset` por roupa e a lista de triângulos a esconder com capa.

- [ ] Teste: em cada roupa × capa, nenhum vértice das costas passa da capa em `Idle`, `CityIdle*` e `CityWalk`; sem capa, a roupa fica inteira.
- [ ] Implementar, regerar o equipamento, conferir as imagens das combinações. Commit.

## Etapa 6: runa flutuante

**Arquivos:** criar `shared/character-viewer/rune-hover.ts` e `rune-hover.spec.ts`; modificar `character-rig.ts`, `town-character.ts` (modo arena) e `grip.ts`.
**Produz:** `runeHoldWeight(state: AnimationState): 0 | 1`; `poseRuneArm(state, bones, root, rune, weight, nowMs, dtMs)`.

- [ ] Testes: palma a até 15° da vertical; runa acima da palma sem tocar a mão; peso 0 em magia, coleta, atordoado, golpe da outra mão e morte; destro e canhoto.
- [ ] Implementar, conferir imagens na batalha e no retrato. Commit.

## Etapa 7: bandeirinhas

**Arquivos:** modificar `scripts/town-layouts/sierra.mjs`, `town_scenes.json` (gerado), espelho do frontend e `town-runtime.spec.ts`.

- [ ] Teste: nenhuma linha sai do poço, restam duas e o cata-vento gira. Regerar, sincronizar, commit.

## Etapa 8: fechamento

- [ ] Mudança OpenSpec `town-city-pose`, validada com `--strict`; `STATUS.md` e `ARCHITECTURE.md`.
- [ ] Testes do frontend, `gear:test`, build de produção, revisão final e merge no `develop` local.
