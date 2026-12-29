# Art and licences

The cover image in [woodland.webp](public/assets/woodland.webp) was generated for this project with the built-in Imagegen tool and converted to WebP. It is the menu background. The menu thumbnail and the match itself are rendered by the WebGPU engine.

## Final cover prompt

Use case: photorealistic-natural. Create an extremely polished cinematic key art photograph for an adult competitive outdoor paintball simulation. Wide 16:9 landscape 2560x1440, edge-to-edge image only, no typography anywhere, no graphics or logos. Medium close-up low angle intense sports portrait in action of ONE formidable professional paintball athlete masked entirely, shouldering his sleek pro sport black tournament paintball marker, facing to the LEFT in a hunched aggressive stance, both black armored sport gloves gripping marker, tucked elbow and front shoulder large in foreground on far right. Black full-face sport paintball mask with intricately vented lower grill, curved reflective deep amber-gold mirrored goggle shield reflecting trees and warm light and a few flecks of yellow paint, worn black fabric head wrap with trailing ends, subtle olive charcoal technical jersey with real woven texture and protective padding, a wide golden-yellow fabric team band around his upper arm, scattered realistic flecks, smears and thick little splashes of bright mustard yellow paintball paint across his near shoulder and equipment. Professional electronic paintball marker has a prominent large black streamlined oval paintball hopper on TOP, a narrow long ported barrel pointing toward the left slightly downwards and compressed air tank tucked under chin. Composition critical: athlete dominates the RIGHT HALF of picture, center of mask at 74% across, 31% from top, top of head within picture with 9 percent space above. Marker barrel ends at 39 percent across, 63 percent down. Left 40 percent of image is empty dark soft-focus shadowy olive pine woodland arena with out of focus rough timber barricades and mist. Background: outdoor woodland paintball arena in tall pine forest, golden late afternoon low sunlight shining diagonally through the trees behind the player's head, atmospheric shafts of dusty light in upper center and glowing tiny flecks of floating dust. Deep rich cool shadow greens, filmic charcoal blacks, warm golden highlights. Rim light catches threads, gritty lived-in textures and glint on visor. Expensive live-action sports commercial shot, ultra photorealistic, razor detailed focal subject, shallow depth of field, subtle fine film grain, high contrast, believable natural colors. No text, no UI, no insignia, no firearms, no military helmet, no sci fi, no illustration, no other figures.

## Materials and vegetation

Textures, sky and scanned models come from Poly Haven under CC0. [CREDITS.md](CREDITS.md) lists the source of every file. The scripts in [tools/bake](tools/bake) do the conversion.

## Equipment

The marker, loader, gloves, helmet, pod harness and sleeves are original sculpts made for this project. [sculpt.py](tools/bake/sculpt.py) describes each part as a signed distance field in metres, extracts the surface, and stores ambient occlusion and edge wear in every vertex. [simplify.mjs](tools/bake/simplify.mjs) then writes a near and a far version. No third-party model is involved. To change a part, edit its field and run:

```sh
python tools/bake/sculpt.py raw
node tools/bake/simplify.mjs raw public/assets <meshoptimizer package folder>
```

The first script needs numpy. The second uses [meshoptimizer](https://github.com/zeux/meshoptimizer) (MIT) offline, and the game does not ship it.

## Trees

The firs are Poly Haven scans. The originals model every needle, up to four million triangles per tree, but each tree repeats only seven different twigs. [trees.py](tools/bake/trees.py) finds every twig, renders each of the seven once into an atlas, and puts a bent card exactly where every twig used to be. [scans.mjs](tools/bake/scans.mjs) simplifies the wood and the other scanned props, and [scanpack.py](tools/bake/scanpack.py) packs their textures.

```sh
python tools/bake/trees.py <downloads/mod> raw public/assets
node tools/bake/scans.mjs <downloads/mod> raw public/assets <meshoptimizer package folder>
python tools/bake/scanpack.py <downloads> raw public/assets
```

## Boards and ground

Barricades are built board by board. The engine generates five board shapes with bow, chips and split ends, and [planks.py](tools/bake/planks.py) lays photographed boards out in strips so that every board wears one whole real board. The visible ground rolls by up to three centimetres. Collisions stay flat.

## Athletes

The athletes' body, uniform, and walk and run cycles were adapted from [Female Soldier by Grab3D](https://grab3d.com/models/characters/female-soldier/), offered under CC0. [uniform.py](tools/bake/uniform.py) cuts the body out of the 800,000 triangle scan and transfers its folds to the 64,000 triangle game mesh as a normal map. The head and hands were replaced with our own equipment. Weights and motion tracks were converted to the engine's format.

## Light

Bounced light combines the baked probes with a screen-space pass based on [Screen Space Indirect Lighting with Visibility Bitmask](https://arxiv.org/abs/2301.11376) (Therrien, Levesque and Gilet, 2023), written from scratch in WGSL. After changing the arena, bake the probes again with [arena.ts](tools/bake/arena.ts) and [probes.py](tools/bake/probes.py).

The reels, walls and field house are original procedural models. 

## Sound

Shots, impacts, footsteps, breath, birds and wind are field recordings by Joseph Sardin, including real paintball markers firing at wood and at metal drums. [sounds.py](tools/bake/sounds.py) cuts single sounds out of them, levels them and packs them into one file. [audio.ts](src/engine/audio.ts) places them in space: distance dulls and delays a sound, walls muffle it, and the woods and the hut answer with their own echo. A few quiet layers, such as the thump of a shot and a ball passing the mask, are synthesised.

```sh
python tools/bake/sounds.py <recordings> public/assets
```

Anton, Barlow Condensed and Inter are distributed through the Fontsource packages. Their licence texts are in public/licenses.
