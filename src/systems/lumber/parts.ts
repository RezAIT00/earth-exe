import { Kit, type Line, Stock as S } from './joinery'

export const types=['stud','sheet','door','sash','porch','truss'] as const
export type Part=typeof types[number]
const chalk=0xf4f1e6, ivory=0xfffcf2,white=0xffffff, pitch=0x494342
const tau=2*Math.PI

function stud(g:Kit) {
  g.slat(0,0,0,2.4,.108,.054,S.Pine,white,0,0,0,2,.002)
  if(!g.low) {
    g.slat(-1.079,.011,.05,.29,.012,.014,S.Split,0xf0ce93,.078,-.14)
    g.slat(1.064,.021,-.049,.33,.01,.011,S.Split,0xffd79e,.1,.048)
    g.turned(.895,.024,.012,[[.002,0],[.002,.04],[.005,.042]],S.Iron,0x83796e,5)
  }
}

function sheet(g:Kit) {
  // Broken plaster paper with a chalk-white core exposed around the edge.
  const p:Line[]=[[-.57,-.28],[-.23,-.27],[-.21,-.21],[-.04,-.25],[.26,-.26],
    [.27,-.17],[.49,-.13],[.46,-.089],[.58,.02],[.36,.09],[.37,.21],
    [.12,.186],[.065,.29],[-.51,.27],[-.43,.08],[-.52,-.06]]
  g.panel(p,0,.023,S.Paper,chalk,0,S.Gypsum,0xfffcef)
  if(!g.low){
    g.panel([[-.43,.04],[-.26,.09],[-.22,.16],[-.42,.26]],.013,.005,S.Paper,0xe8d3ad)
    g.nail(-.34,.011,-.19)
  }
}

function door(g:Kit) {
  // Split through the bottom rail, the six panel stile-and-rail door retains
  // the mortise, three hinges and a lathed brass knob and escutcheon.
  const body:Line[]=[[-.46,-1.035],[.46,-1.035],[.46,1.035],[-.16,1.035],[-.18,.957],
    [-.27,1.00],[-.26,.89],[-.33,.937],[-.4,.832],[-.46,.824]]
  g.panel(body,0,.051,S.Front,0xe7e1da,.005,S.Split,0xe4bf8e)
  for(const x of [-.193,.193])for(const [z,d] of [[-.764,.29],[-.16,.655],[.569,.51]]) {
    // Raised beveled moulding with an inset groove and a fielded centre.
    const outline=(w:number,l:number):Line[]=>[[-w,-l],[w,-l],[w,l],[-w,l]]
    const i=g.mark
    g.panel(outline(.155,d*.5),.031,.019,S.Front,white,.009)
    g.panel(outline(.137,d*.5-.016),.041,.003,S.Front,0x77736d)
    g.panel(outline(.132,d*.5-.022),.048,.016,S.Front,0xfffaf1,.014)
    g.pose(i,x,0,z)
  }
  const x=.389,z=.086
  g.slat(x,.029,z,.18,.068,.011,S.Brass,0xaa8657,Math.PI*.5)
  g.turned(x,.031,z,[[.041,0],[.041,.009],[.033,.014],[.018,.021],[.013,.048],
    [.036,.058],[.041,.076],[.037,.094],[.021,.106]],S.Brass,0xe5ba73,g.low?7:14)
  g.turned(x,.025,z-.17,[[.033,0],[.032,.014],[.026,.02]],S.Brass,0xce9b58)
  g.slat(x,.047,z-.17,.023,.005,.003,S.Iron,0x29221b)
  if(!g.low){
    // A sprung mail slot, the hollow of the opening and the curled flap.
    const start=g.mark
    g.slat(0,.033,.239,.294,.062,.018,S.Brass,0xca985c)
    g.slat(0,.044,.239,.257,.04,.009,S.Iron,0x201b17)
    g.slat(.008,.055,.228,.268,.042,.008,S.Brass,0xd6ac74,-.026,.038,-.34)
    g.skin(start)
    g.turned(0,.026,-.493,[[.012,0],[.009,.007]],S.Brass,0xbca177)
    g.turned(0,.033,-.493,[[.005,0],[.004,.003]],S.Glass,0x282424)
  }
  // Spalled edges along the cracked bottom rail and a scrape across the panel.
  g.panel([[-.452,.816],[-.373,.693],[-.369,.739],[-.306,.65],[-.376,.798],[-.372,.829]],
    .027,.003,S.Split,0xdab881)
  g.panel([[.078,-.036],[.258,-.133],[.164,-.069],[.329,-.112],[.157,-.048]],
    .057,.003,S.Split,0xcdb190)
  for (const dz of [-.83,-.023,.7]) {
    g.slat(-.452,.028,dz,.11,.046,.005,S.Brass,0x9c8b66,Math.PI*.5)
    const i=g.mark
    g.turned(0,0,0,[[.009,0],[.009,.11]],S.Brass,0xe8c083)
    g.pose(i,-.47,.027,dz-.055,0,0,Math.PI*.5)
    g.nail(-.44,.031,dz)
  }
}

