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
```

Output contract: root node `Fauna`, feet at y = 0, facing +Z, metres; lowercase clips. `build.mjs` reuses
`tools/monster-assets/lib/native.mjs` (clip copy, size and facing normalisation).

| Species | Model | Clips | Missing clips, done in the client (`town-fauna.ts`) |
|---|---|---|---|
| chicken | "Chicken - rigged" (Maf'j Alvarez), 0.42 m tall | idle, walk, peck, sit | `run` = walk ×2.6; `fly` = walk ×3.4 with a pitch-up flutter (the rig has no wing bones) |
| dog | "Stylized Low Poly German Shepherd" (DreamNoms), 1 m long | idle, walk, run, lie, sit, scratch, twitch | `bark` = the `SnoutLower` jaw bone opens with the bark sound |

Licences: read on each model page before use; CC-BY needs the credit in `CREDITS.md`. Anything that is
neither CC0 nor CC-BY goes in the root `UNLICENSED_ASSETS_README.txt`.
