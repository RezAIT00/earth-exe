# San Francisco tower models

The three new models use the existing landmark mesh builder and materials. Each tower has one indexed mesh. The draw range drops small jambs, mullions, door hardware and roof plant at distance. The models add no texture requests, light objects or per-frame callbacks. The shared shader supplies glass reflections, room lighting, canopy lights, obstruction lights and damage.

## Survey and interpretation

The centre and rotation come from the oriented bounds of each named building in [the San Francisco map](../public/geo/sf.json). Rotations are in degrees in the east–south plane. Dimensions below describe the replacement footprint before rotation. The [site data](../src/systems/landmarks/sf-sites.ts) splits the two nonconvex lots into convex pieces for clipping.

| Site | Latitude | Longitude | Angle | Width × depth (m) | Height (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 555 California Street | 37.79211275 | −122.40372393 | −8.897° | 83.73 × 44.00 | 237.44 |
| 181 Fremont Tower | 37.78976597 | −122.39530950 | −45.16° | 40.40 × 35.44 | 244.40 |
| Millennium Tower | 37.79041446 | −122.39619092 | 45.76° | 47.63 × 33.05 | 197.00 |

- **555 California Street.** [SOM](https://www.som.com/projects/555-california-street/) gives 779 feet, or 237.44 m rounded. The model uses that height at the crown. The map's 226 m is near the lower roof terrace. The bronze arcade faces California Street. The projecting granite bays end at staggered floors, exposing flat window pairs below a narrower crown. [Andrew Campbell Nelson's photographs in SF YIMBY](https://sfyimby.com/2021/11/number-6-555-california-street-financial-district-san-francisco.html) informed the bay rhythm and mechanical grilles.
- **181 Fremont.** The [Heller Manus project description](https://www.hellermanus.com/181-fremont) and [Ibrahim Almufti's structural account](https://www.structuremag.org/article/181-fremont/) informed the taper, perimeter frame, transfer trusses and change of framing at the residential levels. The ground floor retains the mapped service recess. The upper glass bridges part of that recess between supported corner columns. The saddle crown, mast and lobby are interpretations of [the photographic views](https://sfyimby.com/2021/12/number-4-181-fremont-street-soma-san-francisco.html).
- **Millennium Tower.** [Handel Architects](https://www.handelarchitects.com/project/301-mission-san-francisco) and [Enclos](https://enclos.com/project/millennium-tower-301-mission/) show the oblique roofline and contrasting glass elevations. Three contiguous prisms separate the vertical fin wall from the slab edges on the two wings. Millennium Lofts stays on its own mapped lot.

Bay depths, individual setbacks, mechanical layouts and lobby details are visual estimates. The [geometry](../src/systems/landmarks/sf-models.ts) is authored in metres. The external references supplied no redistributed images or meshes.

Map attribution from the bundled survey is OpenFreeMap · © OpenMapTiles · © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) ([ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)), with Wikidata and DataSF.

## Geometry checks

| Tower | High, near | High, distant | Low, near | Low, distant |
| --- | ---: | ---: | ---: | ---: |
| 555 California | 11,456 | 3,908 | 4,134 | 3,908 |
| 181 Fremont | 10,350 | 2,124 | 2,198 | 1,972 |
| Millennium | 11,348 | 4,252 | 4,478 | 4,252 |
| **Total triangles** | **33,154** | **10,284** | **10,810** | **10,132** |

Run `node --import tsx --test tests/landmarks/*.test.ts` from the project root. The [focused tests](../tests/landmarks/sf-towers.test.ts) check footprint dimensions, convex clipping pieces, unchanged neighbours, vertex placement, lighting finishes, triangle normals, distance switching, fracture movement, restoration and budgets. Shared landmark tests check height, section boundaries and repeat registration. CPU geometry checks do not validate GPU lighting or final exposure.
