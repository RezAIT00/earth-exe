import { Frame, Finish as F, Part, Show, axle, bb, crank, front, rear, tau, wheel, type P } from './builder'

const silver = 0xc2c3be, steel = 0x6a7378, black = 0x202426, rubber = 0x242324
const v = (x:number,y:number,z:number):P => [x,y,z]
const rim = (x:number,z:number,r:number,a:number) => v(x,wheel+r*Math.cos(a),z+r*Math.sin(a))

function wheels(g:Frame) {
  const fine = g.detail, steps = fine ? 64 : 28
  for (const z of [rear,front]) {
    const back = z===rear
    g.part = back ? Part.Back : Part.Front
    g.coat(rubber,F.Tyre)
    g.ring([0,wheel,z],.325,.019,.018,steps,fine?12:6)
    g.coat(0x41474a,F.Chrome)
    g.ring([0,wheel,z],.296,.014,.012,steps,6)
    for (const k of [-1,1]) {
      if (fine) {
        g.coat(0x787874,F.Chrome)
        g.ring([k*.0107,wheel,z],.300,.006,.0014,steps,4)
        g.coat(0x4f4b42,F.Sidewall)
        g.ring([k*.0167,wheel,z],.322,.007,.0011,steps,6)
        g.coat(0xccc3a5,F.Decal)
        g.ring([k*.018,wheel,z],.317,.0009,.0007,steps,4)
        // Small manufacturer bands on each side of the tyre.
        for (const a of [.46,3.89]) g.ring([k*.0189,wheel,z],.324,.002,.0005,6,4,a,a+.17)
      }
      g.coat(silver,F.Chrome)
      const x = k*(back && k<0 ? .024 : .033)
      g.tube([x-.004,wheel,z],[x+.004,wheel,z],.028,fine?16:8,.028,true)
      g.tube([k*.046,wheel,z],[k*.069,wheel,z],.011,6,.011,true)
      if (!fine) continue
      // Disc brake, punched carrier, floating rotor and forged caliper.
      if (k===1) {
        g.coat(0x989d9a,F.Chrome)
        g.ring([.045,wheel,z],.072,.0075,.0018,36,6)
        for (let i=0;i<6;i++) {
          const a=tau*i/6
          g.tube(rim(.045,z,.016,a),rim(.045,z,.069,a+.55),.006,5,.004)
        }
      }
      g.coat(0x7d8587,F.Chrome)
      for (let i=0;i<14;i++) {
        // Cross-lace the spokes in pairs on opposite sides of the hub.
        const a = (i*2+(k>0?1:0))*tau/28
        const q = rim(x,z,.023,a+(i%2?1:-1)*1.25), p=rim(k*.002,z,.288,a)
        g.tube(q,p,.00145,4)
        g.coat(0xb8b7aa,F.Chrome)
        g.tube(rim(k*.003,z,.272,a),p,.0026,5)
        g.coat(0x7d8587,F.Chrome)
      }
    }
    if (!fine) {
      g.coat(0x878d91,F.Chrome)
      for (let i=0;i<14;i++) g.tube([0,wheel,z],rim(0,z,.288,i*tau/14),.0025,3)
    }
    g.coat(steel,F.Chrome)
    g.tube([-.056,wheel,z],[.056,wheel,z],.016,12)
    if (fine) {
      g.coat(black,F.Grip)
      g.tube([0,wheel-.282,z],[0,wheel-.249,z],.0038,6,.003,true)
      g.coat(0xf49b23,F.Amber)
      const a = back?2.25:-1.1
      g.ring([0,wheel,z],.217,.009,.004,9,6,a,a+.305)
      g.part=Part.Fixed
      g.coat(0x272e33)
      g.tube([.046,.391,z-.055],[.046,.42,z-.014],.017,7,.012,true)
    }
    g.part=Part.Fixed
    g.show=Show.City
    g.coat(0x838680,F.Chrome)
    g.ring([0,wheel,z],.36,.005,.025,fine?40:16,8,back?-1.83:-1.95,back?1.84:.98)
    for(const k of [-1,1]) g.tube([k*.059,wheel,z],rim(k*.018,z,.357,back?-1.52:-1.8),.0036,4)
    g.show=Show.All
  }
}

