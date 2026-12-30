/** Build the local four-layer array of 2 m wall scans. Sources in docs/credits-facades.txt. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const work = 'artifacts/facades/scans'
await mkdir(work, { recursive: true })
await mkdir('public/facades', { recursive: true })
const patches = []
for (const id of ['concrete_wall_004','brick_wall_02']) {
  for (const kind of ['diff','nor_gl']) {
    const name = id + '_' + kind + '_1k.jpg'
    const path = work + '/' + name
    const bytes = await readFile(path).catch(async () => {
      const source = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/' + id + '/' + name
      const response = await fetch(source, { headers: { 'User-Agent': 'EarthExeGameAssets/1.0' } })
      if (!response.ok) throw Error(response.status + ' fetching ' + source)
      const buffer = new Uint8Array(await response.arrayBuffer())
      await writeFile(path,buffer)
      return buffer
    })
    const input = await sharp(bytes).resize(512,512).flip().png().toBuffer()
    patches.push({input, left:0, top:512 * patches.length})
  }
}
console.log(await sharp({create:{width:512,height:2048,channels:3,background:'black'}})
  .composite(patches).webp({quality:93,effort:5,smartSubsample:true}).toFile('public/facades/masonry.webp'))
