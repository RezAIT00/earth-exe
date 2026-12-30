# Surveyed roofs and weathered finishes

The survey pass supersedes the original placement and texture notes in `docs/roofs.md`. The factory and update order are unchanged. Facades and orthophotos own the roof membrane. The rooftop batches own the equipment, parapets, contact shading and obstruction lights.

## Placement and movement

The top floor uses its surveyed outline when available. Regular lots use an inset rectangle. Irregular lots need a clear inscribed service area. Parapets follow the actual perimeter. A separate plant can occupy a wide return or an exposed setback. Placement excludes the floor above and keeps the service court clear. A small recorded stair enclosure gets exhaust hardware in place of a second stair room.

Each group follows the matrix of the floor carrying it. A setback can survive loss of the upper floor. Collapse, integrity below 16 percent, and gone or settled sections hide affected fittings. Landmark buildings are excluded. Fans and obstruction lights use simulation time and respect reduced motion.

## Assets

Run `node tools/roofs/finishes.mjs` from the project root to regenerate both WebP files in `public/roofs`. The baker downloads missing diffuse sources into `artifacts/roofs/ref` and subsequently reuses them offline. See [source credits](../../docs/credits-roofs.txt). The running application only needs the two local WebP files.

Each atlas has 16 tiles of 384 × 384 pixels, including nine pixels of padding per edge. The shader samples linear color multipliers from `coatings.webp`. On high it also decodes tangent normal XY from red and green and roughness from blue in `microstructure.webp`. Keep tile order, UV padding and the painted tank strap positions in sync with the shader and geometry.

## Performance and checks

High uses five additive layers at nominal distances of 2,140, 1,130, 448, 168 and 74 metres. Low uses the first three layers at 1,640, 745 and 215 metres. The actual reaches depend on roof size, height, camera projection and prior visibility. Keep supports and their fittings on the same layer or put the supports first. The first three layers must match between tiers.

The color pass is capped at 250,000 rooftop triangles on high and 82,000 on low, with at most one instanced draw per shape. Only four major shapes can cast shadows, on high. Material and geometry changes should be checked with `node --import tsx --test tests/roofs/roofs.test.ts`. The tests use a texture stub outside the browser. Verify WebGL shading, wetness and reduced motion in the running game as well.