function sash(g:Kit) {
  // One sash still carries its torn insect screen. Glass islands retain the
  // original muntin spacing with a thin, bright exposed edge.
  for(const x of [-.524,.524])
    g.slat(x,0,0,1.56,.066,.068,S.Trim,white,Math.PI*.5,0,0,x<0?-1:0)
  for(const z of [-.742,.006,.719])
    g.slat(0,0,z,1.038,z>0?.091:.069,.065,S.Trim,white,0,0,0,z>.5?-1:0)
  g.slat(-.02,.001,-.363,.71,.024,.032,S.Trim,white,1.536)
  g.slat(.048,.012,.39,.672,.023,.037,S.Trim,white,1.85,0,0,1)
  if(!g.low){
    for(const x of [-.478,.478])g.slat(x,.027,-.015,1.39,.017,.025,S.Trim,0xd6d1c3,Math.PI*.5)
    g.slat(.052,.039,0,.09,.046,.017,S.Iron,0xaaa79a)
    g.turned(.039,.045,0,[[.016,0],[.015,.017]],S.Brass,0xd9b16c)
    g.slat(.07,.066,0,.077,.018,.011,S.Iron,0xe1dcd4,-.33)
  }
  for(let i=0;i<4;i++){
    const x=i%2?-.49:.49,z=i<2?-.717:.686,s=x<0?1:-1,t=z<0?1:-1
    const a=g.r()*.24+.12
    g.panel([[x,z],[x+s*.465,z],[x+s*.466,z+t*.09],[x+s*.38,z+t*.074],
      [x+s*.3,z+t*a],[x+s*.26,z+t*.16],[x+s*.14,z+t*.52],
      [x+s*.121,z+t*.374],[x+s*.057,z+t*.45],[x,z+t*.625]],
      0,.006,S.Glass,0x8cb7bf,0,S.Glass,0xd9ffff)
  }
  const screen:Line[]=[[-.493,.042],[.498,.042],[.498,.701],[.205,.672],[.24,.483],
    [.194,.52],[.17,.236],[.093,.41],[.025,.227],[-.09,.2],[-.16,.29],
    [-.208,.275],[-.271,.42],[-.318,.38],[-.33,.64],[-.468,.704]]
  g.panel(screen,.013,.002,S.Screen,0x635f5b)
  for(let i=0;i<(g.low?3:7);i++){
    const [x,z]=screen[i+5]
    g.slat(x,.032,z+.03,.083+.087*g.r(),.002,.002,S.Iron,0x979892,1.4+g.r(),-.56)
  }
}

// Fragmented dry wall, slate courses and ragged shards of white paint.
function flake(g:Kit,x:number,y:number,z:number,w:number,d:number,mat:S,col:number,yaw:number,roll:number,pitch:number) {
  const path:Line[]=[]
  const n=g.low?5:7
  for(let j=0;j<n;j++){
    const a=(j+g.r()*.57)*tau/n
    path.push([w*Math.cos(a)*(.51+g.r()*.55),d*Math.sin(a)*(.72+g.r()*.28)])
  }
  const from=g.mark
  g.panel(path,0,mat===S.Slate?.017:.033,mat,col,0,mat===S.Slate?S.Pitch:S.Gypsum,mat===S.Slate?pitchColor:ivory)
  g.pose(from,x,y,z,yaw,roll,pitch)
}
const pitchColor=0x4d4542

