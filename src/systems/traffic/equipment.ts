import { lerp } from '../../core/math'
import { Coachwork, Finish, alloy, black, glass, metal, rubber, yellow, type P } from './coachwork'

type Slice=[height:number,width:number,back:number,nose:number,radius:number]
const white=0xffffff,chrome=Finish.Chrome,body=Finish.Body

/** Four straight panels joined by radiused corners, sharing the lighting normals. */
export function shellBand(g:Coachwork,a:Slice,b:Slice,color:number,finish:Finish) {
  const ring=(t:number,k:Slice):P=>{
    const step=Math.round(t*24), i=Math.floor(step/6), j=step%6
    const [y,w,rear,front,r]=k
    const theta=(i+j/5)*Math.PI/2
    return [(i===0||i===1 ? w-r:r-w)+Math.sin(theta)*r, y,
      (i===0||i===3?front-r:rear+r)+Math.cos(theta)*r]
  }
  g.patch(24,1,(u,v)=>ring(u,v===0?a:b),color,finish,false,true)
}

export function axleLip(g:Coachwork,w:number,z:number,r:number) {
  for(const s of [-1,1]) {
    g.patch(24,3,(u,v)=>{
      const angle=(u*1.237-.115)*Math.PI
      const radius=r+.037+.054*v
      return [s*(w+.014+.033*Math.sin(v*Math.PI)),r+radius*Math.sin(angle),z+radius*Math.cos(angle)]
    },0x313235,Finish.Matte,s<0)
    g.box(s*(w-.122),.352,z-r-.103,.274,.452,.043,rubber)
  }
}

