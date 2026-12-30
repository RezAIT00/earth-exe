// Exercise the installed OpenGame CLI's own local runtime without uploading.
// node tools/runtime-check.mjs <release receipt name> <global npm root> [--powers] [browser...]
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {createHash} from 'node:crypto'

const [label,modules,...options]=process.argv.slice(2)
const powers=options.includes('--powers')
const engines=options.filter(x=>x!=='--powers')
assert(label && /^[\w-]+$/.test(label) && modules,'Pass a release receipt and the path from npm root -g')
const folder='artifacts/'+label
const receipt=JSON.parse(readFileSync(folder+'/build.json','utf8'))
const cli=join(modules,'@opengamehq','cli')
const pkg=JSON.parse(readFileSync(join(cli,'package.json'),'utf8'))
const dev=spawn(process.execPath,[join(cli,pkg.bin.opengame),'dev','.','--no-install','--jsonl'],
  {windowsHide:true,stdio:['ignore','pipe','inherit']})
const ended=once(dev,'exit')
const startup=setTimeout(()=>dev.kill(),30000)
const stop=()=>dev.kill()
process.on('exit',stop)
try{
  const reader=createInterface({input:dev.stdout})
  let host
  for await(const line of reader){
    const msg=JSON.parse(line)
    if(msg.type==='error')throw Error(msg.message)
    if(msg.type==='result'){host=msg.data;break}
  }
  clearTimeout(startup)
  assert(host?.url,'The local CLI runtime did not start')
  const address=new URL(host.url)
  assert.equal(address.hostname,'127.0.0.1')
  const proof={version:pkg.version,contract:host.runtimeContract,files:0,bytes:0,mime:{},engines,powers}
  for(const file of receipt.files){
    const url=new URL(file.path,address)
    assert.equal(url.origin,address.origin)
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)})
    assert.equal(response.status,200,file.path)
    let body=new Uint8Array(await response.arrayBuffer())
    const mime=response.headers.get('content-type')?.split(';')[0]
    proof.mime[file.path.slice(file.path.lastIndexOf('.'))]=mime
    if(file.path==='index.html'){
      proof.csp=response.headers.get('content-security-policy')
      assert.ok(proof.csp,'Expected the CLI runtime policy')
      // The local runtime adds this one development helper after the DOCTYPE.
      // Compare the rest of the page exactly, including all app script tags.
      const helper='<script src="/_og/dev.js"></script>'
      const html=Buffer.from(body).toString('utf8')
      proof.localHelper=html.includes(helper)
      if(proof.localHelper){
        const script=await fetch(new URL('/_og/dev.js',address),{signal:AbortSignal.timeout(15000)})
        assert.ok(script.ok && (await script.text()).length,'Missing local runtime helper')
        body=Buffer.from(html.replace(helper,''))
      }
    }
    assert.equal(body.length,file.bytes,file.path)
    assert.equal(createHash('sha256').update(body).digest('hex'),file.sha256,file.path)
    proof.files++
    proof.bytes+=body.length
  }
  console.log(pkg.version,'contract',proof.contract,'verified',proof.files,'files,',proof.bytes,'bytes')
  async function play(script,report,...args){
    const child=spawn(process.execPath,['tools/'+script+'.mjs',label+'-'+report,address.href,...args],
      {windowsHide:true,stdio:'inherit'})
    const [exit]=await once(child,'exit')
    assert.equal(exit,0,script+' failed in the local runtime')
  }
  if(powers)await play('arsenal','runtime-powers')
  if(engines.length)await play('engines','runtime',...engines)
  writeFileSync(folder+'/runtime.json',JSON.stringify(proof,null,2))
}finally{
  clearTimeout(startup)
  dev.kill()
  await ended
  process.off('exit',stop)
}
