# Evanston house walls

The default export in `src/systems/shell/index.ts` is a `BuildPart` for the shared residential assembler. It emits local geometry from 0.13 m to the eave. The assembler controls batching, materials, shadows, section motion, damage and lifetime. Porches, roofs, gables, gardens and the window interior shader live in other modules. All shell geometry is original, with no new textures, models or other downloads.

## Construction

- `design.ts` determines each elevation, storey, finish, door and sash before any level is built. It caches the schedule in a weak map keyed by the site object. A detail layer can stream out and back in without moving any window.
- `plane.ts` places local faces in an elevation frame. The front faces +Z. Sides and the three facets of a bay use rotated frames. Glass, louvred shutters and vents receive full normalized motif coordinates. Wall coordinates remain in metres across openings.
- `index.ts` cuts the cladding around each opening and separates every wall at the floor lines used by the physics system. The base has a water table, cast sills, stained lower course and optional basement glazing or vents with folded metal well liners. Lateral clearance, driveway side and the position of the steps constrain well placement.
- `window.ts` builds 88 mm inset glass, bevelled returns, sash rails, muntins, gasket edges, occasional shades, shutters, stone or brick lintels and projecting three-sided bays with support brackets. Bay positions clear the porch and path. `details.ts` handles the curved spandrels, keystones and radial bars of fanlights, wrought-iron window guards and occasional fabric shades.
- `entry.ts` builds panelled front and service doors, thresholds, inset lights, hardware and segmented or carriage-style garage doors. Number plates use the leading digits of the building name when present. Otherwise the deterministic number matches the boundary module's mailboxes. These fallback numbers and the architectural details are illustrative.

## Detail layers

All three layers add geometry. At distance the inner lining doubles as cladding on selected secondary walls and large upper storeys. The ground-floor street elevation is cut from the first layer. Distant bays start as a recessed flat window. The middle layer closes the rest of the cut walls around the glazing, adds projecting bays, trim, shutters and panelled doors. The close layer adds profile edges, hardware, mouldings, window dressing and other small features.

The December 29 district snapshot contains 1,713 houses and 1,182 garages. It generates 235 bays, 247 arched windows, 404 iron guards and 369 awnings. Counts below are triangles added per site for this module only.

| Site | Layer | Median | 90th percentile | Maximum |
| --- | --- | ---: | ---: | ---: |
| House | Base | 122 | 140 | 174 |
| House | Middle | 776 | 968 | 1,168 |
| House | Close | 2,256 | 3,149 | 4,885 |
| Garage | Base | 66 | 74 | 82 |
| Garage | Middle | 554 | 804 | 1,166 |
| Garage | Close | 1,478 | 2,196 | 3,036 |

## Verification

Run the following from the checkout root.

```powershell
node --import tsx --test tests/shell/shell.test.ts
node --import tsx tools/shell/audit.ts --large --eye=91.2,-494.8
```

The tests assemble the current map, inspect the actual indexed geometry, check every layer's triangle count, validate elevations, motif coordinates and floor seams, and compare regenerated geometry byte for byte. The audit reports the distributions and can list properties near a camera position.

Local QA captures in `artifacts/shell/day` show Michigan Avenue before lightning (02), after lightning (03), after a meteor (04) and after reset (05). Hamilton Street, Kedzie Street, a brick bay, door hardware and a garage follow in frames 06 through 10. The low-tier night check is in `artifacts/shell/night`. Additional close views of the awnings and larger houses are in `artifacts/shell/variants`.
