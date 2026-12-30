# Street shops

The default factory in `src/systems/shops/index.ts` owns one mesh under `ctx.root`. Create it once per city, register landmarks before the first update, forward frames after camera movement and deliver simulation events. Call `dispose()` on district replacement. The system leaves renderer settings, lighting, city data, picking, collision and physics with their existing owners.

## Placement

The city grid supplies nearby buildings. A separate 48 m grid indexes road segments and shoreline edges. Ground-level polygon edges become retail bays when a street lies in front of the wall, roughly parallel to it and at most 19 m beyond the curb. Bridges and motorways cannot provide access. Landmarks, suspended structures, short walls and certain institutional or utility buildings are skipped.

Minimum distance from the full wall interval to roads and shorelines limits projections, with an extra 24 cm of clearance. Probes check obstructions such as party walls, courtyards and intervening water. A shared-edge check rejects duplicate fronts on overlapping building parts. Probes may miss very small adjacent structures. Door and display geometry stays within 25 cm of the collision wall at eye height. Canopies and projecting signs clear head height. The shop transoms stop at 4.865 m and appear only on sufficiently tall ground sections. The main building façade continues above them.

The sign atlas has 48 original identities across markets, bakeries, restaurants, banks, bookstores, residential lobbies, florists and delis. The allocator tries to avoid the same trade within 20 m and repeating a room or name within 46 m. A busy block can exhaust the available choices. Discovery order can change a block's initial assignment. Revisiting a block or resetting damage preserves the assignment.

On residential buildings up to 24 m tall with one bay on a wall, a lobby uses the façade's panel spacing. Fluted piers, brass fittings, sidelights and a low marquee frame the centre windows. The outer windows stay in their original vertical stacks. The entrance stops at 3.564 m so the full retail transom does not cover the next row of windows.

## Window displays and materials

- A ray through the glass intersects a virtual interior. Sixteen generated room images supply the walls, ceiling, floor and furniture. All the panes and the door use the same coordinates, with a separate vestibule and a runner at the threshold. Entrances favor the visible aisle. Selected stores have a side entry.
- One window per bay features an independently projected display 26–35 cm behind the glass. A ray intersects the merchandise, shelf and front rail separately, revealing the room behind them as the viewer moves. Cutouts include fruit crates, a pastry cloche, glassware, ferns, stacks of books, orchids, cut flowers and a two-level deli shelf. The atlas adds local price tickets.
- Metal frames, sills, tiled and paneled aprons, piers, recessed doors, tubular pulls, closer arms, number plates, intercoms, transoms and canopies share one physical material. Brick and stonework use scanned color and normal maps. Glazing combines scene lighting with a distorted street panorama and separate pane curvature. These opaque visual interiors cannot be entered. The reflected street approximates the surroundings and the projected interiors can stretch near a corner.
- Daylight controls interior exposure, sign lighting, transom blinds and night spill. Storm cover increases surface wetness and distorts the reflections. Rain motion uses simulation time, so pause freezes it and replay resets it. Reduced motion keeps the film stationary. Shops receive scene shadows. Contact darkening under lintels, trim, shelves and thresholds is local to the material.
- Three local WebP files in `public/shops/` total 2,084,490 bytes. The cutouts share GPU storage with canvas lettering, address plates, paper decals and wear. An unavailable sheet leaves the remaining layers usable. Disposal unregisters pending image callbacks and releases all three textures, the material and geometry. No runtime external service is required.

## Runtime limits

| Setting | High desktop | Low or mobile |
| --- | ---: | ---: |
| Detailed slots | 16 | 8 |
| Simplified slots | 52 | 24 |
| Detail fades out | 32–41 m | 20–27 m |
| Whole bay fades out | 82–105 m | 57–72 m |
| Maximum distance | 105 m | 72 m |
| Room texture | 2496 × 1248 | 1248 × 624 |
| Finish texture | 2048 × 1024 | 1024 × 512 |
| Sign and display texture | 2048 × 1632 | 1024 × 816 |
| Maximum indexed triangles | 31,584 | 15,168 |
| Draws per visible color pass | 1 | 1 |

`pool.ts` uses one fixed interleaved buffer and a 16-bit index list. Each detailed slot can hold 480 quads and each simplified slot 156. Only changed slots are rewritten. A compact index list omits inactive geometry. Distant aerial and globe views hide the mesh. Placement records grow with explored buildings and are bounded by the district.

