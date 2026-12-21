// klunker.io authoritative server v3: the SERVER decides hits.
// Client sends only: inputs (move/yaw/pitch/weapon/crouch) and shot rays (origin+dir+weapon+map).
// Server raycasts the ray against the exported map AABBs and victim spheres (head/body),
// applies server-owned HP/damage, rate-limits per weapon, clamps speed (anti-teleport),
// spawns per-map, and broadcasts 20Hz snapshots. Client victim/headshot claims are ignored.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { Server } from 'socket.io';

const PORT = process.env.PORT || 8080;
const ORIGIN = process.env.CORS_ORIGIN || '*';
const MAPS = JSON.parse(readFileSync(new URL('./maps.json', import.meta.url), 'utf8'));
const WEAPONS = [
  { dmg: 24, interval: 95,  range: 200 },
  { dmg: 13, interval: 55,  range: 140 },
  { dmg: 95, interval: 1050, range: 300 },
];
const http = createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, {'content-type':'application/json'}); return res.end(JSON.stringify({ok:true, service:'klunker-authoritative-v3', rooms:rooms.size, players:[...rooms.values()].reduce((a,r)=>a+r.players.size,0)})); }
  res.writeHead(200, {'content-type':'text/plain'}); res.end('klunker.io authoritative server v3 — connect via Socket.IO client');
});
const io = new Server(http, { cors: { origin: ORIGIN, methods: ['GET','POST'] }, transports: ['websocket','polling'] });
const rooms = new Map();
function room(code){ if(!rooms.has(code)) rooms.set(code,{players:new Map(),startedAt:Date.now(),map:'depot'}); return rooms.get(code); }
function pub(p){ return {id:p.id,name:p.name,x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch,hp:p.hp,alive:p.alive,wi:p.wi,cr:p.cr,kills:p.kills,deaths:p.deaths}; }
function pickSpawn(r, self){
  const spawns = (MAPS[r.map]||MAPS.depot).spawns; let best=spawns[0], bd=-1;
  for(const s of spawns){ let md=1e18; for(const o of r.players.values()){ if(o!==self&&o.alive) md=Math.min(md, Math.hypot(o.x-s[0],o.y-s[1],o.z-s[2])); } if(md>bd){bd=md;best=s;} }
  return {x:best[0],y:best[0]===undefined?0:best[1],z:best[2]};
}
// ray vs AABB (box = [minx,miny,minz,maxx,maxy,maxz])
function rayBox(o,d,b){
  let tmin=0, tmax=Infinity;
  for(let i=0;i<3;i++){
    if(Math.abs(d[i])<1e-9){ if(o[i]<b[i]||o[i]>b[i+3]) return -1; }
    else { let t1=(b[i]-o[i])/d[i], t2=(b[i+3]-o[i])/d[i]; if(t1>t2){const t=t1;t1=t2;t2=t;} tmin=Math.max(tmin,t1); tmax=Math.min(tmax,t2); if(tmin>tmax) return -1; }
  }
  return tmin;
}
function raySphere(o,d,cx,cy,cz,r){
  const lx=cx-o[0], ly=cy-o[1], lz=cz-o[2];
  const t=lx*d[0]+ly*d[1]+lz*d[2]; if(t<0) return -1;
  const d2=(lx*lx+ly*ly+lz*lz)-t*t; if(d2>r*r) return -1;
  return t-Math.sqrt(r*r-d2);
}


function resolveCollisions(r,p){
  const boxes=(MAPS[r.map]||MAPS.depot).boxes; const RAD=0.42, H=p.cr?1.35:1.8;
  for(let iter=0;iter<2;iter++){
    for(const b of boxes){
      if(!(p.x+RAD>b[0]&&p.x-RAD<b[3]&&p.y<b[4]&&p.y+H>b[1]&&p.z+RAD>b[2]&&p.z-RAD<b[5])) continue;
      // top landing first: if feet are near/above box top, stand on it
      if(p.y>=b[4]-0.55 && p.y<b[4]){ p.y=b[4]; continue; }
      const dxl=(p.x+RAD)-b[0], dxr=b[3]-(p.x-RAD), dzl=(p.z+RAD)-b[2], dzr=b[5]-(p.z-RAD), dyu=(p.y+H)-b[1];
      const m=Math.min(dxl,dxr,dzl,dzr,dyu);
      if(m===dxl) p.x=b[0]-RAD-0.001; else if(m===dxr) p.x=b[3]+RAD+0.001;
      else if(m===dzl) p.z=b[2]-RAD-0.001; else if(m===dzr) p.z=b[5]+RAD+0.001;
      else p.y=b[1]-H-0.001;
    }
  }
  p.x=Math.max(-39,Math.min(39,p.x)); p.z=Math.max(-39,Math.min(39,p.z)); p.y=Math.max(0,Math.min(20,p.y));
}

