# Roofs

The default factory in `src/systems/roofs/index.ts` takes the shared context. Register landmarks before creating it, call `update(frame)` after fracture and camera updates, and call `dispose()` when unloading a district. All attachments live under the `Rooftops` group in `ctx.root`. They provide visual detail only. The system never changes buildings, hit tests, lights, camera settings or shadow schedules.

## Placement

The facade owns the structural membrane and cornice. Each roof uses its section's actual plan at `y1`. Rectangular lots accept either winding, a duplicate closing point and redundant straight-wall samples. The fitted rectangle can shrink up to 4 percent to stay inside all four wall half-planes. On irregular lots the parapet follows the real outline while equipment occupies an inscribed service court. Towers at least 42 meters tall try independent width and depth adjustments and a search along long outer walls. This finds room in an L or U-shaped wing without bridging the cutout. Landmark replacements always take precedence.

Building seeds determine where each service area goes. Small roofs have a compact condenser or parapet. Larger lots reserve a clear path to the stair door and separate the machinery from the second use. Brick and limestone roofs favor timber tanks in Manhattan. Chicago has more radio arrays, screened mechanical floors and large air handlers. San Francisco has more timber terraces, planter windbreaks and shade structures. Factory monitors have pitched glazing over raised curbs.

On medium and tall slabs the elevator floor, cooling banks and contact shading are visible from across the district. A broad roof can take an additional lane of heat recovery units and supply ducts. Stepped masonry piers, glass wind screens or paired slatted exhaust baffles define the crown. Galvanized guards, grilles, raised returns, catwalks, ladder rails and hardware appear closer in.

Fifteen named profiles are available where the measured deck has sufficient space. Examples include the stepped summit at 14 Wall Street, the finial at 70 Pine Street, the five ribbed drums at 311 South Wacker Drive, the corner turrets at 900 North Michigan and the braced needle at 181 Fremont Tower. These are interpretations for the game. A smaller top or a surveyed stair enclosure can select the ordinary kit.

One exposed setback per building can support a separate assembly. Both generated and surveyed floor breaks qualify. The layout rejects a proposed pad if any edge of the upper wall enters it. Full mechanical courts take precedence over a cooler row or narrow guarded intake gallery. The lower section owns the assembly even if the upper tower falls away.

Fire escapes and suspended maintenance cradles intentionally project past a facade. The suspension drop stays within the top section. On chamfered towers the carriage tracks align with an actual clear wall outside the main service court. Neighbor checks sample three points across the cradle and three distances out from the wall. Extremely narrow intervening geometry can still intersect.

## Motion and cost

Each instance starts with a rest-world transform. On movement its matrix is recomputed as `section.matrix × restWorld`. A falling top keeps its fittings. Gone and settled tops, collapsed buildings and structures below 16 percent integrity lose their details. A reset restores the original layout. Nothing draws in globe mode.

The high tier uses five additive layers with nominal reaches of 2,140, 1,130, 448, 168 and 74 meters. Low uses three at 1,640, 745 and 215 meters. Lens, building height, deterministic variation, frustum and hysteresis affect the final selection. Tall silhouettes receive extra reach on the first two layers. A bucket queue admits supports before accessories. The hard color-pass limits are 250,000 triangles on high and 82,000 on low. Dense instance batches require at most 14 draws. Only major solid shapes cast shadows on high, with up to four additional draws per shadow pass. Low has no roof shadow casters.

The local coatings atlas carries sixteen finishes, including fan grilles, stave bands, zinc seams and weathered roofing. High also samples the microstructure atlas for normal and roughness detail. Soft contact grime uses a 64 × 64 falloff. Obstruction lamps and close fan rotors use the simulation clock and hold steady with reduced motion. The added architecture reuses the existing materials and instance batches.

## Checks

Run `node --import tsx --test tests/roofs/roofs.test.ts`. The tests cover wall fitting, normals, triangle accounting, support connectivity using local bounds at each layer, transformations, slot reuse, collapse, reset, named profiles, dense camera sweeps and all three district files. Additional fixtures include 84 broad towers, a U-shaped roof in both windings and a dense district with 3,800 roofs.

The following are headless submitted triangle counts after landmark registration. The test camera uses a 48-degree vertical field of view, 16∶9 aspect and target `(0,85,0)`. Each sweep samples 90 camera poses at radii from 120 to 1,800 meters. Each district reached both caps during the sweep. The memory columns count packed CPU part records alone in MiB. Counts exclude shadow passes and may change with district data.

| District | High opening | Low opening | High records | Low records |
| --- | ---: | ---: | ---: | ---: |
| Manhattan | 171,932 | 81,994 | 22.08 | 10.15 |
| Chicago | 117,192 | 63,320 | 30.12 | 11.43 |
| San Francisco | 102,576 | 45,236 | 34.69 | 15.31 |

These checks exercise geometry and CPU selection. Browser shader compilation, rendered appearance and GPU frame time remain part of integration QA.
