// Package the exact static export recorded by tools/release.mjs.
// Neither the CLI configuration nor development tools belong in the archive.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { relative, join } from 'node:path'
import { createHash } from 'node:crypto'
import { zipSync, unzipSync } from 'fflate'

const [label='release',name='Earth-Web']=process.argv.slice(2)
assert(/^[\w-]+$/.test(label) && /^[\w.-]+$/.test(name))
const manifest=JSON.parse(readFileSync('artifacts/'+label+'/build.json','utf8'))
const disk=readdirSync('dist',{recursive:true,withFileTypes:true})
const hash=b=>createHash('sha256').update(b).digest('hex')
assert(!disk.some(d=>d.isSymbolicLink()))
const names=disk.filter(f=>f.isFile()).map(f=>relative('dist',join(f.parentPath,f.name)).replaceAll('\\','/')).sort()
assert.deepEqual(names,manifest.files.map(f=>f.path).sort())
assert(names.includes('index.html') && names.includes('credits.txt'))
const bundle=Object.create(null)
for(const f of manifest.files){
  const bytes=readFileSync(join('dist',f.path))
  assert.equal(hash(bytes),f.sha256,f.path)
  const level=/\.(?:webp|mp3|png|jpeg|jpg|woff2)$/i.test(f.path)?0:7
  bundle[f.path]=[bytes,{level}]
}
const file='artifacts/'+name+'.zip'
const bytes=zipSync(bundle,{mtime:new Date(2026,0,1)})
writeFileSync(file,bytes)
const check=unzipSync(readFileSync(file))
assert.deepEqual(Object.keys(check).sort(),names)
for(const f of manifest.files)assert.equal(hash(check[f.path]),f.sha256,f.path)
const sha256=hash(bytes)
writeFileSync(file+'.sha256',sha256+'  '+name+'.zip\n')
console.log(JSON.stringify({file,count:names.length,sha256,bytes:bytes.length}))
