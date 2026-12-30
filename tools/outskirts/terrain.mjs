// Register public-domain NAIP in EPSG:3857 and cut out OSM water.
// Existing district orthophoto exports are reused without changing them.
import fs from 'node:fs'
import sharp from 'sharp'

import {aerial} from './naip.mjs'
const side=4096,edge=8200,root='artifacts/outskirts/'
const file=await aerial('evanston',edge,side)
if(process.argv.includes('--jersey'))await aerial('nyc',edge,side)
const alpha=fs.readFileSync(root+'evanston-mask.raw')
const data=await sharp(file).linear([1.06,1.08,1.01],[-2,0,-3]).raw().toBuffer()
const info=await sharp(data,{raw:{width:side,height:side,channels:3}})
  .joinChannel(alpha,{raw:{width:side,height:side,channels:1}})
  .webp({quality:81,alphaQuality:100,effort:5}).toFile('public/fringe/evanston.webp')
console.log('Evanston',info.width,info.height,info.size,'bytes')

