# Ruptured hydrants in Evanston

Register the default factory from `src/systems/hydrants/index.ts` after the
streets system. The neighborhood loader already does this. The factory
returns an inert system for districts other than Evanston. All surface detail
and spray fields are procedural. There are no external assets.

The factory reads hydrant positions from `streets.userData.sites` and uses the
street prop's existing impact calculation. Repeated pulses accumulate fatigue.
The first mechanical failure opens the connection at its original position.
Heat alone cannot start a jet. The street system continues to move the detached
hydrant. The water effect does not emit hits, set structural state or add lights.

## Dynamics and shading

The seeded pressure head decays over 22–39 simulation seconds, followed by
up to 27 seconds of residual wetness. The original socket and sheared bolts
remain until reset. All motion derives from simulation time. Skipping a distant
effect does not advance or reset its clock.

The main stream breaks up into parcels with different velocities and drag.
Each parcel follows gravity and approaches the wind velocity. Once a falling
parcel reaches the higher of the ground and current flood surfaces, its
estimated contact launches a short rebound, splash crown or ripple. Submerged
sources stop throwing spray into the air. The street patch uses the original
road width and curb orientation, then samples scar and flood elevations.

The water receives the city sun and samples the existing directional shadow.
At night the nearest three powered street lamps tint the spray, using the
streetlight renderer's read-only fitting attributes when available.

| Limit | High | Low or mobile |
| --- | ---: | ---: |
| Visible discharges and wet patches combined | 7 | 3 |
| View range | 165 m | 105 m |
| Broken sockets | 23 | 9 |
| Spray instance capacity | 5,376 | 906 |
| Estimated broad sheet and mist coverage in screen areas | 4.6 | 2.3 |
| Draw calls at full load | 4 | 4 |

The dormant group is hidden. The active batches draw a solid iron fitting,
a wet surface grid, the coherent water columns and all airborne spray. The
coverage budget excludes small droplet clusters, splashes, the solid fixture,
the wet grid and the core. Reduced motion disables secondary columns and
reduces packet density.

Water contact is a local approximation. The film does not feed a volume
back into the district's flood solver. The curb model assumes a straight
nearby road segment. Spray tests terrain and water but can pass through
moving vehicles or other props.

## Verification

Run from the project root with the existing dependencies.

```powershell
node_modules/.bin/tsx.cmd --test tests/hydrants/hydrants.test.ts
node_modules/.bin/tsc.cmd --noEmit --strict --skipLibCheck --target ES2022 --module ESNext --moduleResolution Bundler --types 'vite/client,node' --verbatimModuleSyntax src/systems/hydrants/index.ts tests/hydrants/hydrants.test.ts
```

For a close check in the running lab, use the Elmwood Avenue hydrant near
(-731, 11). The small collapse pulse isolates the jet. Use a quake at the
same location to inspect it alongside structural damage. Repeat with
`m=evanston&low=1` to exercise the reduced profile.

```powershell
node tools/photo.mjs hydrants/local 'm=evanston' `
  "before::w.reset();w.street(-737,2,[-731,11]);draw(.07)" `
  "burst::w.ctx.hit({type:'collapse',x:-731,y:.1,z:10.6,radius:2,energy:.83,seed:722});advance(126)" `
  "fan::w.aerial(false);w.rig.lookAt(-731,3.8,10.7,11,.05,-.93,true);draw(.05)" `
  "reset::w.reset();w.street(-737,2,[-731,11]);draw(.07)"
```
