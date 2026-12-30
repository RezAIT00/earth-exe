// Reframe at native resolution before downsampling. The optical axis drifts
// deliberately to follow the subject, including the incoming projectile.
export const paths={
  feed:[.5,.5],entry:[.496,.403],fern:[.55,.54],grove:[.48,.49],bay:[.648,.669],
  lake:[.226,.246],tocho:[.504,.498],neon:[.464,.51],night:[.529,.517],
  london:[[0,.634],[38,.653],[109,.47],[132,.484],[185,.542],[205,.55]],
  storm:[.532,.515],tidal:[.639,.655],fall:[.506,.503],twister:[.511,.511],
  neoncut:[.45,.574],vortex:[.49,.517],peak:[.49,.5],blast:[.493,.494]
}
export function reframe(key,n){
  const points=paths[key]
  if(!points)throw Error('Missing reframing data for '+key)
  let e
  if(typeof points[0]==='number')e=points[0]+'+('+points[1]+'-'+points[0]+')*n/'+(n-1)
  else{
    e=String(points[0][1])
    for(let i=1;i<points.length;i++){
      const [f0,x0]=points[i-1],[f1,x1]=points[i]
      const u=`clip((n-${f0})/${f1-f0},0,1)`
      e+=`+(${x1}-${x0})*${u}*${u}*(3-2*${u})`
    }
  }
  return `crop=1728:2160:x='2*round(iw*(${e})/2-ow/4)':y=0,`
}
