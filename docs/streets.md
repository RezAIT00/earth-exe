# Streets

The default factory in [index.ts](../src/systems/streets/index.ts) takes the shared Context, adds one group to its root, and returns update, onEvent and dispose. It registers prop footprints if a prop index is present. The shared tree field can take over distant trees. Streets adds no lights. The system listens for hit and UI reset events. Motion uses simulation time and pauses with the clock. Prop damage is visual. It never calls hit, changes buildings, steers vehicles or changes player collision.

## Placement

The centreline, half-width and sidewalk margin follow the ground system. A spatial index checks the entire prop base against nearby road segments. Polygons exclude building footprints, water, sand and rail, including holes. Park groves use a seeded distribution with clearings and perimeter seating. Avenue trees leave space for lamps and mast arms. Grates face the curb independently of trunk rotation.

Mast arms use the traffic system's rounded intersection phase and 24-second cycle. A wider approach gets the first green interval. Split intersections and equal-width ties can differ from the traffic graph. Street blades use available map names. Route diagrams, speed-limit plates, one-way arrows and stop locations are illustrative street dressing.

## Rendering and damage

[Tree geometry](../src/systems/streets/trees.ts) shares a scaffold of 12 limbs in three overlapping layers. The closest tree has 48 secondary forks, 192 terminal shoots and 2,406 individually placed blades, including sparse tips and new growth on the stem. Bent, alpha-tested groups of scanned leaves fill the interior. At the base, seven buttresses meet a fluted trunk with pruning stubs, continuous bark coordinates and height displacement. The [shader](../src/systems/streets/canopy.ts) varies crown spread and tilt within the planting width. Scanned normals follow the orientation of each leaf or trunk. Light passes through the foliage in proportion to direct sun visibility. The depth and colour passes share the crown shape, displacement, wind, tornado bending and branch transition order.

On each visibility rebuild, Streets restarts the street subset of the [tree field](../src/systems/forest/index.ts). For each stationary tree, the field decides whether to draw it using the same site and scorch state. The meshes below cover close views, falling trees and all distances while the field is unavailable. The field sets its own switch distance. Changes in crown brightness and silhouette can still be visible at that boundary.

| Local mesh | Transition to next mesh on high | Triangles each | High capacity | Low capacity |
| --- | ---: | ---: | ---: | ---: |
| Closest | 21–26 m | 24,882 | 7 | 3 |
| Near | 62–74 m | 6,954 | 29 | 10 |
| Middle | 155–183 m | 1,386 | 146 | 52 |
| Far | Up to 3 km | 32 | 3,680 | 1,420 |

Low and mobile multiply transition distances by 0.68. Where capacity allows, adjacent meshes share an instance pose and tint through a transition, replacing one bough at a time. Shadows use the main camera distance. A falling tree or a full batch uses a single mesh. A second slot can be reserved slightly outside a transition to cover camera moves that do not trigger a rebuild.

Streets submits at most 17 main-pass batches including furniture. The camera selects instances from 64 m cells, reserving the closest slots for detailed meshes. Stationary views reuse their buffers. Only moving objects and changes of view or visibility require transform uploads. Low and mobile use a smaller print texture and omit distant tree shadows. Emissive traffic lenses and pedestrian signals go dark when broken.

Accumulated local impulse topples trunks and poles about the base. Unanchored furniture and shelters tumble and bounce, settling on the local crater height when available. Meteor impacts char nearby survivors and remove props and grates in the vaporised area. Elsewhere the square iron grate remains when its tree falls. Airborne props use approximate supports and do not perform secondary collision or emit further damage. Reset restores original positions and colours.

## Asset provenance

The photographic leaves and bark come from four Poly Haven CC0 assets. [Source credits](credits-streets.txt) list the authors, licenses, inputs and processing. The generator reprojects the two leaf scans onto palmate and pointed blades, then pairs them with plane and oak bark. These broadleaf forms are illustrative. The map does not specify the species at each address. Street geometry, materials and print designs are original. Labels use the local browser sans-serif font. Geographic names and coordinates come from the shared map and retain its attribution.

The offline [atlas generator](../tools/streets/atlas.ts) caches the licensed inputs under `artifacts/streets/source`. It uses Sharp to build [leaf cutouts](../public/streets/plane.webp), [leaf normals and exposure](../public/streets/veins.webp), [bark](../public/streets/bark.webp) and [bark normals and height](../public/streets/relief.webp). The four local WebP files total 2,434,868 bytes and load from the Vite base URL. The runtime generates a shared atlas for signage, galvanized steel, signal glass, crossing pictograms, bench slats and iron grates once per city.

## Checks

Run from the project root in PowerShell.

```powershell
node_modules/.bin/tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --types 'vite/client,node' --skipLibCheck --strict --allowImportingTsExtensions tests/streets/streets.test.ts tools/streets/ground-audit.ts tools/streets/atlas.ts tools/streets/contact.ts
node_modules/.bin/tsx --test tests/streets/streets.test.ts
node_modules/.bin/tsx tools/streets/ground-audit.ts
```

The optional ground audit uses the other system's road ribbons and local district files. In the checked snapshot every placement centre was on a sidewalk, park or plaza, outside water and building footprints.

| District | Placements | Trees | Invalid centres |
| --- | ---: | ---: | ---: |
| New York | 24,713 | 10,007 | 0 |
| Chicago | 35,055 | 14,700 | 0 |
| San Francisco | 27,155 | 10,082 | 0 |

The [street tests](../tests/streets/streets.test.ts) exercise both tiers on a synthetic grid without the tree field. The eye-level limits allow the denser trunk and terminal shoots. A separate assertion keeps the prior instance and furniture limit by counting trees at their former weights. Aerial limits remain unchanged. The tests also check scanned texture channels, branch order, paired instance transforms and replacement of the tree field while the camera is stationary.

| Synthetic camera | High triangle limit | Low triangle limit |
| --- | ---: | ---: |
| Street at (0, 1.7, 0) | 570,000 | 256,000 |
| Aerial at (50, 320, 133) | 146,000 | 55,000 |

The [Evanston and New York captures](../artifacts/foliageD/streets/README.md) include the full scene, close-ups, renderer handoffs and isolated desktop timings. They cover both quality settings. Physical phone performance is unmeasured.

The optional art commands below rebuild the four sheets and rasterize the geometry for silhouette and alpha checks. The first requires network access on a cache miss. Add `--leaves` to rebuild only the two foliage sheets. The second uses one unbent tree variant and omits runtime shading, glass, text and lighting effects.

```powershell
node_modules/.bin/tsx tools/streets/atlas.ts
node_modules/.bin/tsx tools/streets/contact.ts
```
