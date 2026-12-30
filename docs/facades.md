# District facades

The default factory in `src/systems/facades/index.ts` consumes a prepared city and attaches opaque meshes to `ctx.root`. Prepare landmarks before creating the system. It skips every building with a landmark ID, reads section state during `update`, hides its batches in globe mode, and releases its own meshes, materials and textures on disposal. The sky system controls shadow refresh, the environment and lighting. The facade system leaves the renderer and the simulation untouched.

## Geometry and movement

`geometry.ts` normalizes ring winding, removes duplicate and redundant collinear points and extrudes the measured XZ footprint between each section's absolute heights. Earcut triangulates the original corners. The boundary triangles are then split to match the extra wall vertices used at fracture lines. This avoids thin triangles reversing when positions are stored as 32-bit floats. The cap and wall use the same rest positions and deterministic damage function. A shared hinge stays closed until adjacent transforms differ or a neighbor disappears.

The desktop shell includes offset cornices on suitable footprints and occasional air conditioners. Each continuous setback has a cap and its own perimeter. The static index buffer spans the full height of each uninterrupted plan, sharing vertices with the fractured version. The outer walls never require a CPU rebuild. The opaque depth prepass and shadow pass use the corresponding geometry. A damaged batch returns to the section mesh until reset.

`sections.ts` stores six RGBA32F texels per section, 256 sections per row. Three affine rows hold the world-space delta. The remaining three store integrity, heat, absolute extents, base, height, style, visibility flags, floor and bay pitches, an identity test and the packed atlas layer and window spacing. Vertex attributes normally use 26 bytes per vertex. Batches containing IDs above 65,535 widen the panel attribute. At 12,000 sections the table occupies 1,155,072 bytes including row padding.

The table uploads only on change. Up to eight dirty rows use partial uploads after the preceding upload has completed. Broader changes use one full upload. Moving bounds include transformed section spheres. A batch with no open seams omits its interior cap indices. Otherwise the vertex shader collapses unused caps and gone sections to degenerate triangles. Color, directional depth and point-light distance passes share the transform and visibility rules. Settled sections keep their lower contact plane.

## Broken floors

`wreck.ts` ranks sections by their transformed bounding spheres, projected size and proximity to the centre of the camera. Settled sections and falling sections with integrity at or below 0.23 are eligible. The system leaves the original surveyed shell visible until a replacement is ready. Flag 16 hides that section in the shell's colour, opaque depth, directional shadow and point shadow passes. The replacements read the same affine rows and heat from the section table. They have no raycast or simulation state. Picking, collision, terrain contact and the motion of whole sections remain with the city and physics systems.

`wreckGeometry.ts` triangulates staggered plates in the section's rest pose. A seeded sector of the upper deck folds back. The lower plate retains the base elevation and the surviving outline corners. Recessed partitions use barycentric projection onto the sloping triangle at each foot and head. Nearby sections add anchored bent rods, torn concrete lips, hanging jambs and shards. Distant sections use up to three octagonal plates and a sparse frame. Further away, on unusually complex plans, or for section IDs above 65,535, the existing hull shows folded edges and scorched floor bands. The openings in the replacement mesh are visual approximations of a collapsed section.

`wreckMaterial.ts` projects the existing aggregate, concrete normal and weather maps in rest coordinates. The sun-facing normal used for shadow bias includes the inverse transpose of the section transform. Geometry uploads only on slot assignment or compaction. A change of heat or orientation needs only a section table update. A sudden camera jump can take several updates to fill every slot. The system prefers existing slots in close ranking ties.

The three buffers allocate on the first visible fracture. Each vertex uses four floats for position and packed owner, finish and tint, plus three signed bytes for the face normal. The following limits include unused triangle padding. Bytes refer to the combined vertex arrays, with a corresponding GPU copy. Additional bookkeeping scales with section count. Geometry adds at most three draws per render pass.

| Tier | Detailed sections | Distant sections | With close fragments | Max triangles per pass | Vertex bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| High | 108 | 200 | 18 | 95,064 | 5,418,648 |
| Low | 36 | 128 | 8 | 38,688 | 2,205,216 |

Reset clears ownership and all three draw ranges. The same buffers are available to the next replay. Different viewing distances can change which approximation is displayed.

## Near-camera architecture

`layout.ts` records the asymmetric sash and spandrel boundaries measured on each of the eight 512-pixel panel sheets. The shader and CPU placement code share this table and the same quantization of wall lengths. A ninth finish uses a sash from the brick sheet, painted lap siding and louvred shutters for compact homes. The first six metres remain available to the shops system.

`profiles.ts` contains extruded profiles with fixed-size bevels, jamb returns, sills, fluting and cornice courses. Corner offsets join band courses and coping around the survey ring. Additional templates cover pressure caps, sash rails, segmental arches, vented air conditioners, balconies, iron landings and alternating stair flights. Attachment points include the original section ID. Both shadow materials use the same placement as the shaded mesh. Hardware is removed as a complete fitting on loss of its support. A vertical stack shares its damage threshold.

`relief.ts` uses the city spatial index, an expanded camera frustum and fixed instance buffers. Positions are relative to the original wall, with just two additional numbers on mitred profiles. Template vertex pivots preserve rail dimensions when fitted to different window sizes. The nominal range is 92 m on high and 49 m on low or mobile. Movement under 1.4 m with a nearly unchanged view reuses the buffers. The triangle allowance for window details is 104,000 on high and 26,000 on low, plus separately capped trim and complete ironwork. The pass adds at most 18 draw calls per render pass. Frustum and range tests apply to the original wall, so debris moving into view from a distant block may lack its near fittings.

