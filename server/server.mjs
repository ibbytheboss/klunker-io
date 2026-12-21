// klunker.io authoritative server: rooms, server-owned HP, validated hitscan, 20Hz snapshots.
// Client sends inputs + shot claims (from/to, weapon, head). Server owns positions (clamped),
// rate-limits shots, checks range/LOS-distance to victim, applies damage, emits hitResult to
// the shooter and shot/death broadcasts to the room. Bots remain client-side fillers.
import { createServer } from 'node:http';
import { Server } from 'socket.io';

const PORT = process.env.PORT || 8080;
const ORIGIN = process.env.CORS_ORIGIN || '*';
const WEAPONS = [
  { dmg: 24, interval: 95,  range: 200 },
  { dmg: 13, interval: 55,  range: 140 },
  { dmg: 95, interval: 1050, range: 300 },
];
const http = createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, {'content-type':'application/json'}); return res.end(JSON.stringify({ok:true, service:'klunker-authoritative', rooms:rooms.size, players:[...rooms.values()].reduce((a,r)=>a+r.players.size,0)})); }
  res.writeHead(200, {'content-type':'text/plain'}); res.end('klunker.io authoritative server — connect via Socket.IO client');
});
const io = new Server(http, { cors: { origin: ORIGIN, methods: ['GET','POST'] }, transports: ['websocket','polling'] });
const rooms = new Map();
function room(code){ if(!rooms.has(code)) rooms.set(code,{players:new Map(),startedAt:Date.now()}); return rooms.get(code); }
function pub(p){ return {id:p.id,name:p.name,x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch,hp:p.hp,alive:p.alive,wi:p.wi,cr:p.cr,kills:p.kills,deaths:p.deaths}; }

io.on('connection', (socket) => {
  let myRoom = null;
  socket.on('join', ({code='public', name='Player'}={}) => {
    code = String(code).toUpperCase().slice(0,16); myRoom = code;
    const r = room(code);
    const prev = r.players.get(socket.id);
    r.players.set(socket.id, prev ? {...prev, name:String(name).slice(0,16)} :
      {id:socket.id, name:String(name).slice(0,16), x:0,y:0,z:24, yaw:Math.PI, pitch:0, hp:100, alive:true, wi:0, cr:false, kills:0, deaths:0, lastShot:0, lastInput:Date.now()});
    socket.join(code);
    io.to(code).emit('roster', [...r.players.values()].map(pub));
  });
  socket.on('input', (s={}) => {
    if(!myRoom) return; const r = rooms.get(myRoom); const p = r?.players.get(socket.id); if(!p || !p.alive) return;
    const now = Date.now();
    // speed sanity: reject teleports farther than ~14 units since last input (bhop peaks ~12 u/s)
    const nx = Math.max(-39, Math.min(39, +s.x||p.x)), ny = Math.max(0, Math.min(20, +s.y||p.y)), nz = Math.max(-39, Math.min(39, +s.z||p.z));
    const dt = Math.max(16, now - (p.lastInput||now)) / 1000;
    const dist = Math.hypot(nx-p.x, ny-p.y, nz-p.z);
    if (dist <= 14*dt + 1.5) { p.x=nx; p.y=ny; p.z=nz; }
    p.lastInput = now;
    p.yaw = +s.yaw||p.yaw; p.pitch = Math.max(-1.5, Math.min(1.5, +s.pitch||p.pitch));
    p.wi = [0,1,2].includes(s.wi)?s.wi:p.wi; p.cr = !!s.cr;
  });
  socket.on('shot', (msg={}) => {
    if(!myRoom) return; const r = rooms.get(myRoom); const shooter = r?.players.get(socket.id); if(!shooter || !shooter.alive) return;
    const wi = [0,1,2].includes(msg.wi)?msg.wi:shooter.wi; const W = WEAPONS[wi];
    const now = Date.now();
    if (now - shooter.lastShot < W.interval*0.8) return; // rate limit
    shooter.lastShot = now;
    // relay tracer visuals to everyone else (including shooter excluded)
    socket.to(myRoom).emit('shot', {from:msg.from, to:msg.to, by:shooter.name, wi, head:!!msg.head, victimId:msg.victimId||null});
    let result = {hit:false, kill:false};
    if (msg.victimId && r.players.has(msg.victimId)) {
      const victim = r.players.get(msg.victimId);
      const d = Math.hypot(victim.x-shooter.x, victim.y-shooter.y, victim.z-shooter.z);
      if (victim.alive && d <= W.range + 2) {
        const fall = 1 - 0.45*Math.min(1, d/90);
        const dmg = Math.round(W.dmg * (msg.head?2.1:1) * fall);
        victim.hp -= dmg; result = {hit:true, kill:victim.hp<=0, dmg};
        if (victim.hp<=0) { victim.alive=false; victim.deaths++; shooter.kills++; victim.respawnAt = now+2000; }
        socket.to(myRoom).emit('shot', {from:msg.from, to:msg.to, by:shooter.name, wi, head:!!msg.head, victimId:victim.id, dmg, resolved:true});
      }
    }
    socket.emit('hitResult', result);
  });
  socket.on('disconnect', () => {
    if(myRoom && rooms.has(myRoom)){ const r=rooms.get(myRoom); r.players.delete(socket.id); io.to(myRoom).emit('roster', [...r.players.values()].map(pub)); if(!r.players.size) rooms.delete(myRoom); }
  });
});
setInterval(() => {
  const now = Date.now();
  for(const [code, r] of rooms){
    for(const p of r.players.values()){ if(!p.alive && p.respawnAt && now>=p.respawnAt){ p.alive=true; p.hp=100; p.x=(Math.random()*40-20); p.z=24; } }
    io.to(code).emit('snap', [...r.players.values()].map(pub));
  }
}, 50);

http.listen(PORT, () => console.log(`klunker authoritative server on :${PORT} (CORS ${ORIGIN})`));