### Transitions

The city query refreshes after 1.5 m of travel, on re-entry or on relevant damage. On each camera movement, `lod.ts` measures the distance to the closest point of each wall interval in that working set. On dense blocks the nearest excluded bay shortens the fade range. A gradual penalty behind the wall keeps projecting awnings from vanishing as the camera rounds a corner. The same camera point gives the same coverage when approaching and retreating.

Each slot supplies two coverage values through a vertex uniform array, totalling 544 bytes on high or 256 bytes on low. The packed face identifier contains the surface, detail bit and slot. Every detailed bay includes the identical basic mesh and adds fine fittings. Both layers share one opaque, depth-writing screen-door mask. Its threshold follows the high-tier projection jitter for temporal averaging and stays fixed in unjittered views. Low tier can show fine stipple on a partially visible surface. No independent animation, transparent sorting, duplicated bay or additional render pass is needed.

Awning stripes, blind slats, masonry flutes and grilles converge to their average colour as their projected width falls below a pixel. Distant glass is rougher and the sign shader compensates for colour loss at the edges of mipmapped letters.

A sufficiently strong hit reaching the lower wall removes that building's shops. Ground-section glass, break or settle events do the same. Base phase and integrity checks catch fractures that exceed event budgets. Broad directional waves use the fracture system's moving front. Existing systems own debris and fire. A UI reset clears removal flags and reselects visible bays.

## Sources

The room and foreground sheets are original, generated from text with the built-in OpenAI ImageGen tool. The CC0 panorama is [Modern Evening Street](https://polyhaven.com/a/modern_evening_street) by Grzegorz Wronkowski. The two CC0 surface scans are [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) by Dimitrios Savva and Rob Tuytel and [Grey Plaster 03](https://polyhaven.com/a/grey_plaster_03) by Rob Tuytel. See the [Poly Haven license](https://polyhaven.com/license) and [complete sources, prompts and offline packing instructions](credits-shops.txt).

## Verification

Run from the project root.

```sh
node --import tsx --test tests/shops/shops.test.ts
node --import tsx tools/shops/audit.ts nyc chicago sf evanston
```

Tests cover rotated footprints, obstructions, frontage deduplication, interior spacing, shared door and display coordinates, height and depth limits, winding, normals, atlas layout, mobile downsampling, asynchronous disposal, slot reuse, shader hooks, weather, pause, camera transitions, damage and reset. Transition regressions check the common faces for every sign, the measured Evanston camera crossing, slot pressure, sub-metre movement on both tiers and the apartment portal. The audit writes both detail levels for every candidate in the requested extracts. Counts depend on the current extracts and landmark registrations.

Integrated gameplay captures are local QA artifacts. The [day view](../artifacts/shops/walk/02.png), [night view](../artifacts/shops/walk/07.png) and [bakery](../artifacts/shops/walk/05.png) show the foreground layer. The [storm and replay run](../artifacts/shops/goods/log.txt) records simulation state. The [mobile run](../artifacts/shops/mobile/log.txt) records index counts before damage, after a ground hit and after reset.

### Evanston motion check

The [comparison](../artifacts/detail-g/16/final/comparison.png) uses the canopy take at 30 Hz and 1920 × 1080. Frame 167 is 105.01 m from the wall and frame 168 is 104.06 m away. The [high-tier replay](../artifacts/detail-g/16/final/log.txt) shows 0.49% coverage at 168, 55.46% at 180 and full coverage at 192. The [low-tier replay](../artifacts/detail-g/16/low/log.txt) uses the same poses at 1280 × 720 and starts revealing this entrance at frame 202. Both runs used desktop Chromium. The [street view](../artifacts/detail-g/16/final/220.png) shows the finished entrance.

For the [motion measurement](../artifacts/detail-g/16/final/wall-change.json), reproject the ground-floor wall at Z = 474 from the first camera to the second, then compare absolute Rec. 709 luma differences with bilinear sampling. The measured area spans X = −683.35 to −670.1 and Y = 0.5 to 4.82 m. The mean difference across frames 167 and 168 fell from 47.38 to 3.04 on an 8-bit scale. The four surrounding frame pairs measured 2.75–2.96 after the change. This is a local diagnostic. The original was decoded from H.264 and the replay used PNG frames from a shared development build.
