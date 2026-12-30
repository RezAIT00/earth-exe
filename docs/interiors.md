# Evanston exposed framing

## Visual target

Keep an intact street unchanged. The reference shows pale painted trim, warm
masonry, grey roofs and shadow detail under strong daylight. At street height
a broken corner should read as timber construction with real gaps, sun through
empty stud bays, torn wall lining, a rough opening and exposed floor edges.
From above the framing should identify part of a former room. It should never
draw a second copy of the house or add light to a night scene.

| Parameter | Target |
| --- | --- |
| Reference frame 27, sunlit siding crop (135, 172), 53 × 54 | mean sRGB 189, 191, 187 |
| Reference frame 27, brick and trim crop (108, 341), 56 × 57 | mean sRGB 215, 195, 179 |
| Stud cross section and typical spacing | 38 × 89 mm at 406 mm centres |
| Framing finish | matte, subdued brown grain, pale fresh breaks, darkening at joints |
| Light and grade | shared sky, shadows, weather, fog and tone mapping |

The reference shows intact buildings. Exposed construction is an original
interpretation at the scale of these houses. No reference pixels in the game.

## Integration

The district loader already registers the default factory in
`src/systems/interiors/index.ts` once, after homes and before lumber.
Keep it there. It reads `homeSites(ctx.city)` and the existing fracture
state. No physics hooks, networking, extra lights, or external assets are needed.
Only Evanston sites with `b.landmark === 'residence'` qualify.

- A section becomes eligible at `integrity < .75` or when it leaves the
  intact phase. The first glass or break contact selects the opposite
  surviving corner. The home seed supplies a fallback when events are capped.
- The detached exterior remains the responsibility of the home renderer.
  This mesh represents wood still fastened to the building. It stays in the
  original house frame, resting on the top of the highest supported floor or
  on the footing. Losing a supporting storey retires its upper remnant
  immediately. Deep excavations suppress the foundation.
- A partially damaged house can contain framing behind opaque siding.
  The exterior renderer determines which openings let the player see it.
  A settled roof that still spans the whole footprint can cover a room at
  street level. Removing the settled exterior from the home material and
  its matching depth pass would let the dedicated lumber and framing show.
- All timbers, shingle strips, torn paper, ties, hardware and wiring are
  procedural. The shared grain mask is generated after the first injury over
  16 visible updates. Storm wetness, persistent heat staining, shadows and
  the scene lighting provide material variation. Reset removes all meshes
  and remembered damage. World disposal also releases the shared material
  and texture.

| Runtime limit | Desktop | Low / mobile |
| --- | ---: | ---: |
| Maximum visible sites, one mesh each | 15 | 7 |
| Maximum centre distance | 152 m | 86 m |
| Detailed joinery distance, plus 5 m hysteresis | 43 m | 20 m |
| New meshes per frame | 1 close or 2 distant | 1 |
| Shadow casting | Close only | Off |

## Verification

Run `node_modules/.bin/tsx --test tests/interiors/interiors.test.ts`.
Coverage includes a real fracture simulation, storey support, reset,
camera eviction, district and damage gating, crater rejection, scorching,
and geometry from actual mapped plans.

The local lab loaded Evanston with interiors and lumber registered.
At (19.5, −593.2) a short-range quake exposed a residential corner.
At (21.4, −499.6) a high, local collapse hit detached only the upper
storey. A later quake removed the lower one. Reset left no framing meshes.
Low-tier captures covered daylight, night and streaming between detail levels.
These checks used local Chromium on a desktop GPU, including low-tier
settings. They do not measure performance on a physical phone.
