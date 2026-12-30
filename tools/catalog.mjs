import { unzipSync, strFromU8 } from 'fflate'
import fs from 'node:fs'
import path from 'node:path'
const base = 'https://download.geonames.org/export/dump/'
const file = 'cities15000.zip'
const cache = path.resolve('artifacts/catalog')
fs.mkdirSync(cache, {recursive:true})
const archive=path.join(cache,file)
if (!fs.existsSync(archive)) {
  const response=await fetch(base+file,{headers:{'User-Agent':'EarthExe/1.0 offline place index'}})
  if(!response.ok) throw Error(response.status)
  fs.writeFileSync(archive,new Uint8Array(await response.arrayBuffer()))
}
const raw=strFromU8(unzipSync(fs.readFileSync(archive))['cities15000.txt'])
const cities=raw.trim().split('\n').map(line=>line.split('\t'))
 .filter(x=>x.length>14 && x[7]!=='PPLX' && x[7]!=='PPLH' && x[7]!=='PPLQ' && Math.abs(+x[4])<80)
 .sort((a,b)=>+b[14]-a[14])
 .map(x=>[+x[0],x[1],x[2]!==x[1]?x[2]:'',x[8],x[8]==='US'?x[10]:'',+Number(x[4]).toFixed(5),+Number(x[5]).toFixed(5)])
const json=JSON.stringify({source:'GeoNames, cities15000, CC BY 4.0. Filtered to populated places, selected and rounded fields. https://www.geonames.org/ https://creativecommons.org/licenses/by/4.0/',cities})
fs.writeFileSync('public/cities.json',json)
console.log(cities.length+' populated places, '+Buffer.byteLength(json)+' bytes')

// Extra written forms are requested only for a non-Latin search. Keep the
// displayed name and stable place ID in cities.json. Alternative spellings
// are local lookup keys and are never used in HTML or map request URLs.
const scripts=[
  ['CN TW HK MO JP','Han'], ['JP','Katakana Hiragana'], ['KR KP','Hangul'],
  ['UA RU BY KZ KG UZ BG RS MK ME MN TJ','Cyrillic'], ['GR CY','Greek'],
  ['IL','Hebrew'],['MA DZ TN LY EG JO AE KW SA IQ IR QA LB PS BH OM YE SD SY PK AF','Arabic'],
  ['IN NP','Devanagari'],['IN BD','Bengali'],['IN LK','Tamil'],['IN','Telugu Kannada Malayalam Gujarati Gurmukhi Oriya'],
  ['LK','Sinhala'],['TH','Thai'],['MM','Myanmar'],['KH','Khmer'],['AM','Armenian'],
  ['GE','Georgian'],['LA','Lao'],['ET ER','Ethiopic']
]
const alphabet=new Map()
for(const [countries,group] of scripts)for(const iso of countries.split(' ')){
  const choices=alphabet.get(iso)||[]
  choices.push(...group.split(' ').map(script=>new RegExp('\\p{Script='+script+'}','u')))
  alphabet.set(iso,choices)
}
const ids=new Set(cities.map(c=>c[0])),variants={}
for(const line of raw.split('\n')){
  const [id,name,,alt,,,,,iso]=line.split('\t')
  const choices=alphabet.get(iso)
  if(!ids.has(+id)||!choices||!alt)continue
  const names=alt.split(',').filter(t=>t&&t!==name&&t.length<=38&&!/[\p{C}|]/u.test(t)&&choices.some(re=>re.test(t)))
  if(names.length)variants[id]=names.slice(0,18).join('|')
}
const table=JSON.stringify(variants)
fs.writeFileSync('public/geo/local-names.json',table)
console.log(Object.keys(variants).length+' places with local search names, '+Buffer.byteLength(table)+' bytes')