function drivetrain(g:Frame) {
  const fine=g.detail
  g.coat(0x3a3e40,F.Chrome)
  g.tube([-.071,axle,bb],[.071,axle,bb],.027,12,.027,true)
  g.tube([-.051,wheel,rear],[-.024,wheel,rear],.031,14)
  if (fine) for (let i=0;i<6;i++) {
    g.coat(i%2?0x55595e:0x8e908d,F.Chrome)
    const x=-.05+.004*i
    g.tube([x,wheel,rear],[x+.002,wheel,rear],.033+i*.005,18,.033+i*.005,true)
  }
  g.coat(0x505155,F.Chrome)
  // The two chain runs are tangent to the ring and the selected rear sprocket.
  const a:P=[-.054,wheel+.035,rear], b:P=[-.054,axle+.087,bb]
  const c:P=[-.054,axle-.087,bb], d:P=[-.054,wheel-.035,rear]
  for(const [u,w] of [[a,b],[c,d]]) {
    g.tube(u,w,.0049,5)
    if (!fine) continue
    g.coat(0xa4a29b,F.Chrome)
    for(let j=0;j<17;j++) {
      const p = (t:number):P=>[-.058,u[1]+(w[1]-u[1])*t,u[2]+(w[2]-u[2])*t]
      g.tube(p(j/17),p((j+.56)/17),.0036,4)
    }
    g.coat(0x505155,F.Chrome)
  }
  g.ring([-.054,wheel,rear],.035,.0048,.005,13,5,-Math.PI,0)
  g.part=Part.Crank
  g.coat(0x2e3134,F.Chrome)
  g.ring([-.054,axle,bb],.081,.009,.005,36,6)
  if (fine) {
    g.coat(0x999d9b,F.Chrome)
    g.ring([-.058,axle,bb],.088,.003,.002,48,4)
  }
  for(let i=0;i<5;i++) {
    const a=tau*i/5, y=axle+.079*Math.cos(a), z=bb+.079*Math.sin(a)
    g.coat(0x404546,F.Chrome)
    g.tube([-.054,axle,bb],[-.054,y,z],.012,5,.007)
    if (fine) {
      g.coat(silver,F.Chrome)
      g.tube([-.061,y,z],[-.065,y,z],.0045,6,.0045,true)
    }
  }
  for (const k of [-1,1]) {
    const h=axle+k*crank
    g.part=Part.Crank
    g.coat(0x4a5052,F.Chrome)
    g.tube([k*.068,axle,bb],[k*.079,h,bb],.016,8,.010,true)
    g.coat(silver,F.Chrome)
    g.tube([k*.078,h,bb],[k*.18,h,bb],.007,7,.006,true)
    g.part=k===1?Part.LeftPedal:Part.RightPedal
    for (const t of [-1,1]) {
      g.coat(black,F.Grip)
      g.tube([k*.088,h,bb+t*.043],[k*.184,h,bb+t*.043],.011,6,.011,true)
      g.tube([k*(.136+t*.045),h,bb-.044],[k*(.136+t*.045),h,bb+.044],.008,5)
      if (fine) {
        g.coat(0xf6a634,F.Amber)
        g.tube([k*.102,h,bb+t*.052],[k*.173,h,bb+t*.052],.004,5)
      }
    }
  }
  g.part=Part.Fixed
}

