import type { CityInfo, MapData } from './types'
import {landmarkViews,type LandmarkView} from './landmark-views'

export interface Place extends CityInfo { district:string; code:string; offline:boolean; tags?:string; view?:LandmarkView }
export const featured:Place[]=[
  {id:'nyc',name:'New York',country:'United States',lat:40.7095,lon:-74.0113,radius:1650,district:'Lower Manhattan',code:'NYC',tags:'nyc new york city manhattan new york ny us usa nyc',offline:true},
  {id:'chicago',name:'Chicago',country:'United States',lat:41.886,lon:-87.626,radius:1700,district:'The Loop',code:'CHI',tags:'chicago illinois il chi usa us',offline:true},
  {id:'sf',name:'San Francisco',country:'United States',lat:37.7925,lon:-122.3989,radius:1600,district:'Financial District',code:'SFO',tags:'san francisco california ca sf sfo usa us',offline:true},
  {id:'evanston',name:'Evanston',country:'United States',lat:42.0352,lon:-87.6748,radius:1110,district:'Lakefront homes',code:'EVN',tags:'evanston illinois lake michigan suburban homes neighborhood chicago suburbs usa us',offline:true}
]
type LandmarkCity=Place&{terms:string[]}
// A few named destinations use a district center appropriate to the
// skyline. They use compact local extracts. A pin always uses its own coordinates.
function landmarkCity(id:number,name:string,code:string,country:string,lat:number,lon:number,
                      district:string,terms:string[]):LandmarkCity{
  return {id:'g'+id,name,code,country,lat,lon,radius:searchRadius(lat),district:district+' · '+country,terms,offline:true}
}
export const skylineCities=[
  landmarkCity(292223,'Dubai','AE','United Arab Emirates',25.197,55.275,'Downtown',['Burj Khalifa','Downtown Dubai']),
  landmarkCity(1796236,'Shanghai','CN','China',31.236,121.5,'Pudong',['Shanghai Tower','Jin Mao Tower','Shanghai World Financial Center','Oriental Pearl Tower','Pudong']),
  landmarkCity(1850147,'Tokyo','JP','Japan',35.6895,139.69171,'Shinjuku',['Shinjuku','Tokyo Metropolitan Government Building','Metropolitan Government Building','Mode Gakuen Cocoon Tower','Cocoon Tower','東京都庁']),
  landmarkCity(2643743,'London','GB','United Kingdom',51.508,-.082,'City of London',['Tower Bridge','The Shard','Shard','30 St Mary Axe','Gherkin','The Gherkin','22 Bishopsgate','Leadenhall Building','20 Fenchurch Street','Sky Garden','HMS Belfast','City of London']),
  landmarkCity(1880252,'Singapore','SG','Singapore',1.284,103.857,'Marina Bay',['Marina Bay Sands','Marina Bay','ArtScience Museum','Sands SkyPark']),
  landmarkCity(2988507,'Paris','FR','France',48.858,2.294,'Champ de Mars',['Eiffel Tower','Tour Eiffel','Champ de Mars']),
]
// Only the original four districts use separate aerial imagery and block files.
export const surveyed=(id:string)=>featured.find(p=>p.id===id)
export const offline=(id:string)=>surveyed(id)??skylineCities.find(p=>p.id===id)
export function coords(lat:number,lon:number) {
  return Math.abs(lat).toFixed(4)+'°'+(lat>=0?'N':'S')+'  '+Math.abs(lon).toFixed(4)+'°'+(lon>=0?'E':'W')
}
const places=new Intl.DisplayNames(['en'],{type:'region'})
const tidy=(x:string)=>x.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()
const viewIndex=landmarkViews.map(view=>({view,terms:view.names.map(tidy)}))
export function hasLocalScript(x:string){return /\p{L}/u.test(x.replace(/\p{Script=Latin}/gu,''))}

