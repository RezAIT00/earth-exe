# Evanston churches

The neighborhood loader calls `prepareSteeples(map)` before `prepareHomes` and city conversion. It marks six existing church outlines with `landmark:steeple` and sets the full modeled heights. It preserves the polygons, order and road data. Each site requires its matching name, center and area in the Evanston extract. A changed extract may need a fresh survey of the site, walks and clearances.

## Sites

Coordinates are meters east and south of the district origin. Heights include the cross. The positions and ground plans are derived from the district map. The heights, elevations, window patterns and paved approaches are interpretations based on local architecture. The clock is fixed at 10:10. Buildings have exterior detail only. Simulation picking and player collisions follow the original extruded map polygons, so the empty space beside a spire can still register as part of its building. The paved approaches, signs and lanterns travel with the base section.

| Church | Center X, Z | Height in m | Architectural cues | Lab camera |
| --- | --- | ---: | --- | --- |
| St. Luke's Episcopal | -217.00, -15.30 | 24.39 | Limestone nave, court, Lady Chapel, pointed five-light window and inset rose | `luke`, `door`, `night` |
| Hemenway United Methodist | -365.23, 28.89 | 22.95 | Brick nave, rose, stepped buttresses and crenellated tower | `chicago` |
| Saint Nicholas | -1002.74, 289.06 | 46.82 | Ridge Avenue tower, oxidized copper spire, transept and polygonal apse | `spire` |
| First Congregational | -273.96, -1008.74 | 42.07 | Six-column porch facing Raymond Park, open belfry, clock and octagonal lantern | `park`, `peal` |
| First Presbyterian | -429.82, -962.69 | 32.47 | Rounded entry arcade, rusticated stone and square corner tower | `arcade`, `pair` |
| Lake Street | -507.78, -1015.15 | 44.14 | Gothic corner steeple, three-light window and pitched slate roofs | `lake`, `pair` |

## Rendering and assets

The six indexed meshes share one material. The existing landmark geometry writer clips faces at section planes and transforms the affected vertex ranges for damage. Each mesh has a distance-dependent draw range. Close detail drops at 310 m on high and 148 m on low, plus half the larger plan dimension. The six meshes store 143,813 triangles on high and 70,199 on low. Distant shells total 51,753 and 38,713 respectively before frustum culling.

The two district-only WebP files total 505,148 bytes. The material atlas uses normalized reflectance in red and tangent-space normal components in green and blue. Its wrapped padding prevents adjacent scans bleeding together at oblique angles. The tracery, decorative glazing, signs and clock artwork are generated for these churches. See [asset credits and architectural references](credits-steeples.txt).

## Checks

Run the geometry, district selection, draw range, teardown and damage tests from the project root.

```sh
node --import tsx --test tests/steeples/system.test.ts
```

With the shared development lab running at port 5184, these commands capture local checks under `artifacts/steeples/`. The blast and reset cameras exercise the game simulation.

```sh
node tools/steeples/views.mjs final high luke door path gables park peal spire chicago lake pair arcade lights night blast reset
node tools/steeples/views.mjs light low luke portal park chicago lake saint night blast reset
```

Asset builds are optional. The checked-in textures need no network requests outside the game origin. The masonry baker reads its local scan cache or downloads the credited CC0 originals on a cache miss.

```sh
node tools/steeples/bake.mjs
node tools/steeples/glass.mjs
```
