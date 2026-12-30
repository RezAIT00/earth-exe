# Traffic

The factory in [index.ts](../src/systems/traffic/index.ts) attaches one group to the district root. It uses the host's fixed step, frame update, terrain damage, water height, standing-building queries and event bus. A UI reset reseeds the fleet and clears junction and suspension state. Disposal releases the group, instance buffers, geometries, materials, label atlas and reflection texture.

## Models and lighting

All vehicle meshes, tread patterns, markings and trim are original procedural work. The only external asset is a 125,200-byte local log-encoded derivative of [Urban Street 01 by Andreas Mischok](https://polyhaven.com/a/urban_street_01), distributed under [CC0](https://polyhaven.com/en/license). See [credits and source download](credits-traffic.txt). The conversion tool reads the original HDR from `artifacts/traffic/urban_street_01_1k.hdr` when run with `node tools/traffic/probe.mjs`. The game only needs the prebuilt WebP.

The typical vehicle length ranges from 4.18 m for a compact hatchback to 11.8 m for a low-floor transit bus. The other models are a sedan, crossover, yellow taxi, patrol SUV, box truck and ambulance. The street models have sculpted body panels, curved glass, shaded cabins and drivers, mirrors, wipers, brake rotors, turning spokes or heavy-duty hubs, grille slats, lenses, indicators and emergency beacons. A single locally generated atlas holds regional plates, taxi signs and fleet labels.

Street glass is drawn after the solid parts of each vehicle. The shader combines the district environment with a photographed urban panorama, Fresnel weighting, rain, dirt and impact wear. Reflections approximate the surrounding street and can differ from nearby facades. Vehicles receive shadows. Ground contact, tyre shadows and lamp spill share one transparent road batch. There are no per-car lights or shadow passes.

## Geometry and rendering budget

The vehicle origin is at half the nominal body height with +Z forward, +Y up and +X on the driver's left. All units are metres. Meshes use indexed triangles with position, normal, linear RGB plus finish in `livery`, and local wheel-center YZ in `axle`. For printed surfaces the latter carries UV instead. All non-glazing indices precede the glazing. The host batches supply `coat` and `motion`. The near batch also supplies `ride` for pitch, roll, steering and loaded tyre radius. A zero radius disables road suspension for detached cars.

| Tier | Fleet cap | Close radius and cap | Intermediate radius and cap |
| --- | ---: | ---: | ---: |
| High | 2,500 | 33 m, 9 cars | 144 m, 82 cars |
| Low or mobile | 1,000 | 19 m, 4 cars | 84 m, 35 cars |

Eight near meshes, five intermediate meshes, two aerial meshes and one road batch give at most 16 color submissions. Frustum culling and a distance cutoff based on camera height and screen size bound the rendered fleet. Only the local set needs sorting. Selection prioritizes the nearest models and uses hysteresis. Aerial vehicles have 36 triangles for a passenger car or 30 for a commercial vehicle. The high-tier NYC opening camera at 1104 × 621 submitted 381 distant passenger cars and 67 commercial vehicles. Passenger geometry fell from 92,214 to 13,716 triangles at this camera. Including tyre and lamp pads, the total across the three traffic batches fell from 100,080 to 15,818 triangles. These counts describe this view and resolution, not a frame-rate measurement.

## Movement and impacts

[network.ts](../src/systems/traffic/network.ts) splits intersecting road spans, snaps near-coincident endpoints and cuts lane corridors against footprint edges. Drivers use right-hand traffic. Width and road class determine direction and lane count because the road contract lacks explicit turn and one-way metadata. The 24-second signal phase follows the street signal position hash. Cars reserve junctions, take cubic turns, queue behind leaders, brake near hazards and favor exits away from danger. A 28 m spatial hash supports look-ahead, local hits, secondary crashes and spawn spacing. Distant stalled vehicles can re-enter elsewhere, so camera position can affect later traffic.

Acceleration and heading changes feed damped pitch and roll. At street range the front wheels steer, tyres compress against the asphalt and the sprung body moves separately. Impacts return the complete model to the rigid pose. The solver handles skids, roll, crater support, water drag, flotation, rotating wind, singularity capture, wreck collisions and sleep. The system emits at most four immediate vehicle events, replenishing three per simulation second, with 2.4 seconds between events from one vehicle. It never calls the host's damage solver. The graph stays at asphalt height, including bridges. Driving and wreck collisions use simplified clearances and sampled contacts. Tight corners can still clip an overhang or another vehicle. The system provides no player collision service.

## Evanston driveways

[Parking](../src/systems/traffic/parking.ts) uses the home layout's driveway side, front setback and orientation. A seeded mix of compact cars, sedans and crossovers pulls in or backs in, with occasional tandem parking on longer drives. The placement pass checks rotated bumper and mirror clearance against buildings, porches, paths, driveway entrances, nearby roads, registered props and other cars. It distributes the first spaces across the district so the smaller fleet still reaches outlying blocks. Other districts retain their original curb placement.

These cars share the normal traffic pool, rendering batches and disaster response. Reset restores the tyres to the 0.18 m driveway surface and the contact pad to 0.191 m. At close range the pad follows the loaded model's axle positions. No beach lot was added because the mapped shoreline and aerial reference showed no suitable paved lot.

The integrated Evanston scene had 366 driveway and 149 curb cars on high, and 132 driveway and 24 curb cars on low. A paving audit checked all 397 eligible driveway cars before the fleet caps. All 1,588 nominal wheel centers fell on paving, including split concrete tracks.

## Verification

- `node_modules/.bin/tsx.cmd --test tests/traffic/traffic.test.ts` checks routing, wall clipping, pauses, reset, damped suspension, crater support, all six powers, event budgets, geometry, shader injection and disposal. All 11 tests passed.
- `node_modules/.bin/tsx.cmd --test tests/traffic/parking.test.ts` checks the Evanston layout against buildings, trees and other cars, then verifies both fleet tiers, tyre contact, model replacement, pause, impact and reset. Both tests passed.
- `node_modules/.bin/tsx.cmd tests/traffic/audit.ts` runs each bundled district after landmark preparation for 1,800 fixed steps. Each second it checks every center against standing buildings, off-bridge water and other vehicle centers within 1.8 m.
- `node tools/traffic/photos.mjs street-final taxi side back wheel sedan suv patrol compact truck ambulance bus mid block wet night damaged turn` captures the integrated NYC scene with the existing lab server on port 5184. Use the LOW environment variable set to 1 for the mobile tier. The turn bookmark advances both the world and a deterministic copy of the traffic simulation and frames a live corner.
- Strict TypeScript checks passed for the traffic module, tests and geometry tools.

| District | Fleet | Moving samples | Mean fixed step | Visible fleet | Color batches | Sampled center conflicts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| New York | 2,498 | 64.99% | 0.655 ms | 647 | 3 | 0 |
| Chicago | 2,500 | 69.03% | 0.390 ms | 555 | 3 | 0 |
| San Francisco | 2,500 | 67.44% | 0.311 ms | 510 | 3 | 0 |

The audit camera was at (120, 310, 430) facing the origin with a 48-degree vertical field of view. Step time excludes rendering and varies with machine load. All 224,940 samples cleared the center tests. They cannot rule out brief contacts between samples or overlap at vehicle extremities. The integrated photos were checked in desktop Chromium on both tiers. Physical mobile hardware and sustained GPU frame times remain untested.
