# Evanston residential trees

The default system in `src/systems/canopy/index.ts` runs only in Evanston. Run it after home preparation, street planting and the prop layers that reserve yards. It reads the existing street sites and home layout, leaves those systems intact, and publishes its own accepted sites on the canopy group's `userData.sites`. If streets are unavailable it computes the shared street layout for clearance checks.

## Planting and growth

The offline cover tool samples a 2,220 m square of the shared USDA orthophoto. Each 10 m cell stores a vegetation score derived from green contrast, luminance and image texture. This guides tree density, height and candidate selection. It cannot identify individual trees, species or property boundaries. Seeded candidates come from front and rear gardens, gaps in the public planting, and leafy patches near mapped avenues. Street trees in parks remain under the streets system.

Live data takes precedence over the score. The system checks building outlines, garage doors, drives, front walks, porches, mapped water, other mapped area polygons, street fixtures, trees, road edges and registered prop bodies. The minimum building setback is 2.52 m for young trees and 3.18 m for older ones. Only verge trees may approach within 3.85 m of a principal street, with centres about 0.84 m beyond the asphalt. Where space permits, mature branches grow over low roofs. Taller walls limit crown width. The checks protect trunk positions. Moving twigs, foliage and fallen trees can still intersect nearby objects.

The three growth forms are maple, broad oak and flowering cherry. The two branching plans share their junctions between levels of detail. Each has six main limbs, eighteen secondary forks and a separate crown of smaller branches above the central leader. The models add short shoots near the trunk, a few dead tips and longer, irregular growth at the edges. The closest models carry more than 3,000 individually cupped leaf or flower cutouts in addition to the curved twig sprays. Wind bends the woody skeleton and lets the tips flutter.

The close trunk has 56 vertices around each ring plus a duplicate at the UV seam. Rings are spaced at most 3.2 cm apart along the lower stem of the unscaled model. Branch scars and flutes displace the surface and alter the bark grain. The geometry stores a normalized byte named `barkDepth` to weight the scanned displacement. Its seam vertices share positions, normals and weights, and the shader uses the same bark height in both the visible and depth passes. Narrow twigs have zero weight. U wraps once around each branch and V follows the stem length. The source scans and artistic substitutions are recorded in [credits-canopy.txt](credits-canopy.txt). Paved verge openings use the wood-chip scan with chips and tufts. Parkway trees grow directly out of the grass. The flowering model has wind-driven petals.

## Cost and behaviour

When the shared woodland atlas is ready, `ctx.treeField` takes over distant upright trees. The woodland renderer chooses its range per tree. During the measured run this began around 35 m on low and 54 m on high. The canopy system keeps the collision and damage state of every tree, including trees drawn by the atlas. A falling tree uses geometry again. If the atlas is unavailable, five geometry levels cover the full view.

| Geometry level | Shared cap on high | Shared cap on low | Triangles per tree |
| --- | ---: | ---: | ---: |
| Close | 4 | 2 | 73,678–74,692 |
| Near | 16 | 7 | 10,740–10,742 |
| Middle | 65 | 24 | 1,386 |
| Distant | 324 | 119 | 216 |
| Horizon | 4,640 | 1,760 | 24 |

The close level has three species batches. Near and middle each use two branching plans. Distant and horizon each use one. Three more batches provide contact shade, tree wells and petals. Shadow casters add work in the shadow pass. Low tier skips shadows on the two outermost geometry levels.

The selection uses the projected tree size, field of view, device tier and available slots. In the geometry fallback, all trees within 20 m qualify for close detail and those within 70 m qualify for near detail. When a level fills, the next level takes the remaining trees. No large bough cutouts are used in the first two levels. The outer models use curved clusters that stay fixed in local coordinates. The farthest trees use distance buckets with a stable per-tree bias to distribute the cutoff. Wind and petals continue moving while the camera is still.

Hits query a 64 m grid. Stress accumulates, burning darkens wood and leaves, and force can topple or loft a tree. Meteor craters can remove trees. Falls use a timed pivot, translation and settling bounce. Trunk collisions deactivate immediately on uprooting and return on reset. There is no secondary collision simulation for fallen branches. Reduced motion suppresses launch and attenuates wind.

## Reproduction

From the repository root, use the installed TypeScript runner. The first atlas run retrieves the CC0 scans into the local artifact cache. The cover step expects the existing north-up `artifacts/aerial/evanston-1110-4096.jpg` prepared by the shared aerial tool. The game loads all seven canopy WebP textures locally. The cover grid is bundled with this system.

```sh
node_modules/.bin/tsx tools/canopy/atlas.ts
node_modules/.bin/tsx tools/canopy/boughs.ts
node_modules/.bin/tsx tools/canopy/cover.ts
node_modules/.bin/tsx --test tests/canopy/canopy.test.ts
node_modules/.bin/tsx tools/canopy/profile.ts
```

The profile runs the actual module against the district and street layout with an initially empty prop grid. Each view moves through 100 camera positions and times 80 updates after warmup. It measures CPU culling, pose and instance-buffer preparation only. Integrated counts vary as earlier prop layers claim planting sites. GPU, postprocessing, texture decode and shadow costs are outside this benchmark.

## Measured snapshot

The 3,461-building map yielded 4,142 sites in isolation and 4,131 with the neighbouring layers active. The seven canopy WebPs and grid total 4,972,277 bytes. The separate woodland atlas is outside this count. The following local CPU profile measures the geometric fallback without the woodland atlas.

| Camera height | High draws | High triangles | High CPU median | Low draws | Low triangles | Low CPU median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.7 m | 9 | 264,474 | 0.15 ms | 8 | 157,450 | 0.15 ms |
| 48.656 m | 7 | 121,492 | 0.10 ms | 7 | 84,782 | 0.14 ms |
| 93 m | 6 | 123,024 | 0.12 ms | 5 | 59,510 | 0.15 ms |
| 1,350 m | 1 | 84,312 | 0.28 ms | 1 | 42,240 | 0.32 ms |

A separate lab test used the residential flyover at `w.rig.lookAt(-731,6,493,115,.38,-1.24,true)` and the sidewalk at `w.street(106.6,-104.4,[119.3,-132.2])`. At the flyover camera the geometric fallback drew 121,468 triangles on high and 86,914 on low. With the woodland atlas active, four residential trees used 3D geometry on high and none did on low. The atlas covered both private and public trees in a single additional draw.

GPU times below are medians of seven WebGL timer queries on local AMD Radeon graphics after two warm-up frames. Each sample renders only the residential canopy and, where indicated, the shared woodland batch. The test keeps shadow maps fixed and omits postprocessing and occlusion by neighbouring buildings. These measurements cover different sets of trees and describe the cost of the isolated passes. Full scene timing will differ.

| Rendered layers and camera | High, 1344 × 756 | Low, 1080 × 550 |
| --- | ---: | ---: |
| Residential geometry alone, flyover | 8.60 ms | 4.27 ms |
| Residential geometry alone, sidewalk | 15.20 ms | 8.13 ms |
| Residential geometry and woodland, flyover | 18.15 ms | 9.30 ms |
| Residential geometry and woodland, sidewalk | 17.22 ms | 8.21 ms |

A low-tier twilight check applied a tornado hit to a flowering verge tree. The trunk left the pavement, its collision body deactivated and the petal emitter stopped. Reset restored the upright model, collision and petals.

