# Evanston cycling

The [system](../src/systems/cycling/index.ts) attaches to the world after
the street fixtures. It is inactive outside Evanston. It reads the shared
street sites and visible rack transforms, and registers parked wheels and
handlebars with the player collision grid. No new model files are required.

## Placement and movement

Each occupied rack gets one or two bikes. Their spacing, lean, longitudinal
offset and chain loops are matched to the three existing 850 mm spaced
hoops. A rack renders its padded sleeves and mounting hardware once in
close views. Bicycles share the rack's damage threshold. A released bike
gets its own roll, bounce and resting pose, accounting for the pavement
step, wheels, pedals, grips and luggage. Crater heights and flooding affect
visibility. Reset restores the original placements and collision bodies.

Seven clockwise circuits use shared points on named streets. The routes
stay in the kerb lane of selected blocks without parallel parking. Broken
loops, bridges, water and building interiors are rejected. Riders slow
before turns, bank and accelerate again. Position, wheel angle and crank
phase derive from simulation time and distance along the curve. Pausing
freezes motion. Reset returns to the initial station on each circuit.

The commuters are ambient. They do not participate in car dispatch,
traffic-light logic or rescue counts. A substantial local hit retires a
rider and bicycle until reset. This avoids rendering injuries. A missing
character file suppresses moving bicycles. Parked bikes remain available.

## Rendering

The frame and wheels use a shared metallic material and matching depth
shader. The close batch adds lock links, spoke nipples, cables, vented
rotors, reflective strips, rack sleeves, anchors and foot hardware. The
tyre contact patches share the bicycle draw. The distant batch reduces
cross sections and spoke counts. The commuter uses the local CC0 character
and independent skinning data described in [the credits](credits-cycling.txt).

| Limit | Desktop | Low or mobile |
| --- | ---: | ---: |
| Near bikes | 4 within 18 m | 1 within 8 m |
| Remaining bikes | 11 within 89 m | 5 within 58 m |
| Visible riders, included in those bike counts | 3 | 1 |
| Maximum colour plus directional shadow draws | 5 | 4 |

## Verification

From the project root, use the existing dependencies and lab on port 5184.

```powershell
node_modules/.bin/tsx.cmd --test tests/cycling/cycling.test.ts
node tools/cycling/check.mjs final
node tools/cycling/check.mjs mobile --low
```

The [tests](../tests/cycling/cycling.test.ts) exercise metric dimensions,
mesh bounds, pedal and handlebar contact, route continuity, impact,
collision release, culling, disposal and reset. The [visual harness](../tools/cycling/check.mjs)
checks the actual integrated district, captures Forest Avenue racks and a
Hamilton Street rider, and checks restoration after a simulated quake hit.
It saves images and renderer logs under the selected folder in artifacts/cycling.
