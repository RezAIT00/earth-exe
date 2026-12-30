"""Convert an OSK1 skyline database into editable JSON using the Python standard library."""
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[2]


def read_skyline(city):
    raw=(ROOT/'public'/'outskirts'/f'{city}.bin').read_bytes()
    magic,count=struct.unpack_from('<4sI',raw)
    assert magic==b'OSK1'
    at=8
    for _ in range(count):
        n,flags,seed,day,dusk,sector,base,roof=struct.unpack_from('<BBBBBBhh',raw,at)
        at+=10
        dx=dz=0
        if flags&64:
            dx,dz=struct.unpack_from('<hh',raw,at)
            at+=4
        outline=[(x/4,z/4) for x,z in struct.iter_unpack('<hh',raw[at:at+4*n])]
        at+=4*n
        if flags&128:at+=3*(n-2)
        yield dict(outline=outline,bottom=base/4,top=roof/4,roofOffset=(dx/4,dz/4),
                   material=flags&15,seed=seed,sector=sector,detail=bool(flags&32),
                   low=bool(flags&16),dayShadow=day,duskShadow=dusk)
    assert at==len(raw)


def read_coast(city):
    raw=(ROOT/'public'/'outskirts'/f'{city}.coast').read_bytes()
    magic,count,trees=struct.unpack_from('<4sII',raw)
    assert magic==b'OSC1' and len(raw)==12+27*count+8*trees
    bank=[(x/4,y/4,z/4,r,g,b) for x,y,z,r,g,b in struct.iter_unpack('<hhhBBB',raw[12:12+27*count])]
    canopy=[dict(x=x/4,z=z/4,radius=r/10,height=h/10,seed=s,low=bool(low))
            for x,z,r,h,s,low in struct.iter_unpack('<hhBBBB',raw[12+27*count:])]
    return dict(bankTrianglesXYZRGB=[bank[i:i+3] for i in range(0,len(bank),3)],canopy=canopy)


if __name__=='__main__':
    dest=ROOT/'artifacts'/'outskirts'
    dest.mkdir(exist_ok=True,parents=True)
    for city in sys.argv[1:] or ('nyc','chicago','sf','evanston'):
        source=json.loads((ROOT/'public'/'geo'/f'{city}.json').read_bytes())
        info={k:source[k] for k in ('id','lat','lon','radius')}
        info['credit']='OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors, ODbL 1.0'
        info['units']='Metres relative to city centre. X east, Z south, Y up.'
        info['solids']=list(read_skyline(city))
        if (ROOT/'public'/'outskirts'/f'{city}.coast').exists():
            info.update(read_coast(city))
        (dest/f'{city}-skyline.json').write_text(json.dumps(info,separators=(',',':')),encoding='utf8')
        print(city,len(info['solids']),'solids')

