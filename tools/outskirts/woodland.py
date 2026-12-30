"""Thin foliage observations to a stable set of tree-sized stands per device tier."""
import json
import math
import struct

import numpy as np
import shapely as sh
from PIL import Image

from groups import ROOT,CACHE
from unpack import read_skyline

LIMIT={'nyc':8400,'chicago':11200,'sf':9400,'evanston':24000}
SEED={'nyc':75402,'chicago':23192,'sf':82302,'evanston':10189}


def candidates(img,edge,inner,outer,city,rng):
    # Find likely canopy samples in a narrow band. Exclude bright uniform
    # turf, concrete and blue water. Textured woodland is strongly preferred.
    scale=len(img)/(2*edge)
    pad=math.floor(min(outer,edge-16)*scale)
    mid=len(img)//2
    data=img[mid-pad:mid+pad,mid-pad:mid+pad].astype(np.int16)
    r,g,b=data.transpose(2,0,1)
    green=(g-r>=4)&(g-b>=4)&(g>=39)&(g<163)
    if city=='sf':green=(g-r>=4)&(g-b>=2)&(g>=38)&(g<150)
    # Sample variation across four neighbours of a candidate, in metres.
    n=max(1,round(4.2*scale))
    j,i=np.nonzero(green[n:-n,n:-n])
    j+=n
    i+=n
    distance=np.maximum(abs(j-pad),abs(i-pad))/scale
    ok=distance>=inner-2
    i,j=i[ok],j[ok]
    v=g[j,i]
    texture=(abs(v-g[j+n,i])+abs(v-g[j-n,i])+abs(v-g[j,i+n])+abs(v-g[j,i-n]))*.25
    score=np.minimum(v-r[j,i],19)+np.minimum(v-b[j,i],17)+np.minimum(texture,31)*.56
    score-=np.abs(v-(115 if city=='chicago' else 95))*.18
    ok=(score>10)&(texture>=3)
    i,j,score=i[ok],j[ok],score[ok]
    x=(i-pad+rng.random(len(i)))/scale
    z=(j-pad+rng.random(len(j)))/scale
    d=np.maximum(abs(x),abs(z))
    # Draw observations in random order weighted by confidence and distance.
    # Correct for the higher sampling rate on the inner orthophoto.
    weight=((score+1)/28.)**1.92 * (1/scale)**2
    return x,z,d,weight


def vegetation(city,wet,aerial):
    rng=np.random.default_rng(SEED[city])
    radius=json.loads((ROOT/f'public/geo/{city}.json').read_bytes())['radius']
    limit=LIMIT[city]
    ev=city=='evanston'
    obs=[candidates(aerial,8200,2120 if ev else radius,4600,city,rng)]
    if ev:
        with Image.open(CACHE/'evanston-2140-2560.jpg') as src:
            obs.append(candidates(np.asarray(src.convert('RGB')),2140,radius,2140,city,rng))
    x,z,d,weight=[np.concatenate(v) for v in zip(*obs)]
    # Taper the outer density continuously. No draw-distance threshold or
    # fixed grid remains visible as the camera climbs above the city.
    weight*=np.clip((4600-d)/1250,0,1)*(radius/np.maximum(d,radius))**(3.85 if ev else 3.05)
    score=rng.exponential(size=len(weight))/np.maximum(weight,1.e-9)
    pick=np.flatnonzero((d>=radius+.75)&(weight>.001))
    pick=pick[np.argsort(score[pick])[:limit*9]]
    x=np.round(x[pick]*4)/4
    z=np.round(z[pick]*4)/4
    d=d[pick]
    # Reject locations outside the real alpha mask, including narrow slips.
    with Image.open(ROOT/f'public/fringe/{city}.webp') as img:
        mask=np.asarray(img.getchannel('A'))
    m=len(mask)/(2*8200)
    ix=((x+8200)*m).astype(int)
    iz=((z+8200)*m).astype(int)
    keep=mask[iz,ix]>=192
    for dx,dz in [(-1,0),(1,0),(0,-1),(0,1)]:
        keep&=mask[iz+dz,ix+dx]>=160
    if wet is not None:
        shoreline=wet.buffer(4.5)
        sh.prepare(shoreline)
        keep&=~sh.contains_xy(shoreline,x,z)
    # Checking all solids handles SF buildings elevated on the hill mesh.
    obstacles=sh.STRtree([sh.Polygon(r['outline']) for r in read_skyline(city) if not r['detail']])
    pts=sh.points(x,z)
    inside=obstacles.query(pts,predicate='dwithin',distance=1.75)[0]
    keep[inside]=False
    if ev:
        roads=json.loads((CACHE/'evanston-roads.json').read_bytes())
        lines=sh.STRtree([sh.LineString(r['path']) for r in roads])
        widths=np.array([r['width'] for r in roads])
        j,k=lines.query(pts,predicate='dwithin',distance=widths.max()*.5+.4)
        keep[j[sh.distance(pts[j],lines.geometries[k])<widths[k]*.5+.35]]=False
    size=np.clip(rng.normal(1,.214,len(x)),.5,1.46)
    radii=size*(7.65 if ev else 6.34)*np.minimum(1.23,1.+(d-radius)*.000112)
    heights=np.clip(radii*rng.uniform(1.61,2.43,len(x))+rng.normal(1.5,1.3,len(x)),7.,24.6)
    if ev:
        # Ease from the smaller and younger trees on the surveyed streets
        # into mature crowns without an artificial wall around the district.
        weight=np.clip((d-radius)/410,0,1)
        taper=.75+.20*weight*weight*(3-2*weight)
        heights*=taper
        radii*=np.sqrt(taper)
    # Poisson disk rejection. Larger trees and more distant stands need
    # more space. The hash grid accelerates queries only, never placement.
    picks=[]
    cells={}
    for i in np.flatnonzero(keep):
        a,b=float(x[i]),float(z[i])
        u,v=math.floor(a/16),math.floor(b/16)
        spacing=float(min(15.7,4.2+.49*radii[i]+(d[i]-radius)*.0019))
        if any((a-c)**2+(b-e)**2<(.5*(spacing+s))**2
               for m in (u-1,u,u+1) for n in (v-1,v,v+1)
               for c,e,s in cells.get((m,n),())):continue
        cells.setdefault((u,v),[]).append((a,b,spacing))
        picks.append(i)
        if len(picks)==limit:break
    count=len(picks)//5*5
    use=np.asarray(picks[:count])
    # Prioritize the large crowns and close streets in the low subset,
    # avoiding any discontinuity in the radial distribution.
    rank=rng.random(count)+heights[use]*.012-d[use]/9700
    low=np.zeros(count,dtype='uint8')
    low[np.argsort(-rank)[:count*2//5]]=1
    hue=rng.integers(0,256,count)
    out=bytearray()
    for k,i in enumerate(use):
        out.extend(struct.pack('<hhBBBB',round(x[i]*4),round(z[i]*4),
                   round(radii[i]*10),round(heights[i]*10),hue[k],low[k]))
    assert len(use)>=1000
    print(city,'trees per band',np.histogram(d[use],[radius,radius+300,radius+700,2600,3600,4600])[0])
    return out