const pair=/^([+\-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([ns])?(?:\s*[,;]\s*|\s+)([+\-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([ew])?$/i
export function coordinates(input:string):Place|undefined {
  const match=pair.exec(input.trim().replaceAll('−','-'))
  if(!match)return
  const [,a,ns,b,ew]=match
  if(ns&&/^[+\-]/.test(a)||ew&&/^[+\-]/.test(b))return
  if(Math.abs(+a)>=80||Math.abs(+b)>180)return
  // A pin centers a neighborhood. Round locally to a district-scale grid.
  const y=Math.round(+a*(ns?.toLowerCase()==='s'?-1000:1000))
  const x=Math.round(+b*(ew?.toLowerCase()==='w'?-1000:1000))
  const lat=y/1000,lon=x===180000?-180:x/1000
  if(Math.abs(lat)>=80)return
  return {id:'p'+(y+90000)+'-'+(lon===-180?0:x+180000),name:'Map pin',country:'',
    code:'PIN',offline:false,lat,lon,district:coords(lat,lon),radius:searchRadius(lat)}
}
function searchRadius(lat:number){
  return Math.round(Math.max(400,Math.min(1170,1800*Math.cos(lat*Math.PI/180))))
}
type Row=[number,string,string,string,string,number,number]
export class Gazetteer {
  private labels=new Map<string,string>()
  private list:Row[]=[]
  private terms:string[]=[]
  private fetch?:Promise<void>
  private more?:Promise<void>
  private localReady=false
  private label(code:string) {
    const val=this.labels.get(code)
    if(val)return val
    const name=/^[A-Z]{2}$/.test(code)?(places.of(code)||code):code
    this.labels.set(code,name);return name
  }
  private convert([id,name,,iso,state,lat,lon]:Row):Place {
    const match=featured.find(p=>Math.abs(p.lat-lat)<.05&&Math.abs(p.lon-lon)<.05)
    const legacy=featured.find(p=>tidy(p.name)===tidy(name)&&iso==='US'&&Math.abs(p.lat-lat)<.3)
    if(legacy || (match&&Math.abs(match.lat-lat)+Math.abs(match.lon-lon)<.018)) return legacy||match!
    const site=skylineCities.find(city=>city.id==='g'+id)
    if(site)return site
    const country=this.label(iso)
    return {id:'g'+id,name,country,lat,lon,radius:searchRadius(lat),district:state?state+' · '+country:country,code:iso,offline:false}
  }
  load(){
    return this.fetch??=fetch((import.meta.env?.BASE_URL??'/')+'cities.json',{signal:AbortSignal.timeout(16000)})
      .then(r=>{if(!r.ok)throw Error('Place index unavailable');return r.json()})
      .then(({cities}:{cities:Row[]})=>{
        this.list=cities
        const countries=new Map<string,string>()
        this.terms=cities.map(([,name,alt,code,region])=>{
          let country=countries.get(code)
          if(!country){country=tidy(this.label(code));countries.set(code,country)}
          const full=tidy(name),simple=alt&&tidy(alt)
          const suffixes=(n:string)=>n+'|'+n+' '+code.toLowerCase()+'|'+n+' '+country+'|'+(region?n+' '+region.toLowerCase()+' '+code.toLowerCase()+'|':'')
          return '|'+suffixes(full)+(simple&&full!==simple?suffixes(simple):'')
        })
      }).catch(e=>{this.fetch=undefined;throw e})
  }
  get count(){return this.list.length}
  get localized(){return this.localReady}
  localNames(){
    return this.more??=Promise.all([this.load(),fetch((import.meta.env?.BASE_URL??'/')+'geo/local-names.json',{signal:AbortSignal.timeout(12000)})
      .then(r=>{if(!r.ok)throw Error('Local spellings unavailable');return r.json()})])
      .then(([,extra]:[void,Record<string,string>])=>{
        this.list.forEach(([id],i)=>{
          if(extra[id])this.terms[i]+=extra[id].split('|').map(tidy).join('|')+'|'
        })
        this.localReady=true
      }).catch(e=>{this.more=undefined;throw e})
  }
  find(input:string,limit=7){
    const pin=coordinates(input)
    if(pin)return [pin]
    const term=tidy(input)
    if(!term)return featured.slice(0,limit)
    const result:Place[]=[],ids=new Set<string>()
    const add=(p:Place)=>{if(!ids.has(p.id)){ids.add(p.id);result.push(p)}}
    const suggested:Place[]=[]
    for(const p of featured){
      const name=tidy(p.name),district=tidy(p.district),tags=' '+(p.tags??'')+' '
      if(name===term||district===term||p.code.toLowerCase()===term||term.includes(' ')&&tags.includes(' '+term+' '))add(p)
      else if(name.startsWith(term)||district.startsWith(term)||tags.includes(' '+term+' '))suggested.push(p)
    }
    // Return an independent selection. City names and coordinate pins keep
    // their own opening camera even after a search for an individual tower.
    // Exact two-character names such as 花穹 are complete queries.
    if(term.length>=2){
      for(const {view,terms} of viewIndex){
        const exact=terms.includes(term)
        if(!exact&&(term.length<3||!terms.some(t=>t.startsWith(term))))continue
        const p=offline(view.map)
        if(!p)continue
        const selected={...p,view}
        if(exact)add(selected)
        else if(!tidy(p.name).startsWith(term))suggested.push(selected)
      }
    }
    for(const p of skylineCities){
      if(tidy(p.name)===term||p.terms.some(t=>tidy(t)===term))add(p)
      else if(p.terms.some(t=>tidy(t).startsWith(term)))suggested.push(p)
    }
    const start='|'+term,exact=start+'|',part=' '+term
    const matches:number[][]=[[],[],[]]
    for(let i=0;i<this.list.length;i++){
      const t=this.terms[i]
      const rank=t.includes(exact)?0:t.includes(start)?1:term.length>2&&t.includes(part)?2:-1
      if(rank>=0&&matches[rank].length<limit*2)matches[rank].push(i)
      if(matches[0].length>=limit*2)break
    }
    for(const j of matches[0])if(result.length<limit)add(this.convert(this.list[j]))
    for(const p of suggested)if(result.length<limit)add(p)
    for(const group of [matches[1],matches[2]])for(const j of group)if(result.length<limit)add(this.convert(this.list[j]))
    return result.slice(0,limit)
  }
  nearest(lat:number,lon:number){
    let best=Infinity,start=featured[0],idx=-1
    const c=Math.max(.05,Math.cos(lat*Math.PI/180))
    const square=(x:number,z:number)=>((x-lat)**2+(c*((z-lon+540)%360-180))**2)
    for(const p of featured){
      const d=square(p.lat,p.lon)
      if(d<best){best=d;start=p}
      if(d<.001)return p
    }
    for(let i=0;i<this.list.length;i++) {
      const p=this.list[i],d=square(p[5],p[6])
      if(d<best){best=d;idx=i}
    }
    return idx<0?start:this.convert(this.list[idx])
  }
}
// Keep raw GIS data pristine across replays. The landmark pass can adjust its own working copy.
const cached = new Map<string, MapData>()
export function remember(place:Place,map:MapData){
  if(cached.size>2)cached.delete(cached.keys().next().value!)
  cached.set(place.id,map)
}
export function known(place:Place){return cached.get(place.id)}
export async function loadMap(place:Place,signal:AbortSignal) {
  signal.throwIfAborted()
  const hit=cached.get(place.id)
  if(hit)return hit
  let map:MapData
  if(place.offline&&skylineCities.some(p=>p.id===place.id)){
    const [response,{decodePack}]=await Promise.all([
      fetch((import.meta.env?.BASE_URL??'/')+'geo/'+place.id+'.json',{signal}),
      import('./map-pack')
    ])
    map=await decodePack(response,place,signal)
  }else if(place.offline&&surveyed(place.id)) {
    const res=await fetch((import.meta.env?.BASE_URL??'/')+'geo/'+place.id+'.json',{signal})
    if(!res.ok)throw Error('The district file could not be read. Try again.')
    map=await res.json()
    if(place.id==='nyc') {
      const survey=await fetch((import.meta.env?.BASE_URL??'/')+'geo/nyc-survey.json',{signal}).then(r=>r.ok?r.json():null).catch(()=>null)
      if(survey)for(const key in survey)if(map.buildings[+key])map.buildings[+key].steps=survey[key]
    }
  } else {
    const {fetchMap}=await import('../systems/geo')
    map=await fetchMap(place,signal)
  }
  signal.throwIfAborted()
  if(map.buildings.length<15||!map.roads.length)throw Error('There is too little map detail here. Choose a nearby city.')
  remember(place,map)
  return map
}