function chassis(g:Frame) {
  const fine=g.detail
  const hub:P=[0,axle,bb], seat:P=[0,.79,-.223], stem:P=[0,.922,.364], crown:P=[0,.74,.418]
  function paint() {g.coat(0xf5f5f4,F.Enamel)}
  paint()
  g.tube(hub,seat,.017)
  g.tube(hub,crown,.022,undefined,.019)
  g.tube(crown,stem,.022)
  g.show=Show.Road
  g.tube(seat,[0,.86,.382],.016)
  g.show=Show.City
  g.cable([0,.544,-.155],[0,.6,.129],[0,.83,.24],[0,.845,.388],.015)
  g.show=Show.All
  for(const k of [-1,1]) {
    paint()
    g.cable([k*.018,.726,-.203],[k*.063,.627,-.29],[k*.052,.407,-.472],[k*.053,wheel,rear],.010)
    g.cable([k*.026,axle,bb],[k*.045,.287,-.198],[k*.064,.315,-.387],[k*.053,wheel,rear],.012)
    g.cable([k*.014,.734,.42],[k*.061,.676,.432],[k*.05,.357,.501],[k*.054,wheel,front],.013)
    if (fine) {
      // Braze-ons, two bottle bosses and cable guides.
      g.coat(steel,F.Chrome)
      for(const t of [.27,.45])g.tube([k*.014,axle+t*.458,bb+t*.496],[k*.025,axle+t*.458,bb+t*.496],.004,6,.004,true)
    }
  }
  g.coat(0x303637,F.Chrome)
  g.tube([0,.712,.424],[0,.746,.415],.026,12)
  g.tube([0,.77,-.217],[0,.845,-.237],.014)
  g.coat(silver,F.Chrome)
  g.tube([0,.769,-.217],[0,.79,-.223],.020,12)
  g.tube([0,.911,.367],[0,.93,.361],.024,12)
  if (fine) {
    for (const t of [.56,.595,.66,.674]) {
      const p=(s:number):P=>[0,axle+.458*s,bb+.496*s]
      g.coat(t<.6?0xe7dfcb:0x252729,F.Decal)
      g.tube(p(t),p(t+.014),.0226,10)
    }
    g.coat(0xd1b071,F.Chrome)
    g.tube([0,.828,.419],[0,.828,.424],.013,8,.011,true)
    g.coat(0x292d30)
    g.tube([-.027,.778,-.236],[.027,.778,-.236],.005,7,.006,true)
    g.coat(silver,F.Chrome)
    for(const k of [-1,1])g.pipe([[k*.042,.882,-.343],[k*.018,.84,-.256],[k*.018,.844,-.17],[k*.012,.867,-.146]],.004,6)
  }
  g.coat(0x1f2021,F.Hide)
  g.form(0,[[-.381,.005,.005,.898],[-.365,.067,.018,.897],[-.315,.081,.026,.889],
    [-.268,.073,.025,.878],[-.189,.026,.017,.878],[-.115,.021,.014,.877],[-.1,.003,.002,.877]],fine?16:8)
  g.coat(0x971f17,F.Red)
  g.tube([0,.824,-.244],[0,.824,-.273],.015,10,.013,true)
}

function bars(g:Frame) {
  g.coat(0x393e42,F.Chrome)
  g.tube([0,.918,.365],[0,.997,.342],.018,10,.017,true)
  g.tube([0,.977,.345],[0,1,.432],.014,9,.017)
  for (const k of [-1,1]) {
    g.show=Show.City
    g.coat(0x777a79,F.Chrome)
    g.pipe([[0,1,.432],[k*.095,1,.432],[k*.157,1.036,.408],[k*.318,1.036,.379]],.011,8)
    g.coat(0x282320,F.Hide)
    g.tube([k*.19,1.036,.402],[k*.318,1.036,.379],.0185,10,.019,true)
    if(g.detail) {
      g.coat(silver,F.Chrome)
      g.tube([k*.306,1.036,.381],[k*.312,1.036,.38],.0195)
      g.coat(black,F.Grip)
      g.tube([k*.169,1.036,.406],[k*.191,1.036,.402],.021,9,.018,true)
      g.pipe([[k*.17,1.03,.41],[k*.187,1.015,.46],[k*.255,.995,.45],[k*.277,.994,.445]],.0053)
      g.cable([k*.166,1.03,.43],[k*.043,.982,.62],[-k*.126,.791,.546],[-k*.026,.772,.406],.0026)
    }
    g.show=Show.Road
    g.coat(0x44484b,F.Chrome)
    g.pipe([[0,1,.432],[k*.17,1,.432],[k*.194,1,.454],[k*.198,.997,.513]],.012)
    g.coat(black,F.Grip)
    g.cable([k*.178,1,.439],[k*.215,1,.478],[k*.202,1.016,.559],[k*.205,.942,.558],.015)
    g.cable([k*.205,.942,.558],[k*.205,.867,.545],[k*.21,.861,.454],[k*.212,.839,.38],.014)
    g.tube([k*.204,.975,.548],[k*.204,1.029,.572],.019,8,.013,true)
    if(g.detail){
      g.coat(steel,F.Chrome)
      g.cable([k*.205,1.01,.578],[k*.205,.96,.583],[k*.205,.913,.597],[k*.206,.894,.57],.005)
      g.coat(black,F.Grip)
      g.cable([k*.205,.981,.546],[k*.012,.881,.629],[-k*.078,.84,.53],[k*.021,.793,.397],.0023)
    }
  }
  g.show=Show.All
  g.coat(black,F.Grip)
  g.tube([0,.968,.382],[0,.968,.476],.021,12,.023,true)
  g.coat(0xe4e3cd,F.White)
  g.tube([0,.968,.475],[0,.968,.481],.019,10,.018,true)
}

