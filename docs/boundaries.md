# Evanston garden boundaries

The district loader mounts the default factory in `src/systems/boundaries/index.ts`.
It reads the prepared home sites and builds a deterministic set of low front
fences, side screens, open gates, mailboxes, collection boxes and numbered
driveway posts. Lot details are artistic interpretations. The house number
uses the same numeric prefix or seeded fallback as the shell plaque.

The planner works in metres and checks oriented rectangles against all
mapped buildings, roads, porches, walks and driveway reservations. It starts
at ground height 0.165 m, leaves a gap around the entrance, and folds each
gate back into the garden. Gate leaves stay open during ordinary play. Whole
sections fall under disaster hits. Collision ends as each section breaks,
and reset restores its transform and collider.

One standard material uses a single local atlas with wood grain, clay and
drawn numerals. Up to 13 instanced meshes are visible per pass. Street detail
extends to 115 m, with simpler geometry out to 164 m for aerial views. The
low and mobile tiers use the simpler geometry within 86 m. All tiers use the
same placement and collision plan.

## Checks

Run `node --import tsx --test tests/boundaries/boundaries.test.ts` from the root.
For street checks, use the Evanston lab with these camera calls.

| View | Camera |
| --- | --- |
| Hamilton Street, scalloped fence | `w.street(-52.6,-442.1,[-91,-435])` |
| Pointed pickets | `w.street(12,-451.3,[18,-473])` |
| Brick pier and driveway marker | `w.street(91.2,-494.8,[67,-501])` |
| Timber mail post | `w.street(-65.72,-441,[-65.31,-439.65])` |
| Cast-metal mail post | `w.street(18.28,-452.67,[19.34,-453.91])` |
| Iron railings | `w.street(-302.6,-193.01,[-299,-197])` |
| Gate and path clearance | `w.street(-219.88,-58.52,[-225,-61.6])` |

## Texture sources

`node tools/boundaries/atlas.mjs` rebuilds the bundled WebP from local scans
or downloads the original scans if absent. The game never downloads scans
at runtime. Both [Wood Planks Grey](https://polyhaven.com/a/wood_planks_grey)
and [Red Bricks 04](https://polyhaven.com/a/red_bricks_04) are by Rob Tuytel,
released through Poly Haven under [CC0](https://polyhaven.com/license).
The distribution credits and individual source URLs are in
`docs/credits-boundaries.txt`.
