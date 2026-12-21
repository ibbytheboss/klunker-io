// Synthesized effects. No per-shot downloads or decoder work.
let ctx,noise,out
export function audio(vol){
  if(!window.AudioContext)return
  if(!ctx){
    ctx=new AudioContext()
    out=ctx.createGain();out.connect(ctx.destination)
    noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
    const data=noise.getChannelData(0)
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
  }
  ctx.resume().catch(()=>{})
  out.gain.value=vol*.5
}
function sound(f,to,time,gain,type='sine',pan=0,delay=0){
  if(!ctx||!out.gain.value)return
  let at=ctx.currentTime+delay
  let s,g=ctx.createGain(),p=ctx.createStereoPanner()
  p.pan.value=pan;p.connect(out);g.connect(p)
  if(type==='noise'){
    s=ctx.createBufferSource();s.buffer=noise
    const filter=ctx.createBiquadFilter();filter.type='lowpass'
    filter.frequency.setValueAtTime(f,at);filter.frequency.exponentialRampToValueAtTime(to,at+time)
    s.connect(filter);filter.connect(g)
  }else{
    s=ctx.createOscillator();s.type=type;s.frequency.setValueAtTime(f,at)
    s.frequency.exponentialRampToValueAtTime(to,at+time);s.connect(g)
  }
  g.gain.setValueAtTime(gain,at);g.gain.exponentialRampToValueAtTime(.0001,at+time)
  s.start(at);s.stop(at+time+.01)
}
export const click=()=>sound(670,430,.059,.13,'triangle')
export function fire(n,gain=1,pan=0){
  let length=[.235,.14,.53,.41][n]
  sound(6800,340,length,gain*.82,'noise',pan)
  sound([170,210,124,105][n],43,length*.68,gain*.64,'triangle',pan)
  sound(1800,260,length*1.7,gain*.23,'noise',pan,.043)
}
export function ding(kill){
  sound(1260,740,.078,.22,'sine')
  if(kill){sound(890,1120,.18,.32,'triangle',0,.065);sound(1360,1720,.27,.27,'sine',0,.125)}
}
export function loadGun(){
  sound(7800,890,.126,.36,'noise')
  sound(780,135,.087,.29,'triangle',0,.025);sound(5800,240,.15,.32,'noise',0,.51)
}
export function land(volume){sound(672,78,.24,volume,'noise')}
