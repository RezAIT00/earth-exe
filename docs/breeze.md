# Windfall at street level

The default factory in `src/systems/breeze/index.ts` returns an ordinary world
system. The shared neighbourhood loader includes it for every district. It owns
no lights, controls, sounds, physics events or global listeners.

## Placement and motion

The closest 29 m of road (18 m on low or mobile) use a local pool of curled
leaves and a few scraps of paper. A tree of road segments is built on first
approach. Only a change in camera position of at least five metres refreshes
the surrounding strip. A guard band preserves motion near its boundary.
Sidewalk fragments follow the concrete joints and larger leaves gather near
the ends of the iron inlets. The placement model follows the road station,
width, slab hash and inlet offsets used by Ground. Intersections are estimated
from the local road ribbons. A complicated junction or mitred bend can
therefore differ slightly from Ground's exact triangulation.

The 60 Hz step handles drag, gravity, leaf rotation, impacts against a raised
curb and the short bounce before settling. A gust lifts the less sheltered
leaves first. Nearby standing trees in the existing `streets/tree` batch shed
an occasional extra blade. This read is optional and never edits the tree.
Only the pool around the viewer is persistent. Moving away and returning
reconstructs its dry placement and respects current water and crater heights.
Individual leaves do not collide with passing people or vehicles.

Each hit sends a finite pressure front through nearby leaves and floating
seeds. A tornado supplies a circulating updraft and a singularity pulls
inwards until the burst. Existing systems supply the flood and terrain
queries. Time, pause, reset, sun direction, rain and reduced motion come from
the world. Seeds and fine dust receive the scene's shadow mask. The dust is
strongest when looking towards sunlight and disappears at night.

## Cost and checks

One 768 by 384 WebP sheet is shared by all three draws. The high tier caps
the simulation at 232 leaves or scraps and 94 suspended particles. Low and
mobile cap those pools at 100 and 42, with a coarser leaf mesh. Contact
shadows reuse the leaf attributes and project onto the supporting surface.
There is no extra shadow-map pass. The batch is hidden above the walking
radius and removed on disposal.

The Evanston lab comparison from Hamilton Street used 217 calls with Breeze
and 214 with its group hidden at the same instant. The difference was 20,344
triangles, including the projected shadows. These measurements describe one
view on the development machine. Low quality was checked in Chromium with
the mobile flag. Physical handset performance is unmeasured.

Run `node --import tsx --test tests/breeze/breeze.test.ts` for the placement,
motion, lifecycle and real district checks. Repack the local sheet with
`node --import tsx tools/breeze/sheet.ts`. The offline tool prefers the cached
Poly Haven scans and can fetch the four documented files if absent.
See `docs/credits-breeze.txt` for source details.