function accessories(g:Frame) {
  g.show=Show.City
  g.coat(0x383c3b,F.Chrome)
  for (const k of [-1,1]) {
    g.pipe([[k*.052,.762,-.661],[k*.061,.778,-.643],[k*.061,.778,-.32],[k*.018,.755,-.215]],.005)
    g.pipe([[k*.06,.773,-.627],[k*.068,.36,-.502],[k*.062,.778,-.423]],.005)
  }
  for(let j=0;j<4;j++)g.tube([-.06,.778,-.637+j*.102],[.06,.778,-.637+j*.102],.005,5)
  g.show=Show.Basket
  g.coat(0x564537,F.Weave)
  for(const k of [-1,1]) {
    g.pipe([[k*.104,.785,.475],[k*.04,.722,.437],[k*.058,.36,front]],.0045)
    g.pipe([[k*.162,.998,.481],[k*.118,1.01,.455],[k*.101,.993,.43]],.006)
  }
  // Flared wire basket with rolled rim, woven uprights and an open top.
  function rimPoint(t:number,a:number):P {
    return [(.144+.045*t)*Math.cos(a),.784+.214*t,.603+(.109+.035*t)*Math.sin(a)]
  }
  const n=g.detail?22:10
  for (let j=0;j<=(g.detail?5:2);j++) {
    const t=j/(g.detail?5:2)
    g.pipe(Array.from({length:n+1},(_,i)=>rimPoint(t,i*tau/n)),t===1?.006:.0033,5)
  }
  for(let i=0;i<n;i++)g.tube(rimPoint(0,tau*i/n),rimPoint(1,tau*(i+.5)/n),.0029,4)
  if (g.detail) for(let i=0;i<8;i++)g.tube(rimPoint(0,tau*i/16),rimPoint(0,tau*(i/16+.5)),.003,4)
  g.show=Show.Pannier
  g.coat(0x534536,F.Weave)
  g.form(-.124,[[-.674,.003,.006,.641],[-.665,.054,.122,.639],[-.637,.066,.139,.636],[-.586,.069,.148,.628],
    [-.427,.064,.142,.634],[-.35,.056,.107,.661],[-.339,.002,.009,.662]],12,true)
  g.coat(0x332c23,F.Hide)
  g.form(-.122,[[-.679,.006,.008,.731],[-.665,.059,.04,.738],[-.626,.079,.055,.736],[-.407,.076,.052,.738],
    [-.347,.065,.049,.737],[-.328,.004,.006,.737]],12,true)
  g.coat(0xd1c8aa,F.Decal)
  g.tube([-.139,.605,-.672],[-.139,.667,-.672],.008,6)
  g.coat(0x28231f,F.Hide)
  for (const z of [-.581,-.445]) {
    g.pipe([[-.044,.745,z],[-.099,.797,z],[-.188,.792,z],[-.204,.729,z],[-.2,.66,z],[-.193,.59,z]],.011,5)
    g.coat(0xa0906a,F.Chrome)
    g.tube([-.212,.67,z-.013],[-.212,.67,z+.013],.005,6)
    g.coat(0x28231f,F.Hide)
  }
  g.show=Show.All
}

