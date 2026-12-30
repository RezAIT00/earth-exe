# Evanston residential material

The residential assembler calls `homeMaterial(ctx)` once per world and shares its
`material` across every cell and level of detail. The returned system owns the
material and its textures. Call `update(frame)` before drawing and `dispose()`
when the world is removed. Decoding is asynchronous. Each array starts with a
neutral texel per layer, so a missing or delayed sheet leaves the house visible.

## Geometry contract

Use an opaque, double-sided, vertex-coloured `MeshStandardMaterial`. The compile
hook augments Three's standard shader and preserves the light and shadow chunks,
environment, fog, tone mapping and output transform. It adds no geometry, lights
or draw passes. Keep the mesh transforms at identity. The builder already rotates
and translates local house coordinates to world metres.

| Attribute | Interpretation |
| --- | --- |
| `position`, `normal` | World rest position, outward normal. Rest position anchors stains and damage before the floor transform. |
| `color` | Linear RGB paint or tint, with no texture baked into it. The builder converts its hex sRGB inputs. |
| `finish` | Unnormalised numeric `Finish` value, constant across each primitive. |
| `seed` | Normalised low 16 bits of the home seed. Keep the same value on all parts and levels. |
| `uv` | Metric or normalised as specified below. Supply non-degenerate coordinates for normal mapping and window depth. |
| `damage` | Pair of integrity loss and heat, each 0 to 1. A standalone mesh can supply zeroes. In the game, `transforms.bind(material)` supplies these from the floor texture using `partIndex`. |

Wrap the material's existing compile hook when adding deformation. Its
`<uv_vertex>` stage reads the original position. The floor wrapper writes
`damage` before this stage and transforms position and normal afterwards.
Keep the wrapper's cache key distinct from the standalone variant.

### Texture coordinates

Keep the same origin when dividing a wall into strips around openings. The
assembler normally uses horizontal X or Z for U, height for V and X/Z on
horizontal faces. Vertical walls should have V increasing upwards. The shader
recovers tangent direction and metres per UV unit from screen derivatives.

| Finish | Mapping and physical detail |
| --- | --- |
| Paint, Wood | Metric. U follows the pine grain. Paint shows a subdued grain and wood retains it. |
| Clapboard | Metric. Horizontal siding repeats over 2.19 × 1.96 m. |
| Brick | Metric. The 1.074 × 1.045 m tile has 14 courses. Clay takes the paint colour with oxide variation, mortar stays neutral. |
| Stone, Stucco, Concrete | Metric. Nominal tile widths are 1.85, 1.28 and 2.04 m. |
| Shake, Board | Metric. Shake repeats ten irregular courses in 1.91 m. Board grooves run vertically. |
| Roof | Set U along each eave and V **up the slope in metres**, starting at zero along its drip edge. The nominal 2.87 × 2.496 m tile exposes 16 courses at 156 mm each. Its width varies by lot. Each four-course bundle starts at a different horizontal offset on a seam. |
| Metal, Shiny, Flashing, Rubber, Lamp | Metric. Choose Shiny for polished hardware. Use Lamp on the bulb or diffuser, with a separate finish for the housing. |
| Glass, Frosted | One complete 0–1 face per rectangular pane, lower left to upper right as seen from outside. Overlay physical muntins on the face. Avoid resetting UVs at each muntin. |
| Vent, Shutter | One 0–1 rectangle per unit. V increases upwards. Louvres and their solid border are generated from these coordinates. |
| Broken | Project the compacted world position along the dominant axis of the exposed face. A rotated second layer adds warm concrete dust and oxide fragments to the rubble scan. |

## Runtime behaviour

Windows intersect a virtual room box and sample one of four interior panoramas.
An independent reflected direction samples one of two garden panoramas.
Neighbouring panes share a room by position along the wall, storey and seed.
Window dressing, blind height, lamp colour and occupancy are deterministic.
These are opaque visual interiors and photographic reflections. Dynamic street
objects do not appear in them and the rooms are not walkable.

