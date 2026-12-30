import type {Factory,MapData} from './types'

interface SetPiece {default:Factory;prepareSteeples?:(map:MapData)=>void}
const assets:Record<string,()=>Promise<SetPiece>>={
  steeples:()=>import('../systems/steeples'),
  lakeshore:()=>import('../systems/lakeshore'),
  interiors:()=>import('../systems/interiors'),
  lumber:()=>import('../systems/lumber'),
  lawns:()=>import('../systems/lawns'),
  gardens:()=>import('../systems/gardens'),
  boundaries:()=>import('../systems/boundaries'),
  utilities:()=>import('../systems/utilities'),
  canopy:()=>import('../systems/canopy'),
  breeze:()=>import('../systems/breeze'),
  hydrants:()=>import('../systems/hydrants'),
  cycling:()=>import('../systems/cycling'),
  residences:()=>import('../systems/homes')
}
const district=['residences','lawns','steeples','lakeshore','gardens','boundaries','canopy','utilities','interiors','lumber']
const common=['cycling','hydrants','breeze']
export async function neighborhood(id:string){
  const modules=new Map<string,SetPiece>()
  const names=id==='evanston'?[...district,...common]:common
  await Promise.all(names.map(async name=>{
    modules.set(name,await assets[name]())
  }))
  return {
    prepare(map:MapData){modules.get('steeples')?.prepareSteeples?.(map)},
    attach(add:(name:string,make:Factory)=>unknown){
      for(const name of names){
        const part=modules.get(name)
        if(part?.default)add(name,part.default)
      }
    }
  }
}