// The bicycle leans towards the next hoop. The loop threads around its rear
// upright and the bicycle's seat tube. Alternate the link planes under load.
function lock(g:Frame) {
  g.show=Show.Park
  const path=(a:number):P=>[.067+.121*Math.cos(a),.604+.024*Math.cos(a)-.028*Math.sin(a)**2,-.192+.065*Math.sin(a)]
  g.coat(0x252628,F.Grip)
  g.pipe(Array.from({length:33},(_,i)=>path(i*tau/32)),.0065,6)
  if (g.detail) {
    for (let i=0;i<26;i++) {
      const t=i*tau/26, p=path(t),q=path(t+.02)
      const yaw=Math.atan2(q[2]-p[2],q[0]-p[0]), c=Math.cos(yaw), s=Math.sin(yaw)
      const points:P[]=[]
      for (let j=0;j<=10;j++) {
        const u=.017*Math.cos(j*tau/10), w=.009*Math.sin(j*tau/10)
        points.push([p[0]+u*c-(i%2?w*s:0),p[1]+(i%2?0:w),p[2]+u*s+(i%2?w*c:0)])
      }
      g.coat(i%2?0x353633:0x55554f,F.Chrome)
      g.pipe(points,.0036,4)
    }
  }
  g.coat(0xa2854e,F.Chrome)
  g.tube([-.05,.577,-.195],[-.05,.62,-.195],.022,8,.019,true)
  g.coat(black,F.Grip)
  g.tube([-.05,.591,-.195],[-.076,.591,-.195],.007,8,.006,true)
  g.show=Show.All
}

// Vinyl sleeves keep the painted frame off the steel hoop. Only one parked
// bike per rack draws these, using the parent rack's original coordinate frame.
function pads(g:Frame) {
  if(!g.detail)return
  g.show=Show.Cradle
  for(const x of [-.85,0,.85]) {
    g.coat(0x3c4548,F.Grip)
    const path:P[]=[[x,.055,-.356]]
    for(let j=0;j<=24;j++)path.push([x,.543+.356*Math.sin(Math.PI*j/24),-.356*Math.cos(Math.PI*j/24)])
    path.push([x,.055,.356])
    g.pipe(path,.0296,10)
    for (const z of [-.356,.356]) {
      g.coat(0x838786,F.Chrome)
      g.tube([x,.048,z],[x,.084,z],.048,10,.032,true)
      for(const dx of [-.047,.047])for(const dz of [-.047,.047]){
        g.tube([x+dx,.047,z+dz],[x+dx,.058,z+dz],.0085,6,.0075,true)
      }
      g.coat(0x222629,F.Grip)
      g.tube([x,.482,z],[x,.518,z],.0315,10)
      g.coat(0xa8aba3,F.Decal)
      g.tube([x,.491,z],[x,.509,z],.032,10)
    }
  }
  g.show=Show.All
}

function helmet(g:Frame) {
  g.show=Show.Ride
  g.coat(0x222528,F.Grip)
  g.form(0,[[-.108,.012,.005,1.71],[-.067,.088,.032,1.722],[-.012,.113,.039,1.733],
    [.069,.117,.04,1.738],[.147,.096,.033,1.737],[.189,.049,.019,1.73],[.207,.004,.003,1.721]],16)
  g.coat(0xeceadf,F.Decal)
  g.form(0,[[-.119,.012,.005,1.721],[-.083,.084,.029,1.732],[-.023,.117,.052,1.76],
    [.053,.122,.061,1.766],[.117,.111,.051,1.76],[.177,.075,.033,1.75],[.213,.004,.003,1.723]],18)
  // Recessed longitudinal vents and a separate band of protective foam.
  for(let i=-3;i<=3;i++) {
    const x=.032*i, h=1.824-i*i*.00265, d=Math.abs(i)
    g.coat(0x242627,F.Grip)
    g.form(x,[[-.045+.014*d,.002,.002,h-.035],[.006,.011,.006,h-.011],
      [.062,.011,.005,h],[.101,.009,.005,h-.011],[.167-.019*d,.003,.003,h-.035]],8)
  }
  for(const k of [-1,1]) {
    g.coat(0x273034,F.Grip)
    g.form(k*.113,[[-.023,.002,.002,1.74],[.022,.008,.009,1.754],[.067,.01,.01,1.759],[.104,.002,.002,1.759]],8)
    g.tube([k*.112,1.737,.021],[k*.116,1.738,.081],.005,7)
    g.pipe([[.098*k,1.721,.09],[.093*k,1.642,.106],[.064*k,1.578,.10],[0,1.546,.107]],.0048,5)
    g.pipe([[.1*k,1.713,.016],[.093*k,1.62,.036],[.064*k,1.578,.10]],.004,5)
  }
  g.show=Show.All
}

export function bicycle(fine:boolean) {
  const g=new Frame(fine)
  wheels(g)
  drivetrain(g)
  chassis(g)
  bars(g)
  accessories(g)
  lock(g)
  helmet(g)
  pads(g)
  g.contact()
  return g.build()
}
