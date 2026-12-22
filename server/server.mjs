// klunker.io authoritative server v43: the SERVER decides hits and simulates bots.
// Client sends only: inputs (move/yaw/pitch/weapon/crouch) and shot rays (origin+dir+weapon+map).
// Server raycasts the ray against the exported map AABBs and victim spheres (head/body),
// applies server-owned HP/damage, rate-limits per weapon, clamps speed (anti-teleport),
// spawns per-map, and broadcasts 20Hz snapshots. Client victim/headshot claims are ignored.
import { createServer } from 'node:http';
import { scryptSync, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFile } from 'node:fs';
import { Server } from 'socket.io';

const PORT = process.env.PORT || 8080;
const ORIGIN = process.env.CORS_ORIGIN || '*';
const MAPS = JSON.parse(readFileSync(new URL('./maps.json', import.meta.url), 'utf8'));
const WEAPONS = [
  { dmg: 24, interval: 95,  range: 200 },
  { dmg: 13, interval: 55,  range: 140 },
  { dmg: 95, interval: 1050, range: 300 },
  { dmg: 9, interval: 850, range: 70 },
  { dmg: 18, interval: 110, range: 180 },
  { dmg: 21, interval: 220, range: 150 },
];
const CLASSES = {
  assault:{hp:100, speed:1.0, weapon:0},
  scout:{hp:85, speed:1.15, weapon:1},
  marksman:{hp:90, speed:0.95, weapon:2},
  brute:{hp:140, speed:0.85, weapon:3},
  gunner:{hp:115, speed:0.92, weapon:4},
};
const CLASS_KEYS = Object.keys(CLASSES);
function classKeyOf(k){ return CLASSES[k]?k:'assault'; }
function maxHpOf(p){ return (p && CLASSES[p.classKey]) ? CLASSES[p.classKey].hp : 100; }

