# Ground failure and surface damage

The game uses a fixed simulation step and a set of local surface functions. A raised ridge, excavated basin or open sinkhole can therefore affect the next pick, a walking character and loose objects after the first animation ends. These effects approximate damage for gameplay.

## How the ground changes

- [Earthquake faults](../src/systems/scars/fault.ts) generate irregular breaks from the strike seed. The raised edges appear along the path with a travel delay. The picking and walking queries use simulation time. Up to five rupture sites are retained.
- [Meteor and atomic impacts](../src/systems/scars/impact.ts) select a single bed per impact. The first pressure band excavates. Later bands can damage buildings, trees and other objects without repeatedly removing the same soil. A radial survey reduces the footprint near shore. Open water can receive a wave and spray, with soot on adjacent land.
- [Crater rendering](../src/systems/scars/index.ts) keeps eight recent impact slots. The shader cut, rubble, scorch and CPU height queries use the same slot. Rim fragments and exposed surfaces remain after the dust settles.
- [Sinkholes and vents](../src/systems/scars/landforms.ts) share opening coordinates between the ground shader and physical surface queries. Four sinkhole sites are retained. Live cones remain active until cooling. At most three cooled cones persist afterward.
- [Boulder contacts](../src/systems/powers/boulder/pulse.ts) follow the same fixed clock as the rolling mesh. The first contact with open water terminates further dry hits. Street paving and bridge support are sampled independently of the water polygon.

## Integration

`groundDamage(x,z)` returns a displacement height or `undefined` to fall through to paving or undisturbed terrain. `city.impactSurface` tests the ray against exposed surfaces. The street flood solver updates its elevation grid as landforms change. [Water](water.md) and debris use the same world coordinates. Reset removes the temporary geometry and clears the retained slots.

## Useful checks

Run `npm test` and inspect the scar, flood, water, walking and power tests. In a live build, fracture a road, pause, orbit and try a second strike on the exposed material. Restore the city and inspect the same road. Try the same blast over the river. Check that the shoreline receives spray and the river stays open.
