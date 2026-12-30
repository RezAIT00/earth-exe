# Chicago riverfront and Loop landmarks

Three original procedural models use the shared landmark geometry, fracture
and material systems. There are no additional textures, photographs or
runtime requests. The coordinates and lot angles come from the project's
Chicago map, attributed to OpenFreeMap, OpenMapTiles and
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Survey and design references

| Site | Local origin in metres, east and south | Top in metres | Map match |
| --- | --- | --- | --- |
| St. Regis Chicago | 685, −141.5 | 362.9 | Named western footprint and contiguous 59 m eastern volume |
| Wrigley Building | 85, −384 | 133.5 | Both Wrigley footprints, with separate orientations |
| Carbide and Carbon | 82.1, −67.8 | 153.3 | Pendry Chicago, preserving the low hotel wing to the south |

**St. Regis Chicago.** [Studio Gang's project description, section and axonometric](https://studiogang.com/projects/vista-tower/)
inform the offset glass volumes, reverse slopes in twelve-storey intervals,
colour gradient and lifted centre. [Doka's formwork description](https://www.doka.com/us/references/north-america/vista-tower)
informs the change in width. [Engineering News-Record](https://www.enr.com/articles/48869-a-double-decker-road-tower-runs-through-vista-tower)
describes the double-height opening near the top. The model keeps a core and
real perimeter columns at that level. The grade is simplified to match the
single-level street map. A narrow service spine connects the ground plan.

**Wrigley Building.** The [owner's architectural history and gallery](https://zeller.us/thewrigleybuilding/legacy/)
inform the stepped pavilions, glazed terra cotta, diagonal clock shaft and
belvedere. [The Skyscraper Center](https://www.skyscrapercenter.com/building/building/9018)
documents the two bridges, and [WTTW](https://news.wttw.com/2025/10/31/it-s-time-set-clocks-back-weekend-let-s-look-some-chicago-s-iconic-timepieces)
gives the diameter of the four clock faces. The hands are fixed at 10:08.
The towers share one simulation object. The plaza stays open beneath the
bridges with a short service connection at its west end.

**Carbide and Carbon Building.** [Chicago Landmarks](https://webapps1.chicago.gov/landmarksweb/web/landmarkdetails.htm?lanId=1263)
and the [Chicago Architecture Center](https://www.architecture.org/online-resources/buildings-of-chicago/carbide-and-carbon-building/)
inform the bronze entry, green cladding, foliage reliefs and gilded crown.
[The Skyscraper Center](https://www.skyscrapercenter.com/building/carbide-carbon-building/3770)
reports 153.3 m to the architectural top. This replaces the map's 131 m
height for the hotel and includes the ornamental lantern.

## Verification

Run `node --import tsx --test --test-name-pattern=Chicago tests/landmarks/chicago-towers.test.ts`
for both tiers. The tests check registration, neighboring buildings, dry
ground, winding, section boundaries, detail ranges, aperture raycasts and
the combined triangle budget. The shared Chicago tests also exercise the
district loader and merged material.

| Geometry | Full high | Distant high | Full low | Distant low |
| --- | ---: | ---: | ---: | ---: |
| St. Regis | 12,352 | 6,426 | 3,546 | 2,958 |
| Wrigley | 13,532 | 7,330 | 4,180 | 4,060 |
| Carbide and Carbon | 7,426 | 5,466 | 3,844 | 3,628 |
| Total triangles | 33,310 | 19,222 | 11,570 | 10,646 |

Each site is one mesh. Setbacks, floor pitches, machinery and ornament
are approximations from reference views. Damage and picking use the shared
landmark footprint and horizontal section model.