io.on('connection', (socket) => {
  let myRoom = null;
  socket.on('join', ({code='public', name='Player', map='depot'}={}) => {
    code = String(code).toUpperCase().slice(0,16); myRoom = code;
    const r = room(code);
    if (map==='lockdown'||map==='depot'||map==='docks') r.map = map;
    const prev = r.players.get(socket.id);
    if (!prev) {
      const sp = pickSpawn(r, null);
      r.players.set(socket.id, {id:socket.id, name:String(name).slice(0,16), x:sp.x, y:sp.y, z:sp.z, yaw:Math.PI, pitch:0, hp:100, alive:true, wi:0, cr:false, kills:0, deaths:0, lastShot:0, lastInput:Date.now(), respawnAt:0});
    } else prev.name = String(name).slice(0,16);
    socket.join(code);
    io.to(code).emit('roster', [...r.players.values()].map(pub));
  });
  socket.on('input', (s={}) => {
    if(!myRoom) return; const r = rooms.get(myRoom); const p = r?.players.get(socket.id); if(!p || !p.alive) return;
    const now = Date.now();
    const nx = Math.max(-39, Math.min(39, +s.x||p.x)), ny = Math.max(0, Math.min(20, +s.y||p.y)), nz = Math.max(-39, Math.min(39, +s.z||p.z));
    const dt = Math.max(16, now - (p.lastInput||now)) / 1000;
    const dist = Math.hypot(nx-p.x, ny-p.y, nz-p.z);
    if (dist <= 14*dt + 1.5) { p.x=nx; p.y=ny; p.z=nz; resolveCollisions(r,p); }
    p.lastInput = now;
    p.yaw = +s.yaw||p.yaw; p.pitch = Math.max(-1.5, Math.min(1.5, +s.pitch||p.pitch));
    p.wi = [0,1,2].includes(s.wi)?s.wi:p.wi; p.cr = !!s.cr;
  });
  socket.on('shot', (msg={}) => {
    if(!myRoom) return; const r = rooms.get(myRoom); const shooter = r?.players.get(socket.id); if(!shooter || !shooter.alive) return;
    if (msg.map==='lockdown'||msg.map==='depot'||msg.map==='docks') r.map = msg.map;
    const wi = [0,1,2].includes(msg.wi)?msg.wi:shooter.wi; const W = WEAPONS[wi];
    const now = Date.now();
    if (now - shooter.lastShot < W.interval*0.8) return; // rate limit: silent drop, no hitResult
    shooter.lastShot = now;
    let result = {hit:false, kill:false};
    const o = Array.isArray(msg.origin)?msg.origin.map(Number):null;
    const d0 = Array.isArray(msg.dir)?msg.dir.map(Number):null;
    if (o && d0 && o.every(Number.isFinite) && d0.every(Number.isFinite)) {
      const dl = Math.hypot(d0[0],d0[1],d0[2]);
      // origin must be near the shooter's server-side eye (anti fake-origin); dir must be a unit-ish vector
      const eyeDist = Math.hypot(o[0]-shooter.x, o[1]-(shooter.y+1.5), o[2]-shooter.z);
      if (dl>0.5 && dl<1.6 && eyeDist<=2.5) {
        const d = [d0[0]/dl, d0[1]/dl, d0[2]/dl];
        const boxes = (MAPS[r.map]||MAPS.depot).boxes;
        let wallT = W.range;
        for (const b of boxes) { const t=rayBox(o,d,b); if (t>=0 && t<wallT) wallT=t; }
        let bestT=W.range, victim=null, head=false;
        for (const v of r.players.values()) {
          if (v===shooter || !v.alive) continue;
          let t = raySphere(o,d, v.x, v.y+1.62, v.z, 0.34);
          let isHead = true;
          if (!(t>=0 && t<bestT)) { t = raySphere(o,d, v.x, v.y+0.95, v.z, 0.62); isHead=false; }
          if (t>=0 && t<bestT && t<wallT) { bestT=t; victim=v; head=isHead; }
        }
        if (victim) {
          const fall = 1 - 0.45*Math.min(1, bestT/90);
          const dmg = Math.max(1, Math.round(W.dmg * (head?2.1:1) * fall));
          victim.hp -= dmg; result = {hit:true, kill:victim.hp<=0, dmg, head, victimId:victim.id};
          if (victim.hp<=0) { victim.alive=false; victim.deaths++; shooter.kills++; victim.respawnAt = now+2000; }
          socket.to(myRoom).emit('shot', {from:msg.from, to:msg.to, by:shooter.name, wi, head, victimId:victim.id, dmg, resolved:true});
        }
      }
    }
    // tracer relay for non-hit shots to everyone else
    if (!result.hit) socket.to(myRoom).emit('shot', {from:msg.from, to:msg.to, by:shooter.name, wi, head:false, victimId:null});
    socket.emit('hitResult', result);
  });
  socket.on('disconnect', () => {
    if(myRoom && rooms.has(myRoom)){ const r=rooms.get(myRoom); r.players.delete(socket.id); io.to(myRoom).emit('roster', [...r.players.values()].map(pub)); if(!r.players.size) rooms.delete(myRoom); }
  });
});
setInterval(() => {
  const now = Date.now();
  for(const [code, r] of rooms){
    for(const p of r.players.values()){
      if(!p.alive && p.respawnAt && now>=p.respawnAt){ const sp=pickSpawn(r,p); p.x=sp.x; p.y=sp.y; p.z=sp.z; p.alive=true; p.hp=100; p.lastInput=now; }
    }
    io.to(code).emit('snap', [...r.players.values()].map(pub));
  }
}, 50);

http.listen(PORT, () => console.log(`klunker authoritative server v3 on :${PORT} (CORS ${ORIGIN})`));
