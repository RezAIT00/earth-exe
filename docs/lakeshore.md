# Evanston lakeshore

The district loader creates this system after the residential module. Other maps get a no-op system. There are no changes to the map, building footprints, district terrain, sky, water renderer or water physics.

## Construction

Four sloping foreshore strips follow the east side of the district. Three dry extensions cover the sand behind the piers and north revetment. Cross sections use the mapped shoreline, dry beach outlines and grade breaks. The sand descends through the mean water level at −1.8 m and continues below the ordinary wave troughs. A narrow swash mesh samples the existing ocean function and varies the angle, timing, breakup and reach of its foam. The water system draws the main lake, waves and flood. No additional scene or reflection pass is used.

Each rock instance uses a clipped, roughened hull, a stone scan, contact darkening and an algae line. The aggregate bed underneath extends into the lake. Shore detail includes wet gravel, branched driftwood, sand ripples, alternating heel and toe impressions on high detail, marram, dune fences, three plank walks, four timber groynes, five lifeguard stands and kayak racks. The red and cream enamel signs use an original canvas atlas. Hardware, rescue rings, rope, flag cloth, sheet piles, beach furniture and boat hulls are generated locally.

Evanston's existing overhead survey helped place the beach features. Positions and details are artistic approximations. The only shipped image assets are the eight CC0 WebP maps listed in credits-lakeshore.txt. The district's existing map attribution still applies.

## Walking and damage

The module chains the existing Context.walkSurface callback and restores it on disposal. The walker samples the same continuous beach profile used to build the mesh. The terrain damage and porch callbacks retain priority. PropGrid holds obstacles such as towers, boat racks, fences and piers. A hit immediately disables the corresponding collider. A tsunami must reach a piece and raise local water above it before that piece can detach. Movement uses simulation time. Blast pieces land at a repeatable pose, and spent flood pieces disappear. Reset restores the original transforms, visible geometry, contact shading, colliders and scar cutouts.

The storm response uses grouped pieces. The underlying sand and rock bed stay in place. Tiny loose gravel, individual grass blades and swash are visual details. Picking and systems that use city.waterAt directly still see the original map water boundary. Walk height between mesh vertices is an analytical approximation.

## Budget and checks

The shoreline has ten main-pass draws at most. These cover sand, swash, the revetment bed, three rock instance sets, grass, timber, beach equipment and contact shadows. Shadow passes depend on the host. Total WebP payload is 1,794,412 bytes. Low detail requests 1,274,560 bytes by skipping three normal maps.

The local inspection tool counts submitted geometry from the shoreline alone, before renderer culling and shadow passes. Geometry buffer capacity was 18.1 MiB on high and 10.7 MiB on low, excluding textures and CPU staging. Low detail reduces tessellation, draw distances, instancing limits, shader samples and shadow casters.

| Sample position in metres (x, y, z) | High draws | High triangles | Low draws | Low triangles |
| --- | ---: | ---: | ---: | ---: |
| Central station (430, 2, −152) | 9 | 318,646 | 7 | 66,012 |
| Boat racks (370, 2, −718) | 9 | 326,738 | 8 | 79,706 |
| Central pier (440, 18, −33) | 10 | 366,190 | 9 | 76,094 |
| South beach (565, 15, 860) | 8 | 295,817 | 8 | 70,937 |

The development lab was checked in desktop Chromium on both settings, including daylight, night, impact, flood and reset. These runs do not measure physical phone performance. Local QA images are in artifacts/lakeshore. Useful camera targets are the central station from x 438, z −156 looking at 433, −152 and the waterline from 454, −152 looking at 478, −159.

## Reproduction

From the workspace root, run the following commands with the existing dependencies.

```text
node_modules/.bin/tsx --test tests/lakeshore/lakeshore.test.ts
node_modules/.bin/tsx tools/lakeshore/inspect.ts
node_modules/.bin/tsc --noEmit --pretty false --target ES2022 --module ESNext --moduleResolution Bundler --verbatimModuleSyntax --strict --skipLibCheck --types vite/client,node tests/lakeshore/lakeshore.test.ts tools/lakeshore/inspect.ts
```

To regenerate the textures, run `node tools/lakeshore/materials.mjs`. It uses the local source cache when available and downloads missing CC0 originals from Poly Haven. This step is unnecessary for normal builds.
