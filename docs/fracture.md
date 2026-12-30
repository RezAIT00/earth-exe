# Structural collapse

The fracture system advances on fixed simulation ticks. The director supplies queued hits. Each section matrix maps its original world coordinates, including setbacks, to its current pose. Renderers and collision queries can use the same transform.

## From failure to rest

1. A failing storey puts the standing sections above it into motion immediately. An oblique blast favours the weaker axis of an elongated footprint. A heated frame can lean toward the lost columns. Tall frames bend at a setback, an upper transfer floor or a spire connection. The upper group pivots about the moving joint. Sections within each group share identical matrix values so the renderer only opens actual seams.
2. As the frame descends, the lowest corner, downward speed and remaining stump height determine which section tears next. An eccentric setback can shear earlier. The solver also checks for a neighbouring roof under the descending crown. A passing wave or vortex can pull a frame apart before the lower storeys buckle.
3. On impact the feet of the columns stay planted as their heads displace sideways. The incoming speed and remaining crush distance set the folding time. A house racks at its floor joint while the roof descends. Several storeys of a faster tower can be folding simultaneously.
4. A roof or rubble contact must carry the projected centre of mass. Opposing rays through both transformed prisms measure coverage and support in four directions. Each additional layer requires more support, including from the original base of the pile. An unstable edge deflects the falling mass and lets it roll off.
5. On uneven terrain the solver fits a plane to the gaps under the slab. On a sharp rim it then rocks the slab toward an opposing contact in up to three passes over the same samples. Repeated contacts fit the remaining gap so they do not add the same slope again.
6. Losing a roof or bearing releases its dependents. Later meteors, earthquakes and waves can move settled rubble at its current position. A meteor also checks for displaced terrain, including an old crater rim removed elsewhere. Plates still compacting recheck their contact before settling if another meteor arrived. Previously crushed sections keep their deformation and cannot issue more structural hits.

## Cost and limits

Each body has one support path. The rubble index holds up to 20 candidates per 22 m cell and supports piles up to four layers. Contact sampling uses a 5 by 5 grid or 3 by 3 for complex outlines. Each terrain fit uses at most 30 samples. The solver approximates broken surfaces by allowing partial overlap. Sparse sampling can miss small ridges or thin ledges. One affine section can represent several architectural floors, so the solver cannot split individual beams within that section.

The high and low tiers allow 384 and 128 building probes per tick. A strike scans at most 96 or 32 sleeping bodies and directly wakes at most 12 or 4 per tick, respectively. Bodies dependent on lost support release immediately. Scans exclude bodies that settled after the strike. Overlapping wave and quake pulses share an active scan, and a new meteor replaces it. Each original structure has at most two secondary damage pulses over its lifetime.

## Regression checks

Run the focused tests in PowerShell.

```powershell
$files = (Get-ChildItem -Path 'tests/fracture/*.test.ts').FullName
& '.\node_modules\.bin\tsx.cmd' --test $files
npm.cmd run check
```

The Manhattan regression uses the local survey, real director and crater profile. It checks both tiers after 1,340 ticks with a strength 1.42 meteor at (-24, 0, -15). It measures each transformed prism independently of the support solver. Screen span is the horizontal range of the projected centres of the 15 sections of 4 World Trade Center in the 1536 × 864 crater view.

| Headless measurement | High | Low |
| --- | ---: | ---: |
| Highest point of this tower's remains | 10.79 m | 10.79 m |
| Screen span | 89.37 px | 89.29 px |
| Sections resting on flat ground | 10 | 10 |
| Settled sections across the district | 324 | 316 |

The same headless setup used a strength 1.42 meteor and a strength 1.23 quake at (-24, 0, -15) on all four maps. All 16 runs finished with zero sections in flight after 1,340 ticks. Counts include structures with at least one failed section. Probe budgets can change which neighbouring buildings receive secondary impacts.

| District | Meteor high | Meteor low | Quake high | Quake low |
| --- | ---: | ---: | ---: | ---: |
| Manhattan | 64 | 61 | 56 | 54 |
| Chicago | 51 | 51 | 48 | 48 |
| San Francisco | 76 | 74 | 59 | 59 |
| Evanston | 102 | 102 | 84 | 84 |

Matched game captures in `artifacts/inferno/demolition/` show the Manhattan quake (`before-tower`, `after-tower`), the street view at eight seconds with a strength 1.09 meteor (`before-meteor/07.png`, `after-meteor/07.png`) and a two-storey house in Evanston (`before-evanston`, `after-evanston`). The house capture uses a local collapse hit at (125, 1, -305) to keep the roof visible. Other rendering systems were also changing during the captures.
