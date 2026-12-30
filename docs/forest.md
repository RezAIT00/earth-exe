# The tree survey and lakefront trail

For a quick inspection, enter Evanston and use **J** or **Trail**. Move past the trees and check shadows under the branches. **C** lowers the camera. **Z** steps through the lens settings. Return to the aerial view with **V**, then select **Water main**, **Tornado** or **Meteor** to see plantings react to the impact.

The street and residential planners own the placements, including the map coordinates, species choice, trunk collisions and response to impacts. [The forest renderer](../src/systems/forest/index.ts) joins street and residential plantings in one survey. A planted tree keeps its position, color, crown size, and orientation when viewed from the air, seen from the sidewalk, or struck by an event.

## What the camera sees

Six scanned specimens were rendered offline at eight bearings and five elevations. The [studio](../tools/forest/studio.py) generates color, opacity, depth and lighting data. [The packer](../tools/forest/pack.py) puts all 240 views into a pair of atlases for each tier. Vertices move with wind and falling trees. The fragment shader selects neighboring projections, samples parallax from depth and supplies the main depth buffer and shadow views. From close range, the renderer also draws scanned trunks and branches, smaller sprays and leaf tips. Distant crowns remain sampled approximations. Grazing views can reveal transitions or thin areas.

For a scan-equipped district, the older procedural trees remain available as a fallback in the package and their separate bark and canopy atlases stay unloaded. If a required scan or crown atlas is missing during startup, the appropriate procedural path remains active. Local roots and tree wells keep their original placement.

On the lakefront, the walk surface follows the same elevation function as the park soil. The scatterer populates that surface with understory plants, ferns, grass and fallen material. The trail has clearance for walking. A blast replaces the soil inside a crater and knocks down nearby trees. A resting trunk gets five short collision volumes sampled along its curved centerline. Sprinting toward a low trunk initiates a vault under the normal gravity and collision solver. Walking, kneeling, tall stems and unrelated solid objects retain their contacts.

## Loading and testing

The first aerial frame uses small resident images for understory, soil and bark. Rebuild these with `node tools/forest/mips.mjs` after changing the source texture atlases. [The detail stream](../src/core/detail.ts) schedules the original texture resolution and close-range vehicle and pedestrian geometry once the opening view is interactive, or immediately on street entry. Replacement of texture storage explicitly releases the old WebGL allocation while preserving references in shader uniforms.

The downloadable game includes every required mesh and texture. The offline tools and original source downloads are development inputs. Asset provenance is listed in [forest credits](credits-forest.txt).

Run `node --import tsx --test tests/forest/*.test.ts` for placement, packed scans, movement, rebasing after a second strike, reset and vault behavior. `tools/trail.mjs` exercises entering the woods, changing focal length, kneeling and returning to an aerial camera. The recording route in `tools/film/takes.mjs` passes through the same neighborhood at a series of camera heights. None of the recording controls are included in the release build.
