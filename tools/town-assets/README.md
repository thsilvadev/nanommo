# Town assets

## Prints reproduzíveis das cidades

```bash
node tools/town-assets/preview/shoot-town.mjs <pasta> <mapId> [shot…] [--stress=N] [--aspect=16:9|21:9] [--now=<epoch ms>] [--gpu] [--perf] [--cap=N]
node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s05/town map_town default max_n max_s max_e max_w close
```

Usa o `TownRuntime` de verdade (empacotado com esbuild), o `town_scenes.json` e o `maps.json` **da raiz**
(não o espelho do frontend), os modelos de `apps/frontend/public` e o Chromium do Playwright
(`CHROMIUM=/caminho`, padrão `/snap/bin/chromium`). Precisa do `@nanommo/shared` compilado.

| Shot | Câmera |
|---|---|
| `default` | distância 40, no spawn |
| `max` | distância 70 (zoom máximo), no spawn |
| `max_n`, `max_s`, `max_e`, `max_w` | distância 70 (zoom máximo), alvo no canto do quadrado nessa direção da tela (norte = `(0,0)`, sul = `(72,72)`, leste = `(72,0)`, oeste = `(0,72)`) |
| `close` | close-up nível 1 no spawn |
| `fauna:<animalId>[:<gait>]` | o animal da cidade (cidades vivas §10) nesse passo (`idle`, `walk`, `run`, `fly`, `lie`…), câmera no close-up mais próximo nele. Nos outros shots todos os animais ficam parados em casa |
| `self:<x>,<z>` | o seu personagem parado em `(x, z)` (em cima do muro, se o ponto cair num deck), câmera nele (distância 40): fade de oclusão, interiores |

Sem shots, tira `default`, os quatro `max_*` e `close`. Opções:

- `--stress=N`: além do seu personagem, N andarilhos sintéticos do mesmo gerador do `?townStress=` do app
  (`town-stress.ts`: aparência do catálogo e equipamento aleatório do `items.json`, com semente por índice).
- `--aspect=21:9`: 2100×900 em vez de 1600×900 (o nome do arquivo ganha `-21x9`).
- `--now=<ms>`: relógio fixo (padrão `1765000000000`): as posições saem iguais a cada execução.
- `--gpu`: usa a GPU de verdade (ANGLE sobre OpenGL: `--enable-gpu --ignore-gpu-blocklist --use-angle=gl`) em vez do
  SwiftShader (o padrão dá os mesmos pixels em qualquer máquina). No notebook de dev isso é a Intel UHD (TGL GT1):
  `--use-angle=vulkan` fica sem WebGL e a NVIDIA (offload) não é alcançável pelo Chromium do snap.
- `--perf`: depois de cada shot, o relógio passa a andar em tempo real e o loop de `requestAnimationFrame` do próprio
  runtime desenha ~2 s de aquecimento e ~5 s medidos (medidor do `town-perf.ts`). Imprime `perf <mapa> <shot> …` com
  fps médio, `cpuMs` (tempo médio do tick no thread principal), `renderMs` (só o `renderer.render`, com a sombra),
  `calls`/`triangles` (passe principal, do `renderer.info`), `shadowCalls`/`shadowTriangles` (passe de sombra) e
  personagens desenhados/total. O rAF do Chromium headless é limitado a 60 Hz. Use com `--gpu`.
- `--cap=N`: força o limite de personagens desenhados (60 = o do celular).
- `--no-fauna`: a cidade sem os animais (base de comparação de desempenho; por padrão eles ficam parados em casa).

Cada shot imprime `calls`, `triangles` (do `renderer.info` do último quadro), a posição da câmera, o alvo
e a distância. Os quadros dos prints são avançados pelo script (30 × 50 ms), nunca por `requestAnimationFrame` (só o `--perf` usa o loop real).
As medições de 2026-12 estão em `docs/validation/2026-12-town-perf.md`.

Os prints vão para `debug-logs/` (ignorado pelo git): servem para revisão, não se versionam.
