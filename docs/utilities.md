# Evanston overhead utilities

The default factory in `src/systems/utilities/index.ts` is scoped to Evanston. Run it after streets, gardens, boundaries and canopy. It reads the current street and tree placements, the prop collision grid and the prepared home sites. It adds one standing collider per mast. All coordinates and dimensions use metres.

## Placement and appearance

Runs follow a single verge of selected residential streets and alleys. The solver searches along each block for gaps between fixtures, trees, driveways, paths and cross streets. It rejects spans that intersect building footprints or lamp arms. House drops use a separate clear path to an upper-wall bracket. Guys only appear where the terminal has an unobstructed anchor. The routes are generated scenery.

A shared instanced silhouette casts shadows. A second instanced layer adds the close hardware, including the porcelain skirts, ground staples, jumper wires, drip loops, service brackets, labels and perched starlings. A third draw projects antialiased cable strips. Each vertex evaluates the gravity catenary through two supports of potentially different heights. A fourth draw runs for up to half a second after nearby failures. Pendant lamps use emission. The scene lighting remains with the sky system.

| Budget | High | Low |
| --- | ---: | ---: |
| Pole instances | 220 | 105 |
| Close assemblies | 30 | 14 |
| Conductors | 1,060 | 520 |
| Chords per conductor | 24 | 14 |
| Max pole range | 390 m | 261 m |
| Hardware range | 108 m | 65 m |
| Local texture bytes excluding the generated labels | 207,392 | 154,016 |

Pole and wire buffers stay idle until there is motion, damage or a change of visible neighbourhood. Damage follows simulation time. The mast pivots at its foot, the lamp extinguishes, the solid collider releases and the wires slacken. A failed service connection drops away from a broken wall. Reduced motion suppresses the arc, rebound and wire oscillation. Reset restores the original placement. Loose wires are visual and have no contact damage or player collision. The interactive damage response is an approximation of a fault, without an electrical network simulation.

## QA locations

The following views were checked against the 3,461-building municipal-data map. In the integrated scene on that map both tiers generated 582 poles. Placement counts change when footprints, planting or fixture data change. The regular test fixture uses the street layout alone and checks all cable paths, with separate tests for occupied locations.

Use `node tools/photo.mjs` with the existing development server. In PowerShell run the following command from the project root.

```powershell
node tools/photo.mjs utilities/recheck 'm=evanston' `
  '01::w.street(-716,481.5,[-681,493]);advance(6,.068)' `
  '02::w.street(-1029,480,[-992,493]);advance(6,.068)' `
  '03::w.street(-66,-451.7,[-29,-440]);advance(6,.068)' `
  '04::w.street(-57,551,[-40,518]);advance(6,.068)' `
  '05::w.street(-258.5,-394,[-258,-360]);advance(6,.068)'
```

The first two views face east on Monroe Street. The first transformer is at X = −702.8, Z = 494.0. The third view is Hamilton Street. The fourth shows Judson Avenue and the fifth shows a garage alley. The walking controller may move a starting point slightly to clear props. Use `m=evanston&low=1` to exercise the low tier. The recorded low-tier lab checks used a desktop GPU. They do not measure physical phone frame rates.

```powershell
node_modules/.bin/tsx.cmd --test tests/utilities/utilities.test.ts
node_modules/.bin/tsc.cmd --noEmit --skipLibCheck --strict --target ES2022 --module ESNext --moduleResolution Bundler --isolatedModules --verbatimModuleSyntax --types vite/client,node src/systems/utilities/index.ts tests/utilities/utilities.test.ts
```
