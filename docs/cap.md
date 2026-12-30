# Evanston pitched roofs

The cap module exports a single building part from `src/systems/cap/index.ts`. It takes the house assembler's builder and home, emits one additive level in local metres and retains no state. The homes system supplies the finishes, lighting, floor transforms, damage, visibility and mesh lifetime. No separate textures, renderer or external assets are required by cap.

## Geometry

The coordinate frame for each face uses horizontal distance along the facade, elevation and horizontal distance out from the center. Each main slope shares a ridge endpoint and eave corners with its neighbors. Gable infill starts at the shell's eave. A side gable uses the same geometry rotated by a quarter turn. Hip end slopes close at a ridge shortened to suit the plan. Narrow front and side clearances reduce the roof projection.

The front-facing slope, or the driveway side of a front gable, can take a pair of cross gables, clipped hip dormers or a broad shed dormer. The upper edge of each cheek and its roof terminate on the main slope. The service slope carries the masonry stack, vents and occasional aerial and skylight. Equipment and siding variations are seeded interpretations of neighborhood housing. They do not describe the actual equipment at a given address.

## Detail and damage

* Level 0 contains the roof membrane, folded hips and ridges, gable infill, boxed eaves, dormer silhouettes, simple glazing and the chimney shaft and cap.
* Level 1 adds half-round gutters, downspouts, ventilation, window frames, corbels, pots, boot flashings, aerials and skylights.
* Level 2 adds shingle tabs and ridge joints, folded valleys, clapboard laps, sash divisions, shaped vents, soffit vents, hangers, pipe ferrules, hollow flues and aerial cables.

Each level uses the same measurements. Shingle UVs run up the slope with a 156 mm exposure matching the shared roof finish. The gutter drops split at each floor seam so the assembler assigns individual sections to the right storey. Roof projections and pipe shoes are decorative. The layout provides approximate parcel margins and does not model every obstruction at the rear of a house.

## Verification

Run `node --import tsx --test tests/cap/cap.test.ts` from the project root. Tests use the current Evanston survey and the shared builder to check ridge orientation and coverage, stream order, finite geometry and UVs, floor attachments and per-layer limits of 110, 800 and 3,300 triangles per building.

A useful daylight camera for inspecting dormer valleys is `w.rig.lookAt(-973.75,7.6,367,14,.246,-.36,true)` in the Evanston lab. The back of the same house at `w.rig.lookAt(-975,8.8,359,15,.49,2.99,true)` shows a twin flue chimney, aerial and skylight.
