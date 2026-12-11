# Town assets

## Prints reproduzíveis das cidades

```bash
node tools/town-assets/preview/shoot-town.mjs <pasta> <mapId> [shot…] [--stress=N] [--aspect=16:9|21:9] [--now=<epoch ms>] [--gpu]
node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s05/town map_town default max_n max_s max_e max_w close
```

Usa o `TownRuntime` de verdade (empacotado com esbuild), o `town_scenes.json` e o `maps.json` **da raiz**
(não o espelho do frontend), os modelos de `apps/frontend/public` e o Chromium do Playwright
(`CHROMIUM=/caminho`, padrão `/snap/bin/chromium`). Precisa do `@nanommo/shared` compilado.

| Shot | Câmera |
|---|---|
| `default` | distância 40, no spawn |
| `max_n`, `max_s`, `max_e`, `max_w` | distância 70 (zoom máximo), alvo no canto do quadrado nessa direção da tela (norte = `(0,0)`, sul = `(72,72)`, leste = `(72,0)`, oeste = `(0,72)`) |
| `close` | close-up nível 1 no spawn |
| `self:<x>,<z>` | o seu personagem parado em `(x, z)`, câmera nele (distância 40): fade de oclusão, interiores |

Sem shots, tira os seis primeiros. Opções:

- `--stress=N`: além do seu personagem, N andarilhos sintéticos (aparência e roupa com semente fixa).
- `--aspect=21:9`: 2100×900 em vez de 1600×900 (o nome do arquivo ganha `-21x9`).
- `--now=<ms>`: relógio fixo (padrão `1765000000000`): as posições saem iguais a cada execução.
- `--gpu`: usa a GPU de verdade em vez do SwiftShader (medições; o padrão dá os mesmos pixels em qualquer máquina).

Cada shot imprime `calls`, `triangles` (do `renderer.info` do último quadro), a posição da câmera, o alvo
e a distância. Os quadros são avançados pelo script (30 × 50 ms), nunca por `requestAnimationFrame`.

Os prints vão para `debug-logs/` (ignorado pelo git): servem para revisão, não se versionam.