// --- server-side career (v10, persisted v11): keyed by normalized callsign, saved to career.json on disk ---
const careerByName = new Map();
// --- accounts (v13): password login protects a callsign's career. Salted scrypt hashes only, never plaintext.
const accountsByName = new Map(); // key -> {salt, hash}
// v20: session tokens are deterministic HMACs of the account's salt+hash, so a token issued before a server restart still validates after restart (no re-login) and nothing token-shaped lives only in memory.
const CAREER_FILE = process.env.CAREER_FILE ? new URL(process.env.CAREER_FILE, import.meta.url) : new URL('./career.json', import.meta.url);
try { const saved = JSON.parse(readFileSync(CAREER_FILE, 'utf8')); const careers = (saved && saved.careers) ? saved.careers : saved; for (const [k,v] of Object.entries(careers||{})) if (v && typeof v==='object' && ('matches' in v || 'kills' in v)) careerByName.set(k, {matches:v.matches||0,kills:v.kills||0,deaths:v.deaths||0,bestKills:v.bestKills||0}); if (saved && saved.accounts) for (const [k,v] of Object.entries(saved.accounts)) if (v && v.salt && v.hash) accountsByName.set(k, {salt:v.salt, hash:v.hash}); } catch(e) { /* first boot: no file yet */ }
let careerSaveTimer=null;
function writeStores(){
  const payload=JSON.stringify({careers:Object.fromEntries(careerByName), accounts:Object.fromEntries(accountsByName)});
  try{ writeFile(CAREER_FILE, payload, ()=>{}); }catch(e){}
  // v17: NEVER write to the durable store until its load has succeeded, or a failed load + early save would overwrite newer durable data with stale local state.
  if(MANTLE_NS && MANTLE_KEY && durableLoaded){ fetch(`https://mantledb.sh/v2/${MANTLE_NS}/db`, {method:'POST', headers:{'Content-Type':'application/json','X-Mantle-Key':MANTLE_KEY}, body:payload}).catch(()=>{}); }
}
function scheduleCareerSave(){ if(careerSaveTimer) return; careerSaveTimer=setTimeout(()=>{ careerSaveTimer=null; writeStores(); }, 400); }
const MANTLE_NS = process.env.MANTLE_NS || '';
const MANTLE_KEY = process.env.MANTLE_KEY || '';
let durableStore = !!(MANTLE_NS && MANTLE_KEY);
let durableLoaded = !durableStore;
async function loadDurable(){
  try{
    const r=await fetch(`https://mantledb.sh/v2/${MANTLE_NS}/db`, {headers:{'X-Mantle-Key':MANTLE_KEY}, signal:AbortSignal.timeout(8000)});
    if(!r.ok) return false;
    const d=await r.json();
    if(!d || typeof d!=='object') return false;
    for(const [k,v] of Object.entries(d.careers||{})) if(v && typeof v==='object'){ const cur=careerByName.get(k); if(!cur) careerByName.set(k,{matches:v.matches||0,kills:v.kills||0,deaths:v.deaths||0,bestKills:v.bestKills||0}); else { cur.matches=Math.max(cur.matches,v.matches||0); cur.kills=Math.max(cur.kills,v.kills||0); cur.deaths=Math.max(cur.deaths,v.deaths||0); cur.bestKills=Math.max(cur.bestKills,v.bestKills||0); } }
    for(const [k,v] of Object.entries(d.accounts||{})) if(v && v.salt && v.hash && !accountsByName.has(k)) accountsByName.set(k,{salt:v.salt,hash:v.hash});
    durableLoaded=true; return true;
  }catch(e){ return false; }
}
// v16/v17: load the durable store BEFORE listening; if it fails, durableLoaded stays false (Mantle writes blocked) and we retry in the background, merging before any durable write.
if(durableStore){
  // v17: retry the boot load a few times before listening, so a transient fetch failure does not leave durable accounts missing at first login.
  let ok=false;
  for(let attempt=0; attempt<3 && !ok; attempt++){ ok=await loadDurable(); if(!ok && attempt<2) await new Promise(r=>setTimeout(r,800)); }
  if(!ok){ setTimeout(async()=>{ if(await loadDurable()) writeStores(); }, 5000); }
}
function hashPw(pw, salt){ return scryptSync(String(pw), salt, 64).toString('hex'); }
function tokenFor(key){ const a=accountsByName.get(key); if(!a) return ''; return createHmac('sha256', a.hash).update(key+':'+a.salt).digest('hex'); }
function newToken(key){ return tokenFor(key); }
function accountForToken(tok, key){ if(!tok) return false; const a=accountsByName.get(key); if(!a) return false; const want=Buffer.from(tokenFor(key),'hex'), got=Buffer.from(String(tok),'hex'); return got.length===want.length && timingSafeEqual(got,want); }
function validName(n){ return /^[A-Za-z0-9_]{3,16}$/.test(String(n||'').trim()); }
function careerKey(name){ return String(name||'').trim().toUpperCase().slice(0,16); }
function careerOf(name){ const k=careerKey(name); let c=careerByName.get(k); if(!c){ c={matches:0,kills:0,deaths:0,bestKills:0}; careerByName.set(k,c);} return c; }
function careerPub(name){ const c=careerOf(name); return {...c, level:1+Math.floor(c.kills/25)}; }
function creditKeyOf(p){ return p && p.accountKey ? p.accountKey : p && p.name; }
function creditKill(shooter, victim){
  if(!shooter || shooter.bot) return;
  const c=careerOf(creditKeyOf(shooter)); c.kills++; scheduleCareerSave(); c.bestKills=Math.max(c.bestKills, shooter.kills||0);
  if(victim && !victim.bot){ const vc=careerOf(creditKeyOf(victim)); vc.deaths++; scheduleCareerSave(); }
}
function creditMatch(p){ if(p && !p.bot){ careerOf(creditKeyOf(p)).matches++; scheduleCareerSave(); } }
const http = createServer((req, res) => {
  // v21: CORS for browser-origin calls (v19 warm-up ping, account POSTs from Pages origin). Socket.IO has its own CORS config below.
  res.setHeader('Access-Control-Allow-Origin', ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method==='POST' && (req.url==='/register' || req.url==='/login')) {
    let body=''; req.on('data',c=>{ body+=c; if(body.length>4096) req.destroy(); }); req.on('end',()=>{
      const send=(code,obj)=>{ res.writeHead(code, {'content-type':'application/json'}); res.end(JSON.stringify(obj)); };
      let d={}; try{ d=JSON.parse(body||'{}'); }catch(e){ return send(400,{ok:false,error:'bad json'}); }
      if(!validName(d.name)) return send(400,{ok:false,error:'callsign must be 3-16 letters, numbers or _'});
      if(!d.password || String(d.password).length<6) return send(400,{ok:false,error:'password must be at least 6 characters'});
      const key=careerKey(d.name);
      if(req.url==='/register'){
        if(accountsByName.has(key)) return send(409,{ok:false,error:'that callsign already has an account — sign in instead'});
        const salt=randomBytes(16).toString('hex'); accountsByName.set(key,{salt, hash:hashPw(d.password,salt)}); scheduleCareerSave();
        return send(200,{ok:true, name:key, account:true, token:newToken(key), career:careerPub(key)});
      }
      const a=accountsByName.get(key); if(!a) return send(404,{ok:false,error:'no account for that callsign — register first'});
      const h=Buffer.from(hashPw(d.password,a.salt),'hex'), want=Buffer.from(a.hash,'hex');
      if(h.length!==want.length || !timingSafeEqual(h,want)) return send(401,{ok:false,error:'wrong password'});
      return send(200,{ok:true, name:key, account:true, token:newToken(key), career:careerPub(key)});
    }); return;
  }
  if (req.url.startsWith('/career')) { const u=new URL(req.url,'http://x'); const n=u.searchParams.get('name')||''; res.writeHead(200, {'content-type':'application/json'}); return res.end(JSON.stringify({name:careerKey(n), ...careerPub(n), account:accountsByName.has(careerKey(n))})); }
  if (req.url === '/health') { res.writeHead(200, {'content-type':'application/json'}); return res.end(JSON.stringify({ok:true, service:'klunker-authoritative-v43', durable:durableStore, durableLoaded, rooms:rooms.size, players:[...rooms.values()].reduce((a,r)=>a+r.players.size,0)})); }
  res.writeHead(200, {'content-type':'text/plain'}); res.end('klunker.io authoritative server v43 — connect via Socket.IO client (server-simulated bots fill every room)');
});
const io = new Server(http, { cors: { origin: ORIGIN, methods: ['GET','POST'] }, transports: ['websocket','polling'] });
const rooms = new Map();
function room(code){ if(!rooms.has(code)) rooms.set(code,{players:new Map(),startedAt:Date.now(),map:'depot',mode:'ffa',code,dom:null}); return rooms.get(code); }
function isEnemySrv(r,a,b){ if(!a||!b||a===b) return false; if(r.mode==='teams' && a.team!=null && b.team!=null) return a.team!==b.team; return true; }

