# Evanston porches

The residential assembler calls the default `build(g, h)` in `src/systems/porches/index.ts` once per additive detail layer. All geometry is original and uses the shared residential finishes. The module creates no scene objects, independent draw calls, shaders, textures, physics bodies or update callbacks.

## Architecture

Each home seed selects a consistent plan across levels. Roof clearance, setback, wall material and available deck width shape the design. Craftsman porches have battered timber posts and stone or brick plinths. Colonial entries have tapered columns, dentils and moulded bases. Prairie entries have low roofs and stained beams. Victorian porches add turned pickets and curved brackets. Narrow sites use open stoops with iron rails.

The door centre is the local X origin for joinery. Positive Z runs out from the wall to the street. The landing sits 24 mm below the threshold. The clear path aligns with the 1.56 m stair. The shell supplies the actual door, mail slot, number and bell. Porch lamps share their centre and handedness with the residential night shader. Chairs, swings, plants, mailboxes and mats are static decoration. All parts belong to the ground-floor damage section, including the canopy.

| Layer | Geometry added | Mean triangles per porch |
| --- | --- | ---: |
| 0 | Platform, rough stair silhouette, canopy and outer supports | 45 |
| 1 | Treads, newels, rails, inner supports, ceiling, fascia and lamp glass | 485 |
| 2 | Joinery, mouldings, balusters, fasteners, tread grooves, lamps and furnishings | 2,346 |

These measurements use the supplied Evanston layout with 1,702 built porches. Wider decks have more posts and spindles. The residential system controls streaming distances, damage, disposal and reduced detail on mobile.

## Setbacks and verification

The offline survey checks the canopy, platform and steps against nearby building outlines and mapped road widths. Five entrances need a narrower deck and seven lack clearance for a stoop. The runtime only looks up the affected seeds. Garages and sites with insufficient front setback are skipped independently.

Run these checks from the repository root.

```sh
node --import tsx tools/porches/survey.ts
node --import tsx --test tests/porches/porches.test.ts
```

If the district map or home layout changes and the survey reports stale dimensions, run `node --import tsx tools/porches/survey.ts --write` and repeat both checks. The survey uses the supplied district data and its existing attribution. The tests assemble all three layers across the real district and check dimensions, approach clearance, normals, UVs, section assignment, deterministic streaming and mean triangle counts.

For visual checks in the existing lab, stand at (4.13, 5.10) facing (8.74, 2.73) for the gabled entry, or (243.55, 36.21) facing (247.03, 35.63) for a hanging bench. Check the sconces at night. A low-tier strike at (9.53, 2.63) exercises the first home's ground section and reset.
