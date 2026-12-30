import { Coachwork, Finish, alloy, black, glass, lamps, metal, navy, red, rubber, yellow } from './coachwork'
import { fleet } from './simulation'
import type { Model } from './simulation'
import { lightbar } from './passenger'
import { axleLip, cab as sculptCab, coachInterior, shellBand } from './equipment'

const white=0xffffff, body=Finish.Body, shiny=Finish.Metal, orange=0xf38a27, blue=0x145496

function bus(g:Coachwork,w:number,l:number,h:number,r:number) {
  const nose=g.ring(0.282,w*0.988,-l+0.04,l-0.053,0.149)
  const waist=g.ring(1.276,w,-l,l,0.141)
  const upper=g.ring(2.638,w,-l,l-0.132,0.148)
  const roof=g.ring(h-0.183,w*0.984,-l+0.106,l-0.168,0.152)
  const crown=g.ring(h-0.096,w*0.897,-l+0.147,l-0.24,0.151)
  g.link(nose,waist,white,body)
  g.face(nose,black,Finish.Matte,true)
  if (g.detail===0) {
    shellBand(g,[1.276,w,-l,l,.141],[2.638,w,-l,l-.132,.148],glass,Finish.Glaze)
    coachInterior(g,w,l)
  } else g.link(waist,upper,glass,Finish.Window)
  g.link(upper,roof,white,body)
  g.link(roof,crown,white,body)
  g.face(crown,white,body)
  // Both sides have divided smoked panoramic windows with rubber gaskets.
  for (const s of [-1,1]) {
    g.side(s*(w+0.007),1.148,0,l*2-0.33,0.244,blue,Finish.Enamel)
    g.side(s*(w+0.008),0.967,0,l*2-0.33,0.072,navy)
    g.side(s*(w+0.008),2.597,-0.042,l*2-0.434,0.086,black)
    for (let i=-4;i<=4;i++) {
      g.side(s*(w+0.006),1.961,i*1.212,0.116,1.36,rubber)
    }
    if (g.detail!==0) continue
    g.side(s*(w+0.008),2.325,0,l*2-0.445,0.039,metal)
    g.side(s*(w+0.01),1.318,0,l*2-0.359,0.086,rubber)
    g.side(s*(w+0.003),0.362,0,4.863,0.115,rubber)
    g.side(s*(w+0.004),0.587,-4.779,1.543,0.471,0x7d858b)
    for (let j=0;j<6;j++) g.side(s*(w+0.009),0.411+j*0.068,-4.779,1.47,0.023,black)
    g.label(7,(u,v)=>[s*(w+.017),1.15+(v-.5)*.15,2.454-s*(u-.5)*1.952])
    g.text('side',s*(w+0.016),1.151,-4.877,'4528',0.526,0.117,white)
    for (let z=-5.5;z<5.63;z+=1.83) g.side(s*(w+0.018),0.476,z,0.083,0.045,yellow,Finish.Amber)
    g.box(s*(w+0.113),2.342,l-0.154,0.358,0.046,0.051,black)
  }
  // Curb-side two-leaf doors, individually outlined.
  for (const z of [-1.394,4.914]) {
    g.side(-w-0.017,1.435,z,1.303,2.316,rubber)
    for (const s of [-1,1]) {
      g.side(-w-0.022,1.57,z+s*0.31,0.532,1.82,glass,Finish.Window)
      if (g.detail===0) {
        g.side(-w-0.025,1.103,z+s*0.31,0.539,0.081,rubber)
        g.side(-w-0.024,1.496,z+s*0.033,0.021,2.067,alloy,shiny)
      }
    }
  }
  g.box(0,h-0.018,-3.016,1.82,0.242,3.44,0xc2ced0)
  g.box(0,h-0.06,1.518,1.424,0.184,1.417,0xcdd4d6)
  g.box(0,0.382,l-0.045,w*1.876,0.248,0.189,rubber)
  g.box(0,0.383,-l+0.056,w*1.868,0.245,0.204,rubber)
  g.end(0,1.139,l+0.004,w*1.762,0.238,blue)
  g.end(0,2.81,l-0.122,w*1.672,0.31,black)
  if (g.detail===0) {
    g.text('end',0,2.81,l-0.112,'M15 DOWNTOWN',1.884,0.186,orange,Finish.Sign)
    g.text('end',0,1.157,l+0.012,'4528',0.438,0.104,white)
    for (let j=0;j<12;j++) g.box(0,h+0.105,-4.21+j*0.217,1.48,0.024,0.061,metal)
    g.box(0,1.971,l-0.051,0.043,1.335,0.092,black)
    g.end(0,1.841,-l-0.011,w*1.72,0.775,metal)
    for (let j=0;j<9;j++) g.end(0,1.545+j*0.074,-l-0.017,w*1.68,0.029,black)
    g.plate(0.568,l+0.094)
    g.plate(0.594,-l-0.052)
  }
  for (const z of [-3.225,3.468]) {
    for (const s of [-1,1]) g.disc(s*(w+0.013),r+.054,z,r+.04,rubber)
    if(g.detail===0) axleLip(g,w+.014,z,r)
    g.wheels(w+0.064,r,z,true)
  }
  lamps(g,w,l,0.739,0.18,true)
  lamps(g,w,-l,0.896,0.302,true)
}

