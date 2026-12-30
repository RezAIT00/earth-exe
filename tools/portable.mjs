// Build a second copy that can be opened over file:// on a desktop.
// Only the one-file build substitutes the local asset resolver. Keep the
// OpenGame package, production loader, local storage and browser APIs intact.
import {build} from 'vite'
import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync,appendFileSync} from 'node:fs'
import {relative,join,extname} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {verifyAssets} from './verify-assets.mjs'

verifyAssets('public')

const tag=process.argv[2]??'Earth-Play'
assert(/^[\w-]+$/.test(tag))
const file='artifacts/'+tag+'.html',base='/__earth__/'
const types={'.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg',
  '.mp3':'audio/mpeg','.woff2':'font/woff2','.woff':'font/woff','.json':'application/json',
  '.txt':'text/plain;charset=utf-8','.bin':'application/octet-stream','.coast':'application/octet-stream'}
const data=new Map()
function keep(name,bytes){
  assert(/^[a-zA-Z0-9_.\/-]+$/.test(name)&&!name.includes('..')&&Object.hasOwn(types,extname(name)),name)
  assert(!data.has(name))
  data.set(name,Buffer.from(bytes))
}
const bundle=await build({
  configFile:false,base,logLevel:'error',
  build:{write:false,target:'es2022',modulePreload:false,copyPublicDir:false,
    rollupOptions:{input:'src/main.ts',output:{inlineDynamicImports:true}},cssCodeSplit:false},
  plugins:[{
    name:'earth-standalone',enforce:'pre',
    transform(code,id){
      const src=relative('.',id).replaceAll('\\','/')
      if(!src.startsWith('src/')||!src.endsWith('.ts'))return
      let s=code.replace(/(?<![\w.])fetch\(/g,'earthLocalFetch(')
        .replace(/^(\s*(?:el|image)\.src\s*=\s*)([^;\n\r]+)/gm,'$1earthLocalUrl($2)')
      if(src==='src/main.ts'){
        s="import { DefaultLoadingManager } from 'three'\n"+s.replace('const portable=location.protocol',
          'DefaultLoadingManager.setURLModifier(earthLocalUrl)\nconst portable=location.protocol')
        s=s.replace('${import.meta.env.BASE_URL}ui/earth.svg',"${earthLocalUrl('ui/earth.svg')}")
      }
      if(src==='src/ui/atlas.ts')s=s.replace('${import.meta.env.BASE_URL}ui/${p.id}.webp',
        "${earthLocalUrl('ui/'+p.id+'.webp')}")
      if(src==='src/ui/panels.ts')s=s.replace("import.meta.env.BASE_URL+'geo/LICENSE.txt'","earthLocalUrl('geo/LICENSE.txt')")
        .replace("import.meta.env.BASE_URL+'geo/'+id+'.json'","earthLocalUrl('geo/'+id+'.json')")
        .replace("import.meta.env.BASE_URL+'geo/landmarks.json'","earthLocalUrl('geo/landmarks.json')")
        .replace("new URL('credits.txt',document.baseURI).href","earthLocalUrl('credits.txt')")
      if(s!==code)return {code:s,map:null}
    },
  }]
})
let css='',code=''
for(const f of bundle.output){
  if(f.type==='chunk'){
    assert(!code&&f.isEntry&&!f.imports.length&&!f.dynamicImports.length)
    code=f.code
  }else if(f.fileName.endsWith('.css'))css+=f.source
  else keep(f.fileName,f.source)
}
assert(code&&css)
for(const f of readdirSync('public',{recursive:true,withFileTypes:true})){
  assert(!f.isSymbolicLink())
  if(!f.isFile())continue
  const path=join(f.parentPath,f.name)
  keep(relative('public',path).replaceAll('\\','/'),readFileSync(path))
}
assert(data.has('credits.txt')&&data.has('geo/LICENSE.txt')&&data.has('geo/landmarks.json'))
// Embedded CSS is parseable from the first paint. Decode 3D assets on demand.
const inlined=new Set()
function uri(key){
  assert(data.has(key),key)
  inlined.add(key)
  return 'data:'+types[extname(key)]+';base64,'+data.get(key).toString('base64')
}
css=css.replace(/url\((['"]?)\/__earth__\/([^'")]+)\1\)/g,(_,q,name)=>'url('+uri(name)+')')
assert(!css.includes(base))
const shell=readFileSync('index.html','utf8').replaceAll('./ui/earth.svg',uri('ui/earth.svg'))
  .replace('</head>',()=>'<style>'+css+'</style></head>')
const marker='<script type="module" src="/src/main.ts"></script>'
assert(shell.includes(marker))
// Browser-local blob URLs keep the native loader, abort signals, streaming
// and image decoding. Online map requests still use their original URLs.
const load=String.raw`
const localEarthFiles=new Map()
for(const node of document.querySelectorAll('script[data-earth-file]')){
  localEarthFiles.set(node.dataset.earthFile,node)
  node.remove()
}
function earthLocalUrl(value){
  if(typeof value!=='string')return value
  const match=value.match(/^(?:file:\/\/\/(?:\w:\/)?|\/)?__earth__\/(.*)$/)
  const key=match?match[1]:value.replace(/^\.\//,'')
  const file=localEarthFiles.get(key)
  if(!file)return value
  if(typeof file==='string')return file
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(file.textContent):(()=>{
    const raw=atob(file.textContent),a=new Uint8Array(raw.length)
    for(let i=0;i<a.length;i++)a[i]=raw.charCodeAt(i)
    return a
  })()
  const url=URL.createObjectURL(new Blob([bytes],{type:file.dataset.mime}))
  file.textContent=''
  localEarthFiles.set(key,url)
  return url
}
function earthLocalFetch(value,options){return fetch(earthLocalUrl(value),options)}
`
assert(!/<\/script/i.test(code))
mkdirSync('artifacts',{recursive:true})
const [head,tail]=shell.split(marker)
writeFileSync(file,head)
for(const [key,bytes] of data){
  if(inlined.has(key)&&key!=='ui/earth.svg')continue
  appendFileSync(file,'<script type="application/octet-stream" data-earth-file="'+key+
    '" data-mime="'+types[extname(key)]+'">'+bytes.toString('base64')+'</script>\n')
}
appendFileSync(file,'<script type="module">\n'+load+'\n'+code+'\n</script>'+tail)
const sha256=createHash('sha256').update(readFileSync(file)).digest('hex')
writeFileSync(file+'.sha256',sha256+'  '+tag+'.html\n')
console.log(JSON.stringify({file,assets:data.size,bytes:statSync(file).size,sha256}))
