import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { FloatType } from 'three'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'

// CC0 by Andreas Mischok, https://polyhaven.com/a/urban_street_01.
// Log-encoded radiance in linear RGB preserves the contrast between sky and walls.
const bytes=readFileSync('artifacts/traffic/urban_street_01_1k.hdr')
const {width,height,data}=new HDRLoader().setDataType(FloatType).parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
const pixels=new Uint8Array(width*height*3)
for(let i=0;i<width*height;i++) for(let channel=0;channel<3;channel++){
  pixels[i*3+channel]=Math.min(255,Math.round(Math.log2(1+data[i*4+channel]*28)*32))
}
await sharp(pixels,{raw:{width,height,channels:3}}).webp({quality:86}).toFile('public/traffic/street.webp')
