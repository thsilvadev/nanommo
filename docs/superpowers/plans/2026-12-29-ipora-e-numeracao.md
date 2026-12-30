# Iporá Beach 2, 3 e 4 e nova numeração: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** três mapas do litoral viram Iporá Beach, e Kwaiouá Forest e Caetê ficam sem buracos na numeração.

**Arquitetura:** o id muda junto com o nome, porque o cenário 3D e a música saem do prefixo do id. Uma migration troca os ids salvos nos personagens. A API não sobe sem ela.

**Tecnologia:** catálogos JSON, TypeORM/PostgreSQL, Angular 18.

**Pedido:** mensagem do usuário de 2026-12-29. Abordagem descartada: manter os ids e mudar só o nome. Dispensa migration, mas deixa `map_caete_5` chamado "Iporá Beach 3" para sempre.

## A troca

| Era | Vira | Coordenada | Nível |
|---|---|---|---|
| Kwaiouá Forest 3 | **Iporá Beach 2** | (-2,-5) | 25 |
| Caetê 5 | **Iporá Beach 3** | (-3,-6) | 38 |
| Caetê 7 | **Iporá Beach 4** | (-2,-6) | 33 |
| Kwaiouá Forest 4 / 5 / 6 / 7 | Kwaiouá Forest 3 / 4 / 5 / 6 | iguais | iguais |
| Caetê 6 | Caetê 5 | (-4,-6) | 50 |

Ids: `map_ipora_beach_2..4`, `map_kwaioua_forest_3..6`, `map_caete_5`.

**Coleta** (só entra Cooking Oil; o resto mantém a proporção):

| Mapa | Pool |
|---|---|
| Iporá Beach 2 | Herbs 64, Ironshroom 11, Cooking Oil 25 |
| Iporá Beach 3 | Herbs 75, Cooking Oil 25 |
| Iporá Beach 4 | Herbs 67, Sapupema Leaf 8, Cooking Oil 25 |

## Regras gerais

- Coordenadas, monstros, raids, níveis, `mapLength` e drops não mudam.
- Os ids se cruzam (4 vira 3, e 3 vira Iporá 2): trocar tudo de uma vez, nunca um `UPDATE` por id.
- Migrations antigas, `legacy-rewards.json` (recompensas congeladas de lutas antigas) e documentos datados ficam como estão.
- Merge na `develop` local, sem push. Migration escrita e nunca executada. Sem deploy.

## Pontos de atenção (cada um ganha teste na etapa dona)

- Personagem parado em Kwaiouá Forest 7 na hora da troca: acorda em Kwaiouá Forest 6, no mesmo lugar do mundo (etapa 2).
- Personagem viajando: a rota salva aponta para os lugares certos (etapa 2).
- Migration rodada duas vezes: a segunda não troca de novo (etapa 2).
- Bota que cai em Kwaiouá Forest 6 e 7 (`dropPool`): passa a 5 e 6 (etapa 1).

## Etapa 1: catálogos, código e textos

**Arquivos:** `maps.json`, `items.json` (`dropPool` das duas peças; "gathered in Caetê 6" vira Caetê 5, em inglês e português), `apps/api/src/modules/data/data.service.ts:281-298`, `scripts/{validate-world-map,validate-monster-catalog,measure-mastery,measure-essences,measure-progression,measure-gates,measure-rod}.js`, `SPEC.md` (12.1, tabelas de raid e de rota, coleta), testes e specs que citam os ids (`route-gates`, `dona-zefa`, `party-alchemy-catalog`, `quest-standardization`, `grind-monster-expansion-chat-journal`, `world-travel-gathering-flee`, `potion-immediate-intent`, arena e `game-audio`). Criar `apps/api/test/map-renames.test.js`.

- [x] Teste: os 41 mapas mantêm coordenada, monstros, raids e nível, comparados com uma foto do catálogo antigo; numeração contínua em cada região; pools da tabela; todo `dropPool` aponta para mapa existente.
- [x] Trocar com um script único de mapeamento simultâneo, rodar `sync-frontend-data.js` e procurar de novo por nomes e ids antigos no projeto. Listar o que sobrou e por quê.
- [x] Guia, quests, falas de NPC e patch notes: hoje nenhum cita esses mapas por número. Confirmar na busca final.
- [x] Rodar os testes citados e os validadores; comparar as falhas antigas conhecidas. Commit.

## Etapa 2: personagens salvos

**Arquivos:** criar `apps/api/src/database/migrations/1801950000000-IporaBeachRenames.ts`, `apps/api/test/map-renames.postgres.test.js`, `docs/deployment/2026-12-29-ipora-beach.md`; modificar a checagem de início da API.
**Troca em:** `characters` (`currentMapId`, `discoveredMapIds`, `travelIntent`, `pendingMapTransition`), `parties` (`mapId`, `activity`), `encounter_clocks`, `battle_queue_entries`, `shared_battles`, `map_kill_counters`. As colunas JSON trocam só textos iguais a um id, por função SQL temporária que percorre o JSON.

- [x] Teste (Postgres local do `dev:local`, banco descartável): cada coluna com os 8 ids; `map_kill_counters` não viola o único `(characterId, mapId)`; `character_map_arrival` não reinicia `mapEnteredAt`; `down` lança erro.
- [x] Teste: sem a migration registrada, a API recusa subir com mensagem que diz o que rodar.
- [x] Documento de deploy: parar a API, backup, migration, subir. Fazer push antes da migration deixa a API parada até ela rodar.
- [x] STATUS, ENGINEERING_NOTES. Commit.

## Etapa 3: conferir no jogo

- [ ] (visto só na página de teste da arena; Docker desligado) `pnpm dev:local` com GM: os três mapas novos têm areia, mar e música de Iporá; Kwaiouá e Caetê mantêm os seus. Imagens dos três para o usuário.
