# Town animal assets (cidades vivas §10)

Offline pipeline for the server-driven town animals. Outputs are versioned and never edited by hand:

- `apps/frontend/public/assets/fauna/<species>.glb` + `manifest.json` (models, `build.mjs`)
- `apps/frontend/public/assets/sounds/fauna_*.mp3` (sounds, `sounds.mjs`)
- credits: `apps/frontend/public/assets/fauna/CREDITS.md`

```bash
cd tools/fauna-assets
ln -sfn ../character-assets/node_modules node_modules   # gltf-transform, gl-matrix, sharp (npm install there first)
node fetch-sources.mjs            # Sketchfab models of fauna.config.mjs → source/<uid>/ (needs ~/.sketchfab_token)
node build.mjs [species ...]      # GLBs + manifest
FFMPEG=/path/to/ffmpeg node sounds.mjs   # sound sources → source/sounds/, cut + normalised mp3
node preview.mjs out.png idle 0.3 [species ...]   # contact sheet next to the character (Chromium; YAW=0 front)
node stage.mjs [mapId] [animalId] [--shots=dir]    # live test page: the animal in its town, legs from its REAL brain (looping reel)
```

Output contract: root node `Fauna`, feet at y = 0, facing +Z, metres; lowercase clips. `build.mjs` reuses
`tools/monster-assets/lib/native.mjs` (clip copy, size and facing normalisation).

| Species | Model | Clips | Missing clips, done in the client (`town-fauna.ts`) |
|---|---|---|---|
| chicken | "Chicken - rigged" (Maf'j Alvarez), 0.42 m tall | idle, walk, peck, sit | `run` = walk ×2.6; `fly` = walk ×3.4 with a pitch-up flutter (the rig has no wing bones) |
| dog | "Stylized Low Poly German Shepherd" (DreamNoms), 1.25 m long | idle, walk, run, lie, sit, scratch, twitch | `bark` = the `SnoutLower` jaw bone opens with the bark sound |
| cat | "Tuxedo Cat Animated 2.0" (DreamNoms), 0.34 m tall | idle, walk, sit, swoosh, sitdown, standup | `run` = walk ×2.3; `lie` = sit; tail swish on some idle legs |
| macaw | "Scarlet Macaw" (Mateus Schwaab), recoloured to an arara-azul (`recolor: 'hyacinth'`), 0.8 m long | idle, preen, fly | a `pair` entry draws two birds, the second offset (0.9, 0.3, 0.6) and flapping a quarter-cycle out of step |
| monkey | "Macaque Monkey – Toon Animated" (ToonWorks), four-legged, 0.5 m tall; CC BY-NC, commercial licence to buy (`UNLICENSED_ASSETS_README.txt`) | idle, walk, run, jump, sit, happy, eat | `climb` = walk ×1.3 pitched nose-up against the column; `unicycle` = sits (`sit`) on a wheel, fork and seat built in code; `poke` = `happy` (stands up and hops) |

Licences: read on each model page before use; CC-BY needs the credit in `CREDITS.md`. Anything that is
neither CC0 nor CC-BY goes in the root `UNLICENSED_ASSETS_README.txt`.