function van(g:Coachwork,w:number,l:number,h:number,r:number,ambulance:boolean) {
  const split=l-(ambulance?2.29:2.19), boxL=split+l-0.126, boxZ=split-boxL*0.5
  const cab=w*0.882, y=ambulance?2.237:2.593
  if(g.detail===0) sculptCab(g,cab,l,y,split,ambulance)
  else {
    const cabBase=g.ring(0.382,cab*0.913,split+0.06,l-0.079,0.126)
    const sill=g.ring(1.361,cab,split+0.052,l-0.021,0.123)
    const brow=g.ring(y-0.137,cab*0.938,split+0.126,l-(ambulance?0.825:0.415),0.117)
    const roof=g.ring(y,cab*0.844,split+0.178,l-(ambulance?0.902:0.506),0.128)
    g.face(cabBase,black,Finish.Matte,true)
    g.link(cabBase,sill,white,body)
    g.link(sill,brow,glass,Finish.Window)
    g.link(brow,roof,white,body)
    g.face(roof,white,body)
  }
  g.box(0,0.638,-0.235,w*1.434,0.419,2*l-1.02,rubber)
  if (g.detail!==0) g.box(0,0.526,l-0.032,cab*1.949,0.311,0.19,metal,shiny)
  g.box(0,0.411,-l+0.082,w*1.82,0.132,0.179,metal,shiny)
  if (g.detail!==0) g.box(0,0.999,l-0.076,cab*0.922,0.482,0.151,black)
  const base=ambulance?0.373:1.021
  const cargo=g.ring(base,w,-l+0.094,split,0.071)
  const upper=g.ring(h-0.067,w,-l+0.094,split,0.071)
  const lid=g.ring(h,w-0.051,-l+0.144,split-0.042,0.061)
  g.link(cargo,upper,ambulance?white:0xe4e7df,Finish.Enamel)
  g.link(upper,lid,alloy,shiny)
  g.face(lid,0xd3d8d6,Finish.Enamel)
  g.face(cargo,metal,Finish.Matte,true)
  for (const z of [-l*0.56,l-0.939]) {
    const span=z>0?cab:w
    for (const s of [-1,1]) g.disc(s*(span+0.004),r+.054,z,r+.04,rubber)
    if(g.detail===0)axleLip(g,span+.008,z,r)
    g.wheels(span+.069,r,z,true)
  }
  for (const s of [-1,1]) {
    const x=s*(w+0.004)
    if (ambulance) {
      g.side(x,1.322,boxZ,boxL-0.159,0.331,red,Finish.Enamel)
      g.side(x,1.093,boxZ,boxL-0.159,0.052,red,Finish.Enamel)
      g.box(s*0.679,h-0.193,split+0.021,0.489,0.181,0.063,s>0?red:blue,s>0?Finish.Red:Finish.Blue)
      g.box(s*0.674,h-0.191,-l+0.074,0.487,0.187,0.072,red,Finish.Red)
      if (g.detail===0) {
        g.label(6,(u,v)=>[s*(w+.008),1.317+(v-.5)*.227,boxZ-s*(u-.5)*2.162])
        g.side(x,2.051,boxZ,0.763,0.237,blue)
        g.side(x,2.051,boxZ,0.236,0.766,blue)
        for (const end of [split-0.347,-l+0.451])
          g.side(x,2.591,end,0.446,0.145,red,Finish.Red)
        g.end(s*0.484,1.976,-l+0.084,0.596,0.721,glass,Finish.Window)
      }
    } else {
      g.side(x,1.523,boxZ,boxL-0.156,0.443,white,body)
      g.side(x,1.22,boxZ,boxL-0.156,0.06,metal,shiny)
      if (g.detail===0) {
        g.label(5,(u,v)=>[s*(w+.009),2.35+(v-.5)*.409,boxZ-s*(u-.5)*3.251])
        g.side(x,2.02,boxZ,3.148,0.063,orange)
        for (const z of [split-0.114,-l+0.211]) g.side(x,2.173,z,0.057,2.304,alloy,shiny)
      }
    }
    if (g.detail===0) {
      for(const edge of [base+.021,h-.081]) {
        g.box(s*w,edge,boxZ,.022,.047,boxL-.123,alloy,Finish.Chrome)
        for(let i=0;i<=12;i++){
          const d=boxZ+(i/12-.5)*(boxL-.237)
          g.side(s*(w+.016),edge,d,.019,.023,metal)
        }
      }
      if (!ambulance) {
        g.round(s*(w-.314),.623,.201,.442,.495,1.421,0x7e868b,Finish.Metal,.781)
        for(const z of [-.283,.692]) g.box(s*(w-.084),.623,z,.061,.453,.061,metal)
        g.box(s*(w-.036),.687,-l+.466,.062,.634,.572,rubber)
        for(let i=0;i<10;i++)g.side(s*(w+.014),1.096,boxZ+(i/9-.5)*(boxL-.412),.231,.038,i%2?red:white,Finish.Enamel)
      } else {
        for(const z of [split-.158,split-.867,-l+.806]){
          g.side(s*(w+.01),.736,z,.016,.573,metal)
          g.side(s*(w+.011),.899,z-.151,.169,.055,0x4c4e53,Finish.Chrome)
        }
      }
      g.box(s*(w-0.206),1.677,-l+0.059,0.037,1.827,0.052,metal,shiny)
      g.box(s*0.105,1.373,-l+0.069,0.159,0.081,0.082,rubber)
      if (!ambulance && s===1) {
        for (let j=0;j<10;j++) g.end(0,1.139+j*0.212,-l+0.088,w*1.516,0.014,0x8d999b)
      }
    }
  }
  if (ambulance) lightbar(g,y,split+0.984,1.483)
  for (const x of [-0.812,-0.217,0,0.217,0.812]) g.end(x,h-0.122,-l+0.046,0.092,0.06,red,Finish.Tail)
  if (g.detail===0) {
    g.plate(0.632,-l+0.022)
    g.box(0,h*0.533+0.274,-l+0.081,0.018,h-0.768,0.038,metal)
  }
  if (g.detail!==0) lamps(g,cab,l-0.011,0.914,0.163,true)
  lamps(g,w,-l+0.031,0.697,0.161,true)
}

