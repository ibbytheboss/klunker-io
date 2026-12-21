import {Batch} from './gl.js'
import {lcg,worlds,guns,clamp} from './world.js'
const metal=0x1e2037,black=0x101225,gray=0x606482,yellow=0xffc22c,pink=0xff267e,cyan=0x30f1ff,white=0xe7eaff
function paint(w,h){
  let c=document.createElement('canvas');c.width=w;c.height=h
  return c.getContext('2d')
}
function atlas(day){
  const ctx=paint(512,2048)
  const text=day?['PORT  //  07','TRANSIT','FREIGHT','RUSH','A','B','NO STEP','CAUTION','>>>','SOUTH','NORTH','07','KL','KAI','JET','SKY']:
    ['NEON  夜市','TOKYO','ラーメン','ARCADE','A','B','NO STEP','CAUTION','>>>','夜   市','電   気','夜 市','KL','KAI','寿 司','24 / 7']
  text.forEach((t,i)=>{
    ctx.save();ctx.translate(256,i*128+66);ctx.textBaseline='middle';ctx.textAlign='center'
    ctx.font='1000 108px Arial, sans-serif'
    ctx.scale(463/ctx.measureText(t).width,1)
    ctx.fillStyle='white';ctx.fillText(t,0,0)
    ctx.restore()
  })
  return ctx.canvas
}
function ground(world){
  const ctx=paint(768,768),scale=768/52
  ctx.scale(scale,scale);ctx.translate(26,26)
  ctx.fillStyle=world.sky?'#583d44':'#171934';ctx.fillRect(-26,-26,52,52)
  for(let b of world.boxes){
    ctx.fillStyle='rgba(9,7,23,.8)';ctx.shadowBlur=16;ctx.shadowColor='#070519'
    ctx.fillRect(b.x0-.15,b.z0-.15,b.w+.3,b.d+.3)
    ctx.shadowBlur=0
    if(b.kind==='edge'||b.kind==='vent')continue
    ctx.globalCompositeOperation='lighter'
    const glow=(x,z,size,alpha)=>{
      let g=ctx.createRadialGradient(x,z,0,x,z,size)
      const color=b.tone===1?world.accent:world.accent2
      g.addColorStop(0,'#'+color.toString(16).padStart(6,'0'));g.addColorStop(1,'#000000')
      ctx.globalAlpha=alpha;ctx.fillStyle=g;ctx.fillRect(x-size,z-size,size*2,size*2)
    }
    const shop=b.kind==='shop'||b.kind==='pillar'
    for(let s of [-1,1])glow(b.x,b.z+b.d*s/2,shop?6.5:2,shop?.32:.105)
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
  }
  return ctx.canvas
}
export function arena(renderer,index){
  const w=worlds[index],g=new Batch(90000),box=g.box.bind(g),rand=lcg(800)
  const day=w.sky,base=day?0x665869:0x272944,wall=day?0x99695c:0x414060
  box(0,-.17,0,46,.34,46,day?0x896959:0x464364,-1)
  for(let b of w.boxes){
    let {x,z,w:width,h,d,kind,tone}=b
    const accent=tone===1?w.accent:w.accent2
    const col=tone===0?gray:tone===1?(day?0xc77239:0x344c81):(day?0x467489:0x864169)
    g.push(x,0,z)
    if(kind==='shop'){
      box(0,h/2,0,width,h,d,wall)
      box(0,h-.55,0,width+.17,.84,d+.17,black)
      box(0,h-.1,0,width+.39,.15,d+.39,metal)
      box(0,h-.19,0,width+.31,.04,d+.31,accent,1)
      for(let i=0;i<4;i++){
        let a=i%2?d:width,l=(i%2?width:d)/2
        g.push(0,0,0,i*Math.PI/2)
        let k=day?(tone+i)%4:(tone+i+(x>0?1:0))%4
        g.sign(0,h-.59,l+.094,Math.min(4,a*.78),.68,accent,k)
        box(0,1.44,l+.02,a*.76,2.88,.065,base)
        if(i%2){
          for(let j=0;j<8;j++)box(0,.33+j*.32,l+.058,a*.74,.036,.04,metal)
          g.sign(0,1.5,l+.09,1.25,1.33,white,tone===1?4:5)
        }else{
          box(0,1.72,l+.06,a*.68,1.6,.04,0x251833,1)
          for(let j=-2;j<=2;j++){
            box(j*a*.14,1.72,l+.09,.062,1.65,.055,gray)
            box(j*a*.14,2.31,l+.079,a*.113,.067,.04,accent,1)
          }
          box(0,.92,l+.09,a*.77,.13,.11,accent,1)
        }
        for(let j of [-1,1]){
          box(j*(a*.5-.16),h*.39,l,.25,h*.78,.21,metal)
          box(j*(a*.5-.16),1.5,l+.11,.044,2.4,.02,accent,1)
        }
        g.pop()
      }
      box(.52,h+.39,0,2.25,.78,1.64,gray)
      for(let j=0;j<4;j++)box(.52,h+.18+j*.14,.83,1.8,.072,.1,metal)
      box(-1,h+1.52,0,.07,3.04,.09,black)
      box(-1,h+3.04,0,.12,.12,.12,pink,1)
    }else if(kind==='crate'){
      box(0,h/2,0,width,h,d,col)
      for(let i=0;i<4;i++){
        g.push(0,0,0,i*Math.PI/2)
        let a=i%2?d:width,l=(i%2?width:d)/2
        for(let j=0;j<6;j++)box(a*(j-2.5)*.135,h*.5,l,.068,h-.15,.09,base)
        box(-a*.5+.12,h*.5,l,.2,h,.12,metal)
        box(a*.5-.12,h*.5,l,.2,h,.12,metal)
        box(-a*.23,h*.7,l+.061,a*.28,.41,.03,black)
        g.sign(-a*.23,h*.7,l+.084,a*.24,.29,yellow,8)
        box(a*.3,.28,l+.06,.4,.13,.02,white)
        g.pop()
      }
      for(let y of [.08,h-.068])box(0,y,0,width+.16,.16,d+.16,metal)
      box(0,h-.18,0,width+.089,.045,d+.089,tone?accent:yellow,1)
    }else if(kind==='pillar'){
      box(0,h/2,0,width,h,d,0x502258)
      box(0,h*.5,0,width-.23,h+.1,d+.05,black)
      for(let s of [-1,1]){
        g.push(0,0,0,s>0?0:Math.PI)
        box(0,2.65,d*.5+.05,1,3.6,.05,0x9a1060)
        g.sign(0,3.45,d*.5+.09,.84,1.42,white,11)
        g.sign(0,1.92,d*.5+.09,.84,1.35,yellow,8)
        for(let j of [-1,1])box(j*.68,h/2,d*.5+.07,.071,h,.09,pink,1)
        g.pop()
      }
      box(0,h+.23,0,2,.56,d+.4,metal)
    }else if(kind==='vent'){
      box(0,h/2,0,width,h,d,base)
      for(let i=0;i<4;i++){
        g.push(0,0,0,i*Math.PI/2)
        let a=i%2?d:width,l=(i%2?width:d)/2
        for(let j=0;j<5;j++)box(0,(j+1)*h/6,l,a-.35,.095,.12,gray)
        box(a*.34,h*.75,l+.08,.19,.076,.04,cyan,1);g.pop()
      }
      box(0,h-.073,0,width+.09,.17,d+.09,gray)
    }else{
      box(0,h*.5,0,width,h,d,base)
      box(0,h-.14,0,width+.05,.042,d+.05,w.accent,1)
      box(0,h,0,width+.12,.12,d+.12,metal)
    }
    g.pop()
  }
  for(let j=0;j<4;j++){
    g.push(0,0,0,j*Math.PI/2)
    for(let x=-21;x<=21;x+=3){
      box(x,.014,21,2.6,.016,.08,0xd6c7af)
      box(x,.016,9.1,1.24,.019,.079,0xc79f51)
      box(x,.66,22.92,.28,1.44,.23,metal)
    }
    box(0,.011,21.3,46,.018,.085,yellow)
    for(let x of [-6,6])box(x,.01,0,.078,.016,19,0x837b9c)
    // Roof silhouettes, hanging cables and towers are outside the play boundary.
    for(let i=-4;i<=4;i++){
      let x=i*10,z=-(33+rand()*15),h=1.2+rand()*16
      if(i%3!==0){
        box(x,h/2-6,z,5+rand()*3,h+12,9,rand()>.5?metal:base,4)
        box(x,h+.075,z,7.5,.23,9.12,metal)
        box(x+2,h+1.3,z,2.7,3,4,black)
        box(x+2,h+3.7,z,.1,4,.1,black)
        box(x+2,h+5.7,z,.16,.2,.16,pink,1)
        box(x,h-2,z+4.62,6.9,.17,.11,i%2?cyan:pink,1)
        for(let j of [-1,1])box(x+2.45*j,h*.5,z+4.54,.11,h,.1,gray)
        box(x,h-.32,z+4.55,6.98,.42,.1,black)
      }
      if(i%2===1||i===-1){
        let tint=i<0?w.accent2:w.accent
        box(x,5,-26,5.8,2.63,.32,black);box(x,3,-26,.35,6,.24,metal)
        g.sign(x,5,-25.82,5.16,2,tint,day?2:(i+j+4)%4)
        for(let s of [-1,1])box(x,5+s*1.29,-25.82,5.8,.07,.04,tint,1)
      }
    }
    for(let x of [-19,7]){
      box(x,5,-24,.27,12,.27,metal)
      box(x,10,-24,.2,.22,2.6,metal)
    }
    for(let z of [-25,-24,-23]){
      let ly=10
      for(let i=1;i<=12;i++){
        let y=10-Math.sin(i*Math.PI/12)*(1.1+(z+25)*.85)
        g.beam([-19+(i-1)*26/12,ly,z],[-19+i*26/12,y,z],.054,black,0);ly=y
      }
    }
    g.pop()
  }
  if(!day){
    box(0,5.38,0,8,.49,2.64,0x790e45)
    box(0,5.65,0,8.5,.19,2.95,metal)
    box(0,5.22,0,8.11,.092,2.82,pink,1)
    box(0,4.51,0,6,.23,1.93,0xa12354)
    for(let s of [-1,1]){
      g.push(0,0,0,s===1?0:Math.PI)
      box(0,5.1,1.48,2.7,1,.13,black)
      g.sign(0,5.1,1.56,2.37,.85,yellow,9);g.pop()
    }
  }else{
    for(let z of [-29,29]){
      box(3,8,z,1,16,1,yellow)
      box(0,15,z,26,.7,1,yellow)
      for(let j=-12;j<11;j+=2)g.beam([j,15,z],[j+1,16,z],.18,yellow)
      box(0,16,z,26,.18,.18,yellow)
      box(-9,12,z,.14,6,.14,metal);box(-9,9,z,1,1,1,black)
    }
  }
  renderer.setWorld(g,index,atlas(day),ground(w))
}
export function runner(g,p,friend,t){
  const c=friend?cyan:p.shield>0?0xfff1ae:0xff493f,ink=0x141327
  g.push(p.x,p.y,p.z,-p.yaw)
  const crouch=p.slide>0,step=Math.sin(t*16+p.id)*clamp(Math.hypot(p.vx,p.vz)*.075,0,.8)
  g.box(0,.026,0,.83,.016,.66,black,3)
  for(let i of [-1,1]){
    g.push(.146*i,crouch?.24:.8,0,0,crouch?1.1:i*step)
    g.box(0,-.25,0,.231,.49,.28,ink,2)
    g.box(0,-.53,0,.21,.37,.212,metal)
    g.box(0,-.48,-.112,.21,.16,.06,gray,2)
    g.box(0,-.71,-.041,.235,.171,.35,ink)
    g.pop()
  }
  g.push(0,crouch?.24:.84,0,-.21,-.11)
  g.box(0,.26,0,.587,.615,.389,c,1)
  g.box(0,.24,-.18,.452,.527,.166,ink,2)
  g.box(0,.05,0,.633,.129,.414,metal)
  g.box(0,.39,.23,.4,.48,.16,ink)
  g.box(0,.5,.304,.34,.1,.043,c,1)
  for(let s of [-1,1]){
    g.push(.352*s,.43,0,s===1?.34:-.58,.6+p.pitch*.5)
    g.box(0,-.092,0,.217,.324,.285,c,1)
    g.box(0,-.222,-.16,.181,.19,.445,ink,2)
    g.pop()
  }
  g.push(.13,.45,-.47,.21,p.pitch)
  g.box(0,0,0,.17,.184,.725,metal,2)
  g.box(0,0,-.43,.09,.117,.227,black)
  g.box(0,0,-.55,.07,.071,.03,yellow,1)
  g.pop()
  g.push(0,.781,0,.21,p.pitch)
  g.box(0,0,0,.518,.484,.467,c,1)
  g.box(0,.193,0,.442,.139,.462,c,1)
  g.box(0,.012,-.178,.44,.415,.245,ink,2)
  for(let s of [-1,1]){
    g.push(.104*s,.06,-.31,0,0,.251*s)
    g.box(0,0,0,.156,.06,.03,yellow,1);g.pop()
  }
  g.pop();g.pop();g.pop()
}
export function weapon(g,num,aim,kick,t,load,slide,walking,sway){
  if(num===2&&aim>.78)return
  const c=guns[num].tint,steel=0x353451,ink=0x131321
  const box=(x,y,z,w,h,d,col,mat=2)=>g.box(x,y,z,w,h,d,col,mat)
  const bob=Math.sin(t)*.013*walking*(1-aim)
  const raise=Math.sin(load*Math.PI),v=1-aim
  const len=[.53,.42,.76,.6][num]
  g.push(.22*v+bob+raise*.095+sway[0],-.229*v-.122*aim+Math.abs(bob)*.66-.109*raise+kick*.38-slide*.037+sway[1],
    -.404+kick*1.8+.086*aim+raise*.095,.068*v+raise*.24,kick*1.92+raise*.71,-raise*.64-.054*v-slide*.28)
  // Barrel, vented muzzle brake, handguard, bolt and top rail
  box(0,0,-len-.087,.055,.06,.29,ink)
  box(0,0,-len-.242,.081,.082,.133,steel)
  for(let i=0;i<3;i++)box(0,0,-len-.197-.037*i,.083,.084,.013,ink)
  box(0,0,-len-.3,.084,.084,.012,c,1)
  box(0,.003,-len/2,.111,.118,len,ink)
  box(0,.036,-len*.54,.12,.061,len*.76,c)
  box(0,.071,-len*.51,.086,.022,len*.91,steel)
  for(let i=0;i<9;i++){
    box(0,.085,-len*.35-i*.039,.089,.013,.02,ink)
    if(i<5)box(0,.03,-len+.075+i*.036,.122,.021,.022,ink)
  }
  box(0,.008,.014,.134,.153,.384,steel)
  box(0,.066,.048,.143,.058,.282,c)
  box(0,.026,.164,.142,.085,.11,ink)
  box(0,.05,.223,.098,.041,.013,c)
  box(0,-.004,.229,.096,.024,.015,metal)
  box(0,-.052,.139,.135,.026,.147,ink)
  box(-.072,.015,-.016,.025,.044,.164,ink)
  box(-.086,.012,-.022,.006,.01,.086,cyan,1)
  for(let j=0;j<3;j++){
    g.push(-.073,0,.079-j*.042,0,-.42)
    box(0,0,0,.013,.075,.019,c);g.pop()
  }
  box(0,.087,-.05,.124,.031,.276,ink)
  if(num===2){
    box(0,.167,-.052,.132,.125,.431,ink)
    for(let j of [-.253,.144])box(0,.167,j,.153,.155,.097,steel)
    box(0,.167,.195,.128,.128,.009,0x501a92,1)
    box(0,.17,.155,.158,.16,.013,c)
  }else{
    const h=num===1?.052:.081
    for(let s of [-1,1])box(.046*s,.1+h/2,-.03,.011,h,.057,ink)
    box(0,.103+h,-.03,.096,.011,.057,ink)
    box(0,.095,-.03,.111,.013,.069,gray)
    box(0,.113,-len,.009,.043,.016,c,1)
  }
  if(num===3){
    box(0,-.047,-len-.086,.067,.058,.237,steel)
    for(let i=0;i<4;i++)box(-.082,.015,.097-i*.046,.025,.102,.034,0xee4525)
  }
  g.push(0,-.112-raise*.25,-.128,0,.274)
  box(0,-.09,0,.091,.295,.128,ink);box(0,-.13,0,.094,.031,.131,c)
  g.pop()
  // Supporting sleeve, cuff, palm and knuckles
  g.push(-.132,-.22-raise*.16,-len*.74+.092,0,-.67,-.55)
  box(0,-.067,.06,.141,.28,.162,c)
  box(0,.032,.05,.155,.074,.164,ink)
  box(0,.088,0,.126,.127,.168,metal);g.pop()
  box(-.051,-.062,-len*.74,.116,.121,.175,ink)
  for(let i=0;i<4;i++)box(-.077,-.021,-len*.74+.067-i*.046,.056,.073,.039,steel)
  if(kick>.015&&load===0){
    g.push(0,0,-len-.384,0,0,t)
    box(0,0,0,.094,.091,.21,0xfff9b5,1)
    for(let i=0;i<4;i++){
      g.push(0,0,0,0,0,i*.78)
      box(0,0,0,.032,.16+Math.random()*.13,.05,0xffc141,1);g.pop()
    }
    g.pop()
  }
  g.pop()
}
