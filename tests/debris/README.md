# Debris verification

Run the isolated tests and strict TypeScript check from the repository root.

```powershell
node_modules/.bin/tsx.cmd --test tests/debris/*.test.ts
node_modules/.bin/tsc.cmd --noEmit --target ES2022 --module ESNext --moduleResolution bundler --skipLibCheck --strict --verbatimModuleSyntax --types vite/client,node tests/debris/physics.test.ts tests/debris/geometry.test.ts tests/debris/cover.test.ts tests/debris/load.ts tests/debris/ruins.test.ts
```

## Lower Manhattan visual check

The original comparison frame is `artifacts/wreck-f/2/baseline/04.png`. The updated high and low captures are in `artifacts/wreck-f/2/nyc/` and `artifacts/wreck-f/2/nyc-low/`. The captures use desktop Chromium at 1536 × 864. Lighting, traffic and building motion can change as the other systems evolve.

With the lab already running on port 5184, repeat either quality tier in its own directory. Use `m=nyc&low=1` for low settings.

```powershell
$env:W='1536'
$env:H='864'
node tools/photo.mjs "wreck-f/2/check-$([DateTime]::Now.Ticks)" "m=nyc" `
  "01::w.rig.lookAt(-24,16,-15,300,.89,.15,true);w.impact('meteor',-24,0,-15,1.42);advance(110)" `
  "02::advance(150)" "03::advance(410)" `
  "04::w.rig.lookAt(-24,6,-15,143,.49,.3,true);draw(.08)" `
  "05::w.street(-24,3,[-24,-50]);draw(.07)" `
  "east::w.street(13,-8,[44,-21]);draw(.07)" `
  "west::w.street(-43,-3,[-60,-4]);draw(.07)" `
  "detail::w.aerial(false);w.rig.lookAt(47,5,-21,50,.44,.43,true);draw(.06)" `
  "06::w.reset();w.rig.lookAt(-24,35,-15,390,.93,.15,true);w.impact('quake',-24,0,-15,1.23);advance(112)"
```

Review the following views.

- Frames 01–03 cover the impact, initial collapse and settled district. Frame 04 shows the crater rim about 23 seconds into the simulation. Broken floors and dark spandrels should leave surviving shells visible around the east and west edges.
- Frame 05 faces north from the crater. The east and west views move to the two piles. Check for broken columns, open bays, glazing, girders, shadow contact and uninterrupted evacuation.
- The detail view shows the top of the east pile. Look for variation between neighboring floors and changes in brightness between the dusty upper surfaces and cut edges.
- Frame 06 checks reset followed by another large event. The crater and old debris should disappear before the earthquake.
- The pass2 diagnostic frames 10 and 11 show the west edge with and without the entire Debris group. The larger wall shells are drawn by the building systems. Crater rocks are separate from the structural debris.

## Automated coverage

The 19 tests exercise both geometry and simulation.

- Ruins tests cast 128 rays through each of the three structural meshes on each tier. They require openings and obstructions, exposed edges, mixed surface types, shadow casting, narrow footprints and limited vertical relief. Intermediate folded shapes are checked for nondegenerate faces, finite normals and conservative culling bounds.
- Stacked floors share an exposed layer. Breaking the upper floor must restore the lower one. A low-tier stress case queues 220 additional landings in one neighborhood, then verifies that a different early site survives and can still be released.
- Geometry and source tests cover closed flying solids, volume, UVs, winding, concave and stepped sections, transformed normals and event snapshots.
- Physics tests cover wind, gravity, pane orientation, spin, rebound loss, waves, suction, walls, water, sidewalks, elevated pavement and crater changes. The parked debris and contact masks must track terrain changes together.
- Lifecycle checks cover support loss, re-settlement, camera changes, reset, pause, uploads, disposal, a real fracture sequence and ten steps of 12,000 events on each tier.

## Capacity and integration

| Tier | Moving glass | All moving | Parked | Surface samples | Upper floors | Supports | Street edges | Maximum triangles in a color pass |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 4,352 | 5,248 | 1,604 | 4,096 | 196 | 145 | 82 | 417,790 |
| Low or mobile | 1,088 | 1,312 | 401 | 1,024 | 74 | 53 | 28 | 82,570 |

The totals assume all slots are active, including contact masks. There are up to 16 instanced draws per color pass. The three main structural meshes also cast shadows, adding up to 141,936 triangles on high or 27,508 on low when the directional map refreshes. Reflections and other scene passes can draw the same geometry again. The low setting was tested on desktop hardware. Phone performance remains unmeasured.

Each settled section is sampled using vertical intersections against its transformed prism. The cache protects the highest sample of each wider area when later landings reuse slots. A second grid selects an exposed upper face per bay. Ground supports use local pavement or crater height and nearby street debris follows the projected perimeter. Upper floors use an instanced morph so the shadow and color passes share the same folded shape. The fragments use local concrete and rubble scans credited in `docs/credits-debris.txt`. A depth raster bakes local occlusion, and cut edges carry a distance attribute for chipped finishes.

The surface layers are visual. They can overlap and never participate in navigation, picking or structural collisions. Individual fragments collide with the ground and larger fragments test standing walls on staggered ticks. They do not collide with each other. The bounded detail selection can change while moving between streets. Evanston residences keep their dedicated timber wreckage.

