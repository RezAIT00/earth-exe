"""Compress NYC OTI's 2014 rooftop survey into cross sections for our mesh & fracture solver.

Run after tools/geo/build.py from the project root. Needs shapely 2, numpy and pyproj.
Only open city data is touched. The source archive never goes into the game.
"""
from pathlib import Path
from zipfile import ZipFile
from urllib.request import urlretrieve
import math, re, json
import shapely as sh
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union
import numpy as np
from pyproj import Transformer

source='https://s-media.nyc.gov/agencies/oti/DA_WISE_GML.zip'
folder=Path('artifacts/data')
folder.mkdir(exist_ok=True, parents=True)
archive=folder/'NYC_buildings.zip'
if not archive.exists(): urlretrieve(source,archive)
d=json.loads(Path('public/geo/nyc.json').read_text(encoding='utf8'))
project=Transformer.from_crs(4326,2263,always_xy=True)
center=np.array(project.transform(d['lon'],d['lat']))
r=6378137*math.cos(math.radians(d['lat']))
# Linearised State Plane -> game metres. Below 1cm of nonlinearity at this district extent.
jac=np.linalg.inv(np.array([(np.array(project.transform(d['lon']+dx,d['lat']+dy))-center)/
   (r*math.radians(.0001)) for dx,dy in [(.0001,0),(0,-.0001*math.cos(math.radians(d['lat'])))]]))

def raw():
    prefix=re.compile(rb'<gml:posList>\s*([\d.]+) ([\d.]+)')
    surface=re.compile(rb'<bldg:(Ground|Roof)Surface[^>]*>(.*?)</bldg:\1Surface>',re.S)
    lists=re.compile(rb'<gml:posList>\s*(.*?)\s*</gml:posList>',re.S)
    with ZipFile(archive) as z:
        for i in [12,19]:
            fname='DA_WISE_GMLs/DA%d_3D_Buildings_Merged.gml'%i
            print('Reading',fname,flush=True)
            with z.open(fname) as stream:
                carry=b''
                while chunk:=stream.read(4096*1024):
                    data=(carry+chunk).split(b'</bldg:Building>')
                    carry=data.pop()
                    for b in data:
                        p=prefix.search(b)
                        if not p or abs(float(p[1])-center[0])>6150 or abs(float(p[2])-center[1])>6150:continue
                        ground=[]
                        roofs=[]
                        for kind,content in surface.findall(b):
                            for buf in lists.findall(content):
                                pts=np.fromstring(buf,sep=' ').reshape(-1,3)
                                if len(pts)<4:continue
                                poly=(pts[:,:2]-center)@jac
                                if kind==b'Ground':
                                    ground.extend(float(a) for a in pts[:,2])
                                else:
                                    roofs.append([float(np.mean(pts[:,2])),poly.tolist()])
                        if ground and roofs:
                            yield [[(h-min(ground))*1200/3937,p] for h,p in roofs]
cache=folder/'survey.json'
if not cache.exists() or cache.stat().st_size<16:
    data=list(raw())
    print('Surveyed',len(data),flush=True)
    cache.write_text(json.dumps(data,separators=(',',':')))
else:data=json.loads(cache.read_bytes())

def mainpoly(a):
    if a.is_empty:return None
    if a.geom_type=='Polygon':return Polygon(a.exterior)
    return max((Polygon(p.exterior) for p in a.geoms if p.geom_type=='Polygon'),key=lambda p:p.area,default=None)

def poly(p):
    return mainpoly(Polygon(p).buffer(0))
def simplify(p):
    p=p.simplify(.37)
    return [[round(x,1),round(y,1)] for x,y in list(p.exterior.coords)[:-1]]
footprints=[poly(b['outline']) for b in d['buildings']]
tree=sh.STRtree(footprints)
chosen={}
for item in data:
    if len(item)<2 or max(h for h,p in item)<13:continue
    roofs=[(h,poly(p)) for h,p in item if h>1.9 and len(p)>2]
    roofs=[(h,g) for h,g in roofs if g is not None and g.area>6]
    roofs.sort(key=lambda a:-a[0])
    if len(roofs)<2: continue
    full=mainpoly(unary_union([p for h,p in roofs]))
    if full is None or full.area<95:continue
    best,i=0,None
    for j in tree.query(full):
        f=footprints[j]
        score=full.intersection(f).area/(full.area+f.area)
        if score>best:best,i=score,int(j)
    if best<.307 or chosen.get(i,[0])[0]>=best:continue
    b=d['buildings'][i]
    H=b['height']
    if b.get('minHeight',0)>1 or H<14:continue
    # Ignore minute penetrations. They are better handled as roof equipment.
    while roofs and roofs[0][1].area<max(11,full.area*.012): roofs.pop(0)
    if len(roofs)<2: continue
    top=roofs[0][0]
    if not (.64*H<top<1.55*H): continue
    # Bound the offset at overhanging terraces and mismatched party walls.
    # Union adjacent roof planes at a given elevation to recover a stepped massing.
    seen=None
    cuts=[]
    for k,(height,p) in enumerate(roofs):
        seen=p if seen is None else seen.union(p)
        cut=roofs[k+1][0] if k+1<len(roofs) else 0
        if cut<4 or not (2.7<(height-cut)*H/top): continue
        cross=mainpoly(seen.buffer(.29,join_style='mitre').buffer(-.29,join_style='mitre'))
        if cross is None or cross.area<27 or cross.area<seen.area*.66 or cross.area>full.area*.952: continue
        if cross.area>footprints[i].area*1.04 or cross.intersection(footprints[i]).area<cross.area*.78:continue
        if cuts and cross.area<cuts[-1][2]*1.052:continue
        ring=simplify(cross)
        if 3<=len(ring)<=80 and Polygon(ring).is_valid:
            cuts.append([round(cut*H/top,1),ring,cross.area])
    if cuts:
        chosen[i]=[best,[[cut,ring] for cut,ring,_ in cuts[::-1]]]
profiles={str(i):c[1] for i,c in sorted(chosen.items())}
dest=Path('public/geo/nyc-survey.json')
dest.write_text(json.dumps(profiles,separators=(',',':')))
print('Adapted',len(chosen),'buildings with',sum(len(c[1]) for c in chosen.values()),'setbacks.',dest.stat().st_size,'bytes')
for i in list(sorted(chosen))[:16]:
    print(d['buildings'][i].get('name','-'),d['buildings'][i]['height'],[p[0] for p in chosen[i][1]])