The placement pass groups openings by distance in one-metre rings. This gives the nearest openings priority even on a very long wall. When the triangle allowance or a template fills, the fade ends inside the last admitted ring. Platforms and stair flights share a range and a capacity check. Each template broadcasts three values to all its instances for the range, the full-detail fraction and whether the profile runs along a whole wall.

The observer position and projection scale update every frame, including between placement updates. `trimMaterial.ts` interpolates wall-plane coordinates, so opposite ends of a long cornice can enter the visible range at different times. At the 48-degree reference lens, unconstrained high-tier trim starts appearing at 90 m. Crowns reach full coverage at 69.3 m and window surrounds at 60.3 m. Low-tier trim starts at 47 m. Wider lenses shorten these ranges. Shadow maps use the viewing camera's coverage with a fixed pixel threshold pattern. Lit fittings blend over the opaque facade and write depth before transparent weather effects. A detached fitting still disappears immediately in all three passes.

The wall material retains filtered relief at the measured height of stone cornices and belt courses. Close views reveal block joints on the extruded stonework. The joints fade as their screen footprint shrinks. Neither effect adds roof geometry.

## Materials

`material.ts` extends Three's standard material, retaining its physical lighting, shadows, fog and display conversion. The existing panel, roof and debris atlases remain in `public/materials`. The two files in `public/facades` total 488,938 bytes. Sources and CC0 attribution are in `docs/credits-facades.txt`. Rebuild them with `node tools/facades/masonry.mjs` and `node tools/facades/rooms.mjs`. These optional offline tools cache source scans under `artifacts/facades/scans`.

The high tier packs four 512-square masonry layers and two layers of paired room panoramas into a single texture array. Low uses four 256-square masonry layers and skips the panorama download. The material mixes worn masonry diffuse and normal maps, weather stains, contact shadows and storm runoff. A box intersection projects the room's side walls, floor, rear wall or ceiling onto an interior photograph. Blinds sit just behind the sash and move less than the projected room. Light occupancy and damage use stable pane coordinates. Nearby glass approximates its surroundings with a local height field, the opposing block's panel sheet and the scene sky probe. It does not render a second city scene. The fallback material supplies procedural walls if the sheets are unavailable.

Roof seams align with the lot's oriented axes. The external roof survey can inject color immediately before `fBurn(fFinish,` in `surfaces.ts`. Section damage darkens masonry, breaks panes, reveals slab edges and reinforcement, and varies fire intensity by opening and simulation time. The fire and debris systems handle particles.

## Verification

Run from the project root.

```sh
node --import tsx --test tests/facades/*.test.ts
node --import tsx tools/facades/audit.ts
node --import tsx tools/facades/fit.ts
```

Tests cover both winding orders, concave lots, cap and wall area, section ownership, scaled hinges, exposed faces, reset, 12,000 sections, sparse uploads, shadow program wiring, disposal, fitting orientation, setback-aligned openings and static-camera reuse. The wreck tests also verify deterministic triangles and allocation bounds, near and distant slot compaction, a displaced section across all render passes, the survey shader insertion point and reset. The geometry audit checks both compact and full indices. These raw map results precede landmark substitution and camera culling. Counts are triangles per pass. Maximum includes fracture caps and excludes the dynamic broken floor meshes.

| City | Tier | Sections | Compact | Distant | Maximum |
| --- | --- | ---: | ---: | ---: | ---: |
| New York | High | 8,814 | 285,989 | 129,353 | 496,696 |
| New York | Low | 8,814 | 115,648 | 115,648 | 250,696 |
| Chicago | High | 6,943 | 216,265 | 109,061 | 461,032 |
| Chicago | Low | 6,943 | 90,850 | 90,850 | 220,700 |
| San Francisco | High | 9,408 | 426,332 | 254,874 | 570,106 |
| San Francisco | Low | 9,408 | 244,066 | 244,066 | 332,960 |

The fitting audit exercises 160 camera poses per tier and city, checks instance sizes, positions and owners and measures the CPU placement step. The fitting buffers used 690,192 bytes on high and 441,704 on low, including 216 bytes for the shared fade parameters. Peak fitted triangle counts across these views were 141,080 and 37,280, with at most 16 and 14 draws respectively. These numbers exclude texture data, the base shells and other systems.

`tests/facades/transition.test.ts` exercises the 210-pose Evanston canopy approach, the reverse crossing, a small move between placement updates, a lens change and saturated window budgets on both tiers. The 1920 × 1080 browser check used the canopy poses at 1/30 second per step. For frames 179 and 180, the cornice stayed continuous as the first fittings entered the buffers. In a 334 × 156 crop starting at (616, 320), the motion-compensated mean absolute grayscale difference fell from 7.03 to 2.73 on a 0–255 scale. This comparison used live PNG pairs with Farnebäck compensation and an eight-pixel border excluded. The subsequent close-range check fractured and reset the same building.

Integrated visual checks used the project's photo harness on ANGLE over Direct3D 11. They covered New York street views, dark offices and lit interiors at night, fire damage and reset, plus the low-tier San Francisco street and residential views. A fixed-camera reset returned the exact undamaged frame. Low-tier checks used desktop Chromium with the mobile settings.

The destruction check used Manhattan with a 1.42 meteor at (-24, 0, -15), camera cuts to the crater and street, then reset and a 1.23 quake at the same point. In the quake, the close inspection used `w.rig.lookAt(66,88,118,113,.187,.33,true)` after 112 updates and again 29 updates later. Both tiers showed gaps through the tower and torn frames below the slab edges. The final reset reported zero triangles in all three wreck buffers.
