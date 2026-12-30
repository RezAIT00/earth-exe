# Harbor water

[The factory](../src/systems/water/index.ts) returns a `WaterSystem`. The world delegates `ctx.waterHeight(x,z)` to its `height(x,z)` method. Coordinates and heights are in metres. All clocks come from the simulation. The director owns the moving front and every damage pulse.

## Rolling and falling masses

A boulder entering open water dispatches a single plunge. The fixed-step simulation checks the mapped water polygon, ground displacement and bridge deck at the contact. The horizontal speed falls under drag, the stone goes below the surface, and further dry impacts stop. The surface renderer and the land flood solver receive the same entry point, time and size. The load-bearing ring can reach the coast while the previous dust cloud disperses. The spray above it is visual. A bridge spanning a river continues to support the boulder. No surveyed riverbed depth is available.

## Surface and reflections

The ocean extends 16,025 m from the camera along each axis. Land and quays hide the parts below ground. Four dispersive swells oscillate around −1.8 m. The near mesh resolves the swells, then flattens the subpixel displacement from 58 to 146 m horizontally to suppress distant aliasing. The CPU retains the complete swell with at most 0.262 m total amplitude. A generated 256² texture supplies short wave slopes, turbulence and foam. Its layers drift at different speeds in world space.

At Evanston, `beachSurvey` samples the same beach profiles as the sand mesh and the walking surface. The 32 KiB table records waterline, offshore normal and exposure at one-metre intervals. The bottom compresses the local wavelength, a second harmonic steepens the crest, and short patches of foam follow the breaking front. The CPU and shader use the same near-shore displacement. This is an approximation of shoaling over the local beach profile. The street flood solver handles inundation separately.

The surface samples the sky system's cube map with the scene's environment rotation. A clear-sky gradient covers startup and devices without the probe. Fresnel reflection, solar glints, grazing haze, shoreline foam and reflected towers share the same pass. The water shares existing scene lights and textures. On high quality desktop hardware with floating-point render targets, selected waterfront landmarks and bridges get an extra reflected view when visible. The camera clips at the waterline. Reprojection reuses this view between updates. Changing light, broken sections and camera cuts force a refresh. Phones and the low quality tier keep the height-chart and sky reflections.

The [water lighting pass](../src/systems/water/light.ts) uses up to five impact and fire sources on desktop and two on mobile. Reflected radiance follows the angle of each wave surface. The brightest projected streaks are broken up by short waves while foam and spray scatter the incident light. Reduced motion also reduces the source intensities. No additional point lights are created.

The skyline is an approximation. Short rays test three footprint widths in a raster of building heights. The fourth channel records water polygons and holes. The raster follows lost sections and collapsed buildings, with refreshes after damage spaced at least 0.75 s apart on high and 1.2 s on low. Moving debris and individual windows have no exact reflected image. A reset restores the chart at the next update.

## Disasters and height queries

- A tsunami uses `disaster.x,z` for its center and `dx,dz` for travel. Radius is the half-width. The director moves it at 95 m/s. A nominal strength-one section rises about 78 m, pitches forward, curls under, then spreads into a foaming leading edge. Crest height and arrival vary along the front. The inundated strip extends behind it and falls below street level roughly six seconds after passage at full strength. The last 2.3 seconds fade the surge.
- [The cross-section](../src/systems/water/surface.ts) drives both the mesh and CPU queries. At an overhang, the query returns the upper surface. Intersecting waves and impact ripples use the greatest rise locally. The breaking crest is analytic. A separate shallow-water solver carries the lower flow around standing structures and through streets.
- The director's meteor hit at tick 93 launches a central plume, spreading crown and outgoing wave train. Smaller water impacts can come from lightning, collapses, settling sections and vehicle collisions. Only the propagating ripples contribute to the queried height. Airborne droplets and the ejected crown do not contribute. A strong impact can outlive its parent disaster. Expired instances are compacted in place and reset clears the pool.
- Launches give the wakes a source and establish scene scale. Seeded courses use the water mask and city containment checks. Where a suitable loop fits, the boat travels at 8–12 m/s and its wake follows the turns. A direct meteor strike or a surge above 2 m capsizes it. The routes are scenic and do not model navigation restrictions, bridge clearance or debris collisions. The director and damage model are unchanged.

