import {clamp,guns,modes} from './world.js'
const gold='#ffcc25',cyan='#56f5ff',red='#ff6257',white='#fff',ink='#09091ddb'
const clock=n=>Math.floor(n/60)+':'+('0'+n%60).slice(-2)
export function drawHUD(m){
 const ctx=m.hud,canvas=ctx.canvas,W=innerWidth,H=innerHeight,res=Math.min(devicePixelRatio,1.65)
 if(canvas.width!==Math.round(W*res)||canvas.height!==Math.round(H*res)){
   canvas.width=Math.round(W*res);canvas.height=Math.round(H*res)
 }
 const s=clamp(Math.min(W/1200,H/730),.68,1.4)
 ctx.setTransform(res*s,0,0,res*s,0,0)
 let w=W/s,h=H/s,x=w/2,y=h/2
 ctx.clearRect(0,0,w,h)
 const p=m.me,state=m.state,g=guns[p.gun],small=w<840,touch=m.ui.touch
 function rect(l,t,width,height,color){
   ctx.fillStyle=color;ctx.fillRect(l,t,width,height)
 }
 function text(str,x,y,size=18,col=white,align='center',font='Cond'){
   ctx.font=(font==='Anton'?'400 ':'700 ')+size+'px '+font+', sans-serif'
   ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=col
   ctx.shadowColor='#020315df';ctx.shadowBlur=3;ctx.shadowOffsetY=2
   ctx.fillText(str,x,y);ctx.shadowBlur=0;ctx.shadowOffsetY=0
 }
 function plate(l,t,width,height,color=ink){
   ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(l+9,t);ctx.lineTo(l+width,t);ctx.lineTo(l+width-9,t+height);ctx.lineTo(l,t+height);ctx.fill()
 }
 for(let {point,o,friend} of m.names){
   let [l,t,d]=point
   if(d>38)continue
   l/=s;t/=s
   const color=friend?cyan:o.shield?gold:red
   text(o.name+(o.bot?'  [BOT]':''),l,t-14,16,friend?cyan:white)
   rect(l-29,t,58,4,ink);rect(l-29,t,.58*o.hp,4,color)
 }
 if(m.zoom>.78&&p.gun===2){
   let radius=Math.min(x,y)*.86
   ctx.beginPath();ctx.rect(0,0,w,h);ctx.moveTo(x+radius,y);ctx.arc(x,y,radius,0,Math.PI*2)
   ctx.fillStyle='#050516fa';ctx.fill('evenodd')
   rect(x-radius,y-1,radius*2,2,ink);rect(x-1,y-radius,2,radius*2,ink)
   for(let i=-5;i<=5;i++){
     rect(x+i*30,y-5,2,10,ink);rect(x-5,y+i*30,10,2,ink)
   }
 }
 if(m.hurt>0){
   const grad=ctx.createRadialGradient(x,y,Math.min(x,y)*.42,x,y,Math.max(x,y))
   grad.addColorStop(0,'#ff213400');grad.addColorStop(1,'rgba(255,22,37,'+m.hurt*1.39+')')
   rect(0,0,w,h,grad)
   ctx.save();ctx.translate(x,y);ctx.rotate((m.angle||0)-p.yaw)
   ctx.beginPath();ctx.arc(0,0,92,-1.93,-1.22);ctx.lineWidth=6;ctx.strokeStyle=red;ctx.stroke();ctx.restore()
 }
 const rank=[...state.players].sort((a,b)=>b.kills-a.kills||a.deaths-b.deaths)
 if(p.hp&&!state.pause){
   let gap=6+(1-m.zoom)*(g.spread*85+Math.hypot(p.vx,p.vz)*.24)+m.kick*134
   ctx.save();ctx.translate(x,y)
   if(m.zoom<.7){
     for(let i=0;i<4;i++){
       ctx.rotate(Math.PI/2)
       rect(-2,gap-1,4,10,'#0008');rect(-1,gap,2,8,white)
     }
   }
   rect(-2,-2,4,4,ink);rect(-1.4,-1.4,2.8,2.8,m.zoom>.6?red:white)
   if(m.marker>0){
     ctx.rotate(Math.PI/4)
     for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);rect(-1.8,10,3.6,10,m.confirm?red:m.head?gold:white)}
   }
   ctx.restore()
   if(m.marker>0)text(m.lastHit,x+36,y-28,21,m.head?gold:white)
   if(p.reload){
     text('RELOADING',x,y+60,17)
     rect(x-55,y+74,110,4,ink);rect(x-55,y+74,110*(1-p.reload/g.reload),4,gold)
   }else if(p.ammo<=g.clip*.2&&!touch)text('[R]  RELOAD',x,y+52,16,gold)
   if(m.badge&&m.time-m.badge.t<1.45){
     text((m.badge.head?'HEADSHOT  +150':'ELIMINATION  +100'),x,y+102,23,gold,'center','Anton')
     text(m.badge.name,x,y+128,18)
   }
   if(!touch&&!document.pointerLockElement&&!m.paused)text('Click to capture mouse',x,h-90,18,gold)
 }
 plate(x-109,18,218,54)
 const team=m.mode===1,left=team?state.score[p.team]:p.kills,right=team?state.score[1-p.team]:rank.find(a=>a.id!==p.id)?.kills||0
 text(left,x-75,45,29,team?cyan:gold,'center','Anton')
 text(clock(state.time),x,45,29,white,'center','Anton')
 text(right,x+75,45,29,red,'center','Anton')
 rect(x-45,29,1,31,'#ffffff59');rect(x+45,29,1,31,'#ffffff59')
 text(modes[m.mode].toUpperCase()+'   /   '+(team?40:25),x,89,17)
 if(!small){
   let a=touch?87:28
   text(m.world.name.toUpperCase(),a,31,22,white,'left')
   text(m.code?'ROOM  '+m.code:'PRACTICE',a,55,17,gold,'left')
   if(m.prefs.fps)text(m.fps+' FPS'+(m.code?'     '+m.link.ping+' MS':''),a,78,15,'#c7efec','left')
 }else if(m.prefs.fps)text(m.fps+' FPS',w-20,26,15,white,'right')
 m.feed.forEach(({by,to,t},i)=>{
   if(t<m.time-4||small)return
   const top=23+i*34
   plate(w-299,top,276,30,'#0c0a22b8')
   text(by.name,w-181,top+15,16,by.id===p.id?gold:white,'right')
   text('×',w-161,top+15,22,red)
   text(to.name,w-141,top+15,16,to.id===p.id?gold:'#d8d7ef','left')
 })
 let k=small||touch?.75:1
 ctx.save();ctx.translate(0,h);ctx.scale(k,k)
 plate(22,-90,245,66)
 rect(47,-63,24,8,white);rect(55,-71,8,24,white)
 text(Math.ceil(p.hp),84,-57,34,p.hp<30?red:white,'left','Anton')
 for(let i=0;i<10;i++){
   rect(151+i*9.6,-66,7.6,20,'#ffffff39')
   if(p.hp>i*10)rect(151+i*9.6,-66,7.6,20,p.hp<30?red:gold)
 }
 rect(32,-21,219*(1-p.boost/1.24),4,cyan)
 if(p.shield>0)text('SPAWN SHIELD',42,-107,16,gold,'left')
 let edge=w/k
 plate(edge-245,-90,222,66)
 text(p.ammo,edge-187,-57,35,p.ammo<=g.clip*.2?red:white,'center','Anton')
 text('/ '+g.clip,edge-153,-50,18,'#bdc0db','left')
 text(g.name.toUpperCase(),edge-49,-64,20,gold,'right')
 text(g.type,edge-49,-44,15,white,'right')
 ctx.restore()
 if(!p.hp&&!state.pause){
   rect(0,0,w,h,'#110c235c')
   text('ELIMINATED',x,y-32,43,red,'center','Anton')
   if(m.killer)text('BY  '+m.killer,x,y+14,22)
   text('RESPAWN IN  '+Math.max(0,p.dead).toFixed(1),x,y+56,19,gold)
 }
 if(state.pause||m.keys.has('Tab')){
   rect(0,0,w,h,'#08091cba')
   const width=Math.min(620,w-32),l=x-width*.5,r=x+width*.5,t=y-rank.length*20-42
   let title='SCOREBOARD'
   if(state.pause)title=team?(left===right?'DRAW':left>right?'VICTORY':'DEFEAT'):rank[0].name.toUpperCase()+' WINS'
   text(title,x,t-45,34,gold,'center','Anton')
   rect(l,t,width,37,ink)
   for(let [i,key] of ['PLAYER','KILLS','DEATHS','STREAK'].entries())text(key,i===0?l+18:r-245+(i-1)*93,t+18,16,'#cecee1',i?'center':'left')
   rank.forEach((a,i)=>{
     const top=t+40+i*40
     rect(l,top,width,37,a.id===p.id?'#705622df':ink)
     const color=a.id===p.id?gold:team?(a.team===p.team?cyan:red):white
     text((i+1)+'    '+a.name+(a.bot?'   [BOT]':''),l+18,top+18,18,color,'left')
     for(let [j,v] of [a.kills,a.deaths,a.streak].entries())text(v,r-245+j*93,top+18,20)
   })
   if(state.pause)text('NEXT ROUND IN '+state.pause,x,t+rank.length*40+69,19,gold)
 }
}
