// City of Evanston Open Data. Retrieve footprints and storey counts only.
import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
const api='https://maps.cityofevanston.org/arcgis/rest/services/OpenData/ArcGISOpenData/MapServer/5/query'
const directory='artifacts/geo/cache/'
fs.mkdirSync(directory,{recursive:true})
const data=[]
for(let page=0;page<8;page++){
  const file=directory+'evanston-municipal-'+page+'.json'
  if(!fs.existsSync(file)){
    const query=new URLSearchParams({f:'json',where:"FTR_CODE IN ('Building','Garage')",geometry:'-87.6883,42.0251,-87.6613,42.0453',
      inSR:'4326',geometryType:'esriGeometryEnvelope',spatialRel:'esriSpatialRelIntersects',returnGeometry:'true',
      outFields:'OBJECTID,FTR_CODE,STORIES',orderByFields:'OBJECTID ASC',outSR:'4326',geometryPrecision:'7',
      resultOffset:String(data.length),resultRecordCount:'1650'})
    for(let attempt=0;attempt<3;attempt++){
      try {
        const r=await fetch(api+'?'+query,{signal:AbortSignal.timeout(55000),headers:{'User-Agent':'EarthExeGameAssets/1.0 (offline district extraction)'}})
        const block=await r.json()
        if(!r.ok||block.error||!Array.isArray(block.features))throw Error(JSON.stringify(block.error||r.status))
        fs.writeFileSync(file,JSON.stringify(block))
        break
      }catch(e){if(attempt===2)throw e;await wait(1500*(attempt+1))}
    }
  }
  const block=JSON.parse(fs.readFileSync(file))
  data.push(...block.features)
  console.log(page,data.length,block.exceededTransferLimit)
  if(!block.exceededTransferLimit||!block.features.length)break
}
if(!data.length||new Set(data.map(x=>x.attributes.OBJECTID)).size!==data.length)throw Error('incomplete geometry snapshot')
const count={}
for(const {attributes} of data){
  let k=attributes.FTR_CODE+'-'+attributes.STORIES
  count[k]=(count[k]||0)+1
}
console.log(count)
fs.writeFileSync(directory+'evanston-municipal.json',JSON.stringify(data))
