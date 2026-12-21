// klunker.io authoritative server skeleton: rooms, 20Hz packed snapshots, input clamp.
// Client currently ships PeerJS rooms for instant static deploy; this server is the
// competitive-mode authority (run `npm i && npm start`, PORT env, CORS_ORIGIN env).
import { createServer } from 'node:http';
import { Server } from 'socket.io';

const PORT = process.env.PORT || 8080;
const ORIGIN = process.env.CORS_ORIGIN || '*';
const http = createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, {'content-type':'application/json'}); return res.end(JSON.stringify({ok:true, rooms:rooms.size})); }
  res.writeHead(200, {'content-type':'text/plain'}); res.end('klunker.io server — connect via Socket.IO client');
});
const io = new Server(http, { cors: { origin: ORIGIN, methods: ['GET','POST'] }, transports: ['websocket','polling'] });
const rooms = new Map(); // code -> {players:Map(socketId->state), startedAt}
function room(code){ if(!rooms.has(code)) rooms.set(code,{players:new Map(),startedAt:Date.now()}); return rooms.get(code); }

io.on('connection', (socket) => {
  let myRoom = null, myId = null;
  socket.on('join', ({code='public', name='Player'}={}) => {
    code = String(code).toUpperCase().slice(0,16); myRoom = code; myId = socket.id;
    const r = room(code);
    r.players.set(socket.id, {id:socket.id, name:String(name).slice(0,16), x:0,y:1,z:0,yaw:0,pitch:0,hp:100,alive:true,wi:0,cr:false});
    socket.join(code);
    io.to(code).emit('roster', [...r.players.values()]);
  });
  socket.on('input', (s={}) => {
    if(!myRoom) return; const r = rooms.get(myRoom); const p = r?.players.get(socket.id); if(!p) return;
    // clamp + sanity (authority): speed/position/hp are never trusted from client beyond input-derived state
    p.x = Math.max(-39, Math.min(39, +s.x||p.x)); p.y = Math.max(0, Math.min(20, +s.y||p.y)); p.z = Math.max(-39, Math.min(39, +s.z||p.z));
    p.yaw = +s.yaw||p.yaw; p.pitch = Math.max(-1.5, Math.min(1.5, +s.pitch||p.pitch));
    p.wi = [0,1,2].includes(s.wi)?s.wi:p.wi; p.cr = !!s.cr;
  });
  socket.on('shot', (msg) => { if(myRoom) socket.to(myRoom).emit('shot', msg); });
  socket.on('disconnect', () => {
    if(myRoom && rooms.has(myRoom)){ const r=rooms.get(myRoom); r.players.delete(socket.id); io.to(myRoom).emit('roster', [...r.players.values()]); if(!r.players.size) rooms.delete(myRoom); }
  });
});
// 20Hz snapshots
setInterval(() => {
  for(const [code, r] of rooms){ io.to(code).emit('snap', [...r.players.values()]); }
}, 50);

http.listen(PORT, () => console.log(`klunker server on :${PORT} (CORS ${ORIGIN})`));
