// Render the game's deterministic, non-musical one-shots for the edit.
// This adapter implements the mono AudioBuffer API used by the synth.
// node --import tsx tools/film/foley.mjs
import {mkdirSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {Bank} from '../../src/systems/audio/bank.ts'

const bank=new Bank({
  createBuffer(count,length,sampleRate){
    assert.equal(count,1)
    const channel=new Float32Array(length)
    return {length,sampleRate,getChannelData(n){assert.equal(n,0);return channel}}
  },
})
const root='artifacts/film/foley'
mkdirSync(root,{recursive:true})
for(const key of ['sub','snap','air','fly','shock','shear','beam','ice','links','main','pellets']){
  const buffer=bank.get(key)
  const data=buffer.getChannelData(0)
  const bytes=data.length*2
  const header=Buffer.alloc(44+bytes)
  header.write('RIFF');header.writeUInt32LE(36+bytes,4)
  header.write('WAVEfmt ',8);header.writeUInt32LE(16,16)
  header.writeUInt16LE(1,20);header.writeUInt16LE(1,22)
  header.writeUInt32LE(buffer.sampleRate,24);header.writeUInt32LE(buffer.sampleRate*2,28)
  header.writeUInt16LE(2,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(bytes,40)
  let peak=0
  for(let j=0;j<data.length;j++){
    assert.ok(Number.isFinite(data[j]))
    peak=Math.max(peak,Math.abs(data[j]))
    header.writeInt16LE(Math.round(32767*Math.max(-1,Math.min(1,data[j]))),44+2*j)
  }
  assert.ok(peak>0&&peak<=1,key+' '+peak)
  writeFileSync(root+'/'+key+'.wav',header)
  console.log(key,buffer.length/buffer.sampleRate,peak.toFixed(3))
}