function bed(g:Kit) {
  const r=g.r
  // Folded roofing paper, lath and backing board under the broken frame.
  // Two compressed pockets make a continuous dark base without a flat plinth.
  for(let j=0;j<2;j++){
    const n=g.low?7:11
    const center=j===0?-.53:.52
    let last:[number,number,number][]=[]
    for(let k=0;k<4;k++){
      const ring:[number,number,number][]=[]
      for(let i=0;i<n;i++){
        const a=-(i+.17*r())*tau/n
        const span=1.31*(.77+.38*r())*(1-k*.153)
        ring.push([center+Math.cos(a)*span,k===0?-.087:.016+.118*k+.122*(r()-.5),
          Math.sin(a)*span*.87+.16*j])
      }
      if(k)for(let i=0;i<n;i++){
        const next=(i+1)%n
        const mat=k===1?S.Pitch:k===2?S.Pine:i%3?S.Slate:S.Gypsum
        const tint=mat===S.Gypsum?0xd5cab9:mat===S.Pitch?0x776955:white
        g.quad(last[i],last[next],ring[next],ring[i],mat,tint,.41+.43*r())
      }
      last=ring
    }
    for(let i=0;i<n;i++)g.face(last[i],last[(i+1)%n],[center,.45,0],S.Pitch,0x94826d)
  }
  for(let i=0;i<(g.low?6:14);i++) {
    const a=i*2.4,d=.68+r()**.66*1.26
    const w=.18+r()*.59
    flake(g,d*Math.cos(a),.48-.205*d,d*Math.sin(a)*.67,
      w,w*(.54+.51*r()),i%3?S.Paper:S.Slate,chalk,a,(r()-.5)*.94,(r()-.5)*.83)
  }
  for(let i=0;i<(g.low?8:16);i++){
    const a=r()*tau,l=1.35+r()*2.29
    const z=(r()-.5)*1.52
    g.slat((r()-.5)*1.95,.103+i*(g.low?.06:.032)+Math.abs(z)*.042,z,l,.071+r()*.106,.057,
      i%4===1?S.Trim:S.Pine,i%3?white:0xbda997,a,(r()-.5)*Math.min(.78,.04+i*.067),(r()-.5)*1.66,i%2?-1:1,0)
  }
  // Loose chips of tapering end-grain, paper and grit around the footprint,
  // with their lowest edge embedded in the earth.
  for(let i=0;i<(g.low?17:50);i++) {
    const a=i*2.4,d=1.12+1.83*r()**1.46
    const x=d*Math.cos(a),z=d*.74*Math.sin(a)
    const w=.05+.29*r()**2,h=.034+r()*.118,b=.024+r()*.064
    const k=g.mark
    const stock=i%4===0?S.Split:i%4===1?S.Slate:i%4===2?S.Gypsum:S.Pine
    const col=i%4===2?0xdcd4c8:0xd6c5b0
    const top:[number,number,number]=[-w*.47,h,-b*.23]
    const base:[number,number,number]=[-w*.32,-.064,b*.58]
    const l:[number,number,number]=[-w,0,b],m:[number,number,number]=[-.61*w,.018,-b]
    const end:[number,number,number]=[w,.04,b*.48]
    g.face(m,l,top,stock,col);g.face(end,m,top,stock,col);g.face(l,end,top,stock,col)
    g.face(l,m,base,stock,col,.56);g.face(m,end,base,stock,col,.56);g.face(end,l,base,stock,col,.56)
    g.pose(k,x,Math.max(0,1.55-d)*.25,z,a+r()*3)
  }
}

