"""Bake compact, batched skyline solids and directional occlusion for each district."""
from dataclasses import dataclass
import math
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw
import shapely as sh

from groups import ROOT, footprints, reduce_plan, signature

DEST = ROOT / 'public' / 'outskirts'
DEST.mkdir(exist_ok=True, parents=True)
# Flags in the material byte. See src/systems/outskirts/index.ts.
LOW, DETAIL, SHEAR, CUSTOM = 16, 32, 64, 128
LIMESTONE, WHITE, BRICK, DARK, BRONZE, BLUE, SILVER, TEAL = range(8)
MECHANICAL, STEEL, CROWN, RED, MAST = range(8, 13)


@dataclass
class Solid:
    ring: list
    bottom: float
    top: float
    kind: int
    seed: int
    rank: float
    ofs: tuple = (0,0)
    detail: bool = False
    day: int = 0
    dusk: int = 0

    @property
    def cost(self):
        return len(self.ring)*3-2


def ground(city,x,z,r=1600):
    # Same low-frequency landform as horizon.ts. Sink the lower edge slightly
    # into the mesh to accommodate interpolation between terrain vertices.
    if city!='sf': return 0
    t = min(1,max(0,(max(-x,z)-r)/880))
    west = min(1,max(0,(-x-1200)/1000))
    return t*t*(3-2*t)*west*(34+29*math.cos(x*.0031+z*.0013)+24*math.sin(z*.0037)
                              +130*math.exp(-((z-3700)**2+(x+5100)**2)/3900000))


def material(color,h,seed):
    if color:
        if color in ('white','grey','silver'): return WHITE
        if color in ('black','darkgrey'): return DARK
        if color in ('beige','tan','sand'): return LIMESTONE
        if color.startswith('#') and len(color)==7:
            r,g,b=bytes.fromhex(color[1:])
            if max(r,g,b)<102: return DARK
            if b>r+18: return TEAL if g>b-10 else BLUE
            if b>r+6 and h>55:return SILVER
            if max(r,g,b)>210: return WHITE
            if r>b+39:return BRICK if r>g+32 else BRONZE
            if r>b+10: return LIMESTONE
            return SILVER if h>70 else WHITE
    if h>88: return (WHITE,LIMESTONE,SILVER,BLUE,DARK,BRONZE,TEAL,SILVER)[seed%8]
    return (WHITE,LIMESTONE,LIMESTONE,BRICK,BRICK,BRONZE,BRICK,WHITE)[seed%8]


def polygon(g):
    # Integer quarter-metres and CCW X/Z outlines. Repair quantization
    # collisions before computing cap triangles.
    shape=sh.set_precision(sh.Polygon(g.exterior),.25)
    if shape.is_empty or shape.area<5: return None
    if shape.geom_type!='Polygon':shape=max(shape.geoms,key=lambda p:p.area)
    shape=sh.orient_polygons(shape.simplify(.14))
    return list(shape.exterior.coords)[:-1]


def rectangle(x,z,theta,w,d):
    u,v=math.cos(theta),math.sin(theta)
    return [(x+u*a-v*b,z+v*a+u*b) for a,b in ((-w,-d),(w,-d),(w,d),(-w,d))]


def add_rooftop(result,g,top,seed,score,dist,h):
    # A contained, street-aligned penthouse, with alternating service banks.
    a,b,*_=g.minimum_rotated_rectangle.exterior.coords
    theta=math.atan2(b[1]-a[1],b[0]-a[0])
    core=g.centroid
    if not g.contains(core):core=g.representative_point()
    x,z=core.coords[0]
    size=min(16,math.sqrt(g.area)*(.16+.012*(seed%10)))
    ring=rectangle(x,z,theta,size,.6*size)
    if not g.contains(sh.Polygon(ring)):
        size=min(size,core.distance(g.boundary)*.8)
        if size<2.2:return
        ring=rectangle(x,z,theta,size,.62*size)
    y=top+(2.75+seed%3 if h<55 else 4.25+seed%4)
    # On tall towers parapets and service levels are often included in
    # render_height. Keep the added service sheds low and off signature roofs.
    result.append(Solid(ring,top-.25,y,MECHANICAL,seed,score*.065,detail=True))
    if seed%6==1 and size>5 and dist<3900:
        result.append(Solid(rectangle(x,z,theta,size*.65,size*.23),y-.25,y+1.75,
                            STEEL,seed,score*.029,detail=True))