// ---------- Domination (v27): 3 server-scored zones, bots capture via waypoints ----------
const DOM_RADIUS = 6, DOM_WIN = 100, DOM_CAPTURE_SEC = 1.5;
function dominationZones(mapKey){
  const m = MAPS[mapKey] || MAPS.depot; const wps = m.waypoints || [];
  if(!wps.length) return [{id:'A',x:-18,y:0,z:0},{id:'B',x:0,y:0,z:0},{id:'C',x:18,y:0,z:0}];
  const pts = [...wps.map(p=>[p[0],p[1]]), ...(m.spawns||[]).map(s=>[s[0],s[2]])];
  const xs = pts.map(p=>p[0]), zs = pts.map(p=>p[1]);
  const minx=Math.min(...xs), maxx=Math.max(...xs), minz=Math.min(...zs), maxz=Math.max(...zs);
  const midz=(minz+maxz)/2;
  const desired = [['A',minx+0.25*(maxx-minx),midz],['B',(minx+maxx)/2,midz],['C',minx+0.75*(maxx-minx),midz]];
  return desired.map(([id,dx,dz])=>{
    let best=wps[0], bd=1e18;
    for(const w of wps){ const d=Math.hypot(w[0]-dx,w[1]-dz); if(d<bd){bd=d;best=w;} }
    return {id, x:best[0], y:0, z:best[1]};
  });
}
function ensureDom(r){
  if(r.mode!=='domination') return null;
  if(!r.dom || r.dom.map!==r.map) r.dom = {map:r.map, zones:dominationZones(r.map).map(z=>({...z, owner:null, capId:null, capProg:0})), scores:{}, winner:null};
  return r.dom;
}
function domPayload(r){
  const d = ensureDom(r); if(!d) return null;
  return {mode:'domination', map:d.map, radius:DOM_RADIUS, win:DOM_WIN, winner:d.winner,
    zones:d.zones.map(z=>({id:z.id,x:z.x,y:z.y,z:z.z,owner:z.owner,ownerName:z.owner&&r.players.get(z.owner)?r.players.get(z.owner).name:null,capId:z.capId,capProg:+z.capProg.toFixed(2)})),
    scores:Object.fromEntries(Object.entries(d.scores).map(([k,v])=>[k,+v.toFixed(1)]))};
}
function domLeader(cands){
  // cands: alive players inside radius with .d distance. Nearest wins unless an opponent is within 2m (contested).
  if(!cands.length) return null;
  const s=[...cands].sort((a,b)=>a.d-b.d);
  if(s.length>1 && s[1].id!==s[0].id && (s[1].d - s[0].d) < 2) return null;
  return s[0];
}
function tickDomination(r, now, dt){
  const d = ensureDom(r); if(!d || d.winner) return;
  for(const z of d.zones){
    const cands=[];
    for(const p of r.players.values()){ if(!p.alive) continue; const dist=Math.hypot(p.x-z.x, p.z-z.z); if(dist<=DOM_RADIUS) cands.push({id:p.id, d:dist}); }
    const lead = domLeader(cands);
    if(!lead){ z.capId=null; z.capProg=0; }
    else if(z.owner===lead.id){ z.capId=null; z.capProg=0; }
    else {
      if(z.capId===lead.id) z.capProg += dt/DOM_CAPTURE_SEC; else { z.capId=lead.id; z.capProg = dt/DOM_CAPTURE_SEC; }
      if(z.capProg>=1){ z.owner=lead.id; z.capId=null; z.capProg=0; }
    }
    if(z.owner && r.players.has(z.owner)){
      d.scores[z.owner]=(d.scores[z.owner]||0)+dt*1; // 1 pt/sec per owned zone
      if(d.scores[z.owner]>=DOM_WIN && !d.winner){ d.winner=z.owner; const wp=r.players.get(z.owner); io.to(r.code).emit('dom', domPayload(r)); io.to(r.code).emit('chat', {from:'SERVER', text:`Domination: ${wp?wp.name:z.owner} reached ${DOM_WIN} and wins`}); }
    }
  }
}

