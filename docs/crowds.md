# Pedestrians and rescue

The default export from [the crowd module](../src/systems/crowds/index.ts) is a factory taking the shared Context. Keep its typed return value as a CrowdSystem. Forward fixed simulation steps, events, render updates and disposal in the normal system order. There is no UI, global listener, renderer configuration or outgoing simulation event.

## Rescue API

Coordinates and radii use the district's XZ plane in metres. The query and the renderer use the same interpolated position. A circle includes its boundary.

| Member | Meaning |
| --- | --- |
| `available` | Read-only count of residents still in the district, including temporarily sheltered or flooded residents. |
| `evacuated` | Read-only count of successful rescues since creation or reset. |
| `availableWithin(x, z, radius)` | Count residents on dry, accessible ground inside the circle without changing their state. |
| `evacuate(x, z, radius)` | Remove eligible residents from the simulation and return the number newly rescued. Their instances disappear at the next render update. |

```ts
import createCrowds from '../systems/crowds'

const crowd = createCrowds(ctx)
const nearby = crowd.availableWithin(stopX, stopZ, 92)
const newlyRescued = crowd.evacuate(stopX, stopZ, 92)
```

The call is synchronous. Overlapping circles and repeated calls cannot count a person twice. Invalid inputs and negative radii return zero. The global counts always sum to the initial population. A resident hidden by a surge becomes eligible again once the water recedes. Rescue does not require the camera to see the person. A `ui` event with action `reset` restores initial positions, phases, random sequence and the rescue ledger.

## Placement and motion

[Paths](../src/systems/crowds/paths.ts) builds a graph on both sides of mapped streets, along pedestrian ways, and inside parks and plazas. Pavement centres use the ground module's road widths and sidewalk margins. Intersections with buffered building edges, road lanes, water boundaries and the map boundary split or trim a path. Holes and concave park boundaries use even-odd intersections. Bridges, tunnels, expressways and stairs are excluded from walking routes. The graph is static for a district's lifetime.

[Residents](../src/systems/crowds/people.ts) places a deterministic population by usable walking distance with heavier traffic downtown. Walkers maintain a directional passing offset and adjust speed for slower people ahead. Park users can jog or pause. Connected corners allow turns. Short isolated spans turn people back at the end. Nearby walkers steer around the camera in street mode and [sample](../src/systems/crowds/clearance.ts) active `streets/*` instance bases read-only for trunks, lamps, benches, shelters and smaller fixtures. This is a local approximation. If those buffers are absent, road and building clearance still applies. There is no crosswalk traffic-light simulation, indoor navigation, or route rebuilding through moving debris.

People react to the approaching wave front, projected tornado centre, expanding quake, impact location, or local break and vehicle events. They run inland or away from danger, favour sheltered corners for tornadoes and lightning, and crouch when trapped. A brief reaction delay and varied speeds break up simultaneous starts. Threats expire on simulation time. No disaster removes or injures a resident.

## Rendering and budgets

The [figures](../src/systems/crowds/figure.ts), [animation clips](../src/systems/crowds/gait.ts), colours and contact texture are original work generated locally. There are no third-party model downloads or additional asset licences. All three detail levels share a 1.76 m reference body with varied stature and breadth. Close outfits mix sleeves, collars, footwear, hair, glasses, caps and bags across 128 palettes. The two 64-sample locomotion clips use authored ankle tracks, two-link leg placement and arm counter-swing. Stride phase follows distance travelled. Both the physical material and directional depth pass sample the pose texture in the vertex shader.

| Budget | High | Low or mobile |
| --- | ---: | ---: |
| Resident cap | 8,500 | 4,800 |
| Close instances at 5,086 triangles | 24 | 10 |
| Intermediate instances at 2,040 triangles | 92 | 32 |
| Distant instances at 164 triangles | 1,100 | 360 |
| Maximum scene draws including soft ground contact | 4 | 4 |
| Maximum directional shadow draws per pass | 2 | 1 |

The 60 Hz clock advances six staggered groups, giving each resident ten simulation updates per second. The renderer interpolates each frame. Distance thresholds use camera zoom and field of view. Distant residents retain identities while culled. Low-tier population differences can affect the number rescued at a stop.

## Verification

Run these commands from the project root with the existing dependencies.

```powershell
node_modules/.bin/tsx.cmd --test tests/crowds/crowds.test.ts
node_modules/.bin/tsx.cmd tools/crowds/districts.ts
node_modules/.bin/tsx.cmd tools/crowds/sheet.ts
```

The [unit tests](../tests/crowds/crowds.test.ts) exercise placement, hazards, cover, flood exclusion, overlapping rescues, reset, fixture avoidance, empty maps, pose contacts and the colour and depth shader hooks. The [district check](../tools/crowds/districts.ts) loads the three map fixtures and the actual evacuation routes. Each run advances twenty simulated seconds on dry ground, samples every resident once per second and checks each 92 m rescue circle twice. It reports CPU timings for simulation and instance preparation in Node. It excludes browser, GPU and other-system costs.

The optional [pose audit](../tools/crowds/sheet.ts) requires Python with ModernGL and Pillow. It compiles the injected pose code in standalone OpenGL, uses the shipping geometry and textures, and writes [a pose sheet](../artifacts/crowds/poses.png) under simple diagnostic lighting. Browser lighting, shadow-map integration and overall frame rate still need the lead's in-game checks.