def landmarks(city):
    out=[]
    def mast(x,z,start,end,rad,kind,n=6,offset=(0,0)):
        ring=[(x+rad*math.cos(math.tau*j/n),z+rad*math.sin(math.tau*j/n)) for j in range(n)]
        out.append(Solid(ring,start,end,kind,19,1e6,offset))
    if city=='nyc':
        # Build the tapered mast above the mapped 330-m Empire State setback.
        for b,h,r,k in [(329,345,9,CROWN),(345,372,6,CROWN),(372,381,5,STEEL),
                        (381,390,3.6,CROWN),(390,426,2.9,STEEL),(426,444,2.4,MAST)]:
            mast(2163,-4334,b,h,r,k,8)
        mast(3035,-4688,271,282,3.3,CROWN)
        mast(3035,-4688,282,301,2.9,STEEL)
        mast(3035,-4688,301,319,2.35,MAST)
        mast(2771,-4843,395,427,2.5,MAST)
    if city=='sf':
        # The source includes Sutro's horizontal platforms. Loft the three
        # open legs through those levels and continue to the antenna tips.
        x,z=-4746,4146
        y=ground(city,x,z)
        tiers=[(-7,28),(55,23),(115,18),(167,12),(199,16),(231,24)]
        for j in range(3):
            u,v=math.cos(j*math.tau/3+math.pi),math.sin(j*math.tau/3+math.pi)
            for i,((a,r),(b,s)) in enumerate(zip(tiers,tiers[1:])):
                mast(x+u*r,z+v*r,y+a,y+b,4.3 if i<2 else 3.65,
                     RED if i%2==0 else STEEL,4,((s-r)*u,(s-r)*v))
            for a,b,r,k in [(231,252,3.8,STEEL),(252,276,3.45,RED),(276,298,3.1,MAST)]:
                mast(x+u*24,z+v*24,y+a,y+b,r,k,4)
    return out


def solids(city,groups,radius):
    result=landmarks(city)
    # Bridge trusses, anchorages and cables are modeled separately by the
    # suspension bridge system. OSM classifies these piers as buildings.
    bridge_parts={'nyc':[(1672,77),(1845,488)],
                  'sf':[(1606,-344),(1851,-634),(2096,-922),(2551,-1461)]}.get(city,())
    shapes=np.array([g for g,*_ in groups])
    tree=sh.STRtree(shapes)
    for i,(g,h,b,c) in enumerate(groups):
        x,z=g.centroid.coords[0]
        dist=math.hypot(x,z)
        area=g.area
        if max(abs(x),abs(z))<radius or area<11:continue
        if any(math.hypot(x-u,z-v)<5 for u,v in bridge_parts):continue
        if h<40 and area<(.044*dist)**2/(80 if city=='nyc' else 160):continue
        seed=signature(x,z)%256
        kind=material(c,h,seed)
        sutro=city=='sf' and math.hypot(x+4746,z-4146)<4 and b>50
        if sutro:
            kind=RED if c=='#bf4e3b' else STEEL
        if city=='nyc':
            if math.hypot(x-2163,z+4334)<5 and h>=390:continue
            if math.hypot(x-3035,z+4688)<5 and h>=200:
                # The generic envelope of the Chrysler crown occludes all
                # nine individually mapped setbacks if extruded as well.
                if h==282:continue
                kind=CROWN
        # Cull internal facades where one tier emerges from a wider podium.
        under=0
        covered=False
        if h>24 or area>500 or b>0:
            for j in tree.query(g):
                if j==i:continue
                other,oh,ob,_=groups[j]
                if oh==h or other.area<area*.32:continue
                overlap=g.intersection(other).area/area
                if oh>h and overlap>.36:
                    covered=True
                if oh<h and overlap>.90:
                    under=max(under,oh)
        if under and not sutro:
            b=under
        elif b>0 and not sutro:
            # Retain raised floors on supported cantilevers, close any
            # missing podium due to the source's area cutoff.
            if not any(j!=i and groups[j][1]>=b-3 and g.intersects(shapes[j]) for j in tree.query(g)):
                b=0
        poly=reduce_plan(g,dist,h)
        ring=polygon(poly)
        if ring is None:continue
        height=ground(city,x,z,radius)
        y0=height+b-.25 if b else min([height]+[ground(city,*p,radius) for p in ring])-1.75
        y1=height+h
        if y1-y0<.6:continue
        # Approximate screen-space significance of facade and roof. Preserve
        # the entire immediate edge and the major towers on both tiers.
        rank=(h*math.sqrt(area)+area*.23)*(2250/dist)**2.3
        if h>=95 or sutro:rank+=25000
        if max(abs(x),abs(z))<radius+220:rank+=1250
        result.append(Solid(ring,y0,y1,kind,seed,rank))
        if not covered and 9<h<203 and area>335 and not b and dist<4600 and (seed%5<3 or h>95):
            add_rooftop(result,sh.Polygon(ring),y1,seed,rank,dist,h)
    return result


