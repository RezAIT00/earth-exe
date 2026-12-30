// The host rejects archives inside the web build even when the filename
// ends in .bin. Inspect the bytes Vite actually emitted before upload.
import {readFileSync, readdirSync} from 'node:fs'
import {extname, join, relative, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const signatures = [
  ['ZIP', '504b0304'], ['ZIP', '504b0506'], ['ZIP', '504b0708'],
  ['7z', '377abcaf271c'], ['RAR', '526172211a07'], ['gzip', '1f8b08'],
  ['XZ', 'fd377a585a00'], ['bzip2', '425a68'], ['Zstandard', '28b52ffd'],
  ['tar', '7573746172', 257],
].map(([format, hex, offset=0]) => [format, Buffer.from(hex, 'hex'), offset])
const extensions = new Set(['.html','.js','.css','.json','.txt','.svg','.jpg','.png',
  '.webp','.woff','.woff2','.mp3','.bin','.coast'])
const magic = [
  [/^coachwork\/.+\.bin$/, 'CAR2'], [/^landmarks\/.+\.bin$/, 'SKY1'],
  [/^outskirts\/.+\.bin$/, 'OSK1'], [/^outskirts\/.+\.coast$/, 'OSC1'],
]

export function verifyFile(file, bytes) {
  if (!bytes.length) throw Error(file+' is empty')
  for (const [format, signature, start] of signatures) {
    if (bytes.subarray(start, start+signature.length).equals(signature))
      throw Error(file+' contains a '+format+' archive. Extract its contents before building.')
  }
  const ext = extname(file).toLowerCase()
  if (!extensions.has(ext)) throw Error('Unexpected web asset type: '+file)
  if (ext === '.json') JSON.parse(bytes.toString('utf8'))
  if (ext === '.webp' && (bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WEBP'))
    throw Error('Invalid WebP: '+file)
  for (const [pattern,header] of magic) {
    if (pattern.test(file) && bytes.toString('ascii',0,4)!==header)
      throw Error('Expected '+header+' in '+file)
  }
}

export function verifyAssets(root) {
  const issues=[]
  let count=0, total=0
  for (const entry of readdirSync(root,{recursive:true,withFileTypes:true})) {
    if (entry.isDirectory()) continue
    const path=join(entry.parentPath,entry.name)
    const file=relative(root,path).replaceAll('\\','/')
    if (!entry.isFile()) throw Error('Unexpected entry: '+file)
    const bytes=readFileSync(path)
    try { verifyFile(file,bytes) } catch (e) { issues.push(e.message.startsWith(file) ? e.message : file+'  '+e.message) }
    count++
    total+=bytes.length
  }
  if (issues.length) throw Error('Web asset checks failed\n'+issues.join('\n'))
  if (!count) throw Error('No assets in '+root)
  return {count,total}
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const {count,total}=verifyAssets(process.argv[2]??'dist')
  console.log('Web assets verified:', count, 'files,', total, 'bytes')
}