export function commercial(model:Model,detail:0|1|2) {
  const {w:width,h,l:length,tire:r}=fleet[model]
  const g=new Coachwork(h,detail)
  const w=width/2,l=length/2
  if (detail===2) {
    g.box(0,h*.522,0,w*2,h*.914,length,0xd4d8d9)
    g.end(0,h*0.646,l+0.005,w*1.91,h*0.303,glass,Finish.Window)
    lamps(g,w,l+0.01,h*0.293,0.255,true)
    lamps(g,w,-l-0.01,h*0.36,0.269,true)
  } else if (model==='bus') bus(g,w,l,h,r)
  else van(g,w,l,h,r,model==='ambulance')
  if (detail!==0 && model==='truck') {
    g.option=32
    const z=detail===1 ? l-2.135 : l*0.634
    for (const s of [-1,1]) {
      if(detail===2)g.face([[0,h,.71],[s*.91,h,.71],[s*.91,h,.36],[0,h,.36]],s>0?red:blue,s>0?Finish.Red:Finish.Blue,s<0)
      else g.box(s*0.5,h-0.007,z,0.77,0.236,0.242,s>0?red:blue,s>0?Finish.Red:Finish.Blue)
      g.side(s*(w+0.008),h*0.477,-0.332,l*1.394,0.384,red,Finish.Enamel)
    }
  }
  return g.build()
}