def ground_tiers(city,solids):
    # Culling can remove the low podium beneath a measured upper floor,
    # especially on the mobile tier. Continue its facade down to the next
    # retained roof or the terrain. Process from low to high in case a
    # cantilever is supported by another cantilever.
    polygons=np.array([sh.Polygon([(round(x*4)/4,round(z*4)/4) for x,z in s.ring]) for s in solids])
    tree=sh.STRtree(polygons)
    for i in sorted(range(len(solids)),key=lambda i:solids[i].bottom):
        s=solids[i]
        if s.bottom<.25 or s.detail:continue
        x,z=polygons[i].centroid.coords[0]
        if city=='sf' and math.hypot(x+4746,z-4146)<38:continue
        y=ground(city,x,z)
        if s.bottom<=y:continue
        support=max((solids[j].top for j in tree.query(polygons[i],predicate='intersects')
                     if solids[j].bottom<s.bottom-.24),default=y-1.5)
        if support<s.bottom:
            s.bottom=support-.25


def occlusion(solids):
    # A four-metre heightfield and two horizon scans give the height below
    # which another building occludes direct sun, without a GPU shadow map.
    image=Image.new('I',(4096,4096),-10)
    pen=ImageDraw.Draw(image)
    for s in sorted(solids,key=lambda s:s.top):
        pen.polygon([(int(x*.25+2048),int(z*.25+2048)) for x,z in s.ring],round(s.top))
    field=np.asarray(image)
    centers=np.array([sh.Polygon(s.ring).centroid.coords[0] for s in solids])
    bottom=np.array([s.bottom for s in solids])
    top=np.array([s.top for s in solids])
    for key,u,v,slope in [('day',-.878,.479,.44),('dusk',-.229,-.974,.067)]:
        # Skip the entire extent of the current roof along each ray.
        skip=np.array([max(u*x+v*z for x,z in s.ring) for s in solids])-centers@np.array([u,v])+5
        cutoff=np.copy(bottom)
        for t in np.r_[np.arange(0,280,8),np.arange(280,920,24)]:
            d=skip+t
            x=np.clip(((centers[:,0]+u*d)*.25+2048).astype(int),0,4095)
            z=np.clip(((centers[:,1]+v*d)*.25+2048).astype(int),0,4095)
            cutoff=np.maximum(cutoff,field[z,x]-slope*d)
        fraction=np.clip(np.rint((cutoff-bottom)*255/(top-bottom)),0,255).astype(int)
        for s,f in zip(solids,fraction):
            setattr(s,key,f)


def encode(s,low):
    ring=[(round(x*4),round(z*4)) for x,z in s.ring]
    n=len(ring)
    assert 3<=n<128 and len(set(ring))==n
    poly=sh.Polygon(ring)
    assert poly.is_valid and poly.exterior.is_ccw
    sector=int((math.atan2(ring[0][1],ring[0][0])/math.tau+.5)*8)%8
    flags=s.kind|(LOW if low else 0)|(DETAIL if s.detail else 0)
    ext=b''
    if s.ofs!=(0,0):
        flags|=SHEAR
        ext=struct.pack('<hh',*(round(v*4) for v in s.ofs))
    indices=[]
    if n>4 or (n==4 and not poly.equals(poly.convex_hull)):
        flags|=CUSTOM
        for tri in sh.constrained_delaunay_triangles(poly).geoms:
            pts=list(tri.exterior.coords)[:-1]
            if tri.exterior.is_ccw:pts.reverse()
            indices.extend(ring.index(tuple(p)) for p in pts)
        assert len(indices)==3*(n-2)
    header=struct.pack('<BBBBBBhh',n,flags,s.seed,s.day,s.dusk,sector,round(s.bottom*4),round(s.top*4))
    return header+ext+b''.join(struct.pack('<hh',*pt) for pt in ring)+bytes(indices)


def bake(city):
    if city not in ('nyc','chicago','sf'):
        raise ValueError('Use tools/outskirts/evanston.py for the residential district')
    groups,r=footprints(city)
    all_parts=sorted(solids(city,groups,r),key=lambda s:-s.rank)
    parts=[]
    high=low=0
    for s in all_parts:
        if high+s.cost>264000:continue
        high+=s.cost
        parts.append(s)
    flags=[]
    for s in parts:
        use=not s.detail and low+s.cost<=104000
        if use:low+=s.cost
        flags.append(use)
    ground_tiers(city,[s for s,use in zip(parts,flags) if use])
    ground_tiers(city,parts)
    occlusion(parts)
    rows=[(s.detail,encode(s,use)) for s,use in zip(parts,flags)]
    raw=struct.pack('<4sI',b'OSK1',len(parts))+b''.join(record for _,record in sorted(rows,key=lambda t:t[0]))
    (DEST/(city+'.bin')).write_bytes(raw)
    print(city,len(parts),'volumes,',sum(s.detail for s in parts),'roof details,',high,'/',low,
          'triangles,',len(raw),'bytes',flush=True)


if __name__=='__main__':
    for city in sys.argv[1:] or ('nyc','chicago','sf'):
        bake(city)

