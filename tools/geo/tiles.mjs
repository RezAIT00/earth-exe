import fs from 'node:fs'

export async function snapshotTiles(page){
  const root='artifacts/catalog/tiles'
  fs.mkdirSync(root,{recursive:true})
  await page.route('https://tiles.openfreemap.org/planet**',async route=>{
    const url=route.request().url()
    const file=root+'/'+url.slice(url.indexOf('/planet')+1).replace(/[^a-zA-Z0-9_-]/g,'_')
    const headers={'Access-Control-Allow-Origin':'*','Content-Type':url.endsWith('planet')?'application/json':'application/x-protobuf'}
    if(!fs.existsSync(file)){
      const response=await route.fetch()
      if(!response.ok())return route.fulfill({response})
      fs.writeFileSync(file,await response.body())
    }
    await route.fulfill({status:200,headers,body:fs.readFileSync(file)})
  })
}