export function cab(g:Coachwork,w:number,l:number,y:number,split:number,ambulance:boolean) {
  const out=l-(ambulance?.754:.32)
  const a:Slice=[.343,w*.953,split+.079,l-.096,.153]
  const b:Slice=[.722,w,split+.028,l-.021,.232]
  const c:Slice=[1.204,w,split+.028,l-.048,.215]
  const d:Slice=[1.328,w*.985,split+.052,l-(ambulance?.389:.079),.209]
  const e:Slice=[y-.167,w*.931,split+.09,out,.194]
  const top:Slice=[y-.048,w*.91,split+.124,out-.063,.153]
  const last:Slice=[y,w*.844,split+.147,out-.108,.147]
  shellBand(g,a,b,white,body)
  shellBand(g,b,c,white,body)
  shellBand(g,c,d,white,body)
  shellBand(g,d,e,glass,Finish.Glaze)
  shellBand(g,e,top,white,body)
  shellBand(g,top,last,white,body)
  g.round(0,y-.038,(out+split)*.5,w*1.75,.126,out-split-.209,white,body,.33,24)
  if(!ambulance) {
    // Aerodynamic fairing between cab and tall cargo roof.
    g.patch(16,9,(u,v)=>{
      const a=u*2-1, shoulder=1-.121*a**8
      return [a*w*.875, y-.068+.726*Math.sin(v*1.423)*shoulder, lerp(out-.235,split+.045,v)]
    },0xe4e7e7,Finish.Enamel)
    for(const s of [-1,1])g.patch(9,1,(u,v)=>[s*w*.875, y-.068+v*.638*Math.sin(u*1.423),
      lerp(out-.235,split+.045,u)],0xdfe3e2,Finish.Enamel,s<0)
  }
  g.box(0,1.21,split+.11,w*1.716,1.754,.138,rubber,Finish.Cabin)
  g.round(0,1.353,d[3]-.332,w*1.729,.179,.466,0x232629,Finish.Cabin,.47)
  g.round(.504,1.483,d[3]-.568,.439,.338,.072,0x1b1e20,Finish.Cabin,.91,10)
  const headY=ambulance?1.848:1.981
  g.round(.495,headY-.291,split+.566,.452,.443,.297,0x39465a,Finish.Cabin,.76)
  g.round(.495,headY,split+.568,.178,.237,.209,0xaa7959,Finish.Cabin,.88)
  g.round(.495,headY+.057,split+.531,.185,.149,.207,0x322a27,Finish.Cabin,.76)
  for(const s of [-1,1]) {
    g.rod([.495+s*.183,headY-.247,split+.641],[.504+s*.146,1.535,d[3]-.585],.051,0x374454,Finish.Cabin,8)
  }
  for (const s of [-1,1]) {
    g.round(s*.479,1.385,split+.336,.526,.673,.221,0x3b4043,Finish.Cabin,.55)
    g.round(s*.479,1.81,split+.348,.292,.249,.177,0x303135,Finish.Cabin,.5)
    g.rod([s*(d[1]-.104),1.293,d[3]-.046],[s*(e[1]-.088),e[0]+.021,out-.057],.105,white,body,10)
    g.rod([s*(d[1]-.01),1.277,split+.344],[s*e[1],e[0]+.03,split+.33],.105,white,body,8)
    g.rod([s*(d[1]-.25),1.326,d[3]+.023],[s*(e[1]-.235),e[0],out+.013],.027,black)
    const wiper=(a:number,t:number):P=>[s*a,1.328+t*(e[0]-d[0]),lerp(d[3],out,t)+.027]
    g.rod(wiper(.063,.088),wiper(.721,.177),.011,rubber)
    g.rod(wiper(.601,.024),wiper(.371,.132),.016,black)
    g.rod([s*w,1.674,d[3]-.339],[s*(w+.253),1.674,d[3]-.394],.032,black)
    g.round(s*(w+.251),1.738,d[3]-.416,.218,.436,.156,rubber,Finish.Matte,.446)
    g.round(s*(w+.251),1.763,d[3]-.489,.178,.299,.032,0xb5c3c8,chrome,.431)
    g.round(s*(w+.256),1.616,d[3]-.342,.158,.041,.022,yellow,Finish.Amber,.56,8)
    g.side(s*(w+.002),.871,split+.264,.013,.679,rubber)
    g.round(s*(w+.009),1.172,split+.465,.041,.064,.223,rubber,Finish.Matte,.37,8)
    g.round(s*(w+.059),.427,split+.397,.186,.078,.66,metal,chrome,.39,8)
    for (let i=0;i<4;i++) g.side(s*(w+.151),.428,split+.229+.114*i,.055,.033,rubber)
    g.round(s*.604,1.062,l-.045,.428,.213,.089,0x3b3c3d,Finish.Lens,.453)
    for(const j of [.536,.698])g.round(s*j,1.075,l+.006,.094,.09,.049,0xced5dc,Finish.Head,.84,8)
    g.round(s*.667,.776,l+.005,.273,.041,.042,alloy,chrome,.4,8)
  }
  for(let i=-2;i<=2;i++) g.round(i*.324,y-.09,out-.001,.107,.039,.046,yellow,Finish.Amber,.59,8)
  g.round(0,.526,l-.037,1.934*w,.323,.257,0x525a5e,chrome,.36,20)
  g.round(0,.535,l+.089,.388,.196,.042,black,Finish.Matte,.36,10)
  g.round(0,.954,l-.041,w*.932,.464,.146,black,Finish.Matte,.293,16)
  for(let i=0;i<6;i++)g.box(0,.789+i*.065,l+.041,w*.844,.019,.027,0x9ca6ac,chrome)
  g.round(0,.98,l+.073,.171,.131,.053,0x7a858b,chrome,.668,10)
  // Two independent grille openings, a pressed-steel sill, and the black
  // gasket joining the cab skin to the bonded glass. These are modelled up
  // close so chrome speculars travel with the camera across each contour.
  g.round(0,.674,l+.054,w*1.811,.048,.1,rubber,Finish.Matte,.285,20)
  g.round(0,.352,l+.051,w*1.675,.057,.105,black,Finish.Matte,.308,22)
  g.round(0,1.226,d[3]+.022,w*1.735,.128,.061,0x2c3131,Finish.Matte,.32,20)
  g.round(0,1.271,d[3]+.042,w*1.77,.026,.052,alloy,chrome,.279,20)
  for(let i=-9;i<=9;i++)g.box(i*w*.0817,1.213,d[3]+.055,.021,.063,.01,black)
  for(const t of [.018,.955]){
    const nose=lerp(d[3],out,t)
    const height=lerp(d[0],e[0],t)
    g.rod([-w*.788,height,nose+.012],[w*.788,height,nose+.012],.038,rubber)
  }
  g.round(0,e[0]-.024,out+.026,1.68*w,.137,.134,0x27292b,Finish.Matte,.36,18)
  g.round(0,e[0]+.017,out+.093,1.69*w,.028,.077,alloy,chrome,.46,18)
  for(const s of [-1,1]){
    const gap=s*w*.515
    // Inset bumper fogs and a reflector behind the headlamp lens.
    g.round(s*w*.651,.519,l+.086,w*.416,.161,.073,0x171c1e,Finish.Matte,.317,14)
    g.round(s*w*.711,.524,l+.119,.121,.121,.049,metal,Finish.Chrome,.92,12)
    g.round(s*w*.711,.524,l+.14,.092,.092,.029,0x7c8889,Finish.Lens,.92,12)
    g.round(s*w*.797,.966,l-.021,.077,.28,.069,0xdf7f29,Finish.Amber,.481,10)
    for(let i=0;i<3;i++)g.box(s*w*.55,.47+i*.045,l+.12,.127,.011,.024,metal)
    g.rod([gap,.727,l+.034],[gap,1.161,l+.034],.022,alloy,chrome,8)
    g.round(s*w*.773,2.041,d[3]-.347,.197,.042,.076,black,Finish.Matte,.4)
    for(let j=0;j<3;j++)g.round(s*(.094+j*.11),1.005,l+.058,.029,.033,.031,0x888781,chrome,.8,6)
    const x=s*(w+.233)
    g.rod([s*w*.923,2.13,d[3]-.427],[x,1.969,d[3]-.434],.023,rubber)
    g.rod([x,1.965,d[3]-.434],[x,1.497,d[3]-.434],.024,metal)
    g.rod([s*w*.962,1.487,d[3]-.43],[x,1.493,d[3]-.43],.023,rubber)
    g.round(s*w*.737,1.37,d[3]+.018,.079,.064,.039,black,Finish.Matte,.81,8)
    for(const t of [.53,.68,.83])g.side(s*(w+0.005),1.077,split+t,.011,.081,0x212427)
  }
  g.plate(.539,l+.114)
}

