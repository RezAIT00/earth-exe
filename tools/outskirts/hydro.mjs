// Select water and pier polygons from the same OpenFreeMap release as extract.mjs.
import fs from 'node:fs'
import {VectorTile,classifyRings} from '@mapbox/vector-tile'
import {PbfReader} from 'pbf'

const cache='artifacts/outskirts/cache', release='20261227_080001_pt'
fs.mkdirSync(cache,{recursive:true})
let downloads=0
for(const id of process.argv.length>2?process.argv.slice(2):['evanston','nyc']){
  if(!['nyc','evanston'].includes(id))throw Error('Unknown shoreline')
  const {lat,lon}=JSON.parse(fs.readFileSync('public/geo/'+id+'.json'))
  const phi=lat*Math.PI/180
  const bounds=id==='nyc'?[-3720,-4560,-1500,1340]:[-8200,-8200,8200,8200]
  const tiles=[],roads=[]
  for(const zoom of id==='nyc'?[14]:[12,14]){
    const n=2**zoom
    const u=(lon/360+.5)*n,v=(.5-Math.asinh(Math.tan(phi))/(2*Math.PI))*n
    const w=40075016.68557849*Math.cos(phi)/n
    for(let x=Math.floor(u+bounds[0]/w);x<=Math.floor(u+bounds[2]/w);x++){
      for(let y=Math.floor(v+bounds[1]/w);y<=Math.floor(v+bounds[3]/w);y++){
        const base=zoom===14?'artifacts/geo/cache/'+release+'_'+x+'_'+y+'.pbf':
          'artifacts/fringe/'+release+'-'+x+'-'+y+'.pbf'
        const path=fs.existsSync(base)?base:cache+'/'+release+'_'+zoom+'_'+x+'_'+y+'.pbf'
        if(!fs.existsSync(path)){
          // At z14 only reuse the data already selected by extract.mjs.
          if(zoom===14)continue
          if(++downloads>12)throw Error('Unexpected bounds')
          const url='https://tiles.openfreemap.org/planet/'+release+'/'+zoom+'/'+x+'/'+y+'.pbf'
          const res=await fetch(url,{signal:AbortSignal.timeout(24000),
            headers:{'User-Agent':'EarthExeDistantDistrict/1.0.0 (offline shoreline bake)'}})
          if(!res.ok)throw Error('HTTP '+res.status)
          fs.writeFileSync(path,new Uint8Array(await res.arrayBuffer()))
        }
        const layers=new VectorTile(new PbfReader(fs.readFileSync(path))).layers
        const ox=(x-u)*w,oz=(y-v)*w
        const water=[],piers=[]
        for(const layerName of ['water','transportation']){
          const layer=layers[layerName]
          if(!layer)continue
          for(let i=0;i<layer.length;i++){
            const f=layer.feature(i)
            const pier=layerName==='transportation'
            // Rooftop and courtyard pools are not lake cutouts. In
            // Edgewater several are explicitly mapped inside tower plans.
            if(!pier && f.properties.class==='swimming_pool')continue
            if(pier && id==='evanston' && zoom===14 && f.type===2 && f.properties.brunnel!=='tunnel'){
              const width=({motorway:14,trunk:12,primary:13,secondary:11,tertiary:10,minor:7.8,
                service:4.1})[f.properties.class]
              if(width)for(const line of f.loadGeometry()){
                const path=line.map(p=>[ox+p.x*w/f.extent,oz+p.y*w/f.extent])
                if(path.length>1 && path.some(([x,z])=>Math.max(Math.abs(x),Math.abs(z))<5100))roads.push({width,path})
              }
            }
            if(f.type!==3 || (pier && f.properties.class!=='pier'))continue
            const wpx=w/f.extent
            for(const polygon of classifyRings(f.loadGeometry())){
              const rings=polygon.map(r=>r.map(p=>[Math.round((ox+p.x*wpx)*10)*.1,Math.round((oz+p.y*wpx)*10)*.1]))
              ;(pier?piers:water).push(rings)
            }
          }
        }
        tiles.push({zoom,rect:[ox,oz,ox+w,oz+w],water,piers})
      }
    }
  }
  const detailed=tiles.filter(t=>t.zoom===14).length
  if(detailed<(id==='evanston'?35:8))throw Error('Run node tools/outskirts/extract.mjs '+id+' first')
  fs.writeFileSync('artifacts/outskirts/'+id+'-water.json',JSON.stringify(tiles))
  if(roads.length)fs.writeFileSync('artifacts/outskirts/'+id+'-roads.json',JSON.stringify(roads))
  console.log(id,tiles.length,'tiles including',tiles.filter(t=>t.zoom===14).length,'high resolution')
}
console.log(downloads,'uncached requests')