function balanceTeam(r, excludeId){
  const c=[0,0]; for(const p of r.players.values()){ if(p.id===excludeId) continue; if(p.team===0)c[0]++; else if(p.team===1)c[1]++; }
  return c[0]<=c[1]?0:1;
}
const SKIN_KEYS=['neon','ember','violet','ghost'];
function pub(p){ const _career = p.bot?null:careerPub(p.accountKey||p.name); return {career:_career, id:p.id,name:p.name,bot:!!p.bot,skin:p.skin||null,team:(p.team===0||p.team===1)?p.team:null,streak:p.streak||0,class:p.classKey||'assault',maxHp:maxHpOf(p),mode:p._roomMode||undefined,x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch,hp:p.hp,alive:p.alive,wi:p.wi,cr:p.cr,kills:p.kills,deaths:p.deaths}; }
function pickSpawn(r, self){
  let spawns = (MAPS[r.map]||MAPS.depot).spawns;
  const team = self ? self.team : null;
  if(r.mode==='teams' && team!=null){
    const half = spawns.filter(s=> team===0 ? s[2]>=0 : s[2]<=0);
    if(half.length>=2) spawns = half;
  }
  let best=spawns[0], bd=-1;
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


// ---------- Server-simulated bots (same rules, server-decided damage) ----------
const BOT_NAMES = ['Viper','NoScope99','randy','Clutch','bot.exe','SnipeQueen','Gho5t'];
const TARGET_PLAYERS = 8;
function makeBot(r, name, idx){
  const team = r.mode==='teams' ? balanceTeam(r, null) : null;
  const sp = pickSpawn(r, {team});
  const ck = CLASS_KEYS[idx%CLASS_KEYS.length];
  return { id:'bot-'+name, name, bot:true, x:sp.x, y:sp.y, z:sp.z, yaw:Math.PI, pitch:0, team, streak:0, classKey:ck,
    hp:CLASSES[ck].hp, alive:true, wi: CLASSES[ck].weapon, cr:false, kills:0, deaths:0, lastShot:0, lastInput:Date.now(),
    respawnAt:0, vy:0, nextShot:0, wp:null, wpDeadline:0, strafeDir: (idx%2? -1: 1), stuckSince:Date.now(), lastX:sp.x, lastZ:sp.z };
}
function ensureBots(r){
  const humans = [...r.players.values()].filter(p=>!p.bot).length;
  const want = Math.max(0, TARGET_PLAYERS - humans);
  let bots = [...r.players.values()].filter(p=>p.bot);
  let idx = 0;
  while (bots.length < want){
    const name = BOT_NAMES.find(n=>![...r.players.values()].some(p=>p.name===n)) || ('bot'+bots.length);
    const b = makeBot(r, name, idx++);
    r.players.set(b.id, b); bots.push(b);
  }
  while (bots.length > want){ const b = bots.pop(); r.players.delete(b.id); }
}
function losClearSrv(o, t, boxes){
  const dx=t[0]-o[0], dy=t[1]-o[1], dz=t[2]-o[2];
  const dist = Math.hypot(dx,dy,dz); if (dist<0.01) return true;
  const d=[dx/dist,dy/dist,dz/dist];
  let best=dist;
  for (const b of boxes){ const tt=rayBox(o,d,b); if (tt>=0 && tt<best) best=tt; }
  return best >= dist-0.05;
}
// Returns {result, victim, head, dmg, bestT, wallT, point, dir}
function applyRay(r, shooter, o, d, W, now){
  const boxes = (MAPS[r.map]||MAPS.depot).boxes;
  let wallT = W.range;
  for (const b of boxes){ const t=rayBox(o,d,b); if (t>=0 && t<wallT) wallT=t; }
  let bestT=W.range, victim=null, head=false;
  for (const v of r.players.values()){
    if (v===shooter || !v.alive) continue;
    if (!isEnemySrv(r, shooter, v)) continue;
    let t = raySphere(o,d, v.x, v.y+1.62, v.z, 0.34);
    let isHead = true;
    if (!(t>=0 && t<bestT)) { t = raySphere(o,d, v.x, v.y+0.95, v.z, 0.62); isHead=false; }
    if (t>=0 && t<bestT && t<wallT){ bestT=t; victim=v; head=isHead; }
  }
  const tHit = victim ? bestT : wallT;
  const point = [o[0]+d[0]*tHit, o[1]+d[1]*tHit, o[2]+d[2]*tHit];
  let result = {hit:false, kill:false};
  if (victim){
    const fall = 1 - 0.45*Math.min(1, bestT/90);
    const dmg = Math.max(1, Math.round(W.dmg * (head?2.1:1) * fall));
    victim.hp -= dmg; victim.lastHurtAt = now;
    result = {hit:true, kill:victim.hp<=0, dmg, head, victimId:victim.id};
    if (victim.hp<=0){ victim.alive=false; victim.deaths++; shooter.kills++; creditKill(shooter, victim); shooter.streak=(shooter.streak||0)+1; victim.streak=0; victim.respawnAt = now+2000; result.streak=shooter.streak; }
    return {result, victim, head, dmg, bestT, wallT, point, dir:d};
  }
  return {result, victim:null, head:false, dmg:0, bestT:wallT, wallT, point, dir:d};
}
function applyShot(r, shooter, o, d, wi, now){
  const W = WEAPONS[wi];
  const pellets = wi===3 ? 8 : 1;
  let agg=null;
  for(let pi=0; pi<pellets; pi++){
    let dd=d;
    if(pi>0){
      dd=[d[0]+(Math.random()*2-1)*0.055, d[1]+(Math.random()*2-1)*0.055, d[2]+(Math.random()*2-1)*0.055];
      const L=Math.hypot(dd[0],dd[1],dd[2])||1; dd=[dd[0]/L,dd[1]/L,dd[2]/L];
    }
    const res = applyRay(r, shooter, o, dd, W, now);
    if(!agg){ agg=res; }
    else {
      agg.dmg=(agg.dmg||0)+(res.dmg||0);
      if(res.result.hit){ agg.result={hit:true, kill:agg.result.kill||res.result.kill, dmg:agg.dmg, head:agg.head||res.head, victimId:(res.victim||agg.victim||{}).id}; if(!agg.victim && res.victim){agg.victim=res.victim; agg.head=res.head;} if(res.head&&res.victim===agg.victim) agg.head=true; if(agg.victim&&agg.victim.hp<=0) agg.result.kill=true; }
      if(res.point && (!agg.point || Math.hypot(res.point[0]-o[0],res.point[1]-o[1],res.point[2]-o[2]) < Math.hypot(agg.point[0]-o[0],agg.point[1]-o[1],agg.point[2]-o[2]))) agg.point=res.point;
    }
  }
  return agg;
}
function angNorm(a){ while(a>Math.PI)a-=Math.PI*2; while(a<-Math.PI)a+=Math.PI*2; return a; }
function stepBots(r, now, dt){
  const boxes = (MAPS[r.map]||MAPS.depot).boxes;
  const wps = ((MAPS[r.map]||MAPS.depot).waypoints)||[];
  for (const bot of r.players.values()){
    if (!bot.bot || !bot.alive) continue;
    // nearest enemy with LOS
    let target=null, bd=1e9;
    for (const e of r.players.values()){
      if (e===bot || !e.alive || !isEnemySrv(r, bot, e)) continue;
      const d=Math.hypot(e.x-bot.x, e.z-bot.z); if (d<bd){bd=d;target=e;}
    }
    const eye=[bot.x, bot.y+1.5, bot.z];
    let vis=null;
    if (target && bd<42){
      const chest=[target.x, target.y+(target.cr?0.85:1.1), target.z];
      if (losClearSrv(eye, chest, boxes)) vis=target;
    }
    let destX, destZ, speed=7.4, wantYaw;
    if (vis){
      const dx=vis.x-bot.x, dz=vis.z-bot.z, dist=Math.hypot(dx,dz)||0.001;
      const aimYaw=Math.atan2(-dx,-dz);
      bot.yaw += Math.max(-3*dt, Math.min(3*dt, angNorm(aimYaw-bot.yaw)*Math.min(1,dt*10)));
      bot.pitch = Math.max(-1, Math.min(1, Math.atan2((vis.y+1.05)-(bot.y+1.45), dist)));
      const pref = bot.wi===3?7: bot.wi===2?24: bot.wi===1?9:15;
      const fwd = dist>pref+2 ? 1 : (dist<pref-3 ? -0.6 : 0);
      const strafe = bot.strafeDir * (dist<20?1:0.3);
      if (Math.random()<dt*0.4) bot.strafeDir*=-1;
      // wish dir in world space: forward (-sin,-cos)*fwd + right (cos,-sin)*strafe
      const sin=Math.sin(bot.yaw), cos=Math.cos(bot.yaw);
      let wx=(-sin)*fwd + cos*strafe, wz=(-cos)*fwd + (-sin)*strafe;
      const wl=Math.hypot(wx,wz)||1; wx/=wl; wz/=wl;
      destX=wx; destZ=wz; // direction, not point
      speed = (dist>22 ? 9.2 : 7.4) * (CLASSES[bot.classKey]?.speed||1);
      bot.cr = (bot.wi===2 && Math.random()<dt*0.3);
      wantYaw = bot.yaw;
      // fire through the same server-decided path as humans
      if (now>=bot.nextShot){
        const W=WEAPONS[bot.wi];
        bot.nextShot = now + W.interval*(1.15+Math.random()*0.75)*(bot.wi===1?1.3:1);
        const aim=[vis.x, vis.y+(vis.cr?0.8:1.15), vis.z];
        let vx=aim[0]-eye[0], vy=aim[1]-eye[1], vz=aim[2]-eye[2];
        const L=Math.hypot(vx,vy,vz)||1; vx/=L; vy/=L; vz/=L;
        const errBase = bot.wi===3?0.055: bot.wi===2?0.012: bot.wi===1?0.05:0.032;
        const err = errBase*(1+dist/60);
        const rx=Math.cos(bot.yaw), rz=-Math.sin(bot.yaw);
        vx += rx*(Math.random()*2-1)*err; vz += rz*(Math.random()*2-1)*err; vy += (Math.random()*2-1)*err*0.7;
        const L2=Math.hypot(vx,vy,vz)||1;
        const res = applyShot(r, bot, eye, [vx/L2,vy/L2,vz/L2], bot.wi, now);
        io.to(r.code).emit('shot', {from:eye, to:res.point, by:bot.name, wi:bot.wi, head:res.head, victimId:res.victim?res.victim.id:null, dmg:res.dmg||undefined, resolved:true});
      }
    } else {
      bot.cr=false;
      if(r.mode==='domination'){
        const d = ensureDom(r);
        const needZone = !bot.wp || now>=(bot.domRetargetAt||0) || Math.hypot(bot.wp.x-bot.x, bot.wp.z-bot.z)<2;
        if(needZone && d){
          // path to a zone via its nearest waypoint (zones are snapped to waypoints), retarget every few seconds
          let best=null, bd=1e18;
          for(const z of d.zones){ if(z.owner===bot.id) continue; const dist=Math.hypot(z.x-bot.x,z.z-bot.z); if(dist<bd){bd=dist;best=z;} }
          if(!best) best=d.zones[0];
          let bw=wps.length?wps[0]:[best.x,best.z], bwd=1e18;
          for(const w of wps){ const wd=Math.hypot(w[0]-best.x, w[1]-best.z); if(wd<bwd){bwd=wd;bw=w;} }
          bot.domZoneId=best.id;
          bot.wp = {x:bw[0]+(Math.random()*2-1), z:bw[1]+(Math.random()*2-1)};
          bot.domRetargetAt = now + 3000 + Math.random()*2000;
          bot.wpDeadline = now + 4000 + Math.random()*3000;
          bot.stuckSince = now; bot.lastX=bot.x; bot.lastZ=bot.z;
        }
      } else if (!bot.wp || now>bot.wpDeadline || Math.hypot(bot.wp.x-bot.x, bot.wp.z-bot.z)<2){
        const w = wps.length? wps[Math.floor(Math.random()*wps.length)] : [0,0];
        bot.wp = {x:w[0]+(Math.random()*6-3), z:w[1]+(Math.random()*6-3)};
        bot.wpDeadline = now + 8000 + Math.random()*6000;
        bot.stuckSince = now; bot.lastX=bot.x; bot.lastZ=bot.z;
      }
      const dx=bot.wp.x-bot.x, dz=bot.wp.z-bot.z, dist=Math.hypot(dx,dz)||0.001;
      wantYaw = Math.atan2(-dx,-dz);
      bot.yaw += Math.max(-3*dt, Math.min(3*dt, angNorm(wantYaw-bot.yaw)));
      bot.pitch *= 0.8;
      destX=dx/dist; destZ=dz/dist;
      speed = (dist>14 ? 9.2 : 7.4) * (CLASSES[bot.classKey]?.speed||1);
      // stuck? hop + re-pick waypoint
      if (now-bot.stuckSince>900){
        if (Math.hypot(bot.x-bot.lastX, bot.z-bot.lastZ)<0.6 && bot.vy===0) bot.vy=7.5;
        bot.wp=null; bot.stuckSince=now; bot.lastX=bot.x; bot.lastZ=bot.z;
      }
      if (Math.random()<dt*0.3 && bot.vy===0) bot.vy=7.5;
    }
    // integrate + gravity + collide
    bot.x += destX*speed*dt; bot.z += destZ*speed*dt;
    if (bot.vy!==0 || bot.y>0){ bot.vy -= 23*dt; if(bot.vy<-30)bot.vy=-30; bot.y += bot.vy*dt; if(bot.y<=0){bot.y=0;bot.vy=0;} }
    resolveCollisions(r, bot);
  }
}

io.on('connection', (socket) => {
  let myRoom = null;
  socket.on('join', ({code='public', name='Player', map='depot', skin=null, mode=null, class:classKey=null, token=null}={}) => {
    const key0=careerKey(name); const isAcct=accountsByName.has(key0);
    if(isAcct && !accountForToken(token,key0)){ socket.emit('authError',{error:'That callsign has a password account. Sign in with its password to play as it.'}); return; }
    code = String(code).toUpperCase().slice(0,16); myRoom = code;
    const r = room(code);
    if (map==='lockdown'||map==='depot'||map==='docks'||map==='foundry'||map==='skyline'||map==='crossroads'||map==='harbor'||map==='mesa'||map==='vault'||map==='rooftop'||map==='substation'||map==='yard'||map==='gallery'||map==='atrium'||map==='depot2'||map==='clinic'||map==='harbor2'||map==='vertigo'||map==='foundry2'||map==='skyline2'||map==='lockdown2'||map==='docks2'||map==='mesa2'||map==='crossroads2') r.map = map;
    if (mode==='teams'||mode==='ffa'||mode==='domination') r.mode = mode;
    const prev = r.players.get(socket.id);
    if (!prev) {
      const team = r.mode==='teams' ? balanceTeam(r, null) : null;
      const sp = pickSpawn(r, {team});
      const ck=classKeyOf(classKey);
      creditMatch({name:String(name), bot:false, accountKey:isAcct?key0:null}); r.players.set(socket.id, {id:socket.id, accountKey:isAcct?key0:null, name:String(name).slice(0,16), x:sp.x, y:sp.y, z:sp.z, yaw:Math.PI, pitch:0, hp:CLASSES[ck].hp, alive:true, wi:CLASSES[ck].weapon, classKey:ck, lastHurtAt:0, cr:false, kills:0, deaths:0, lastShot:0, lastInput:Date.now(), respawnAt:0, team, streak:0, skin:SKIN_KEYS.includes(skin)?skin:'neon'});
    } else { prev.name = String(name).slice(0,16); prev.accountKey=isAcct?key0:prev.accountKey; if(SKIN_KEYS.includes(skin)) prev.skin=skin; if(CLASSES[classKey]){ prev.classKey=classKey; prev.wi=CLASSES[classKey].weapon; prev.hp=Math.min(maxHpOf(prev), Math.max(prev.hp, CLASSES[classKey].hp)); } if(r.mode==='teams' && prev.team==null) prev.team=balanceTeam(r, prev.id); if(r.mode==='ffa'||r.mode==='domination') prev.team=null; }
    ensureBots(r);
    socket.join(code);
    io.to(code).emit('roster', [...r.players.values()].map(p=>({...pub(p), mode:r.mode, _roomMode:r.mode})), domPayload(r));
  });
  socket.on('input', (s={}) => {
    if(!myRoom) return; const r = rooms.get(myRoom); const p = r?.players.get(socket.id); if(!p || !p.alive) return;
    const now = Date.now();
    const nx = Math.max(-39, Math.min(39, +s.x||p.x)), ny = Math.max(0, Math.min(20, +s.y||p.y)), nz = Math.max(-39, Math.min(39, +s.z||p.z));
    const dt = Math.max(16, now - (p.lastInput||now)) / 1000;
    const dist = Math.hypot(nx-p.x, ny-p.y, nz-p.z);
    const spdLim = 14*(CLASSES[p.classKey]?.speed||1) + 1.5;
    if (dist <= spdLim) { p.x=nx; p.y=ny; p.z=nz; resolveCollisions(r,p); }
    p.lastInput = now;
    p.yaw = +s.yaw||p.yaw; p.pitch = Math.max(-1.5, Math.min(1.5, +s.pitch||p.pitch));
    p.wi = [0,1,2,3,4,5].includes(s.wi)?s.wi:p.wi; p.cr = !!s.cr; if(SKIN_KEYS.includes(s.skin)) p.skin=s.skin; if(CLASSES[s.class]){ p.classKey=s.class; }
  });
  socket.on('shot', (msg={}) => {
    if(!myRoom) return; const r = rooms.get(myRoom); const shooter = r?.players.get(socket.id); if(!shooter || !shooter.alive) return;
    if (msg.map==='lockdown'||msg.map==='depot'||msg.map==='docks'||msg.map==='foundry'||msg.map==='skyline'||msg.map==='crossroads'||msg.map==='harbor'||msg.map==='mesa'||msg.map==='vault'||msg.map==='rooftop'||msg.map==='substation'||msg.map==='yard'||msg.map==='gallery'||msg.map==='atrium'||msg.map==='depot2'||msg.map==='clinic'||msg.map==='harbor2'||msg.map==='vertigo'||msg.map==='foundry2'||msg.map==='skyline2'||msg.map==='lockdown2'||msg.map==='docks2'||msg.map==='mesa2'||msg.map==='crossroads2') r.map = msg.map;
    if (msg.mode==='teams'||msg.mode==='ffa'||msg.mode==='domination') r.mode = msg.mode;
    const wi = [0,1,2,3,4,5].includes(msg.wi)?msg.wi:shooter.wi; const W = WEAPONS[wi];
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
        const res = applyShot(r, shooter, o, d, wi, now);
        result = res.result;
        if (res.victim) socket.to(myRoom).emit('shot', {from:msg.from, to:msg.to, by:shooter.name, wi, head:res.head, victimId:res.victim.id, dmg:res.dmg, resolved:true});
      }
    }
    // tracer relay for non-hit shots to everyone else
    if (!result.hit) socket.to(myRoom).emit('shot', {from:msg.from, to:msg.to, by:shooter.name, wi, head:false, victimId:null});
    socket.emit('hitResult', result);
  });
  socket.on('disconnect', () => {
    if(myRoom && rooms.has(myRoom)){ const r=rooms.get(myRoom); if(r.dom){ for(const z of r.dom.zones){ if(z.owner===socket.id){z.owner=null;z.capId=null;z.capProg=0;} } delete r.dom.scores[socket.id]; } r.players.delete(socket.id); const humans=[...r.players.values()].filter(p=>!p.bot).length; if(!humans){ rooms.delete(myRoom); } else { ensureBots(r); io.to(myRoom).emit('roster', [...r.players.values()].map(p=>({...pub(p), mode:r.mode, _roomMode:r.mode})), domPayload(r)); } }
  });
});
setInterval(() => {
  const now = Date.now();
  for(const [code, r] of rooms){
    for(const p of r.players.values()){
      if(!p.alive && p.respawnAt && now>=p.respawnAt){ const sp=pickSpawn(r,p); p.x=sp.x; p.y=sp.y; p.z=sp.z; p.vy=0; p.wp=null; p.alive=true; p.hp=maxHpOf(p); p.streak=0; p.lastHurtAt=0; p.lastInput=now; }
      if(p.alive && p.hp<maxHpOf(p) && now-(p.lastHurtAt||0)>4000) p.hp=Math.min(maxHpOf(p), p.hp+18*0.05);
    }
    stepBots(r, now, 0.05);
    if(r.mode==='domination') tickDomination(r, now, 0.05);
    io.to(code).emit('snap', [...r.players.values()].map(p=>({...pub(p), mode:r.mode, _roomMode:r.mode})), domPayload(r));
  }
}, 50);

http.listen(PORT, () => console.log(`klunker authoritative server v43 on :${PORT} (CORS ${ORIGIN})`));