On both tiers a compact per-world lookup maps each seed to the original lot,
eaves, porch and the opening schedule returned by `design(h)`. The roof builder
runs at level zero against a lightweight probe to find the concrete chimney
coping. Its footprint locates the flashing contact shadow and paired streaks
downslope. The lookup supports four sites per key, distinguished by distance
in undeformed coordinates. Four keys share a texel and a negative pointer
identifies a collision list. The current map has 2,895 sites and 2,830 unique
keys. At most two sites share one key.

The opening schedule gives the shadow under each sill, the stained corners
below it and the projection of the casing at a distance. Each storey has
one texel pointing to four sorted rows. An estimated bay index plus one
neighbour check locates the opening. The shell and the shader use the same
wall coordinates. The meeting rail and grille are projected in front of
the glass at depths of 60 and 44 mm. Their coverage is integrated over the
projected pixel. This lets thin rails fade into the pane when the physical
sash and muntin meshes are out of range. Pitched rooflights use a shaded
light well, a metal perimeter and one rail. They skip the room projection
and vertical dressing.

Eave shade and porch occlusion affect indirect light. Warm lantern spill
is restricted to nearby home surfaces at the front of the lot. Its position
follows the porch geometry at ±0.879 m from the door centre, 1.935 m above
the foundation and 0.193 m out from the wall. Keep these values aligned if
the porch fixtures move. The spill approximates illumination without cast
shadows.

Daylight controls visible interiors and lamps. Wind and storm cover change the
wet film on exposed surfaces. Runoff on glass uses simulation time, so pause
freezes it. Reduced motion gives a static wet surface. Grade dirt, moss, splash,
burn marks and embers are anchored to undeformed coordinates. Loss fractures
panes and disables lamps. Resetting the floor states clears these effects.

## Storage and quality

The three WebP sheets total 3,294,614 bytes. Browser decoding converts each
sheet into its own array of RGBA8 layers with independent mip chains. The
packed values are numeric data and bypass sRGB conversion.

| Array | Layers | High layer size | Phone or low layer size |
| --- | ---: | ---: | ---: |
| Finishes, including scanned occlusion and brick masks | 9 | 768 × 768 | 384 × 384 |
| Tangent slopes, roughness, two ageing masks and chipped masonry | 12 | 512 × 512 | 256 × 256 |
| Compressed panorama radiance | 6 | 1024 × 512 | 512 × 256 |

The three arrays use approximately 59 MiB on the GPU including mipmaps at
high quality and 14.75 MiB on low. CPU pixel arrays are another 44.25 and
11.06 MiB respectively. The RGBA32F lot lookup takes about 1.32 MiB
(256 × 339 texels) on either tier in the tested map. The two local rubble
maps come from the shared debris assets and are separate from the WebP
sheets. The floor transform and sky textures belong to their respective
systems. Low quality omits animated glass distortion and reduces anisotropy
from four to one. Fine relief fades between 18 and 46 m on low and 58 and
141 m on high. Room parallax fades between 59 and 133 m on low and 107 and
198 m on high. The reflected garden, projected sash and curtains fade between
205 and 336 m on both tiers. Wall and roof weathering use one extra filtered
sample from the relief array. All detail remains in the original draw pass.

## Verification and rebuild

Run `node_modules/.bin/tsx --test tests/homeshader/system.test.ts` from the
repository root. The tests cover all 20 finishes, floor shader composition,
colliding seed keys, lifecycle, weather, array detail and the 4 MB payload
limit. They compare the recorded openings with the shell schedule and the
chimney footprints with the brick vertices of 48 roof fixtures.

The full Evanston lab was checked in desktop Chromium on the high tier at
1440 × 810 and simulated low tier at 1080 × 550. Both runs covered the
115 m orbit centred at (−731, 6, 493), the street camera near (−52.6, −442.1),
the opposing roof pitches of the house near (130.63, −106.90), a porch in
daylight, rain and darkness, a controlled settled-section fixture and reset.
Neither run reported a WebGL error. Performance on physical phones was not
measured.

The prepared assets are already bundled. To regenerate them, run
`node tools/homeshader/bake.mjs`. It fetches missing CC0 originals into
`artifacts/homeshader/raw`, reads the existing local concrete debris map and
writes three derived files to `public/homeshader`. Use `--proof` for a
comparison build in `artifacts/housingE/9/out`. Source credits, links and
license details are in [credits-homeshader.txt](credits-homeshader.txt).

