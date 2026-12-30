# World map art

`cells.json` says what each of the 195 squares is (terrain, whether one can pass, what is gathered) and which block repaints it. The design is `docs/superpowers/specs/2026-12-29-arte-do-mapa-design.md`.

**The map in the game was drawn from scratch on 2026-12-30**, in one picture and then region by region (Python with numpy and Pillow; `work/` holds the pictures, not versioned):

```bash
python3 layout.py work/whole/layout.png     # positions only, from cells.json (versions 1 to 3 began here)
python3 collage.py work/whole/draft.jpg     # version 3 with every misplaced thing moved to its square
node whole.mjs work/whole/draft.jpg whole.txt 5:4 work/whole/v4.jpg --dry    # without --dry: PAID
python3 base.py                             # version 4 corrected: what every region is detailed from
python3 regions.py crop 0 2 && node whole.mjs work/whole/0-2.jpg regions/0-2.txt 1:1 work/whole/0-2-a.jpg   # PAID
python3 regions.py put 0 2 work/whole/0-2-a.jpg     # joins it where it differs least from its neighbours
python3 regions.py touch shore              # a retouch of regions/touch.json; paint it with 2K, then: join shore <picture>
python3 final.py && node tiles.mjs          # out/map.png, then the game's files; bump MAP_ART_VERSION
```

- Move things in the draft, not in words: the generator keeps the positions it sees, and ignores sizes it is told.
- Paint regions that do not touch each other first; the others then continue them.
- `map-final-13770x11934.jpg`, kept outside the repository with the 4K pictures, is enough to start a retouch from.

What follows is the older way, repainting single blocks under a mask. Its map was refused (patches of another light, blurred leftovers); `chosen.json` and `patches.json` rebuild that one, not today's. The key and the money work the same in both.

```bash
cd tools/map-art && npm install && npm test
node build.mjs                              # out/map.png from the old art and the tries of chosen.json (30 s, free)
node cut.mjs menace-hills                   # work/<block>/: piece of the map, mask, text
node paint.mjs menace-hills --dry           # shows the request and its price, sends nothing
node paint.mjs menace-hills --ref shot.png  # PAID: a try, kept in work/<block>/try-N.jpg
node fit.mjs menace-hills work/menace-hills/try-1.jpg   # lays it over out/map.png; then add it to chosen.json
node tiles.mjs                              # the game's files; then bump MAP_ART_VERSION
node ../../scripts/validate-world-map.js
```

- `chosen.json` is the map: the tries that made it, in the order they are laid. The tries themselves are not versioned (`work/`, 4K pictures): without them `build.mjs` says which are missing, and new blocks can only be cut from the 918 px tiles. Keep a copy outside the repository.
- Starting with nothing: `start.mjs` enlarges the old art plainly into `out/map.png`. No AI enlarger: it melts small houses, and the generator then copies the melted shapes.
- Only what is under the mask changes. A result that slid is put back, its colours are matched to the margin, and one that is another place is refused.
- `patches.json`: repairs off the grid, over places where two blocks meet badly.
- `--ref` takes pictures of the 3D scenery without characters (`tools/arena-assets/preview/shoot-arena.mjs`, cropped); `--style` a finished piece of the map; `--note` a sentence more.

## What the generator does with what it gets

- **Look at `work/<block>/base.png` before paying.** What is wrong there comes back wrong, only sharper.
- What is legible it only retouches. So the area to repaint goes out of focus (`--detail`, 36 pixels a square): blots give it the composition and leave the drawing to it.
- It keeps the light it finds: asking for night over a day picture does nothing. `drafts/<block>.night.svg` turns an area to moonlight first.
- What is to be there and is not in the old art goes into a draft. Best `drafts/<block>.json`, pieces of the finished map standing elsewhere: out of focus they look like the real thing. `drafts/<block>.svg` does for rivers, beaches and fields, but flat repeated shapes (peaks, round trees, a patch of earth) are painted as flat repeated shapes.
- Blocks that touch are painted one after the other, each seeing the last; blocks that do not, at the same time.

## The key and the money

- The key is `~/.gemini_api_key` (permission 600). It travels only in the request's header. Only pieces of the map, pictures of the scenery and text about the landscape are sent.
- The model (`gemini-nano-banana-3`) has no free images: the key's project needs billing on (<https://aistudio.google.com/rate-limit>). Without it the answer is `429 … limit: 0 requests per day on Free Tier`, and nothing is charged.
- 4K is the default: about US$ 0.125 a try (`--size 2K`: about US$ 0.07). In 4K the generator refuses a mask of its own ("not supported for masked editing"): the mask goes as an ordinary picture explained by the text, and `fit.mjs` drops whatever changed outside it. `spend.json` adds it up and the script stops at US$ 8. The money is set aside before asking, so a lost answer stays counted. The whole map took 40 tries, US$ 5.05.

## Third parties

- Images made by Google's generator carry its invisible SynthID mark.
