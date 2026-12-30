// Stamping the body as a continuous field keeps all mating edges coincident.
// Compute normals by applying the cofactor matrix of that field's Jacobian.
const smooth=(a,b,t)=>{
  t=Math.min(1,Math.max(0,(t-a)/(b-a)))
  return t*t*(3-2*t)
}
const bell=t=>Math.exp(-t*t)

export function form(model) {
  const saloon=model==='sedan', suv=model==='suv'
  const front=saloon?1.475:suv?1.385:1.22
  const rear=saloon?-1.355:suv?-1.365:-1.38
  const length=saloon?2.425:suv?2.325:2.05
  const belt=suv?1.13:1.0
  const height=saloon?1.445:suv?1.675:1.465
  function shape(x,y,z){
    const w=Math.abs(x), end=Math.abs(z)
    const side=smooth(.46,.90,w)
    const door=smooth(.24,.47,y)*(1-smooth(belt-.16,belt+.09,y))
    const flare=bell((z-(z>0?front:rear))/.456)
    const rocker=bell((y-(suv?.50:.37))/.105)
    const corner=smooth(length-.60,length,end)
    const canopy=smooth(belt-.15,belt+.15,y)*(1-smooth(height-.15,height+.055,y))
    const shoulder=bell((y-(belt-.20-.034*z))/.112)
    const sculpt=side*(.028*flare*door+.016*shoulder-.014*rocker-.014*door)
    const slope=smooth(length-.92,length,z)
    const drop=saloon?.079:suv?.055:.057
    const hood=smooth(.7,1.24,z)*(1-smooth(length-.45,length-.1,z))
    const crease=hood*bell((w-(.55+.063*(z-front)))/.088)*smooth(.62,.92,y)
    const high=smooth(.30,belt,y)*(1-smooth(belt,height,y))
    const quarter=saloon?smooth(1.3,2.45,-z):0
    return [
      x*(1-.062*corner+.051*canopy)+Math.sign(x)*sculpt,
      y-drop*high*(.92-.47*flare)-.048*slope*smooth(.2,.88,y)+.017*crease-.049*quarter*smooth(.27,1.08,y),
      z+(z>0?-.115:.097)*corner*w*w-.061*canopy*smooth(-.7,.6,z)
    ]
  }
  const eps=.00035
  return function stamp(p,n) {
    const [x,y,z]=p
    const a=shape(x,y,z),b=shape(x+eps,y,z),c=shape(x,y+eps,z),d=shape(x,y,z+eps)
    for(let i=0;i<3;i++){b[i]-=a[i];c[i]-=a[i];d[i]-=a[i]}
    const cross=(i,j)=>n[0]*(c[i]*d[j]-c[j]*d[i])+n[1]*(d[i]*b[j]-d[j]*b[i])+n[2]*(b[i]*c[j]-b[j]*c[i])
    const nx=cross(1,2),ny=cross(2,0),nz=cross(0,1),len=Math.hypot(nx,ny,nz)||1
    return [a,[nx/len,ny/len,nz/len]]
  }
}
