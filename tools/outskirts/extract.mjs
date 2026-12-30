/** Extract only building polygons from a bounded local OpenFreeMap tile set. */
import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import fs from 'node:fs'

const root='artifacts/outskirts', cache=root+'/cache'
fs.mkdirSync(cache,{ recursive:true })
const release='20261227_080001_pt'
const ua='EarthExeDistantDistrict/1.0.0 (offline skyline extract)'
const sources=process.argv.length>2 ? process.argv.slice(2) : ['nyc','chicago','sf']
const files=new Map()
for (const id of sources) {
  const {lat,lon,radius}=JSON.parse(fs.readFileSync('public/geo/'+id+'.json'))
  const phi=lat*Math.PI/180, size=2*Math.PI*6378137*Math.cos(phi)/16384
  const u=(lon/360+.5)*16384, v=(.5-Math.asinh(Math.tan(phi))/(2*Math.PI))*16384
  const wanted = id==='evanston' ? [
    [-5050,-5000,1940,5100],[-4620,5200,3200,6530],[-6250,-3460,-5010,3040]
  ] : id==='nyc' ? [
    // Manhattan, Lincoln Center to Hudson Yards, Long Island City
    [-1300,-7700,4360,-1300], [4100,-7280,5900,-4460],
    // Jersey City, Hoboken and the western edge
    [-4620,-4180,-1060,2020], [-3290,-5690,-1710,-3980],
    // Downtown Brooklyn, Red Hook, Greenpoint, Williamsburg
    [610,-4060,5630,4640], [-1030,1560,990,3850]
  ] : id==='chicago' ? [[-3520,-5600,1150,4820],[-4540,-2870,-3070,2860]]
      : [[-4480,-2450,1280,4080],[-6370,-800,-4240,3520]]
  const tiles=[]
  for(let x=Math.floor(u-8200/size);x<=Math.floor(u+8200/size);x++)
    for(let y=Math.floor(v-8200/size);y<=Math.floor(v+8200/size);y++){
      const ox=(x-u)*size,oz=(y-v)*size
      if (!wanted.some(([l,t,r,b])=>ox+size>l && ox<r && oz+size>t && oz<b)) continue
      if(Math.max(-ox,ox+size,-oz,oz+size)<radius-10) continue
      const previous='artifacts/geo/cache/'+release+'_'+x+'_'+y+'.pbf'
      const path=fs.existsSync(previous)?previous:cache+'/'+release+'_14_'+x+'_'+y+'.pbf'
      const tile={x,y,ox,oz,size,path}
      tiles.push(tile)
    }
  console.log(id,tiles.length,'tiles,',tiles.filter(t=>fs.existsSync(t.path)).length,'cached')
  if(tiles.length>58)throw Error('Check bounds')
  files.set(id,tiles)
}
let total=0, transfer=0, count=0
for(const [id,tiles] of files) {
  const out=fs.createWriteStream(root+'/'+id+'.ndjson')
  for(const {x,y,ox,oz,size,path} of tiles){
    if(!fs.existsSync(path)){
      if(total>46000000 || transfer>44000000 || count>=110) throw Error('Exceeded offline budget')
      const url='https://tiles.openfreemap.org/planet/'+release+'/14/'+x+'/'+y+'.pbf'
      const res=await fetch(url,{headers:{'User-Agent':ua},signal:AbortSignal.timeout(25000)})
      if(!res.ok)throw Error('Failed '+url+' HTTP '+res.status)
      const bytes=new Uint8Array(await res.arrayBuffer())
      total+=bytes.length;transfer+=Number(res.headers.get('content-length'))||bytes.length;count++
      if(total>49000000||transfer>48000000)throw Error('Download stopped')
      fs.writeFileSync(path,bytes)
    }
    const layer=new VectorTile(new PbfReader(fs.readFileSync(path))).layers.building
    if(!layer)continue
    const step=size/layer.extent
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i)
      if(f.type!==3)continue
      const {render_height:h,render_min_height:min,hide_3d:hide,colour}=f.properties
      if(!(h>=3&&h<850&&h>(min||0)))continue
      // Keep full buffered rings. The builder welds duplicate tile fragments.
      const records=[]
      for(const [outer] of classifyRings(f.loadGeometry())){
        const pts=[]
        for(let j=0;j<outer.length-1;j++){
          const p=outer[j]
          pts.push(Math.round((ox+step*p.x)*2),Math.round((oz+step*p.y)*2))
        }
        if(pts.length>=6)records.push(pts)
      }
      if(records.length)out.write(JSON.stringify([h,min||0,hide?1:0,colour||null,records])+'\n')
    }
  }
  out.end()
  console.log(id,'ready. Total fetched',count,'tiles,',transfer,'bytes transferred,',total,'decoded')
}
