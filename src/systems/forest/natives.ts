import {Color,Vector3,type Quaternion} from 'three'
import type {PlantRenderer} from '../meadow/specimens'

// Lateral registration and height of each limb system correspond to the same
// photographed tree in tools/forest/studio.py. Even the lower detail forks
// share the same root collar and reach the same outermost leaf clusters.
export const stems=[
  {scan:0,forms:[[0,1,1]]},
  {scan:1,forms:[[0,1,1],[2.16,1.02,.872]]},
  {scan:2,forms:[[0,.95,1],[1.69,.87,.896],[4.22,.92,.829]]},
  {scan:1,forms:[[0,1.07,1]]},
  {scan:3,forms:[[0,1,.986],[2.56,.93,.948],[4.1,.83,1]]},
  {scan:0,forms:[[0,.99,1],[2.3,.856,.864],[4.5,.912,.892]]}
]

export function limbRenderer(trees:PlantRenderer,low:boolean){
  const tint=new Color(),axis=new Vector3()
  return function timber(species:number,x:number,y:number,z:number,orientation:Quaternion,w:number,h:number,seed:number,damage:number,d2:number){
    const distant=d2>41*41
    if(distant&&(damage<.48||d2>(low?188:243)**2))return
    axis.set(0,.5,0).applyQuaternion(orientation)
    const {scan,forms}=stems[species]
    const detailed=d2<(low?12:16)**2
    const k=scan+'_'+(detailed?0:distant?2:1)
    const dark=1-.69*damage
    tint.setRGB(.961+.22*seed,.91+.29*seed,.877+.35*seed)
    tint.multiplyScalar((scan===0?1.37:scan===1?1.61:1.21)*dark)
    if(distant)tint.setRGB(.081*dark+.013,.048*dark+.008,.031*dark+.008)
    else if(damage>.04){
      tint.g*=1.-.253*damage
      tint.b*=1.-.34*damage
    }
    const [turn,spread,rise]=forms[0]
    const length=h*rise
    trees.set('wood'+k,x+axis.x*length,y+axis.y*length,z+axis.z*length,turn,w*spread,length,w*spread,tint,0,orientation)
    for(let i=0;i<(distant?1:forms.length);i++){
      const [angle,radius,height]=forms[i]
      const width=w*radius
      const length=h*height
      // Reserve the highly branched inner scans for the nearest tree.
      const id=i>0?scan+'_1':k
      trees.set('branch'+id,x+axis.x*length,y+axis.y*length,z+axis.z*length,angle,width,length,width,tint,0,orientation)
    }
  }
}
