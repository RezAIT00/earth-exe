"""Extract detailed waterfront lips and background canopy positions from local GIS data."""
import math
import struct

import numpy as np
import shapely as sh
from PIL import Image

from groups import ROOT,CACHE,components
from hydro import EDGE,water
from unpack import read_skyline
from woodland import vegetation

DEST=ROOT/'public'/'outskirts'
SCALE=2048/EDGE


def raster(city):
    name=city+'-8200-4096.jpg'
    path=ROOT/'artifacts'/'aerial'/name
    if not path.exists():path=CACHE/name
    with Image.open(path) as src:
        assert src.size==(4096,4096)
        return np.asarray(src.convert('RGB'))


def zone(city):
    if city=='nyc':
        # Crop *inside* cached tile bounds. This excludes the artificial
        # straight edge where the water polygons stop in mid-river.
        return sh.box(-3510,-3550,-1238,1320).difference(sh.box(-1650,-1650,1650,1650))
    return sh.box(-5800,-5670,3990,6860).difference(sh.box(-1110,-1110,1110,1110))


def embankment(city,wet,aerial):
    # OSM water excludes piers. Only give the shore a narrow, raised lip
    # so underlying aerial images remain exposed on inland streets.
    bounds=zone(city)
    ny=city=='nyc'
    shore=wet.simplify(1.65 if ny else 2.4)
    if ny:
        # Some mapped wharf sheds overlap the water polygon at this zoom.
        # Wrap each water-facing base in a narrow supporting deck before
        # triangulating the apron and its vertical sides.
        plans=[sh.Polygon(r['outline']) for r in read_skyline(city) if r['bottom']<=0]
        sh.prepare(shore)
        sh.prepare(bounds)
        aprons=[p.buffer(3.8,join_style='mitre') for p in plans
                if bounds.contains(p.centroid) and shore.intersects(p)]
        shore=shore.difference(sh.union_all(aprons))
    land=bounds.difference(shore)
    wall=shore.boundary.intersection(bounds)
    out=bytearray()

    def rgb(p):
        x,z=p
        r,g,b=map(int,aerial[int(z*SCALE+2048),int(x*SCALE+2048)])
        if ny:
            if g>r+6 and g>b+5:return (83,106,62)
            return tuple(min(185,round(np.clip(c,36,220)*.55+57)) for c in (r,g,b))
        if g>r+4 and g>b+4:return (82,100,55)
        if b>g-3 and r<112:return (144,134,110)
        return tuple(min(216,int(c*.6+62)) for c in (r,g,b))

    def vertex(p,y,col):
        out.extend(struct.pack('<hhhBBB',round(p[0]*4),round(y*4),round(p[1]*4),*col))

    if ny:
        for base in aprons:
            for tri in sh.constrained_delaunay_triangles(base).geoms:
                for p in list(tri.exterior.coords)[:3]:
                    vertex(p,.5,(123,119,107))

    # Keep sharp edges between the concrete curb, the weathered slab and
    # the dark tide line. At low angles this stays solid even if terrain
    # alpha mipmaps erase a narrow pier.
    top=.75 if ny else 0.
    for line in sh.get_parts(wall):
        if line.geom_type!='LineString':continue
        pts=list(line.coords)
        for a,b in zip(pts,pts[1:]):
            if math.dist(a,b)<.35:continue
            walltone=(76,73,64) if ny else (115,108,88)
            for p,y,col in ((a,top,walltone),(b,top,walltone),(a,-2.75,(29,26,22)),
                            (b,top,walltone),(b,-2.75,(29,26,22)),(a,-2.75,(29,26,22))):
                vertex(p,y,col)
    widths=[(0,3.8),(3.8,29.)] if ny else [(0,4.25)]
    last=shore
    for begin,end in widths:
        expanded=shore.buffer(end,join_style='mitre',mitre_limit=1.8)
        strip=expanded.difference(last).intersection(land)
        last=expanded
        strip=sh.set_precision(strip,.25)
        for g in components(strip):
            if g.area<.75:continue
            for tri in sh.constrained_delaunay_triangles(g).geoms:
                for p in list(tri.exterior.coords)[:3]:
                    color=(174,165,144) if ny and begin==0 else rgb(p)
                    vertex(p,top,color)
    return out


def bake(city):
    aerial=raster(city)
    wet=water(city) if city in ('evanston','nyc') else None
    bank=embankment(city,wet,aerial) if wet is not None else bytearray()
    trees=vegetation(city,wet,aerial)
    raw=struct.pack('<4sII',b'OSC1',len(bank)//27,len(trees)//8)+bank+trees
    (DEST/f'{city}.coast').write_bytes(raw)
    print(city,len(bank)//27,'bank triangles',len(trees)//8,'tree crowns',len(raw),'bytes')


if __name__=='__main__':
    import sys
    for city in sys.argv[1:] or ('evanston','nyc','chicago','sf'):
        bake(city)

