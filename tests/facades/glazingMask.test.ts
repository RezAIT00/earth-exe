import test from 'node:test'
import assert from 'node:assert/strict'
import { hasCondenser, maskGlazing, measured } from '../../src/systems/facades/layout'

function panelMask(side:number) {
  const data=new Uint8Array(side*side*measured.length*4)
  data.fill(97)
  maskGlazing(data,side)
  const alpha=(layer:number,x:number,y:number)=>data[((layer*side+y)*side+x)*4+3]
  return {alpha,data}
}

for(const side of [256,512]) {
  test(side+' px glazing coverage follows the photographed bays and excludes air conditioners',()=>{
    const {alpha,data}=panelMask(side)
    for(let i=0;i<data.length;i+=4){
      if(data[i]!==97||data[i+1]!==97||data[i+2]!==97)assert.fail('changed panel RGB at '+i)
    }
    for(const [layer,[xs,ys]] of measured.entries()){
      for(const [col,x] of xs.entries())for(const [row,y] of ys.entries()){
        const u=Math.floor(side*(col+x.center)/xs.length)
        const v=(offset:number)=>Math.floor(side*(row+y.start+y.size*offset)/ys.length)
        assert.equal(alpha(layer,u,v(.5)),255)
        assert.equal(alpha(layer,u,v(.1)),layer===1&&hasCondenser(row,col)?0:255)
        assert.equal(alpha(layer,u,v(-.05)),0)
      }
    }
  })
}

test('low tier and high tier conserve the same area of glass when viewed at a distance',()=>{
  const low=panelMask(256),high=panelMask(512)
  for(let layer=0;layer<measured.length;layer++){
    let delta=0
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      const u=x*2,v=y*2
      const average=(high.alpha(layer,u,v)+high.alpha(layer,u+1,v)+
        high.alpha(layer,u,v+1)+high.alpha(layer,u+1,v+1))*.25
      delta+=Math.abs(average-low.alpha(layer,x,y))
    }
    assert.ok(delta/(255*256*256)<.002,'coverage mismatch on layer '+layer)
  }
})
