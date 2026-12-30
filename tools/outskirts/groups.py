"""Offline cartography for the background city. Run extract.mjs before this file."""
import json
import math
from pathlib import Path
import time
import numpy as np
import shapely as sh

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'artifacts' / 'outskirts'


def signature(x, z):
    return (int(x*53)*5461 ^ int(z*53)*1949) % 65521


def components(g):
    if g.is_empty:
        return
    if g.geom_type == 'Polygon':
        yield g
    elif g.geom_type in ('MultiPolygon','GeometryCollection'):
        for p in g.geoms:
            yield from components(p)


def unpack(city, r):
    # The producer groups thousands of separate plans with equal render
    # properties into one MVT feature. Preserve individual rings.
    points, counts, tags = [], [], []
    for line in (CACHE / (city+'.ndjson')).open():
        height, base, hidden, tint, rings = json.loads(line)
        if hidden:
            continue
        for ring in rings:
            xs, zs = ring[::2], ring[1::2]
            x, z = (min(xs)+max(xs))/4, (min(zs)+max(zs))/4
            d = math.hypot(x,z)
            if max(abs(x),abs(z)) < r or d > 7660 or max(abs(x),abs(z)) > 7580:
                continue
            if height < 18 and d > (5400 if city == 'nyc' else 4800):
                continue
            if height < 38 and d > 6470:
                continue
            if height < 65 and d > 6960:
                continue
            points.extend(ring)
            counts.append(len(xs))
            tags.append((x,z,height,base,tint))
    geom = sh.polygons(sh.linearrings(np.reshape(np.asarray(points)*.5,(-1,2)),
                     indices=np.repeat(np.arange(len(counts)),counts)))
    bad = ~sh.is_valid(geom)
    geom[bad] = sh.buffer(geom[bad],0)
    size = sh.area(geom)
    # Remove identical rings in tile buffers, coalesce partial buffered
    # silhouettes sharing their area and elevation.
    rows = []
    unique = set()
    for i,(x,z,h,b,tint) in enumerate(tags):
        if size[i] < (10 if h > 120 else 30 if h >= 38 else 55):
            continue
        key = (x,z,h,b,round(size[i]))
        if key in unique:
            continue
        unique.add(key)
        rows.append((geom[i],h,b,tint,x,z))
    return rows


def cluster(city,rows):
    """Combine the far low-rise lots into street walls. Retain the measured
    high-rise silhouettes and keep separated streets open between blocks."""
    groups = {}
    buildings = []
    for g,h,b,col,x,z in rows:
        d = math.hypot(x,z)
        if h == 5 and b == 0:
            # A missing OSM height maps to five. Estimate two or three
            # residential floors and vary local commercial stock by size.
            seed = signature(x,z)
            h = 6 + seed%5 + min(8,int(g.area/280)) if city != 'sf' else 6 + seed%7
        minimum = 24 if d < 2580 else 30 if d < 4050 else 39
        if city != 'nyc':
            minimum *= .68
        if h >= minimum or b > 0 or g.area > 2150:
            buildings.append((g,h,b,col))
        else:
            # Partition the union work by geography and a few height bands.
            width = 255 if d < 3200 else 420
            band = (14 if d<3350 else 25) if city=='nyc' else (4 if d<3500 else 8)
            key = (width, int(x//width), int(z//width), int(h//band))
            groups.setdefault(key, []).append((g,h))
    for (width,cx,cz,_),group in groups.items():
        d = math.hypot(cx,cz)*width
        margin = 1.85 if d<2800 else 3.3 if d<4000 else 4.15
        gg, heights = zip(*group)
        if len(group) < 3:
            buildings.extend((g,h,0,None) for g,h in group)
            continue
        # Closing gaps narrower than a side alley suppresses internal walls.
        original = sh.simplify(np.array(gg), .75)
        swollen = sh.buffer(original, margin, join_style='mitre',mitre_limit=1.6)
        blocks = sh.union_all(swollen)
        unions = sh.buffer(blocks,-margin,join_style='mitre',mitre_limit=1.6)
        tree = sh.STRtree(sh.point_on_surface(original))
        h = np.asarray(heights)
        for g in components(unions):
            if g.area < 90: continue
            use = tree.query(g, predicate='intersects')
            if not len(use):
                continue
            values = h[use]
            # Blend the predominant cornice with the taller frontages.
            roof = round(values.mean()*.7 + np.max(values)*.3)
            buildings.append((g,roof,0,None))
    return buildings


def weld(rows):
    # Adjacent tiles share a buffer, so a cross-tile building intersects
    # its neighbour over most of the smaller piece. Never merge by id.
    shapes = np.array([p[0] for p in rows])
    sizes = sh.area(shapes)
    tree = sh.STRtree(shapes)
    consumed = set()
    for i in np.argsort(-sizes, kind='stable'):
        if i in consumed: continue
        g,h,b,c = rows[i]
        if sizes[i]<25 and h<150:continue
        consumed.add(i)
        for j in tree.query(g, predicate='intersects'):
            if i==j or j in consumed or sizes[j]>sizes[i] or h!=rows[j][1] or b!=rows[j][2]:
                continue
            if g.intersection(shapes[j]).area < .22 * sizes[j]:continue
            g = g.union(shapes[j])
            consumed.add(j)
        for piece in components(g):
            yield (piece,h,b,c)


def reduce_plan(g,d,h):
    eps = (1.35 if d<2350 else 2.2 if d<3500 else 3.4) if h>65 else (2.8 if d<2600 else 4.4)
    limit = 16 if h>92 else 11 if h>40 else 8
    for _ in range(5):
        poly = g.simplify(eps)
        if len(poly.exterior.coords)-1 <= limit:break
        eps *= 1.5
    if len(poly.exterior.coords)-1 > limit:
        poly=g.convex_hull.simplify(2.5)
    if poly.area<.70*g.area and g.minimum_rotated_rectangle.area<1.27*g.area:
        poly=g.minimum_rotated_rectangle
    return poly


def footprints(city):
    start=time.time()
    info=json.loads((ROOT/'public/geo'/f'{city}.json').read_bytes())
    rows=unpack(city,info['radius'])
    groups=list(weld(cluster(city, rows)))
    print(city,len(rows),'candidates,',len(groups),'welded groups in',round(time.time()-start,1),'s',flush=True)
    return groups,info['radius']
