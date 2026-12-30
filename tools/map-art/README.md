# World map art

`cells.json` says what each of the 195 squares is (terrain, whether one can pass, what is gathered) and which block repaints it. The design is `docs/superpowers/specs/2026-12-29-arte-do-mapa-design.md`.

```bash
cd tools/map-art && npm install && npm test
REALESRGAN=<folder> node enlarge.mjs        # once: today's art, 4x larger -> out/map.png
node cut.mjs menace-hills                   # work/<block>/: piece of the map, mask, text
node paint.mjs menace-hills --dry           # shows the request and its price, sends nothing
node paint.mjs menace-hills --ref shot.png  # PAID: a try, kept in work/<block>/try-N.jpg
node fit.mjs menace-hills work/menace-hills/try-1.jpg
node tiles.mjs                              # the game's files; then bump MAP_ART_VERSION
node ../../scripts/validate-world-map.js
```

- Only what is under the mask changes. A result that slid is put back; one that is another place is refused.
- `out/` and `work/` are not versioned: keep a copy of `out/map.png` once blocks are in it. `enlarge.mjs --again` starts over and loses them.
- `--ref` takes pictures of the 3D scenery without characters (`tools/arena-assets/preview/shoot-arena.mjs`, cropped).

## The key and the money

- The key is `~/.gemini_api_key` (permission 600). It travels only in the request's header. Only pieces of the map, pictures of the scenery and text about the landscape are sent.
- The model (`gemini-nano-banana-3`) has no free images: the key's project needs billing on (<https://aistudio.google.com/rate-limit>). Without it the answer is `429 … limit: 0 requests per day on Free Tier`, and nothing is charged.
- 4K is the default: about US$ 0.125 a try (`--size 2K`: about US$ 0.07). In 4K the generator refuses a mask of its own ("not supported for masked editing"): the mask goes as an ordinary picture explained by the text, and `fit.mjs` drops whatever changed outside it. `spend.json` adds it up and the script stops at US$ 3.50. Compare the first one with Google's own billing page.

## Third parties

- [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause), model `realesrgan-x4plus`, through `realesrgan-ncnn-vulkan` (MIT): release `v0.2.5.0`, `realesrgan-ncnn-vulkan-20220424-ubuntu.zip`, sha256 `e5aa6eb131234b87c0c51f82b89390f5e3e642b7b70f2b9bbe95b6a285a40c96`. Runs on this machine; not versioned.
- Images made by Google's generator carry its invisible SynthID mark.
