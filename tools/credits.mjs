import fs from 'node:fs'
import {join} from 'node:path'
const read=p=>fs.readFileSync(p,'utf8').trim()
const url='https://creativecommons.org/publicdomain/zero/1.0/'
const a=read('docs/audio.md').split('\n').filter(x=>x.includes('https://freesound.org/people/')&&x.startsWith('|')).map(x=>x.split('|').slice(1,-1).map(y=>y.trim()).join(' • '))
if(a.length!==18)throw Error('Some sound credits are missing')
const lines=[
  'EARTH.EXE  /  Art, sources and licenses',
  'An original, fictional interactive city disaster simulation.',
  'The city model, structural response, resident counts and cost estimates are artistic approximations. They must not be used for planning, hazard assessment or emergency response.',
  'No affiliation with or endorsement by geographic data providers or other credited organizations is implied.',
  '',
  'GEOGRAPHIC DATA',
  read('public/geo/LICENSE.txt'),
  'The distant urban textures and building samples in fringe also use these sources. The local database files are available in geo/ and fringe/ under the same ODbL 1.0 terms.',
  'Additional Manhattan roof profiles in geo/nyc-survey.json are simplified and aligned to the district using building surveys from NYC Open Data, NYC Office of Technology and Innovation, 3-D Building Model.',
  'https://data.cityofnewyork.us/City-Government/3-D-Building-Model/tnru-abg2',
  'World city names and approximate centers © GeoNames. Adapted from cities15000, with filtered entries, rounded coordinates and a local search index. CC BY 4.0.',
  'https://download.geonames.org/export/dump/  /  https://creativecommons.org/licenses/by/4.0/',
  '',
  'ORTHOPHOTOS AND REGIONAL SURFACES',
  'Lower Manhattan roof surfaces use the 2018 full true orthoimagery, New York State Orthoimagery Program and NYC OTI. © City of New York, CC BY 4.0. Survey reprojected, cropped, exposure balanced and masked to the game geometry.',
  'https://maps.nyc.gov/tiles/#license  https://creativecommons.org/licenses/by/4.0/',
  'https://orthos.its.ny.gov/arcgis/rest/services/wms/2018/MapServer',
  'Other built-in roofs and landscape textures use public domain USDA National Agriculture Imagery Program (NAIP) aerial photography. Local reprojection, colour correction and masks for this simulation.',
  'https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer',
  '',
  'ORBITAL IMAGE SOURCES',
  'NASA Earth Observatory. Blue Marble Next Generation (Reto Stöckli), Blue Marble cloud composite (Reto Stöckli and Robert Simmon), Black Marble 2016 night lights (Suomi NPP VIIRS team), GEBCO topography and bathymetry. Cropped, reprojected and processed into map textures.',
  'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/',
  'https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/',
  '',
  'ARCHITECTURE, SKY AND GRAPHICS',
  'Power illustrations and eight facade textures plus rooftop material created with OpenAI ImageGen. City thumbnails are captures from the real-time renderer.',
  'Clouds from Kloofendal 48d Partly Cloudy (Pure Sky) and Kloofendal 38d Partly Cloudy (Pure Sky), Greg Zaal and Jarod Guest, Poly Haven, CC0 1.0.',
  'https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky',
  'https://polyhaven.com/a/kloofendal_38d_partly_cloudy_puresky',
  '',
  read('art/CC0.txt'),read('art/weather.txt'),'',
  ...fs.readdirSync('docs').filter(p=>/^credits-.+\.txt$/i.test(p)).sort().flatMap(p=>['',read(join('docs',p))]),'',
  'SOUND EFFECTS  /  Freesound recordings edited for this game, CC0 1.0',
  url,...a,'',
  'FIRE  /  inferno.mp3 generated for Earth.exe with OpenAI Sound, edited and mixed locally.','',
  'SOFTWARE AND TYPEFACES'
]
for(const pkg of ['three','earcut','@mapbox/vector-tile','@mapbox/point-geometry','pbf','rbush','quickselect','fflate','@fontsource/barlow-condensed','@fontsource/ibm-plex-mono','@fontsource-variable/space-grotesk']){
  const dir=join('node_modules',pkg)
  if(!fs.existsSync(dir))continue
  const filename=fs.readdirSync(dir).find(s=>/^licen[cs]e(\.\w+)?$/i.test(s))
  if(filename)lines.push('',pkg,'',read(join(dir,filename)),'')
}
fs.writeFileSync('public/credits.txt',lines.join('\n')+'\n')
console.log(a.length,'sound entries')
