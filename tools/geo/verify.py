"""Topology checks on exported geometry, independent of source caches."""
import json
from pathlib import Path

import shapely as sh

for path in sorted((Path(__file__).resolve().parents[2] / 'public/geo').glob('*.json')):
    district = json.loads(path.read_bytes())
    structures = [sh.Polygon(b['outline']) for b in district['buildings']]
    roads = [sh.LineString(r['path']) for r in district['roads']]
    areas = [sh.Polygon(p['outline'], p.get('holes')) for p in district['areas']]
    wet = [p for p, tag in zip(areas, district['areas']) if tag['kind'] == 'water']
    water = sh.union_all(wet)
    for g in structures + roads + areas:
        assert not g.is_empty and g.is_valid, (path, sh.is_valid_reason(g))
    assert abs(sum(p.area for p in wet) - water.area) < 1, path
    index = sh.STRtree(structures)
    overlaps = crossings = 0
    sh.prepare(water)
    for i, g in enumerate(structures):
        for j in index.query(g, predicate='intersects'):
            if j > i:
                overlap = g.intersection(structures[j]).area
                assert overlap < .74 * min(g.area, structures[j].area)
                a, b = district['buildings'][i], district['buildings'][j]
                if overlap > 5 and min(a['height'], b['height']) > max(a.get('minHeight', 0), b.get('minHeight', 0)):
                    overlaps += 1
        assert not water.intersects(g) or water.intersection(g).area < 10, (path, i)
    assert len(set(sh.to_wkb(sh.normalize(structures)))) == len(structures)
    assert not overlaps, (path, overlaps)
    for line, road in zip(roads, district['roads']):
        if water.intersects(line) and line.intersection(water).length > 10:
            assert road.get('bridge'), road
            crossings += 1
    print(path.name, len(structures), 'buildings,', len(roads), 'roads,', len(areas), 'areas,',
          round(water.area/1e6, 3), 'sq km water,', crossings, 'crossings,',
          overlaps, 'coplanar pairs with >5 sq m overlap')