// One section of a shattered porch, including an entire piece of milled
// clapboard still held together by two studs, and part of a picket fence.
function porch(g:Kit) {
  bed(g)
  const n=g.mark
  for(const x of [-.67,.025,.611])g.slat(x,0,.03,1.71,.092,.09,S.Pine,white,Math.PI*.5,0,0,-1)
  const rows=g.low?5:8
  for(let j=0;j<rows;j++) {
    const z=.51-.138*j,x=.147-g.r()*.22
    g.slat(x,.063,z,1.77+g.r()*.98,.169,.021,S.Siding,white,0,0,.133,j%3?-1:1,.001)
    g.nail(.612,.08,z)
    g.nail(.03,.08,z)
  }
  g.pose(n,-.62,.55,-.22,-.41,.26,.48)
  const k=g.mark
  for(const z of [-.294,.288])g.slat(0,0,z,1.94,.077,.045,S.Trim,0xd2ccbd,.02,0,0,1)
  for(let j=0;j<(g.low?7:10);j++){
    const x=.17*j-.77,z=g.r()*.3
    const from=g.mark
    const h=g.r()>.34?.54:.17+z
    g.panel([[-.054,.467],[-.054,-h],[0,-h-.096],[.054,-h],[.054,.453],
      [.023,.412],[-.008,.498],[-.021,.422]],.032,.023,S.Trim,white,g.low?0:.002,S.Split,0xe5c89e,.001)
    g.nail(0,.043,.288)
    g.pose(from,x,0,.01,Math.sin(j*22)*.054,0,j===4?.27:0)
  }
  g.pose(k,.86,.565,.68,1.24,.52,-.33)
  g.skin(k)
}

// Roof truss with a sheared king post and galvanized connector plate.
// Fragments of shingles overlap the torn underlayment on the surviving rake.
function truss(g:Kit) {
  bed(g)
  const n=g.mark
  for(const z of [-.625,.552]){
    g.slat(0,0,z,3.69,.069,.181,S.Pine,white,0,.013,0,1)
    g.slat(-.962,.443,z,2.47,.072,.183,S.Pine,white,0,.469,0,-1)
    g.slat(.552,.593,z,1.52,.086,.16,S.Pine,white,0,-.487,0,1)
    g.slat(-.047,.424,z,1,.07,.108,S.Pine,0xdac5a8,0,1.522)
    g.slat(-.45,.23,z-.025,.961,.06,.073,S.Pine,0xebd4b2,0,-.609,0,1)
    g.slat(0,.887,z+.049,.36,.18,.014,S.Iron,0x898481,0,0,Math.PI*.5)
  }
  const k=g.mark
  for(const z of [-.53,-.187,.189,.514])
    g.slat(-.06,0,z,1.46+g.r()*.82,.32,.046,S.Pine,white,0,0,0,-1,0)
  g.panel([[-.91,-.6],[.81,-.64],[.878,.473],[.39,.45],[.21,.31],[-.19,.44],[-.53,.414],
    [-.67,.583],[-.902,.057],[-.589,-.106],[-.841,-.29]],.035,.017,S.Pitch,pitch)
  for(let j=0;j<7;j++){
    for(let i=0;i<4;i++){
      const x=-.71+j*.218,z=-.497+i*.325+(j%2)*.08
      if(i===3&&j>=3||i===2&&j===3||(i===0||j===0)&&g.r()<.48)continue
      const a=g.mark
      const broken=i===0||j<2||i===3
      const tear=broken?.16*g.r():0
      const path:Line[]=[[-.14+tear,-.149],[.149,-.154],[.148,.148],[-.125,.144]]
      if(!g.low)path.push([-.154+tear*.25,.117],[-.128+tear,.088],[-.158+tear*.67,.042])
      g.panel(path,0,.016,S.Slate,g.r()>.48?ivory:0xd8ccbd)
      g.pose(a,x,.062,z,broken?.15*(g.r()-.5):0,broken?-.19*g.r():-.066,broken?.18*g.r():0)
    }
  }
  for(let j=0;j<4;j++)g.nail(.34*j-.64,.071,-.21)
  g.slat(.022,.064,.42,.76,.12,.018,S.Pitch,0x85796b,.19,-.16,.68,1,0)
  g.slat(.094,.105,.364,.45,.047,.019,S.Pine,0xa98868,.39,.12,.54,1,0)
  g.pose(k,-.979,.58,-.012,0,.466,0)
  g.skin(k)
  g.pose(n,.116,.495,-.145,-.26,.21,-.23)
}

export function makePart(part:Part,low:boolean) {
  const g=new Kit(low,0x335277+types.indexOf(part)*131)
  const build={stud,sheet,door,sash,porch,truss}
  build[part](g)
  return g.finish(part,part!=='stud'&&part!=='sheet')
}
