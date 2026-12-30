"""Build low-rise roofs, urban towers, and the legacy horizon fallback."""
import math
import struct
import shapely as sh
from PIL import Image,ImageDraw

from groups import ROOT,CACHE,components,signature,unpack,weld
from bake import Solid,DEST,polygon,material,occlusion,encode,ground_tiers,rectangle
from hydro import EDGE,water

FRINGE=ROOT/'public'/'fringe'
FRINGE.mkdir(parents=True,exist_ok=True)
HIP,GABLE=13,14
CITY='evanston'
R=1110
CENTER=sh.box(-R,-R,R,R)


def legacy_plan(g,h):
    a,b,c,*_=g.minimum_rotated_rectangle.exterior.coords
    angle=math.atan2(b[1]-a[1],b[0]-a[0])
    x,z=(a[0]+c[0])/2,(a[1]+c[1])/2
    w,d=math.dist(a,b),math.dist(b,c)
    return struct.pack('<hhhhhh',round(x),round(z),round(w),round(d),round(h),round(-angle*1000))


def terrain_mask(wet):
    # A single global mask keeps even bridge piers and small bays aligned
    # with the image. The OSM water polygons in the district share this datum.
    image=Image.new('L',(4096,4096),255)
    pen=ImageDraw.Draw(image)
    def raster(ring):
        return [(int((x+EDGE)*2048/EDGE),int((z+EDGE)*2048/EDGE)) for x,z in ring.coords]
    for poly in sorted(components(wet),key=lambda p:-p.area):
        pen.polygon(raster(poly.exterior),0)
        for ring in poly.interiors:pen.polygon(raster(ring),255)
    (CACHE/'evanston-mask.raw').write_bytes(image.tobytes())


def houses(wet):
    sh.prepare(wet)
    rows=unpack(CITY,R)
    selected=[]
    for g,h,b,c,x,z in rows:
        if g.area<65 or (math.hypot(x,z)>3780 and h<19 and g.area<420):continue
        if wet.intersects(g) or CENTER.intersects(g):continue
        selected.append((g,h,b,c))
    print('Valid parcels',len(selected),flush=True)
    result=[]
    for g,h,b,c in weld(selected):
        x,z=g.centroid.coords[0]
        dist=math.hypot(x,z)
        area=g.area
        seed=signature(x,z)%256
        if h==5 and not b:
            # Missing render heights are common in residential Cook County.
            # Assign bungalows and two-storey houses in the local mix.
            if area<300:h=6+seed%2 if seed%7<2 or area<95 else 9+seed%2
            elif area<610:h=8+seed%6
            else:h=7+seed%5+min(7,int(area/1300))
        y=h
        kind=material(c,h,seed)
        if y<16 and not c:kind=(0,1,2,1,0,2,1,4)[seed%8]
        shape=g.simplify(1.3 if h>28 or dist<2000 else 2.35)
        if len(shape.exterior.coords)>16:shape=shape.simplify(4.35)
        if len(shape.exterior.coords)>23:shape=g.convex_hull.simplify(2.)
        if area<430 and 4<=h<=13 and b==0:
            rect=sh.orient_polygons(g.minimum_rotated_rectangle)
            p=list(rect.exterior.coords)
            w,d=math.dist(*p[:2]),math.dist(*p[1:3])
            if 5<min(w,d)<18 and max(w,d)<32 and rect.area<area*1.43:
                shape=rect
                kind=HIP if seed%9<4 else GABLE
                y=max(3.45,h-min(3.,min(w,d)*.22))
        ring=polygon(shape)
        if not ring:continue
        if kind>=HIP:
            if len(ring)!=4:continue
            if math.dist(*ring[:2])>math.dist(*ring[1:3]):
                ring=ring[1:]+ring[:1]
        # Even a simplified outline must remain on dry ground.
        rounded=sh.Polygon(ring)
        if wet.intersects(rounded) or CENTER.intersects(rounded):continue
        rank=(math.sqrt(area)*h+.12*area)*(1780/dist)**2.6
        if h>=40:rank+=3000
        if dist<2000:rank+=420
        if max(abs(x),abs(z))<R+220:rank+=800
        result.append(Solid(ring,max(0,b)-.25 if b else -1.75,y,kind,seed,rank))
        if kind>=HIP and dist<1820 and seed%3==0:
            # Brick stack sunk below the ridge, offset to the side of the flue.
            a,b0,c0,d0=ring
            width=math.dist(a,b0)
            u,v=(b0[0]-a[0])/width,(b0[1]-a[1])/width
            ax=(a[0]+d0[0])*.5+u*width*.34
            az=(a[1]+d0[1])*.5+v*width*.34
            shaft=rectangle(ax,az,math.atan2(v,u),.52,.74)
            result.append(Solid(shaft,y-.5,y+min(3.7,width*.28)+.95,2,seed,rank*.56,detail=True))
    return sorted(result,key=lambda s:-s.rank)


def build():
    wet=water(CITY)
    terrain_mask(wet)
    parts=[];flags=[]
    high=low=0
    for s in houses(wet):
        cost=s.cost+(4 if s.kind>=HIP else 0)
        if high+cost>213000:continue
        high+=cost
        use=not s.detail and low+cost<=79000
        if use:low+=cost
        flags.append(use)
        parts.append(s)
    ground_tiers(CITY,[s for s,use in zip(parts,flags) if use])
    ground_tiers(CITY,parts)
    occlusion(parts)
    rows=[(s.detail,encode(s,use)) for s,use in zip(parts,flags)]
    raw=struct.pack('<4sI',b'OSK1',len(rows))+b''.join(r for _,r in sorted(rows,key=lambda pair:pair[0]))
    (DEST/'evanston.bin').write_bytes(raw)
    fallback=[]
    for s in parts:
        if s.bottom>0 or s.detail:continue
        rec=legacy_plan(sh.Polygon(s.ring),s.top)
        x,z,w,d,_,yaw=struct.unpack('<hhhhhh',rec)
        box=sh.Polygon(rectangle(x,z,-yaw/1000,w*.5,d*.5))
        if wet.intersects(box) or CENTER.intersects(box):continue
        fallback.append(rec)
    (FRINGE/'evanston.bin').write_bytes(b''.join(fallback))
    print(len(rows),'solids',sum(s.kind>=HIP for s in parts),'pitched roofs',sum(s.detail for s in parts),
          'chimneys',high,low,'triangles',sum(flags),'low records',len(raw),'bytes',len(fallback),'fallback')


if __name__=='__main__':
    build()

