"""Validate the quantized polygons in the shipped skyline files, on both tiers."""
from pathlib import Path
import sys
import math
import struct
import json
import numpy as np
import shapely as sh
from PIL import Image

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'/'outskirts'))
from unpack import read_skyline, read_coast, ROOT
from bake import ground,rectangle
from hydro import water,CACHE
from coast import zone


def check(city,low):
    rows=[s for s in read_skyline(city) if not low or s['low']]
    polys=[sh.Polygon(s['outline']) for s in rows]
    assert sh.is_valid(polys).all() and sh.is_ccw(sh.get_exterior_ring(polys)).all()
    tree=sh.STRtree(polys)
    for i,s in enumerate(rows):
        x,z=polys[i].centroid.coords[0]
        bottom=s['bottom']
        assert s['top']>bottom
        # Sutro Tower uses angled struts. The footprint at the top is offset
        # from the footprint at grade, so the vertical-only test is inapplicable.
        if city=='sf' and math.hypot(x+4746,z-4146)<38:continue
        if bottom<ground(city,x,z)+1:continue
        assert any(rows[j]['bottom']<bottom<=rows[j]['top']+1
                   for j in tree.query(polys[i],predicate='intersects')), (city,x,z,bottom)
    print(city,'low' if low else 'high',len(rows),'valid solids')


def check_evanston():
    mask=Image.open(ROOT/'public/fringe/evanston.webp').getchannel('A')
    assert mask.size==(4096,4096)
    def dry(x,z):
        return mask.getpixel((int(2048+x*2048/8200),int(2048+z*2048/8200)))==255
    # The lake runs off the entire eastern edge of the world. A false
    # land strip or alpha seam here reads as an invented opposite shore.
    assert mask.crop((3050,0,4096,4096)).getbbox() is None
    assert dry(-1131,35) and not dry(800,0)
    wet=water('evanston') if (CACHE/'evanston-water.json').exists() else None
    if wet is not None:sh.prepare(wet)
    center=sh.box(-1110,-1110,1110,1110)
    def parcel(p):
        x,z=p.centroid.coords[0]
        assert dry(x,z) and not center.intersects(p),(x,z)
        if wet is not None:assert not wet.intersects(p),(x,z)
    for r in read_skyline('evanston'):
        parcel(sh.Polygon(r['outline']))
        if r['material']>=13:assert len(r['outline'])==4
    legacy=(ROOT/'public/fringe/evanston.bin').read_bytes()
    for x,z,w,d,h,yaw in struct.iter_unpack('<hhhhhh',legacy):
        assert min(w,d,h)>0
        parcel(sh.Polygon(rectangle(x,z,-yaw/1000,w*.5,d*.5)))
    coast=(ROOT/'public/outskirts/evanston.coast').read_bytes()
    magic,n,trees=struct.unpack_from('<4sII',coast)
    assert magic==b'OSC1' and len(coast)==12+27*n+8*trees
    for x,z,r,h,seed,low in struct.iter_unpack('<hhBBBB',coast[12+27*n:]):
        assert dry(x*.25,z*.25) and max(abs(x),abs(z))>=4440
    print(len(legacy)//12,'fallback plans and',trees,'canopies on land')


def check_trees(city):
    expected={'evanston':24000,'nyc':8400,'sf':9400,'chicago':11200}
    radius=json.loads((ROOT/'public/geo'/f'{city}.json').read_bytes())['radius']
    trees=read_coast(city)['canopy']
    assert len(trees)==expected[city]
    assert sum(t['low'] for t in trees)==len(trees)*2//5
    with Image.open(ROOT/f'public/fringe/{city}.webp') as img:
        dry=np.asarray(img.getchannel('A'))
    a=np.array([[t['x'],t['z']] for t in trees])
    assert np.all(np.max(np.abs(a),axis=1)>radius)
    i,j=((a+8200)*(len(dry)/16400)).astype(int).T
    assert np.all(dry[j,i]>=192)
    points=sh.points(a)
    solids=sh.STRtree([sh.Polygon(r['outline']) for r in read_skyline(city) if not r['detail']])
    assert not solids.query(points,predicate='dwithin',distance=1.74).size
    assert len(set(map(tuple,a)))==len(a)
    assert all(1<t['radius']<17 and 4<t['height']<26 for t in trees)
    if city=='evanston' and (CACHE/'evanston-roads.json').exists():
        roads=json.loads((CACHE/'evanston-roads.json').read_bytes())
        lines=sh.STRtree([sh.LineString(r['path']) for r in roads])
        widths=np.array([r['width'] for r in roads])
        j,k=lines.query(points,predicate='dwithin',distance=widths.max()*.5+.4)
        assert np.all(sh.distance(points[j],lines.geometries[k])>=widths[k]*.5+.34)
    print(city,len(trees),'trees outside core, clear of buildings and on land')


def check_projection():
    for name,n in [('evanston-edge',2560),('evanston-edge-low',1664)]:
        with Image.open(ROOT/f'public/outskirts/{name}.webp') as img:
            assert img.size==(n,n)
            alpha=np.asarray(img.getchannel('A'))
        assert not alpha[n//4:3*n//4,n//4:3*n//4].any()
        assert alpha[n//2,n//8]>200
    for name,rows,cols in [('canopy',10,20),('sprays',2,4)]:
        with Image.open(ROOT/f'public/outskirts/{name}.webp') as img:
            assert img.size==(cols*128,rows*128)
            coverage=np.asarray(img.getchannel('A')).reshape(rows,128,cols,128)
        # Every camera elevation and tree type must include foliage and
        # transparent space between trees.
        alpha=(coverage>100).mean(axis=(1,3))
        assert np.all((alpha>.03)&(alpha<.84))
        print(name,rows*cols,'valid views')


def check_jersey():
    terrain=Image.open(ROOT/'public/fringe/nyc.webp').getchannel('A')
    bounds=zone('nyc')
    decks=read_coast('nyc')['bankTrianglesXYZRGB']
    surface=sh.STRtree([sh.Polygon([(x,z) for x,y,z,*_ in tri])
                        for tri in decks if min(p[1] for p in tri)>=.5])
    count=0
    for s in read_skyline('nyc'):
        if s['bottom']>0:continue
        p=sh.Polygon(s['outline']).centroid
        if not bounds.contains(p):continue
        u=int((p.x+8200)*terrain.width/16400)
        v=int((p.y+8200)*terrain.height/16400)
        assert terrain.getpixel((u,v))>=128 or surface.query(p,predicate='intersects').size,(p.x,p.y)
        count+=1
    print(count,'New Jersey building bases on land or a deck')


if __name__=='__main__':
    for city in ('nyc','chicago','sf','evanston'):
        check_trees(city)
        for low in (False,True):
            check(city,low)
    check_projection()
    check_evanston()
    check_jersey()