## Shore approach and inundation

A player strike samples 36 candidate bearings using the local water polygons. It scores the length of continuous water, the wet width of the proposed front, approach distance and camera alignment. A strike marked offshore also favors reaching land beyond the target. The action records the selected unit bearing and launch distance. Replaying the same strike from a new camera leaves its course unchanged. Where the search finds no sufficiently broad source, the wave travels along the view. The evacuation sequence keeps its scripted bearing.

The [flood grid](../src/systems/flood/solver.ts) stores depth, horizontal velocity and entrained air. It updates at 15 Hz on high and 10 Hz on low. Falling water behind the crest and overtopping near a water impact add mass to the grid. A finite-volume step transfers water, momentum and foam between cells. Buildings block normal flux, and new collapses update the boundary. Road, debris and soil cells have different drag and drainage. This water can persist after the analytic crest disappears.

The vehicle solver samples depth-weighted current to carry cars along the flooded roads. Buoyant lift saturates when the vehicle is submerged. The walker uses the highest available water surface for swimming and surfacing. Water striking a bank, a wall, a moving slab or a vehicle creates local spray through [the spindrift system](../src/systems/spindrift/simulation.ts).

The crest can overtop a building independently of the coarser street grid. Water is represented by one elevation per horizontal location. Enclosed interiors and separate flows at multiple levels of a bridge are outside this model. Heights and speeds are chosen for dramatic play.

## Rendering budget

| Resource | High | Low or mobile |
| --- | ---: | ---: |
| District raster | 512² | 256² |
| Ocean triangles | 28,800 | 8,192 |
| Triangles per tsunami | 24,400 | 11,712 |
| Triangles per impact | 9,216 | 4,608 |
| Spray quads per event | 1,344 | 448 |
| Concurrent impacts | 12 | 6 |
| Harbor launches | Up to 4 | Up to 2 |

This table describes the open-water pass. The shallow-water tiles and local spindrift use separate batches. The ocean costs one draw. Launches and their wakes add two draws where routes fit. Instanced batches for breakers, impacts and spray add at most three more draws, including when several events overlap. Empty batches are present for shader warm-up with zero instances. Low tier uses fewer reflection samples and omits the tower shadow rays. The system releases its geometry, materials, instance buffers and both generated textures. The sky system retains ownership of its probe.

## Verification

Run `node_modules/.bin/tsx --test tests/water/water.test.ts` and `node_modules/.bin/tsc --noEmit` from the project root. [The tests](../tests/water/water.test.ts) cover index validity and bounds, cross-section geometry, real director timing, flood recession, pause, shoreline holes, skyline damage, navigation, capsizing, impact limits, reset and resource ownership.

An isolated OpenGL ES 3 run compiled, linked and drew the five custom shader pairs with Three r188's shader prefixes. Both quality tiers passed with direct ACES/sRGB and linear output. The [front](../artifacts/water/breaker-front.png), [rear](../artifacts/water/breaker-rear.png), [impact](../artifacts/water/impact.png) and [wake](../artifacts/water/vessel.png) captures use the fallback sky, New York height raster, no land or building meshes and simple test lighting for the launch. The dark skyline reflections can therefore appear without the buildings above them. Additional tests under `tests/flood`, `tests/spindrift`, `tests/traffic` and `tests/water/coast.test.ts` and `tests/water/shoal.test.ts` cover the coupled systems. The packaged-browser tests exercise both detail tiers. Measurements from an emulated touch viewport cannot establish physical phone frame rates.
