# Lower Manhattan towers

The three new buildings reuse the shared landmark material, environmental reflections, room lighting, damage system and shadow passes. All new geometry is authored in TypeScript. There are no new texture, model, font or network dependencies.

## Placement

The survey uses the [New York district extract](../public/geo/nyc.json). Coordinates below are in meters east and south of the district origin. The origin of each model is the center of the tallest mapped part, which can be off-center on the wider street frontage. Bearings rotate the local plan clockwise from map east.

| Site | Local center X, Z | Bearing | Surveyed tower plan | Modeled tip |
| --- | --- | ---: | --- | ---: |
| 8 Spruce Street | 480.22, −158.39 | 50.73° | 40.5 × 42.9 m T | 271.6 m |
| 56 Leonard Street | 425.40, −906.43 | 30.80° | 39.3 × 35.2 m lot with a recessed corner | 250.2 m |
| 70 Pine Street | 305.99, 340.99 | 37.75° | 34.5 × 19.9 m stepped shaft | 290.2 m |

At Spruce, the two shorter pieces of 29 and 32.5 m surround the tower. At Pine, two pieces of 60 and 112 m form the wings. Each group is replaced by a single building. At Leonard, the collision plan is split into two convex clipping pieces to preserve the L-shaped adjoining parcel on Church Street. Its inset corner follows the tangent to that parcel.

Street alignments, heights and the principal plan dimensions come from the map and published references. Slab offsets, individual bay profiles, intermediate setback depths, roof plant and portal ornament are approximations. As with the other landmarks, collision and targeting use the building's mapped plan through its vertical sections. A narrow spire or a projecting terrace has more visual detail than its collision volume.

## Design references

- **8 Spruce Street.** [The Skyscraper Center](https://www.skyscrapercenter.com/building/eight-spruce-street/699) lists a 265.2 m architectural height, 252.1 m top occupied level and 271.6 m tip. The [curtain wall contractor](https://www.permasteelisagroup.com/historic-project/eight-spruce-street/) describes the six-story podium, stainless cladding and flat south face. [The Architect’s Newspaper](https://www.archpaper.com/2011/03/8-spruce-street/) describes the orientation of the T and the west entrance. The model shifts the window axes and depth of seven pleated faces in successive bands. The [terrace levels](https://en.wikipedia.org/wiki/8_Spruce) are 7, 24, 40 and 52.
- **56 Leonard Street.** [Herzog & de Meuron](https://www.herzogdemeuron.com/projects/305-56-leonard-street/) describes exposed slabs, shifted volumes and ten crown apartments. [WSP](https://www.wsp.com/en-us/projects/56-leonard) gives a 10 to 25 ft cantilever range. [The Skyscraper Center](https://www.skyscrapercenter.com/building/56-leonard-street/844) supplies the 57 stories and 250.2 m tip. The top ten floors have individually specified heights, plan offsets and cantilevers. The largest projection is 7.56 m.
- **70 Pine Street.** The [New York City Landmarks Preservation Commission designation report](https://s-media.nyc.gov/agencies/lpc/lp/2441.pdf), pp. 1, 4, 6 and 9–10, documents the 952 ft building, differing east and west setbacks, shaft above the 30th floor, miniature towers dividing the portals, observation gallery, 27 ft lantern and 97 ft steel pinnacle. The model uses the actual trapezoidal frontage of Cedar, Pearl and Pine and a stepped symmetrical upper shaft.

The underlying district data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The architectural references supplied facts about the buildings. No photography, drawings or third-party 3D assets from those pages are shipped.

## Cost and verification

All three sites together add three indexed meshes sharing one material. Triangle counts include the trim that can be culled at distance. The buffer sizes include index and vertex attributes, excluding the shared material, CPU copies and dynamically exposed structural members.

| Site | High | High distant | Low | Low distant |
| --- | ---: | ---: | ---: | ---: |
| 8 Spruce | 11,156 | 7,602 | 3,734 | 3,454 |
| 56 Leonard | 10,242 | 5,502 | 3,692 | 3,636 |
| 70 Pine | 13,268 | 6,120 | 3,416 | 3,388 |
| **Total** | **34,666** | **19,224** | **10,842** | **10,478** |

Combined GPU geometry buffers are 4,137,690 bytes on high and 1,296,138 bytes on low. CPU checks cover source polygon replacement, repeated registration, triangle winding, section boundaries, vertex clearance from roads and neighboring buildings, detail ranges, damage and reset.

```sh
node --import tsx --test tests/landmarks/nyc-towers.test.ts
```

For a visual check, look south toward Spruce from above Spruce Street to see the folds and the terrace edges, west from Church Street toward Leonard for its projecting penthouses, and northwest from Pearl at Pine for the stone portals and stepped lantern.