export function coachInterior(g:Coachwork,w:number,l:number) {
  const cloth=Finish.Cabin
  g.box(0,1.235,0,2*w-.09,.081,l*2-.173,0x343639,cloth)
  g.box(0,2.657,0,2*w-.108,.107,l*2-.189,0x323538,cloth)
  g.box(0,1.969,-l+.079,w*1.85,1.354,.075,rubber,cloth)
  for(const s of [-1,1]){
    const x=s*.697
    for(let i=0;i<8;i++){
      const z=3.56-i*1.13
      if(s<0 && i===4) continue
      g.round(x,1.463,z,.839,.514,.147,0x315a79,cloth,.414,8)
      g.rod([x,1.697,z],[x,1.799,z],.029,alloy,chrome)
      g.rod([x-.233,1.799,z],[x+.233,1.799,z],.017,alloy,chrome)
      if(i%3===0)g.rod([s*.349,1.238,z],[s*.349,2.645,z],.024,0xf3b420,Finish.Enamel)
    }
    g.rod([x,2.378,4.196],[x,2.378,-4.593],.024,alloy,chrome)
    for(const z of [-2.03,-.72,4.29,5.424])g.rod([s*1.022,1.233,z],[s*1.022,2.609,z],.019,0xe9bb3c,Finish.Enamel)
    g.rod([.072*s,1.403,l+.012],[.848*s,1.566,l-.01],.013,black)
    g.rod([.365*s,1.469,l+.014],[.853*s,1.231,l+.021],.016,black)
    g.round(s*(w+.275),2.135,l-.173,.178,.419,.139,rubber,Finish.Matte,.36)
    g.round(s*(w+.275),2.151,l-.235,.16,.356,.036,alloy,chrome,.42)
    g.round(s*.903,.676,l-.034,.404,.271,.134,0x2e3439,Finish.Lens,.397)
    g.round(s*.751,.614,l+.029,.111,.105,.035,alloy,chrome,.91)
    g.round(s*.751,.614,l+.043,.075,.069,.023,0xe4e4e4,Finish.Head,.87)
    for(let j=0;j<5;j++)g.side(s*(w+.013),.682,-2.233+j*1.109,.016,.493,metal)
    for(let j=0;j<9;j++)g.side(s*(w+.014),.875,-4.667+j*1.167,.116,.032,alloy,chrome)
    g.round(s*.983,2.989,l-.15,.163,.043,.057,yellow,Finish.Amber,.41,8)
  }
  g.box(.666,1.337,l-.415,.913,.288,.41,0x222326,cloth)
  g.round(.621,1.638,l-1.061,.486,.779,.228,0x272c35,cloth,.493)
  g.round(.61,1.762,l-.904,.496,.461,.353,0x364c62,cloth,.93)
  g.round(.61,2.073,l-.904,.196,.259,.214,0xb59177,cloth,.9)
  g.round(.61,2.156,l-.92,.211,.13,.222,0x322f2c,cloth,.89)
  g.round(0,.346,l-.039,2*w-.076,.237,.248,0x373a3d,Finish.Matte,.366,20)
}
