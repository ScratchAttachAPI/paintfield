# Credits

Source and licence of everything the game distributes. [ART.md](ART.md) explains how the cover and the models were made.

## Poly Haven · CC0

The [CC0 licence](https://polyhaven.com/license) allows commercial use without attribution. The originals were converted by [tools/bake](tools/bake): textures into AVIF pairs (colour and height; normal, roughness and occlusion), and meshes into engine buffers.

| File in public/assets | Resource | Use |
| --- | --- | --- |
| sky-hdr, probes.bin | [Sunset Forest](https://polyhaven.com/a/sunset_forest) | Sky, reflections and indirect light |
| litter | [Forest Leaves 04](https://polyhaven.com/a/forest_leaves_04) | Leaf litter |
| moss | [Forrest Ground 01](https://polyhaven.com/a/forrest_ground_01) | Mossy ground |
| dirt | [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) | Dirt trails |
| mud | [Brown Mud Leaves 01](https://polyhaven.com/a/brown_mud_leaves_01) | Mud and puddles |
| planks | [Weathered Brown Planks](https://polyhaven.com/a/weathered_brown_planks) | Barricades |
| bark | [Pine Bark](https://polyhaven.com/a/pine_bark) | Tree trunks |
| concrete | [Concrete Moss](https://polyhaven.com/a/concrete_moss) | Concrete walls |
| timber | [Rough Wood](https://polyhaven.com/a/rough_wood) | Posts and beams |
| rock, rock0–2 | [Rock Moss Set 02](https://polyhaven.com/a/rock_moss_set_02) | Rocks |
| branch, branch0–2 | [Dry Branches Medium 01](https://polyhaven.com/a/dry_branches_medium_01) | Fallen branches |
| debris, debris0–1 | [Bark Debris 01](https://polyhaven.com/a/bark_debris_01) | Bark chips |
| grass-dry, grass_dry* | [Grass Medium 02](https://polyhaven.com/a/grass_medium_02) | Dry grass |
| fern_02, fern_a, fern_b | [Fern 02](https://polyhaven.com/a/fern_02) | Ferns |
| grass_medium_01* | [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) | Grass |

## Made for this project

| File | Source |
| --- | --- |
| gun-*, hand-*, guard-*, helmet*, pod*, harness*, armband*, sleeve, gauntlet, cuff, piping | Original sculpts from [sculpt.py](tools/bake/sculpt.py) |
| woodland.webp | Generated image, see ART.md |

## Other sources

| File | Source | Licence |
| --- | --- | --- |
| fir*, spruce* | [TreeGen 2.30.0](https://github.com/SamG-Coder/ProcThreeTree/releases/tag/v2.30.0) | [MIT](public/assets/TreeGen-LICENSE.txt) |
| athlete.*, uniform*, uniform2* | [Female Soldier, Grab3D](https://grab3d.com/models/characters/female-soldier/) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/), checked on the source page on 2026-12-28 |
| Anton, Barlow Condensed, Inter | Fontsource packages | [OFL](public/licenses) |
| AgX curve in post.wgsl | Approximation published by Benjamin Wrensch | Formula reimplemented in WGSL |
