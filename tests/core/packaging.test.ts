import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {zipSync} from 'fflate'
import {verifyAssets,verifyFile} from '../../tools/verify-assets.mjs'

test('a nested ZIP or a compressed stream fails packaging even when named like a mesh',()=>{
  const raw=Buffer.from('CAR2')
  verifyFile('coachwork/test.bin', raw)
  const zip=Buffer.from(zipSync({mesh:raw}))
  assert.throws(()=>verifyFile('crowds/business-woman.bin',zip),/ZIP archive/)
  assert.throws(()=>verifyFile('coachwork/test.bin',gzipSync(raw)),/gzip archive/)
  assert.throws(()=>verifyFile('outskirts/nyc.bin',raw),/OSK1/)
  assert.throws(()=>verifyFile('mesh.7z',raw),/Unexpected web asset/)
  const tar=Buffer.alloc(512)
  tar.write('ustar',257)
  assert.throws(()=>verifyFile('data.bin',tar),/tar archive/)
})

test('all local web assets ship as individual readable files',()=>{
  const result=verifyAssets('public')
  assert.ok(result.count>0 && result.total>0)
})
