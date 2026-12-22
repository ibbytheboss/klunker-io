// v41: relative import (no bare specifier) so boot never depends on importmap parse order vs modulepreload timing
import * as THREE from './vendor/three.module.min.js';

// ---------- Klunker engine: pooled FX, instanced map, deterministic controller ----------
const canvas=document.getElementById('c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
const SETTINGS=(()=>{ try{ return Object.assign({sens:0.0022,fov:90,dpr:1.25,shadows:true,invertY:false,map:'depot',server:'',skin:'neon',name:'',mode:'ffa',class:'assault'}, JSON.parse(localStorage.getItem('klunker.settings')||'{}')); }catch(e){ return {sens:0.0022,fov:90,dpr:1.25,shadows:true,invertY:false,map:'depot',server:'',skin:'neon',name:'',mode:'ffa',class:'assault'}; } })();
function saveSettings(){ try{ localStorage.setItem('klunker.settings', JSON.stringify(SETTINGS)); }catch(e){} }
const SKINS={
  neon:{label:'Neon Ops', suit:0x3b82f6, accent:0x7CFF6B},
  ember:{label:'Ember', suit:0xd94f30, accent:0xffb03a},
  violet:{label:'Violet', suit:0x8e44ad, accent:0xff6bd5},
  ghost:{label:'Ghost', suit:0xdfe6ee, accent:0x37e08b},
};
function skinOf(k){ return SKINS[k]||SKINS.neon; }
const CLASSES={
  assault:{label:'Assault', hp:100, speed:1.0, weapon:0, desc:'Balanced rifle trooper'},
  scout:{label:'Scout', hp:85, speed:1.15, weapon:1, desc:'Fast SMG duelist'},
  marksman:{label:'Marksman', hp:90, speed:0.95, weapon:2, desc:'Long-range sniper'},
  brute:{label:'Brute', hp:140, speed:0.85, weapon:3, desc:'Tanky shotgun rusher'},
  gunner:{label:'Gunner', hp:115, speed:0.92, weapon:4, desc:'Sustained-fire LMG gunner'},
};
const CLASS_KEYS=Object.keys(CLASSES);
function classOf(ent){ return CLASSES[ent&&ent.classKey]||CLASSES.assault; }
function maxHpOf(ent){ return (ent&&ent.maxHp)||classOf(ent).hp||100; }
function applyClass(ent,key,full){
  const k=CLASSES[key]?key:'assault'; const c=CLASSES[k];
  ent.classKey=k; ent.maxHp=c.hp; ent.speedMul=c.speed;
  if(full){
    ent.hp=c.hp; ent.weaponIdx=c.weapon; ent.ammo=WEAPONS[c.weapon].mag; ent.reloading=0; ent.cooldown=0;
    if(ent===player && typeof gunModels!=='undefined'){ gunModels.forEach((m,j)=>m.visible=j===c.weapon); }
  }
}
function remoteColors(name){
  const pal=[[0xe74c3c,0xff7847],[0x9b59b6,0xf2c94c],[0x2fb7a5,0xffffff],[0xf39c12,0x2b3444],[0x95a5a6,0xe74c3c],[0xe84393,0x2d3436],[0x2d3436,0x7CFF6B],[0x3b82f6,0x7CFF6B]];
  let h=0; const n=String(name||'G'); for(let i=0;i<n.length;i++) h=(h*31+n.charCodeAt(i))>>>0;
  return pal[h%pal.length];
}
const CAREER=(()=>{ try{ return Object.assign({matches:0,kills:0,deaths:0,bestKills:0}, JSON.parse(localStorage.getItem('klunker.career')||'{}')); }catch(e){ return {matches:0,kills:0,deaths:0,bestKills:0}; } })();
function saveCareer(){ try{ localStorage.setItem('klunker.career', JSON.stringify(CAREER)); }catch(e){} }
let careerLastK=0, careerLastD=0, careerMatchCounted=false;
function syncCareer(){
  const credit = started===true;
  if(player.kills>careerLastK){ if(credit) CAREER.kills+=player.kills-careerLastK; }
  if(player.deaths>careerLastD){ if(credit) CAREER.deaths+=player.deaths-careerLastD; }
  if(player.kills<careerLastK) careerLastK=player.kills;
  if(player.deaths<careerLastD) careerLastD=player.deaths;
  careerLastK=Math.max(careerLastK,player.kills); careerLastD=Math.max(careerLastD,player.deaths);
  if(credit){ CAREER.bestKills=Math.max(CAREER.bestKills, player.kills); saveCareer(); renderCareer(); }
}
function careerLevel(){ return 1+Math.floor((CAREER.kills||0)/25); }
let serverCareer=null;
function renderCareer(){
  const el=document.getElementById('careerLine'); if(!el) return;
  const c=serverCareer?{matches:Math.max(CAREER.matches,serverCareer.matches||0),kills:Math.max(CAREER.kills,serverCareer.kills||0),deaths:Math.max(CAREER.deaths,serverCareer.deaths||0),bestKills:Math.max(CAREER.bestKills,serverCareer.bestKills||0)}:CAREER;
  const lvl=1+Math.floor((c.kills||0)/25);
  el.textContent=`Career · Lv ${lvl} · ${c.matches} matches · ${c.kills} kills · ${c.deaths} deaths · best match ${c.bestKills} kills${serverCareer?' · synced ✓':''}`;
}
// v8.1 perf: migrate bloated saved resolution (old 1.75 default) down; cap initial DPR at 1.25
if((SETTINGS.dpr||0)>=1.5){ SETTINGS.dpr=1.25; try{localStorage.setItem('klunker.settings',JSON.stringify(SETTINGS))}catch(e){} }
let maxDPR=Math.min(SETTINGS.dpr||1.25,1.25);
renderer.setPixelRatio(Math.min(devicePixelRatio,maxDPR));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.18;
renderer.outputColorSpace=THREE.SRGBColorSpace;

const scene=new THREE.Scene();
scene.background=new THREE.Color(0x7fb0e6);
scene.fog=new THREE.Fog(0xa9c9ee,48,155);
const camera=new THREE.PerspectiveCamera(90,innerWidth/innerHeight,0.08,400);
camera.position.set(0,6,14); scene.add(camera);

const hemi=new THREE.HemisphereLight(0xbdd8ff,0x8a6f4d,1.35); scene.add(hemi);
const fill=new THREE.DirectionalLight(0x88aaff,.5); fill.position.set(-40,30,-35); scene.add(fill);
const sun=new THREE.DirectionalLight(0xffe3b3,3.1);
sun.position.set(45,70,25); sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.left=-55; sun.shadow.camera.right=55; sun.shadow.camera.top=55; sun.shadow.camera.bottom=-55;
sun.shadow.camera.near=5; sun.shadow.camera.far=180; sun.shadow.bias=-0.0004;
scene.add(sun); scene.add(sun.target); sun.castShadow=SETTINGS.shadows!==false;

// procedural canvas textures (zero asset loads = instant)
function tex(draw,size=256,rep=1){
  const c=document.createElement('canvas'); c.width=c.height=size; const g=c.getContext('2d'); draw(g,size);
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rep,rep);
  t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
const rnd=(a,b)=>a+Math.random()*(b-a);
const concreteTex=tex((g,s)=>{ g.fillStyle='#b7bdc5';g.fillRect(0,0,s,s);
  for(let i=0;i<2800;i++){ g.fillStyle=`rgba(${rnd(85,185)|0},${rnd(90,175)|0},${rnd(85,165)|0},${rnd(.08,.3)})`; g.fillRect(rnd(0,s),rnd(0,s),rnd(1,4),rnd(1,4)); }
  for(let i=0;i<22;i++){ g.fillStyle=`rgba(66,72,80,${rnd(.05,.15)})`; g.fillRect(rnd(0,s),0,rnd(3,14),rnd(40,170)); }
  g.strokeStyle='rgba(48,54,60,.75)'; g.lineWidth=4; g.strokeRect(2,2,s-4,s-4);
  g.lineWidth=2; g.strokeStyle='rgba(70,76,84,.55)'; g.beginPath();g.moveTo(0,s/2);g.lineTo(s,s/2);g.moveTo(s/2,0);g.lineTo(s/2,s);g.stroke();
  g.fillStyle='rgba(235,240,245,.85)'; for(const [rx,ry] of [[14,14],[s-14,14],[14,s-14],[s-14,s-14],[s/2,14],[s/2,s-14],[14,s/2],[s-14,s/2]]){ g.beginPath(); g.arc(rx,ry,3,0,7); g.fill(); }
  const grd=g.createLinearGradient(0,s*.78,0,s); grd.addColorStop(0,'rgba(62,56,44,0)'); grd.addColorStop(1,'rgba(62,56,44,.38)'); g.fillStyle=grd; g.fillRect(0,s*.78,s,s*.22); },256,2);
const crateTex=tex((g,s)=>{ g.fillStyle='#a9763c';g.fillRect(0,0,s,s);
  for(let y=0;y<s;y+=36){ g.fillStyle=`rgba(${rnd(140,185)|0},${rnd(95,125)|0},40,${rnd(.25,.5)})`; g.fillRect(0,y,s,30); g.fillStyle='rgba(90,58,22,.85)'; g.fillRect(0,y+32,s,4); }
  for(let i=0;i<420;i++){g.fillStyle=`rgba(70,44,14,${rnd(.05,.22)})`;g.fillRect(rnd(0,s),rnd(0,s),rnd(6,26),2);}
  g.strokeStyle='#5f3d17';g.lineWidth=16;g.strokeRect(8,8,s-16,s-16);
  g.lineWidth=10; g.strokeStyle='rgba(95,61,23,.9)'; g.beginPath();g.moveTo(10,10);g.lineTo(s-10,s-10);g.moveTo(s-10,10);g.lineTo(10,s-10);g.stroke();
  g.fillStyle='rgba(255,230,170,.75)'; g.font='bold 26px sans-serif'; g.fillText('KL-07',18,44);
  g.fillStyle='rgba(40,26,10,.85)'; for(const [ax,ay] of [[16,16],[s-16,16],[16,s-16],[s-16,s-16]]){ g.beginPath(); g.arc(ax,ay,4,0,7); g.fill(); } });
const metalTex=tex((g,s)=>{ g.fillStyle='#54748c';g.fillRect(0,0,s,s);
  for(let i=0;i<900;i++){g.fillStyle=`rgba(200,230,250,${rnd(.03,.12)})`;g.fillRect(rnd(0,s),rnd(0,s),rnd(1,3),rnd(8,30));}
  for(let x=0;x<s;x+=64){ g.fillStyle='rgba(16,32,48,.55)'; g.fillRect(x,0,5,s); g.fillStyle='rgba(210,230,245,.18)'; g.fillRect(x+5,0,2,s); }
  g.strokeStyle='rgba(18,30,44,.7)'; g.lineWidth=3; g.strokeRect(3,3,s-6,s-6);
  g.fillStyle='rgba(225,238,248,.9)'; for(let yy=16;yy<s;yy+=32) for(const xx of [14,s-14]){ g.beginPath(); g.arc(xx,yy,3,0,7); g.fill(); }
  for(let i=0;i<14;i++){ g.fillStyle=`rgba(150,90,40,${rnd(.08,.2)})`; g.fillRect(rnd(0,s),rnd(0,s*.5),rnd(2,5),rnd(20,80)); }
  for(let i=0;i<26;i++){ g.strokeStyle=`rgba(220,238,250,${rnd(.1,.3)})`; g.lineWidth=1; g.beginPath(); const sx=rnd(0,s),sy=rnd(0,s); g.moveTo(sx,sy); g.lineTo(sx+rnd(-30,30),sy+rnd(-6,6)); g.stroke(); } });
const floorTex=tex((g,s)=>{ g.fillStyle='#7e858e';g.fillRect(0,0,s,s);
  for(let i=0;i<3200;i++){g.fillStyle=`rgba(${rnd(96,168)|0},${rnd(100,163)|0},${rnd(92,158)|0},${rnd(.08,.25)})`;g.fillRect(rnd(0,s),rnd(0,s),rnd(1,4),rnd(1,4));}
  for(let i=0;i<30;i++){ g.fillStyle=`rgba(52,56,60,${rnd(.06,.18)})`; g.beginPath(); g.ellipse(rnd(0,s),rnd(0,s),rnd(8,30),rnd(4,14),rnd(0,3),0,7); g.fill(); }
  g.strokeStyle='rgba(42,46,50,.75)';g.lineWidth=5;g.strokeRect(2,2,s-4,s-4);
  g.strokeStyle='rgba(60,64,68,.5)';g.lineWidth=2; g.beginPath(); g.moveTo(s/2,0);g.lineTo(s/2,s); g.moveTo(0,s/2);g.lineTo(s,s/2); g.stroke(); },256,16);
const MAT={
  concrete:new THREE.MeshStandardMaterial({map:concreteTex,roughness:.88,metalness:.04}),
  crate:new THREE.MeshStandardMaterial({map:crateTex,roughness:.85}),
  metal:new THREE.MeshStandardMaterial({map:metalTex,roughness:.42,metalness:.72}),
  floor:new THREE.MeshStandardMaterial({map:floorTex,roughness:.93,metalness:.02}),
  dark:new THREE.MeshStandardMaterial({color:0x232c3d,roughness:.62,metalness:.42}),
  accent:new THREE.MeshStandardMaterial({color:0xff7847,roughness:.6,metalness:.1}),
  accent2:new THREE.MeshStandardMaterial({color:0x2fb7a5,roughness:.6,metalness:.1}),
  white:new THREE.MeshStandardMaterial({color:0xe8edf2,roughness:.7}),
  yellow:new THREE.MeshStandardMaterial({color:0xf2c94c,roughness:.6}),
};

// ---------- Map: instanced by material, AABB colliders ----------
const colliders=[]; // {min:Vector3,max:Vector3}
const boxBuckets=new Map(); // mat -> [{p:Vector3,s:Vector3,ry}]
const mapGroup=new THREE.Group(); scene.add(mapGroup);
let currentMap=new URLSearchParams(location.search).get('map')||SETTINGS.map||'depot';
if(currentMap!=='lockdown'&&currentMap!=='docks'&&currentMap!=='foundry'&&currentMap!=='skyline'&&currentMap!=='crossroads'&&currentMap!=='harbor'&&currentMap!=='mesa'&&currentMap!=='vault'&&currentMap!=='rooftop'&&currentMap!=='substation'&&currentMap!=='yard'&&currentMap!=='gallery'&&currentMap!=='atrium'&&currentMap!=='depot2'&&currentMap!=='clinic'&&currentMap!=='harbor2'&&currentMap!=='vertigo'&&currentMap!=='foundry2'&&currentMap!=='skyline2'&&currentMap!=='lockdown2'&&currentMap!=='docks2'&&currentMap!=='mesa2'&&currentMap!=='crossroads2') currentMap='depot';
function clearMap(){
  colliders.length=0; boxBuckets.clear();
  while(mapGroup.children.length){ const c=mapGroup.children.pop(); c.traverse(o=>{ if(o.geometry)o.geometry.dispose(); }); }
}
function addBox(cx,by,cz,sx,sy,sz,mat='concrete',ry=0,collide=true){
  // by = base Y (bottom). centre y = by+sy/2
  const p=new THREE.Vector3(cx,by+sy/2,cz), s=new THREE.Vector3(sx,sy,sz);
  if(!boxBuckets.has(mat)) boxBuckets.set(mat,[]);
  boxBuckets.get(mat).push({p,s,ry});
  if(collide){
    if(ry===0) colliders.push({min:new THREE.Vector3(cx-sx/2,by,cz-sz/2),max:new THREE.Vector3(cx+sx/2,by+sy,cz+sz/2)});
    else{ const r=Math.max(sx,sz)/2; colliders.push({min:new THREE.Vector3(cx-r,by,cz-r),max:new THREE.Vector3(cx+r,by+sy,cz+r)}); }
  }
  return {p,s};
}
function buildMap(id){
  currentMap = (id==='lockdown'||id==='docks'||id==='foundry'||id==='skyline'||id==='crossroads'||id==='harbor'||id==='mesa'||id==='vault'||id==='rooftop'||id==='substation'||id==='yard'||id==='gallery'||id==='atrium'||id==='depot2'||id==='clinic'||id==='harbor2'||id==='vertigo'||id==='foundry2'||id==='skyline2'||id==='lockdown2'||id==='docks2'||id==='mesa2'||id==='crossroads2') ? id : 'depot';
  clearMap();
  buildLayout(currentMap);
}
function buildLayout(which){
  if(which==='depot'){ buildDepot(); } else if(which==='docks'){ buildDocks(); } else if(which==='foundry'){ buildFoundry(); } else if(which==='skyline'){ buildSkyline(); } else if(which==='crossroads'){ buildCrossroads(); } else if(which==='harbor'){ buildHarbor(); } else if(which==='mesa'){ buildMesa(); } else if(which==='vault'){ buildVault(); } else if(which==='rooftop'){ buildRooftop(); } else if(which==='substation'){ buildSubstation(); } else if(which==='yard'){ buildYard(); } else if(which==='gallery'){ buildGallery(); } else if(which==='atrium'){ buildAtrium(); } else if(which==='depot2'){ buildDepot2(); } else if(which==='clinic'){ buildClinic(); } else if(which==='harbor2'){ buildHarbor2(); } else if(which==='vertigo'){ buildVertigo(); } else if(which==='foundry2'){ buildFoundry2(); } else if(which==='skyline2'){ buildSkyline2(); } else if(which==='lockdown2'){ buildLockdown2(); } else if(which==='docks2'){ buildDocks2(); } else if(which==='mesa2'){ buildMesa2(); } else if(which==='crossroads2'){ buildCrossroads2(); } else { buildLockdown(); }
  emitMapMeshes();
}
function buildDepot(){
  addBox(0,-1,0,84,1,84,'floor');                    // ground slab top y=0
  // perimeter walls
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // central building cluster (two blocks + walkway crates)
  addBox(-14,0,-12,14,5,12,'concrete'); addBox(-14,5,-12,15,0.6,13,'dark');
  addBox(16,0,-14,12,7,10,'concrete'); addBox(16,7,-14,13,0.6,11,'accent');
  addBox(0,0,-24,20,3,6,'metal');
  // containers & barriers
  addBox(-22,0,10,12,2.6,3,'accent2',0); addBox(-22,2.6,10,12,2.6,3,'metal',0);
  addBox(20,0,14,12,2.6,3,'accent',0); addBox(24,0,-2,3,2.6,12,'metal');
  addBox(-4,0,22,16,1.2,2,'concrete'); addBox(8,0,4,10,1.2,2,'concrete');
  addBox(-26,0,-20,10,1.2,2,'concrete'); addBox(28,0,24,12,1.2,2,'concrete');
  // crate stacks / cover
  const crates=[[-8,0,8],[2,0,-6],[6,0,18],[-18,0,-2],[12,0,-22],[-30,0,22],[30,0,-26],[-28,0,-28],[2,0,30],[-12,0,28],[18,0,2],[-2,0,-16]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // stairs to central roof (steps as boxes)
  for(let i=0;i<6;i++) addBox(-24+i*2.2,0,-6,2.2,(i+1)*0.85,3,'metal');
  for(let i=0;i<5;i++) addBox(26-i*2.2,0,-20,2.2,(i+1)*1.1,3,'metal');
  // towers / pillars
  for(const [x,z] of [[-30,-6],[30,8],[0,-32],[34,-30],[-34,30]]) { addBox(x,0,z,3,9,3,'concrete'); addBox(x,9,z,4.4,0.6,4.4,'yellow'); }
  // low cover walls pattern
  addBox(-16,0,18,2,1.4,8,'concrete'); addBox(14,0,-28,8,1.4,2,'concrete');
  addBox(-6,0,-30,2,1.4,8,'concrete'); addBox(30,0,20,8,1.4,2,'concrete');
  // visual pass: centre-lane paint + rooftop trim (deco only, no colliders)
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.1,0.04,3,'yellow',0,false);
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,0.7,'white',0,false);
  addBox(-14,5.6,-12,15.4,0.25,13.4,'accent',0,false); addBox(16,7.6,-14,13.4,0.25,11.4,'accent2',0,false);
}
function buildLockdown(){
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'metal'); addBox(W,0,0,T,H,84,'metal');
  addBox(-25,0,-25,14,5,12,'concrete'); addBox(-25,5,-25,15,0.6,13,'accent2');
  addBox(25,0,-25,14,5,12,'concrete'); addBox(25,5,-25,15,0.6,13,'accent');
  addBox(-25,0,25,14,5,12,'concrete'); addBox(-25,5,25,15,0.6,13,'yellow');
  addBox(25,0,25,14,5,12,'concrete'); addBox(25,5,25,15,0.6,13,'dark');
  addBox(20,0,-10,16,4,14,'metal'); addBox(20,4,-10,17,0.6,15,'accent');
  for(let i=0;i<5;i++) addBox(11-i*1.6,0,-10,1.6,(i+1)*0.8,4,'concrete');
  addBox(-20,0,8,16,4,14,'metal'); addBox(-20,4,8,17,0.6,15,'accent2');
  for(let i=0;i<5;i++) addBox(-11+i*1.6,0,8,1.6,(i+1)*0.8,4,'concrete');
  addBox(-13,0,0,18,3.4,2,'concrete'); addBox(13,0,0,18,3.4,2,'concrete');
  addBox(0,0,-16,2,3.4,16,'concrete');
  addBox(-14,0,20,10,2.6,3,'accent'); addBox(-14,2.6,20,10,2.6,3,'metal');
  addBox(-24,0,14,3,2.6,10,'accent2');
  addBox(16,0,18,10,2.6,3,'accent2'); addBox(16,2.6,18,10,2.6,3,'metal');
  addBox(28,0,10,3,2.6,10,'accent');
  const crates=[[-8,0,-8],[8,0,-8],[-8,0,12],[10,0,14],[-30,0,-6],[30,0,4],[-12,0,-24],[12,0,-26],[-32,0,32],[32,0,30],[6,0,-26],[-6,0,28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  addBox(-16,0,-18,8,1.4,2,'concrete'); addBox(16,0,26,8,1.4,2,'concrete');
  addBox(-28,0,0,2,1.4,10,'concrete'); addBox(28,0,-20,2,1.4,10,'concrete');
  for(const [x,z] of [[-34,-34],[34,-34],[-34,34],[34,34],[0,-34]]) { addBox(x,0,z,3,9,3,'metal'); addBox(x,9,z,4.4,0.6,4.4,'yellow'); }
  // visual pass: teal centre-lane paint (deco only)
  for(let z=-32;z<=32;z+=5) addBox(0,0.02,z,1.4,0.04,2.6,'accent2',0,false);
}
function buildDocks(){
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  addBox(-18,0,-22,22,6,10,'concrete'); addBox(-18,6,-22,23.4,.6,11.4,'accent2');
  addBox(18,0,22,22,6,10,'concrete'); addBox(18,6,22,23.4,.6,11.4,'accent');
  addBox(20,0,-24,14,4,8,'metal'); addBox(-20,0,24,14,4,8,'metal');
  for(let i=0;i<6;i++) addBox(-30+i*2,0,-20,2,(i+1)*1.0,3,'metal');
  for(let i=0;i<6;i++) addBox(30-i*2,0,20,2,(i+1)*1.0,3,'metal');
  for(const sx of [-1,1]){
    addBox(sx*30,0,-8,10,2.6,3,'accent',0); addBox(sx*30,2.6,-8,10,2.6,3,'metal',0); addBox(sx*30,5.2,-8,10,2.6,3,'accent2',0);
    addBox(sx*30,0,10,10,2.6,3,'metal',0); addBox(sx*30,2.6,10,10,2.6,3,'accent',0);
    addBox(sx*12,0,-14,3,2.6,12,'metal',0); addBox(sx*12,0,14,3,2.6,12,'accent2',0);
  }
  for(const [x,z] of [[-26,-16],[26,-16],[-26,16],[26,16]]){ addBox(x,0,z,3,10,3,'dark'); addBox(x,10,z,4.4,.6,4.4,'yellow'); }
  addBox(-8,0,-10,10,1.4,2,'concrete'); addBox(8,0,10,10,1.4,2,'concrete');
  addBox(-16,0,8,2,1.4,8,'concrete'); addBox(16,0,-8,2,1.4,8,'concrete');
  const crates=[[-8,0,-16],[10,0,-14],[-24,0,-6],[24,0,6],[-24,0,14],[24,0,-14],[0,0,-18],[0,0,18],[-34,0,0],[34,0,0],[-6,0,16],[6,0,-16]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'accent2',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-3.4,4,.04,.5,'yellow',0,false); addBox(x,0.02,3.4,4,.04,.5,'yellow',0,false); }
}
function buildFoundry(){
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  addBox(-18,0,-22,20,6,10,'concrete'); addBox(-18,6,-22,21.4,.6,11.4,'accent');
  addBox(18,0,22,20,6,10,'concrete'); addBox(18,6,22,21.4,.6,11.4,'accent2');
  addBox(20,0,-24,12,4,8,'metal'); addBox(-20,0,24,12,4,8,'metal');
  for(let i=0;i<6;i++) addBox(-29+i*2,0,-19,2,(i+1)*1.0,3,'metal');
  for(let i=0;i<6;i++) addBox(29-i*2,0,19,2,(i+1)*1.0,3,'metal');
  for(const [x,z] of [[-32,-32],[32,-32],[-32,32],[32,32]]){ addBox(x,0,z,4,11,4,'dark'); addBox(x,11,z,5,.7,5,'yellow'); }
  for(const sx of [-1,1]){
    addBox(sx*30,0,-8,10,2.6,3,'accent',0); addBox(sx*30,2.6,-8,10,2.6,3,'metal',0);
    addBox(sx*30,0,10,10,2.6,3,'metal',0); addBox(sx*30,2.6,10,10,2.6,3,'accent2',0);
    addBox(sx*12,0,-15,3,2.6,10,'metal',0); addBox(sx*12,0,15,3,2.6,10,'accent',0);
  }
  addBox(-8,0,-8,10,1.4,2,'concrete'); addBox(8,0,8,10,1.4,2,'concrete');
  addBox(-16,0,6,2,1.4,8,'concrete'); addBox(16,0,-6,2,1.4,8,'concrete');
  const crates=[[-8,0,-14],[10,0,-14],[-24,0,-6],[24,0,6],[-24,0,14],[24,0,-14],[-6,0,-20],[6,0,20],[-34,0,0],[34,0,0],[-6,0,16],[6,0,-16]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.4,0.04,3,'accent',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-3.6,4,.04,.5,'yellow',0,false); addBox(x,0.02,3.6,4,.04,.5,'yellow',0,false); }
}

function buildFoundry2(){
  // Foundry II: twin crucible halls flanking a clear east-west casting lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Distinct from Foundry (north-south lane): halls sit north/south of an EW lane with chimney stacks on their roofs, end ingot yards east/west, outer container rows, corner furnace stacks, stair flights up the hall outer faces, split low crucible blocks in the lane, low barriers flanking it, and deterministic crates. The lane stays open end to end between the halls.
  addBox(0,-1,0,84,1,84,'floor');
  const H=6,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'dark'); addBox(W,0,0,T,H,84,'concrete');
  // twin crucible halls north and south of the casting lane, with caps
  addBox(0,0,-13,24,5,12,'concrete'); addBox(0,5,-13,25.4,.6,13.4,'accent');
  addBox(0,0,13,24,5,12,'concrete'); addBox(0,5,13,25.4,.6,13.4,'accent2');
  // chimney stacks on the hall roofs
  for(const sx of [-8,8]) for(const sz of [-13,13]){ addBox(sx,5.6,sz,3,4,3,'dark'); addBox(sx,9.6,sz,4,.6,4,'yellow'); }
  // end ingot yards east and west, clear of the lane strip centre (beyond |x|=24 for tall parts)
  addBox(30,0,-16,12,4,10,'metal'); addBox(30,4,-16,13,.6,11,'accent2');
  addBox(-30,0,16,12,4,10,'metal'); addBox(-30,4,16,13,.6,11,'accent');
  addBox(30,0,18,10,2.6,6,'accent'); addBox(-30,0,-18,10,2.6,6,'accent2');
  // outer container rows along the north and south walls
  for(const sx of [-1,1]){
    addBox(sx*20,0,-30,12,2.6,3,'accent2'); addBox(sx*20,2.6,-30,12,2.6,3,'metal');
    addBox(sx*20,0,30,12,2.6,3,'metal'); addBox(sx*20,2.6,30,12,2.6,3,'accent');
  }
  // stair flights up the outer faces of the crucible halls
  for(let i=0;i<5;i++) addBox(-16+i*1.4,0,-20.5,1.4,(i+1)*1.0,3,'metal');
  for(let i=0;i<5;i++) addBox(16-i*1.4,0,20.5,1.4,(i+1)*1.0,3,'metal');
  // corner furnace stacks
  for(const [x,z] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(x,0,z,3,10,3,'dark'); addBox(x,10,z,4.4,.6,4.4,'yellow'); }
  // split low crucible blocks in the lane (tops y=1 stay lane-clear, centre gap stays open)
  addBox(-8,0,0,8,1,3,'dark'); addBox(8,0,0,8,1,3,'dark');
  // low barriers flanking the casting lane
  addBox(-12,0,-6,10,1.2,2,'concrete'); addBox(12,0,6,10,1.2,2,'concrete');
  addBox(-12,0,6,10,1.2,2,'metal'); addBox(12,0,-6,10,1.2,2,'metal');
  // transverse ingot walls splitting the yards (keeps the EW lane readable)
  addBox(-20,0,-10,2,2.6,8,'concrete'); addBox(20,0,10,2,2.6,8,'concrete');
  addBox(-20,0,10,2,2.6,8,'metal'); addBox(20,0,-10,2,2.6,8,'metal');
  // deterministic crate stacks in the furnace yards (kept off the lane centreline)
  const crates=[[-18,-24],[18,24],[-18,24],[18,-24],[-26,-8],[26,8],[-26,8],[26,-8],[0,-26],[0,26]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco casting-lane paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-3.6,4,.04,.5,'accent',0,false); addBox(x,0.02,3.6,4,.04,.5,'accent2',0,false); }
}

function buildSkyline2(){
  // Skyline II: rooftop skyline variant with a clear east-west helipad lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Four quadrant roof slabs (NW/NE/SW/SE) flank the lane and the central north-south gap, each carrying a water tower, an inner-corner antenna spike, an HVAC unit and a lane-edge parapet rail on its cap. Diagonal helipad blocks sit beyond the east/west lane ends with container stacks in the opposite corners, outer container rows run along the north/south walls, stair flights climb the west face of the NW slab and the east face of the SE slab, corner towers frame the roof, split low blocks sit in the lane, low barriers flank it, transverse walls split the yards, and deterministic crates fill the yards. Distinct from Skyline (north-south central lane between two diagonal roof blocks): Skyline II runs east-west between four quadrant slabs with water towers and helipads.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'dark'); addBox(W,0,0,T,H,84,'concrete');
  // four quadrant roof slabs flanking the EW lane and the central NS gap, with caps (kept clear of the lane strip and the x=0 track)
  for(const [qx,qz,qm] of [[-16,-15,'dark'],[16,-15,'accent'],[-16,15,'accent2'],[16,15,'dark']]){
    addBox(qx,0,qz,18,5,12,'concrete'); addBox(qx,5,qz,19.4,.6,13.4,qm);
    addBox(qx,5.6,qz,4.5,3.5,4.5,'dark'); addBox(qx,9.1,qz,5.5,.6,5.5,'yellow');
  }
  // antenna spikes on the slab inner corners facing the court centre
  for(const [ax,az] of [[-8,-10],[8,-10],[-8,10],[8,10]]){ addBox(ax,5.6,az,.8,5,.8,'dark'); addBox(ax,10.6,az,1.6,.5,1.6,'accent2'); }
  // HVAC units on the slab outer corners
  for(const [hx,hz] of [[-21,-18],[21,-18],[-21,18],[21,18]]){ addBox(hx,5.6,hz,5,1.4,4,'metal'); }
  // parapet rails along the lane edges of the slabs
  for(const px of [-16,16]){ addBox(px,5.6,-9.6,16,1,1.2,'concrete'); addBox(px,5.6,9.6,16,1,1.2,'concrete'); }
  // helipad end blocks beyond the lane ends (tall parts beyond |x|=24), with caps
  addBox(30,0,-18,9,4,10,'metal'); addBox(30,4,-18,10,.6,11,'yellow');
  addBox(-30,0,18,9,4,10,'metal'); addBox(-30,4,18,10,.6,11,'accent2');
  // container stacks in the opposite corners
  addBox(30,0,19,9,2.6,6,'accent'); addBox(30,2.6,19,9,2.6,6,'metal');
  addBox(-30,0,-19,9,2.6,6,'accent2'); addBox(-30,2.6,-19,9,2.6,6,'metal');
  // outer container rows along the north and south walls
  for(const sx of [-1,1]){
    addBox(sx*17,0,-31,14,2.6,3,'accent2'); addBox(sx*17,2.6,-31,14,2.6,3,'metal');
    addBox(sx*17,0,31,14,2.6,3,'metal'); addBox(sx*17,2.6,31,14,2.6,3,'accent');
  }
  // stair flights: up the west face of the NW slab and the east face of the SE slab
  for(let i=0;i<5;i++) addBox(-27,0,-20+i*1.5,3,(i+1)*1.0,1.5,'metal');
  for(let i=0;i<5;i++) addBox(27,0,20-i*1.5,3,(i+1)*1.0,1.5,'metal');
  // corner towers
  for(const [x,z] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(x,0,z,3,10,3,'dark'); addBox(x,10,z,4.4,.6,4.4,'yellow'); }
  // split low blocks in the lane (tops y=1 stay lane-clear, centre gap stays open)
  addBox(-8,0,0,8,1,3,'accent2'); addBox(8,0,0,8,1,3,'accent');
  // low barriers flanking the lane
  addBox(-12,0,-6,10,1.2,2,'concrete'); addBox(12,0,6,10,1.2,2,'concrete');
  addBox(-12,0,6,10,1.2,2,'metal'); addBox(12,0,-6,10,1.2,2,'metal');
  // transverse walls splitting the yards (keeps the EW lane readable)
  addBox(-21,0,-9,2,2.6,8,'concrete'); addBox(21,0,9,2,2.6,8,'concrete');
  addBox(-21,0,9,2,2.6,8,'metal'); addBox(21,0,-9,2,2.6,8,'metal');
  // deterministic crate stacks in the yards (kept off the lane centreline and clear of spawns/waypoints)
  const crates=[[-19,-28],[19,28],[-19,28],[19,-28],[-27,-7],[27,7],[-27,7],[27,-7],[0,-29],[0,29]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco lane paint + helipad markings (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-3.8,4,.04,.5,'accent',0,false); addBox(x,0.02,3.8,4,.04,.5,'accent2',0,false); }
  addBox(30,4.62,-18,5,.04,1.2,'white',0,false); addBox(-30,4.62,18,5,.04,1.2,'white',0,false);
}

function buildLockdown2(){
  // Lockdown II: a distinct fortress variant with a clear east-west lockdown lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Twin cellblock halls run north and south of the lane with watchtowers on their roofs, sally-port end blocks sit beyond the east/west lane ends with container stacks in the opposite corners, outer container rows run along the north and south walls, stair flights climb the outer faces of the halls, corner watchtowers frame the fortress, split low blocks sit in the lane, low barriers flank it, transverse walls split the yards, and deterministic crates fill the yards. Distinct from Lockdown (four corner blocks, mid side platforms with stair flights and a north-south centre spine): Lockdown II runs east-west between twin halls with roof watchtowers and sally-port ends.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'dark'); addBox(W,0,0,T,H,84,'concrete');
  // twin cellblock halls north and south of the lockdown lane, with caps
  addBox(0,0,-14,26,5,12,'concrete'); addBox(0,5,-14,27.4,.6,13.4,'accent');
  addBox(0,0,14,26,5,12,'concrete'); addBox(0,5,14,27.4,.6,13.4,'accent2');
  // watchtowers on the hall roofs
  for(const wx of [-9,9]) for(const wz of [-14,14]){ addBox(wx,5.6,wz,4,3.6,4,'dark'); addBox(wx,9.2,wz,5,.6,5,'yellow'); }
  // sally-port end blocks beyond the lane ends (tall parts beyond |x|=24), with caps
  addBox(31,0,-17,10,4,10,'metal'); addBox(31,4,-17,11,.6,11,'accent2');
  addBox(-31,0,17,10,4,10,'metal'); addBox(-31,4,17,11,.6,11,'accent');
  // container stacks in the opposite corners
  addBox(31,0,18,10,2.6,6,'accent'); addBox(31,2.6,18,10,2.6,6,'metal');
  addBox(-31,0,-18,10,2.6,6,'accent2'); addBox(-31,2.6,-18,10,2.6,6,'metal');
  // outer container rows along the north and south walls
  for(const sx of [-1,1]){
    addBox(sx*19,0,-31,14,2.6,3,'accent2'); addBox(sx*19,2.6,-31,14,2.6,3,'metal');
    addBox(sx*19,0,31,14,2.6,3,'metal'); addBox(sx*19,2.6,31,14,2.6,3,'accent');
  }
  // stair flights up the outer faces of the cellblock halls
  for(let i=0;i<5;i++) addBox(-17+i*1.4,0,-21.5,1.4,(i+1)*1.0,3,'metal');
  for(let i=0;i<5;i++) addBox(17-i*1.4,0,21.5,1.4,(i+1)*1.0,3,'metal');
  // corner watchtowers
  for(const [x,z] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(x,0,z,3,10,3,'dark'); addBox(x,10,z,4.4,.6,4.4,'yellow'); }
  // split low blocks in the lane (tops y=1 stay lane-clear, centre gap stays open)
  addBox(-8,0,0,8,1,3,'dark'); addBox(8,0,0,8,1,3,'dark');
  // low barriers flanking the lockdown lane
  addBox(-12,0,-6,10,1.2,2,'concrete'); addBox(12,0,6,10,1.2,2,'concrete');
  addBox(-12,0,6,10,1.2,2,'metal'); addBox(12,0,-6,10,1.2,2,'metal');
  // transverse walls splitting the yards (keeps the EW lane readable)
  addBox(-21,0,-9,2,2.6,8,'concrete'); addBox(21,0,9,2,2.6,8,'concrete');
  addBox(-21,0,9,2,2.6,8,'metal'); addBox(21,0,-9,2,2.6,8,'metal');
  // deterministic crate stacks in the yards (kept off the lane centreline and clear of spawns/waypoints)
  const crates=[[-19,-28],[19,28],[-19,28],[19,-28],[-27,-7],[27,7],[-27,7],[27,-7],[0,-28],[0,28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco lockdown-lane paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'accent2',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-3.8,4,.04,.5,'yellow',0,false); addBox(x,0.02,3.8,4,.04,.5,'yellow',0,false); }
}

function buildDocks2(){
  // Docks II: segmented twin ferry terminals north and south of a clear east-west dock road (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Each terminal row splits into west/east blocks with a central avenue gap and roof beacons, gantry crane legs frame the road ends with deco overhead beams, end container stacks sit in the opposite corners, outer container rows run along the north and south walls, stair flights climb the outer face of the north-west block and the avenue face of the south-east block, corner crane towers frame the yard, mooring bollards flank the road, split low dock blocks sit in the road, low barriers flank it, transverse walls split the yards, and deterministic crates fill the yards. Distinct from Docks (diagonal warehouse blocks, stair-step ramps and offset container rows): Docks II runs segmented ferry terminals either side of a straight dock road with gantry cranes and bollards.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // segmented ferry terminals north and south, with caps (central avenue gap x -5..5 stays open)
  addBox(-14,0,-14,18,5,12,'concrete'); addBox(-14,5,-14,19.4,.6,13.4,'accent');
  addBox(14,0,-14,18,5,12,'concrete'); addBox(14,5,-14,19.4,.6,13.4,'accent2');
  addBox(-14,0,14,18,5,12,'concrete'); addBox(-14,5,14,19.4,.6,13.4,'accent2');
  addBox(14,0,14,18,5,12,'concrete'); addBox(14,5,14,19.4,.6,13.4,'accent');
  // roof beacons on the terminal blocks
  for(const bx of [-14,14]) for(const bz of [-14,14]){ addBox(bx,5.6,bz,3,1.6,3,'dark'); addBox(bx,7.2,bz,3.6,.5,3.6,'yellow'); }
  // gantry crane legs framing the road ends (tall parts beyond |x|=24), deco overhead beams
  for(const gx of [-29,29]) for(const gz of [-9,9]) addBox(gx,0,gz,3,10,3,'dark');
  addBox(-29,10,0,3,1,21,'yellow',0,false); addBox(29,10,0,3,1,21,'yellow',0,false);
  // container stacks in the opposite corners beyond the road ends
  addBox(31,0,18,10,2.6,6,'accent'); addBox(31,2.6,18,10,2.6,6,'metal');
  addBox(-31,0,-18,10,2.6,6,'accent2'); addBox(-31,2.6,-18,10,2.6,6,'metal');
  // outer container rows along the north and south walls
  for(const sx of [-1,1]){
    addBox(sx*19,0,-31,12,2.6,3,'accent2'); addBox(sx*19,2.6,-31,12,2.6,3,'metal');
    addBox(sx*19,0,31,12,2.6,3,'metal'); addBox(sx*19,2.6,31,12,2.6,3,'accent');
  }
  // stair flights: up the outer face of the north-west block, up the avenue face of the south-east block
  for(let i=0;i<5;i++) addBox(-24.5,0,-17+i*1.4,3,(i+1)*1.0,1.4,'metal');
  for(let i=0;i<5;i++) addBox(3.5,0,17-i*1.4,3,(i+1)*1.0,1.4,'metal');
  // corner crane towers
  for(const [x,z] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(x,0,z,3,10,3,'dark'); addBox(x,10,z,4.4,.6,4.4,'yellow'); }
  // mooring bollards flanking the dock road
  for(const bx of [-24,0,24]) for(const bz of [-6,6]){ addBox(bx,0,bz,1.6,2.2,1.6,'dark'); addBox(bx,2.2,bz,2.2,.5,2.2,'yellow'); }
  // split low dock blocks in the road (tops y=1 stay lane-clear, centre gap stays open)
  addBox(-9,0,0,6,1,3,'dark'); addBox(9,0,0,6,1,3,'dark');
  // low barriers flanking the dock road
  addBox(-12,0,-6,10,1.2,2,'concrete'); addBox(12,0,6,10,1.2,2,'concrete');
  addBox(-12,0,6,10,1.2,2,'metal'); addBox(12,0,-6,10,1.2,2,'metal');
  // transverse walls splitting the yards (keeps the EW road readable)
  addBox(-21,0,-9,2,2.6,8,'concrete'); addBox(21,0,9,2,2.6,8,'concrete');
  addBox(-21,0,9,2,2.6,8,'metal'); addBox(21,0,-9,2,2.6,8,'metal');
  // deterministic crate stacks in the yards (kept off the road centreline and clear of spawns/waypoints)
  const crates=[[-19,-28],[19,28],[-19,28],[19,-28],[-26,13],[26,-13],[-26,-13],[26,13],[0,-28],[0,28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco dock-road paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'accent2',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-3.8,4,.04,.5,'yellow',0,false); addBox(x,0.02,3.8,4,.04,.5,'yellow',0,false); }
}

function buildMesa2(){
  // Mesa II: twin offset mesas NW/SE around a clear east-west canyon lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Twin mesa blocks with caps, roof huts and hut roofs sit diagonally opposite with no centre geometry, a broken canyon wall pair runs NE (segments at z=-16 and offset z=-22) mirrored SW, a raised shelf with a west stair flight runs along part of the north wall while the south yard stays open, lane-end rock pillars frame the road beyond |x|=24, NE/SW yard feature blocks and a south-wall container stack fill the corners, inner buttresses flank the lane approaches, corner mesa towers frame the yard, split low blocks sit in the lane, low barriers flank it, transverse walls split the yards, and deterministic crates fill roofs and yards. Distinct from Mesa (symmetric split central plateau reached by stairs at both ends with continuous canyon walls at z=+-16): Mesa II inverts it to an asymmetric diagonal twin-mesa pair with broken canyon walls and a single north shelf, sharing only the floor and perimeter walls with Mesa.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // twin offset mesas NW and SE with caps (no centre geometry; lane strip stays open)
  addBox(-22,0,-18,16,6,12,'concrete'); addBox(-22,6,-18,17.4,.6,13.4,'accent');
  addBox(22,0,18,16,6,12,'concrete'); addBox(22,6,18,17.4,.6,13.4,'accent2');
  addBox(-22,6.6,-18,6,2.4,5,'dark'); addBox(-22,9.0,-18,6.8,.5,5.8,'yellow');
  addBox(22,6.6,18,6,2.4,5,'dark'); addBox(22,9.0,18,6.8,.5,5.8,'yellow');
  // north shelf with cap and a west-end stair flight up to its top (south yard stays open)
  addBox(-18,0,-27,14,4,5,'metal'); addBox(-18,4,-27,15,.6,6,'accent');
  for(let i=0;i<5;i++) addBox(-31.3+i*1.4,0,-27,1.4,(i+1)*0.8,3,'metal');
  // broken canyon walls: NE pair and SW pair with cross gaps (kept off the lane strip)
  addBox(10,0,-16,12,3.4,2.5,'concrete'); addBox(24,0,-22,8,2.6,2,'concrete');
  addBox(-10,0,16,12,3.4,2.5,'concrete'); addBox(-24,0,22,8,2.6,2,'metal');
  // lane-end rock pillars beyond the lane ends
  for(const gx of [-29,29]) for(const gz of [-9,9]) addBox(gx,0,gz,3,7,3,'dark');
  // NE/SW yard feature blocks with caps
  addBox(22,0,-27,10,3,5,'concrete'); addBox(22,3,-27,11,.5,6,'accent2');
  addBox(-22,0,27,10,3,5,'concrete'); addBox(-22,3,27,11,.5,6,'accent');
  // south-wall container stack (the north wall is carried by the shelf)
  addBox(19,0,31,12,2.6,3,'metal'); addBox(19,2.6,31,12,2.6,3,'accent');
  // inner buttresses flanking the lane approaches (off-lane, low)
  addBox(-6,0,-14,6,2.6,4,'concrete'); addBox(-6,2.6,-14,6.8,.5,4.8,'metal');
  addBox(6,0,14,6,2.6,4,'concrete'); addBox(6,2.6,14,6.8,.5,4.8,'metal');
  // corner mesa towers
  for(const [x,z] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(x,0,z,3,10,3,'dark'); addBox(x,10,z,4.4,.6,4.4,'yellow'); }
  // split low blocks in the lane (tops y=1 stay lane-clear, centre gap stays open)
  addBox(-9,0,0,6,1,3,'dark'); addBox(9,0,0,6,1,3,'dark');
  // low barriers flanking the canyon lane
  addBox(-12,0,-6,10,1.2,2,'concrete'); addBox(12,0,6,10,1.2,2,'concrete');
  addBox(-12,0,6,10,1.2,2,'metal'); addBox(12,0,-6,10,1.2,2,'metal');
  // transverse walls splitting the yards (keeps the EW lane readable)
  addBox(-21,0,-8,2,2.6,8,'concrete'); addBox(21,0,8,2,2.6,8,'concrete');
  addBox(-21,0,8,2,2.6,8,'metal'); addBox(21,0,-8,2,2.6,8,'metal');
  // deterministic crate stacks (kept off the lane centreline and clear of spawns/waypoints)
  const crates=[[-27,6.6,-14],[27,6.6,14],[30,0,-24],[-30,0,24],[15,0,-30],[-15,0,30],[0,0,-28],[0,0,28],[-27,0,-6],[27,0,6]];
  for(let ci=0;ci<crates.length;ci++){ const [x,y,z]=crates[ci]; addBox(x,y,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,y+2.4,z,2.4,2.4,2.4,'crate'); }
  // deco canyon-lane paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-3.8,4,.04,.5,'accent',0,false); addBox(x,0.02,3.8,4,.04,.5,'accent',0,false); }
}

function buildCrossroads2(){
  // Crossroads II: offset rotary cross. Main NE/SW bastions (roof huts) sit on the diagonal the original Crossroads leaves lighter, lighter NW/SE secondary blocks carry the stair flights, corner towers shift to (+-35,+-35) at a slimmer 2.8 profile, and the centre is a low split-block rotary (four top-y=1 blocks with the middle open) instead of the FOUR-arm low cross. Both lanes stay tall-box free (x -3.4..3.4 z -24..24 and z -3.4..3.4 x -24..24 above y=2.5, self-test checks both). Distinct from Crossroads (NW/SE 18-wide mains with caps, NE/SW 14-wide metal blocks, (0,+-12)/(+-12,0) 1.4-high cross arms, (+-14,+-14) horizontal containers, (14,-16)/(-14,16) vertical walls, +-34 towers): Crossroads II swaps the heavy diagonal, moves every feature block off the original grid, and shares only the floor and perimeter walls with Crossroads.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // main NE/SW bastions with caps and roof huts (the heavy diagonal, swapped vs Crossroads)
  addBox(23,0,-23,14,5.5,16,'concrete'); addBox(23,5.5,-23,15.4,.6,17.4,'accent2');
  addBox(23,6.1,-27,6,2.2,6,'dark'); addBox(23,8.3,-27,6.8,.5,6.8,'yellow');
  addBox(-23,0,23,14,5.5,16,'concrete'); addBox(-23,5.5,23,15.4,.6,17.4,'accent');
  addBox(-23,6.1,27,6,2.2,6,'dark'); addBox(-23,8.3,27,6.8,.5,6.8,'yellow');
  // lighter NW/SE secondary blocks with dark caps (the old heavy diagonal, now light)
  addBox(-27,0,-19,11,3.4,10,'metal'); addBox(-27,3.4,-19,12.4,.5,11.4,'dark');
  addBox(27,0,19,11,3.4,10,'metal'); addBox(27,3.4,19,12.4,.5,11.4,'dark');
  // stair flights up the south face of NW and the north face of SE (kept off both lanes)
  for(let i=0;i<5;i++) addBox(-31+i*1.8,0,-12.5,1.8,(i+1)*0.7,4,'metal');
  for(let i=0;i<5;i++) addBox(31-i*1.8,0,12.5,1.8,(i+1)*0.7,4,'metal');
  // corner towers, pushed out to +-35 and slimmed
  for(const [x,z] of [[-35,-35],[35,-35],[-35,35],[35,35]]){ addBox(x,0,z,2.8,9,2.8,'dark'); addBox(x,9,z,4,.5,4,'yellow'); }
  // low split-block rotary centre (tops y=1 stay lane-clear, centre stays open)
  addBox(0,0,-9,3,1,6,'dark'); addBox(0,0,9,3,1,6,'dark');
  addBox(-9,0,0,6,1,3,'dark'); addBox(9,0,0,6,1,3,'dark');
  // inner bastions NW/SE and vertical walls NE/SW (off the original (+-14,+-14)/(+-14,-+16) grid)
  addBox(-14,0,-14,8,2.8,3,'concrete'); addBox(-14,2.8,-14,8.8,.5,3.8,'metal');
  addBox(14,0,14,8,2.8,3,'concrete'); addBox(14,2.8,14,8.8,.5,3.8,'metal');
  addBox(14,0,-14,3,2.8,8,'metal'); addBox(14,2.8,-14,3.8,.5,8.8,'accent2');
  addBox(-14,0,14,3,2.8,8,'accent2'); addBox(-14,2.8,14,3.8,.5,8.8,'metal');
  // E/W vertical container stacks and N/S yard stacks (rotated vs Crossroads)
  addBox(31,0,-8,3,2.6,12,'metal'); addBox(31,2.6,-8,3,2.6,12,'accent');
  addBox(-31,0,8,3,2.6,12,'accent'); addBox(-31,2.6,8,3,2.6,12,'metal');
  addBox(-8,0,-31,12,2.6,3,'accent2'); addBox(-8,2.6,-31,12,2.6,3,'metal');
  addBox(8,0,31,12,2.6,3,'metal'); addBox(8,2.6,31,12,2.6,3,'accent2');
  // deterministic crates: yard stacks off the Crossroads grid, plus one stack on each main bastion roof
  const crates=[[-18,0,-21],[18,0,21],[-7,0,-17],[6,0,18],[-17,0,-7],[17,0,7],[-7,0,8],[7,0,-8],[-24,0,-8],[24,0,8],[-8,0,24],[8,0,-24],[20,6.1,-20],[-20,6.1,20]];
  for(let ci=0;ci<crates.length;ci++){ const [x,y,z]=crates[ci]; addBox(x,y,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,y+2.4,z,2.4,2.4,2.4,'crate'); }
  // deco cross paint (no colliders)
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.2,0.04,3,'yellow',0,false);
  for(let x=-36;x<=36;x+=9) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}

function buildSkyline(){
  // Rooftop arena: perimeter parapets, two roof blocks flanking a clear central lane (x -3.4..3.4, z -24..24 tall-box free), corner towers, crates.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // flanking roof blocks (kept clear of central lane)
  addBox(-20,0,-18,18,5,16,'concrete'); addBox(-20,5,-18,19.4,.6,17.4,'accent');
  addBox(20,0,18,18,5,16,'concrete'); addBox(20,5,18,19.4,.6,17.4,'accent2');
  addBox(-20,0,20,16,3.5,10,'metal'); addBox(20,0,-20,16,3.5,10,'metal');
  for(let i=0;i<5;i++) addBox(-29+i*1.8,0,-14,1.8,(i+1)*1.0,4,'metal');
  for(let i=0;i<5;i++) addBox(29-i*1.8,0,14,1.8,(i+1)*1.0,4,'metal');
  for(const [x,z] of [[-34,-34],[34,-34],[-34,34],[34,34]]){ addBox(x,0,z,3.5,10,3.5,'dark'); addBox(x,10,z,4.8,.6,4.8,'yellow'); }
  // offset low cover (low walls allowed near lane edges, tall cover kept off-centre)
  addBox(-9,0,-6,10,1.4,2,'concrete'); addBox(9,0,6,10,1.4,2,'concrete');
  addBox(-9,0,12,2,1.4,8,'concrete'); addBox(9,0,-12,2,1.4,8,'concrete');
  addBox(-14,0,26,12,2.6,3,'accent'); addBox(14,0,-26,12,2.6,3,'accent2');
  addBox(-14,2.6,26,12,2.6,3,'metal'); addBox(14,2.6,-26,12,2.6,3,'metal');
  const crates=[[-8,0,-16],[10,0,-14],[-24,0,-4],[24,0,4],[-24,0,12],[24,0,-12],[-6,0,20],[6,0,-20],[-34,0,0],[34,0,0],[-6,0,-24],[6,0,24]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.4,0.04,3,'yellow',0,false);
  for(let x=-36;x<=36;x+=9){ addBox(x,0.02,-4,4,.04,.6,'white',0,false); addBox(x,0.02,4,4,.04,.6,'white',0,false); }
}

function buildCrossroads(){
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  addBox(-22,0,-22,18,5,14,'concrete'); addBox(-22,5,-22,19.4,.6,15.4,'accent2');
  addBox(22,0,22,18,5,14,'concrete'); addBox(22,5,22,19.4,.6,15.4,'accent');
  addBox(22,0,-22,14,4,12,'metal'); addBox(-22,0,22,14,4,12,'metal');
  for(let i=0;i<5;i++) addBox(-28+i*1.9,0,-16,1.9,(i+1)*1.0,4,'metal');
  for(let i=0;i<5;i++) addBox(28-i*1.9,0,16,1.9,(i+1)*1.0,4,'metal');
  for(const [x,z] of [[-34,-34],[34,-34],[-34,34],[34,34]]){ addBox(x,0,z,3.5,10,3.5,'dark'); addBox(x,10,z,4.8,.6,4.8,'yellow'); }
  addBox(0,0,-12,1.4,1.4,10,'concrete'); addBox(0,0,12,1.4,1.4,10,'concrete');
  addBox(-12,0,0,10,1.4,1.4,'concrete'); addBox(12,0,0,10,1.4,1.4,'concrete');
  addBox(-14,0,-14,10,2.6,3,'accent'); addBox(14,0,14,10,2.6,3,'accent2');
  addBox(-14,2.6,-14,10,2.6,3,'metal'); addBox(14,2.6,14,10,2.6,3,'metal');
  addBox(14,0,-16,3,2.6,12,'metal'); addBox(-14,0,16,3,2.6,12,'accent');
  const crates=[[-9,0,-22],[9,0,22],[-22,0,-6],[22,0,6],[-26,0,12],[26,0,-12],[-7,0,24],[7,0,-24],[-34,0,0],[34,0,0],[-18,0,20],[18,0,-20]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.2,0.04,3,'yellow',0,false);
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}

function buildHarbor(){
  // Harbor: twin container rows flanking a clear central dock lane (x -3.4..3.4, z -24..24 tall-box free), crane towers at corners.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // long container stacks east/west (tall cover kept off the central lane)
  for(const sx of [-1,1]){
    addBox(sx*20,0,-18,16,2.6,4,'accent',0); addBox(sx*20,2.6,-18,16,2.6,4,'metal',0);
    addBox(sx*20,0,18,16,2.6,4,'metal',0); addBox(sx*20,2.6,18,16,2.6,4,'accent2',0);
    addBox(sx*16,0,0,8,2.6,3,'accent2',0); addBox(sx*16,2.6,0,8,2.6,3,'metal',0);
    addBox(sx*28,0,-6,3,2.6,14,'metal',0); addBox(sx*28,0,8,3,2.6,12,'accent',0);
  }
  // dock sheds north/south flanking the lane ends
  addBox(-18,0,-30,18,5,10,'concrete'); addBox(-18,5,-30,19.4,.6,11.4,'accent');
  addBox(18,0,30,18,5,10,'concrete'); addBox(18,5,30,19.4,.6,11.4,'accent2');
  addBox(18,0,-30,14,4,8,'metal'); addBox(-18,0,30,14,4,8,'metal');
  // crane towers at corners
  for(const [x,z] of [[-34,-34],[34,-34],[-34,34],[34,34]]){ addBox(x,0,z,3.5,11,3.5,'dark'); addBox(x,11,z,5,.6,5,'yellow'); addBox(x,6,z,1.2,5,1.2,'metal'); }
  // low dock cover in/near the lane (low walls only, lane stays tall-free)
  addBox(0,0,-12,6,1.2,2,'concrete'); addBox(0,0,12,6,1.2,2,'concrete');
  addBox(-8,0,0,2,1.4,10,'concrete'); addBox(8,0,0,2,1.4,10,'concrete');
  addBox(-10,0,-22,10,1.4,2,'concrete'); addBox(10,0,22,10,1.4,2,'concrete');
  // stairs up the west shed roof
  for(let i=0;i<6;i++) addBox(-27+i*1.9,0,-26,1.9,(i+1)*0.9,4,'metal');
  const crates=[[-12,0,-20],[12,0,20],[-24,0,-8],[24,0,8],[-24,0,14],[24,0,-14],[0,0,26],[0,0,-26],[-32,0,0],[32,0,0],[-8,0,30],[8,0,-30]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco lane paint (no colliders)
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.4,0.04,3,'accent2',0,false);
  for(let x=-36;x<=36;x+=12){ addBox(x,0.02,-30,5,.04,.7,'white',0,false); addBox(x,0.02,30,5,.04,.7,'white',0,false); }
}

function buildMesa(){
  // Mesa: raised central plateau reached by stairs at both ends, clear east-west lane kept tall-box free on z axis check in selftest (x -24..24 tall free is NOT used; central lane is z -3.4..3.4, x -24..24).
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // central plateau (top y=3) with gap in middle for cross lane
  addBox(-14,0,0,20,3,18,'concrete'); addBox(14,0,0,20,3,18,'concrete');
  addBox(-14,3,0,21,.5,19,'accent'); addBox(14,3,0,21,.5,19,'accent2');
  // stairs up from west/east ground to plateau
  for(let i=0;i<5;i++){ addBox(-26+i*1.6,0,-6,1.6,(i+1)*0.6,5,'metal'); addBox(26-i*1.6,0,6,1.6,(i+1)*0.6,5,'metal'); }
  // corner mesa blocks
  addBox(-26,0,-26,14,5,12,'concrete'); addBox(-26,5,-26,15,.6,13,'yellow');
  addBox(26,0,26,14,5,12,'concrete'); addBox(26,5,26,15,.6,13,'accent');
  addBox(26,0,-26,12,4,10,'metal'); addBox(-26,0,26,12,4,10,'metal');
  // canyon walls flanking middle (tall cover off lane z -3.4..3.4)
  addBox(0,0,-16,30,3.4,3,'concrete'); addBox(0,0,16,30,3.4,3,'concrete');
  addBox(-10,0,-24,14,2.6,3,'accent'); addBox(10,0,24,14,2.6,3,'accent2');
  addBox(-10,2.6,-24,14,2.6,3,'metal'); addBox(10,2.6,24,14,2.6,3,'metal');
  for(const [x,z] of [[-34,-34],[34,-34],[-34,34],[34,34],[0,-34],[0,34]]){ addBox(x,0,z,3.5,10,3.5,'dark'); addBox(x,10,z,4.8,.6,4.8,'yellow'); }
  const crates=[[-8,0,-8],[8,0,8],[-20,0,14],[20,0,-14],[-32,0,-8],[32,0,8],[-14,3.5,-6],[14,3.5,6],[0,0,28],[0,0,-28],[-28,0,28],[28,0,-28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,y,z]=crates[ci]; addBox(x,y,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,y+2.4,z,2.4,2.4,2.4,'crate'); }
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}

function buildVault(){
  // Vault: concentric strongroom ring (gap entries N/S/E/W) around a split central vault chamber; clear north-south lane x -3.4..3.4, z -24..24 tall-box free (self-test checks this).
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'metal'); addBox(W,0,0,T,H,84,'metal');
  // outer strongroom ring at +-24 with centred entry gaps (tall-free lanes preserved)
  addBox(-14,0,-24,20,4,2,'concrete'); addBox(14,0,-24,20,4,2,'concrete'); addBox(0,4,-24,8,3,2,'metal');
  addBox(-14,0,24,20,4,2,'concrete'); addBox(14,0,24,20,4,2,'concrete'); addBox(0,4,24,8,3,2,'metal');
  addBox(-24,0,-14,2,4,20,'concrete'); addBox(-24,0,14,2,4,20,'concrete'); addBox(-24,4,0,2,3,8,'metal');
  addBox(24,0,-14,2,4,20,'concrete'); addBox(24,0,14,2,4,20,'concrete'); addBox(24,4,0,2,3,8,'metal');
  // split central vault chamber flanking the lane (blocks start at |x|=4, lane stays clear)
  addBox(-9,0,0,10,5,14,'concrete'); addBox(-9,5,0,11,.6,15,'accent');
  addBox(9,0,0,10,5,14,'concrete'); addBox(9,5,0,11,.6,15,'accent2');
  // vault-door pillars + lintel deco pillars at the lane mouths
  for(const [x,z] of [[-6,-10],[6,-10],[-6,10],[6,10]]){ addBox(x,0,z,3,7,3,'dark'); addBox(x,7,z,4,.6,4,'yellow'); }
  // corner strongrooms (kept clear of +-32 spawns)
  addBox(-25,0,-25,8,5,8,'concrete'); addBox(-25,5,-25,9,.6,9,'yellow');
  addBox(25,0,25,8,5,8,'concrete'); addBox(25,5,25,9,.6,9,'accent');
  addBox(25,0,-25,8,4,8,'metal'); addBox(-25,0,25,8,4,8,'metal');
  // stairs up the east vault-chamber roof
  for(let i=0;i<5;i++) addBox(16+i*1.4,0,-5,1.4,(i+1)*1.0,4,'metal');
  // low cover (low walls only near the lane)
  addBox(-8,0,-14,10,1.4,2,'concrete'); addBox(8,0,14,10,1.4,2,'concrete');
  addBox(-14,0,8,2,1.4,10,'concrete'); addBox(14,0,-8,2,1.4,10,'concrete');
  addBox(-18,0,-18,10,2.6,3,'accent'); addBox(18,0,18,10,2.6,3,'accent2');
  addBox(18,2.6,18,10,2.6,3,'metal'); addBox(-18,0,-18,10,2.6,3,'metal');
  const crates=[[-16,0,-16],[16,0,16],[-20,0,10],[20,0,-10],[-32,0,-14],[32,0,14],[-10,0,20],[10,0,-20],[-26,0,26],[26,0,-26],[0,0,30],[0,0,-30]];
  for(let ci=0;ci<crates.length;ci++){ const [x,y,z]=crates[ci]; addBox(x,y,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,y+2.4,z,2.4,2.4,2.4,'crate'); }
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.2,0.04,3,'yellow',0,false);
}

function buildRooftop(){
  // Rooftop: HVAC farm around a clear east-west lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Twin HVAC rows north/south with a skylight spine split at centre, overhead ducts, vent stacks, corner water towers, antenna masts between the HVAC units, stair bulkheads at the lane ends and stairs to the north/east HVAC roofs.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // HVAC rows north/south flanking the lane (gap at x=0 holds the antenna masts)
  addBox(-16,0,-18,18,3,6,'metal'); addBox(-16,3,-18,19,.6,7,'accent');
  addBox(16,0,-18,18,3,6,'metal'); addBox(16,3,-18,19,.6,7,'accent2');
  addBox(-16,0,18,18,3,6,'metal'); addBox(-16,3,18,19,.6,7,'accent2');
  addBox(16,0,18,18,3,6,'metal'); addBox(16,3,18,19,.6,7,'accent');
  // stair bulkheads at the lane ends, offset north/south (kept clear of the lane and of corner spawns)
  addBox(-26,0,-14,12,4,10,'concrete'); addBox(-26,4,-14,13,.6,11,'yellow');
  addBox(26,0,14,12,4,10,'concrete'); addBox(26,4,14,13,.6,11,'accent');
  addBox(26,0,-14,12,3.5,10,'metal'); addBox(-26,0,14,12,3.5,10,'metal');
  // overhead duct runs north/south of the lane
  addBox(0,0,-11,26,2.6,3,'accent'); addBox(0,0,11,26,2.6,3,'accent2');
  // vent stacks in the four quadrants between lane and ducts
  for(const [x,z] of [[-18,-8],[18,8],[-18,8],[18,-8]]) addBox(x,0,z,3,4,3,'dark');
  // corner water towers
  for(const [x,z] of [[-28,-28],[28,-28],[-28,28],[28,28]]){ addBox(x,0,z,3.5,10,3.5,'dark'); addBox(x,10,z,4.8,.6,4.8,'yellow'); }
  // antenna masts: in the HVAC gaps and toward the NE/SW corners
  for(const [x,z] of [[0,-18],[0,18],[24,-24],[-24,24]]) addBox(x,0,z,1.2,9,1.2,'dark');
  // split skylight spine in the lane (low, centre gap stays clear for the centre waypoint)
  addBox(-7,0,0,8,1.2,4,'concrete'); addBox(7,0,0,8,1.2,4,'concrete');
  // low lane cover + low offset side walls (low walls only near the lane)
  addBox(-12,0,0,6,1.2,2,'concrete'); addBox(12,0,0,6,1.2,2,'concrete');
  addBox(-12,0,-6,8,1.4,2,'concrete'); addBox(12,0,6,8,1.4,2,'concrete');
  // stairs up to the north-west HVAC roof and the south-east HVAC roof
  for(let i=0;i<5;i++) addBox(-6+i*1.6,0,-13.5,1.6,(i+1)*0.6,3,'metal');
  for(let i=0;i<5;i++) addBox(6-i*1.6,0,13.5,1.6,(i+1)*0.6,3,'metal');
  const crates=[[-14,0,-27],[14,0,27],[-28,0,6],[28,0,-6],[-6,0,24],[6,0,-24],[-20,0,26],[20,0,-26],[0,0,-28],[0,0,28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,y,z]=crates[ci]; addBox(x,y,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,y+2.4,z,2.4,2.4,2.4,'crate'); }
  // deco lane paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}

function buildSubstation(){
  // Substation: open switchyard around a clear east-west bus lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Twin transformer banks north/south with radiator fins and bushings, gantry frames at the lane ends, a control house NE, a maintenance shed NW, a capacitor bank SW and battery containers SE.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // transformer banks north/south flanking the lane (centre gap stays open for the cross lane)
  for(const sz of [-17,17]){
    for(const tx of [-19,19]){
      addBox(tx,0,sz,9,4,6,'metal'); addBox(tx,4,sz,10,0.6,7,'dark');
      addBox(tx-2.5,4.6,sz,1,2,1,'yellow'); addBox(tx+2.5,4.6,sz,1,2,1,'white');
      addBox(tx,0.6,sz+(sz<0?-3.8:3.8),7,2.8,1,'dark');
    }
  }
  // gantry frames at the lane ends (legs collide; crossbeams are deco overhead)
  for(const gx of [-27,27]){ for(const gz of [-9,9]) addBox(gx,0,gz,2,6,2,'dark'); addBox(gx,6,0,1.6,1,20,'metal',0,false); }
  // control house NE + switchgear cabinets along its south face + stairs to its roof
  addBox(24,0,-27,10,4,7,'concrete'); addBox(24,4,-27,10.6,0.6,7.6,'accent');
  for(const cx of [21,24,27]) addBox(cx,0,-22.9,2,2.2,1,'metal');
  for(let i=0;i<5;i++) addBox(13+i*1.4,0,-22,1.4,(i+1)*0.8,2.5,'metal');
  // maintenance shed NW + cabinets
  addBox(-24,0,-27,10,3.5,7,'metal'); addBox(-24,3.5,-27,10.6,0.6,7.6,'yellow');
  for(const cx of [-27,-21]) addBox(cx,0,-22.9,2,2.2,1,'dark');
  // capacitor bank SW: platform + cans on top
  addBox(-24,0,26,10,1,6,'concrete');
  for(const cx of [-27,-24,-21]) addBox(cx,1,26,1.6,2.4,1.6,'accent2');
  // battery containers SE
  addBox(25,0,25,10,2.6,4,'accent2'); addBox(25,2.6,25,10,2.6,4,'metal');
  // breaker rows flanking the lane
  for(const bz of [-7,7]) for(const bx of [-14,0,14]) addBox(bx,0,bz,3,1.8,2,bz<0?'accent':'accent2');
  // low junction boxes in the lane (split at centre, tops y=1.2 stay lane-clear)
  addBox(-7,0,0,8,1.2,4,'concrete'); addBox(7,0,0,8,1.2,4,'concrete');
  // lightning masts toward the east/west walls
  for(const [x,z] of [[-34,-14],[34,-14],[-34,14],[34,14]]) addBox(x,0,z,1.2,9,1.2,'dark');
  const crates=[[-14,0,-27],[14,0,27],[-28,0,6],[28,0,-6],[-6,0,24],[6,0,-24],[-16,0,26],[16,0,-26],[0,0,-28],[0,0,28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco lane paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}

function buildYard(){
  // Yard: industrial scrapyard around a clear north-south haul lane (x -3.4..3.4, z -24..24 tall-box free, self-test checks this). Twin container walls east/west, a scrap press NW, shredder hall NE, gantry crane legs with deco crossbeam, crushed-car stacks, tyre piles, copper-spool blocks and split low car hulks in the lane.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // container walls east/west flanking the haul lane (tall cover kept off the lane)
  for(const sx of [-1,1]){
    addBox(sx*22,0,-20,14,2.6,4,'accent'); addBox(sx*22,2.6,-20,14,2.6,4,'metal');
    addBox(sx*22,0,20,14,2.6,4,'metal'); addBox(sx*22,2.6,20,14,2.6,4,'accent2');
    addBox(sx*30,0,-8,3,2.6,14,'metal'); addBox(sx*30,0,10,3,2.6,12,'accent');
  }
  // scrap press NW: heavy block + ram cap + stairs to its roof
  addBox(-24,0,-27,12,5,9,'dark'); addBox(-24,5,-27,13,.7,10,'yellow');
  for(let i=0;i<5;i++) addBox(-16+i*1.5,0,-24,1.5,(i+1)*1.0,3,'metal');
  // shredder hall NE + intake hopper
  addBox(24,0,-27,12,4,9,'concrete'); addBox(24,4,-27,13,.6,10,'accent');
  addBox(24,0,-21.5,6,2.2,2,'dark');
  // office trailer SW + fuel tanks SE
  addBox(-25,0,27,11,3.4,7,'white'); addBox(-25,3.4,27,11.6,.5,7.6,'accent2');
  addBox(22,0,26,4,3.4,4,'metal'); addBox(27,0,26,4,3.4,4,'dark'); addBox(22,3.4,26,4.6,.5,4.6,'yellow'); addBox(27,3.4,26,4.6,.5,4.6,'yellow');
  // gantry crane legs at the lane shoulders (crossbeam is deco overhead)
  for(const gx of [-9,9]){ for(const gz of [-14,14]) addBox(gx,0,gz,2,7,2,'dark'); }
  addBox(0,7,-14,20,1,1.6,'yellow',0,false); addBox(0,7,14,20,1,1.6,'yellow',0,false);
  addBox(0,6.2,-14,2.4,1.8,2.4,'accent',0,false);
  // crushed-car stacks in the four quadrants: flattened hulks piled 2-3 high
  for(const [cx,cz] of [[-14,-14],[14,14],[-15,15],[15,-15]]){
    addBox(cx,0,cz,5,1.3,2.3,'accent'); addBox(cx,1.3,cz,4.6,1.3,2.1,'metal'); addBox(cx,2.6,cz,5,1.3,2.3,'dark');
  }
  // tyre piles: squat dark stacks between lane and container walls
  for(const [tx,tz] of [[-11,-6],[11,6],[-11,7],[11,-7]]){ addBox(tx,0,tz,2.2,1.1,2.2,'dark'); addBox(tx,1.1,tz,2.2,1.1,2.2,'dark'); }
  // copper-spool blocks near the lane ends
  for(const [x,z] of [[-4,-28],[4,28],[-4,28],[4,-28]]) addBox(x,0,z,2.6,2.2,2.6,'yellow');
  // split low car hulks in the lane (tops y=1.2 stay lane-clear, centre gap open)
  addBox(0,0,-7,4.4,1.2,5,'metal'); addBox(0,0,7,4.4,1.2,5,'accent');
  // low baffle walls flanking the lane
  addBox(-7,0,0,2,1.4,9,'concrete'); addBox(7,0,0,2,1.4,9,'concrete');
  addBox(-12,0,-24,9,1.4,2,'concrete'); addBox(12,0,24,9,1.4,2,'concrete');
  const crates=[[-14,0,-27],[14,0,27],[-28,0,4],[28,0,-4],[-5,0,18],[5,0,-18],[-18,0,26],[18,0,-26],[0,0,-31],[0,0,31]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco haul-lane paint (no colliders)
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.4,0.04,3,'yellow',0,false);
}

function buildGallery(){
  // Gallery: indoor art museum around a clear east-west atrium lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Partition walls at +-24 with centred door gaps and lintels divide corner galleries, north/south wings and side corridors; mezzanine exhibit platforms NW/SE with stairs, sculpture columns with caps in the atrium quadrants, pedestal-and-art rows flanking the lane, corner plinth blocks, wall art panels, low benches and a low centre plinth in the lane, plus storage crates in the corners.
  addBox(0,-1,0,84,1,84,'floor');
  const H=7,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'white'); addBox(0,0,W,84,H,T,'white');
  addBox(-W,0,0,T,H,84,'white'); addBox(W,0,0,T,H,84,'concrete');
  // partition walls north/south at z=+-24 with centred door gaps (lintels above the gaps)
  addBox(-20,0,-24,28,4,2,'concrete'); addBox(20,0,-24,28,4,2,'concrete'); addBox(0,4,-24,12,3,2,'white');
  addBox(-20,0,24,28,4,2,'concrete'); addBox(20,0,24,28,4,2,'concrete'); addBox(0,4,24,12,3,2,'white');
  // partition walls east/west at x=+-24 with centred door gaps (lintels above the gaps)
  addBox(24,0,-15,2,4,18,'concrete'); addBox(24,0,15,2,4,18,'concrete'); addBox(24,4,0,2,3,12,'white');
  addBox(-24,0,-15,2,4,18,'concrete'); addBox(-24,0,15,2,4,18,'concrete'); addBox(-24,4,0,2,3,12,'white');
  // mezzanine exhibit platforms NW and SE (tall-free lane and wing-mid spawns kept clear) + stairs up
  addBox(-16,0,-31,14,3,8,'concrete'); addBox(-16,3,-31,15,.5,9,'accent');
  addBox(16,0,31,14,3,8,'concrete'); addBox(16,3,31,15,.5,9,'accent2');
  for(let i=0;i<5;i++) addBox(-7+i*1.4,0,-31,1.4,(i+1)*0.6,4,'metal');
  for(let i=0;i<5;i++) addBox(7-i*1.4,0,31,1.4,(i+1)*0.6,4,'metal');
  // sculpture columns with caps in the atrium quadrants (flanking the lane, off the door axes)
  for(const [x,z] of [[-15,-15],[15,15],[-15,15],[15,-15]]){ addBox(x,0,z,2.4,4,2.4,'dark'); addBox(x,4,z,3.2,.6,3.2,'yellow'); }
  // pedestal-and-art rows flanking the lane at z=+-8
  for(const pz of [-8,8]) for(const px of [-18,-10,10,18]){ addBox(px,0,pz,1.6,2,1.6,'white'); addBox(px,2,pz,1.3,1.4,1.3,pz<0?'accent':'accent2'); }
  // corner plinth blocks with art caps (kept clear of the +-32 corner spawns)
  for(const [x,z] of [[-27,-27],[27,27],[-27,27],[27,-27]]){ addBox(x,0,z,4,2.2,4,'dark'); addBox(x,2.2,z,2.4,1.6,2.4,'accent'); }
  // wall art panels against the perimeter (kept clear of corner/edge spawns)
  addBox(-20,1,-39,8,3,.6,'accent'); addBox(20,1,-39,8,3,.6,'accent2');
  addBox(-20,1,39,8,3,.6,'accent2'); addBox(20,1,39,8,3,.6,'accent');
  addBox(-39,1,-20,.6,3,8,'accent2'); addBox(39,1,20,.6,3,8,'accent');
  // low benches in the lane + low centre plinth (tops y=1.2 stay lane-clear, centre gap open for the waypoint)
  addBox(-7,0,0,8,1.2,3,'white'); addBox(7,0,0,8,1.2,3,'white');
  // low baffle walls flanking the lane near the door mouths
  addBox(-12,0,-5,8,1.4,2,'concrete'); addBox(12,0,5,8,1.4,2,'concrete');
  addBox(-12,0,5,8,1.4,2,'white'); addBox(12,0,-5,8,1.4,2,'white');
  // overhead deco beams across the atrium (no colliders)
  for(const bx of [-18,0,18]) addBox(bx,6.2,0,1.4,1,34,'dark',0,false);
  const crates=[[-34,0,-14],[34,0,14],[-34,0,14],[34,0,-14],[-6,0,-34],[6,0,34],[20,0,-34],[-20,0,34],[-36,0,-6],[36,0,6]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco atrium runner paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}

function buildAtrium(){
  // Atrium: open-air central court with perimeter cover and a clear east-west centre lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Perimeter ranges along all four sides leave mid-side spawn gaps, corner pavilions and NE/SW raised terraces with stairs give raised cover, a north/south colonnade of capped columns frames the court, quadrant hedges with topiary flank it, and low reflecting pools and benches sit in/flanking the lane (tops stay lane-clear), plus storage crates in the gaps.
  addBox(0,-1,0,84,1,84,'floor');
  const H=5,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'white'); addBox(0,0,W,84,H,T,'white');
  addBox(-W,0,0,T,H,84,'white'); addBox(W,0,0,T,H,84,'concrete');
  // perimeter cover ranges (mid-side gaps keep the (0,+-34) and (+-34,0) spawns clear)
  for(const rz of [-34,34]){
    addBox(-17,0,rz,22,4,8,'concrete'); addBox(-17,4,rz,23,.6,9,'dark');
    addBox(17,0,rz,22,4,8,'concrete'); addBox(17,4,rz,23,.6,9,rz<0?'accent':'accent2');
  }
  for(const rx of [-34,34]){
    addBox(rx,0,-17,8,4,22,'concrete'); addBox(rx,4,-17,9,.6,23,'dark');
    addBox(rx,0,17,8,4,22,'concrete'); addBox(rx,4,17,9,.6,23,rx<0?'accent2':'accent');
  }
  // colonnade: capped columns framing the court north and south (off the centre lane)
  for(const cz of [-16,16]) for(const cx of [-20,-10,0,10,20]){
    addBox(cx,0,cz,2.2,4,2.2,'white'); addBox(cx,4,cz,3,.6,3,cz<0?'yellow':'dark');
  }
  // overhead arcade beams over the colonnades (no colliders)
  for(const cz of [-16,16]) addBox(0,5.2,cz,46,.8,2,'dark',0,false);
  // quadrant hedges with topiary caps flanking the court
  for(const [hx,hz] of [[-14,-22],[14,-22],[-14,22],[14,22]]){
    addBox(hx,0,hz,8,1.8,4,'dark'); addBox(hx,1.8,hz,3,1.6,3,'accent2');
  }
  // raised NE and SW terraces with stairs descending to the court
  addBox(26,0,-26,14,3,8,'concrete'); addBox(26,3,-26,15,.5,9,'accent');
  addBox(-26,0,26,14,3,8,'concrete'); addBox(-26,3,26,15,.5,9,'accent2');
  for(let i=0;i<5;i++) addBox(18-i*1.4,0,-26,1.4,(5-i)*0.6,4,'metal');
  for(let i=0;i<5;i++) addBox(-18+i*1.4,0,26,1.4,(5-i)*0.6,4,'metal');
  // NW/SE corner pavilion blocks with caps (kept clear of the +-32 corner spawns)
  for(const [x,z] of [[-27,-27],[27,27]]){ addBox(x,0,z,4,2.2,4,'dark'); addBox(x,2.2,z,2.4,1.6,2.4,'accent'); }
  // low reflecting pools split in the lane (centre gap stays open for the waypoint; tops y=1 stay lane-clear)
  addBox(-8,0,0,8,1,3,'accent2'); addBox(8,0,0,8,1,3,'accent2');
  // low benches flanking the lane
  addBox(-12,0,-6,8,1.2,2,'white'); addBox(12,0,6,8,1.2,2,'white');
  addBox(-12,0,6,8,1.2,2,'concrete'); addBox(12,0,-6,8,1.2,2,'concrete');
  // storage crates in the perimeter gaps
  const crates=[[-6,0,-24],[6,0,24],[-24,0,8],[24,0,-8],[-12,0,-28],[12,0,28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco court runner paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}
function buildDepot2(){
  // Depot II: expanded twin-depot yard around a clear east-west centre lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Four quadrant warehouse halls with caps and roof stairs (NW/SE), north/south perimeter loading sheds with a mid-side spawn gap, north/south container rows flanking the lane with a centre gap, a gantry crane framing the lane (deco overhead beams), inner-court capped pillars, NE/SW fuel tanks, W/E container racks, four corner towers, split low loading docks in the lane and chequered low barriers flanking it, plus deterministic storage crates in the yards.
  addBox(0,-1,0,84,1,84,'floor');
  const H=6,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'dark'); addBox(W,0,0,T,H,84,'concrete');
  // north/south loading sheds along the perimeter (centre gaps keep the (0,+-34) spawns clear)
  for(const rz of [-34,34]){
    addBox(-18,0,rz,20,4,6,'concrete'); addBox(-18,4,rz,21,.6,7,'dark');
    addBox(18,0,rz,20,4,6,'concrete'); addBox(18,4,rz,21,.6,7,rz<0?'accent':'accent2');
  }
  // four quadrant warehouse halls with caps
  for(const [hx,hz] of [[-24,-24],[24,-24],[-24,24],[24,24]]){
    addBox(hx,0,hz,16,6,10,'concrete'); addBox(hx,6,hz,17,.6,11,'dark');
  }
  // roof stairs on the inner faces of the NW and SE halls
  for(let i=0;i<5;i++) addBox(-14.8+i*1.6,0,-24,1.6,(5-i)*1.1,4,'metal');
  for(let i=0;i<5;i++) addBox(14.8-i*1.6,0,24,1.6,(5-i)*1.1,4,'metal');
  // north/south container rows flanking the lane (centre gap stays open; stacked layer alternates sides)
  addBox(-18,0,-12,14,2.6,3,'accent2'); addBox(-18,2.6,-12,14,2.6,3,'metal');
  addBox(18,0,-12,14,2.6,3,'accent');
  addBox(-18,0,12,14,2.6,3,'accent');
  addBox(18,0,12,14,2.6,3,'accent2'); addBox(18,2.6,12,14,2.6,3,'metal');
  // west/east container racks in the side yards
  addBox(-28,0,-18,3,2.6,10,'metal'); addBox(-28,2.6,-18,3,2.6,10,'accent2');
  addBox(28,0,18,3,2.6,10,'metal'); addBox(28,2.6,18,3,2.6,10,'accent');
  // fuel tanks NE and SW with caps
  addBox(30,0,-14,5,4.5,5,'dark'); addBox(30,4.5,-14,6,.5,6,'yellow');
  addBox(-30,0,14,5,4.5,5,'dark'); addBox(-30,4.5,14,6,.5,6,'yellow');
  // gantry crane legs framing the lane, deco overhead beams join them (no colliders)
  for(const [gx,gz] of [[-18,-8],[-18,8],[18,-8],[18,8]]){ addBox(gx,0,gz,2,7,2,'dark'); addBox(gx,7,gz,2.8,.6,2.8,'yellow'); }
  for(const gx of [-18,18]) addBox(gx,7.6,0,2,.7,20,'yellow',0,false);
  // corner towers
  for(const [tx,tz] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(tx,0,tz,3,9,3,'concrete'); addBox(tx,9,tz,4.4,.6,4.4,'accent'); }
  // inner-court capped pillars flanking the centre
  for(const [px,pz] of [[-8,-8],[8,-8],[-8,8],[8,8]]){ addBox(px,0,pz,2.2,4,2.2,'metal'); addBox(px,4,pz,3,.6,3,'accent2'); }
  // split low loading docks in the lane (centre gap stays open; tops y=1 stay lane-clear)
  addBox(-8,0,0,8,1,3,'accent2'); addBox(8,0,0,8,1,3,'accent');
  // low chequered barriers flanking the lane
  addBox(-12,0,-6,8,1.2,2,'concrete'); addBox(12,0,6,8,1.2,2,'concrete');
  addBox(-12,0,6,8,1.2,2,'metal'); addBox(12,0,-6,8,1.2,2,'metal');
  // deterministic storage crates in the yards and side gaps
  const crates=[[-6,-24],[6,24],[-24,8],[24,-8],[-12,-28],[12,28],[-30,-2],[30,2]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco centre-lane paint (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
}

function buildClinic(){
  // Clinic: medical compound around a clear east-west centre lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). White main hospital wings NW/SE with roof stairs, metal emergency wings NE/SW, pharmacy/lab blocks flanking the lane with a centre gap, ambulance-bay pillar rows N/S with deco canopies, oxygen tank stacks NE/SW, corner landing towers, split low triage planters in the lane, low ward barriers flanking it, and deterministic medical-supply crates.
  addBox(0,-1,0,84,1,84,'floor');
  const H=6,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'white'); addBox(0,0,W,84,H,T,'white');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // main hospital wings NW and SE (white, teal caps)
  addBox(-23,0,-24,14,5,8,'white'); addBox(-23,5,-24,15,.6,9,'accent2');
  addBox(23,0,24,14,5,8,'white'); addBox(23,5,24,15,.6,9,'accent2');
  // emergency wings NE and SW (metal, yellow caps), kept clear of corner spawns/waypoints
  addBox(23,0,-24,14,4,8,'metal'); addBox(23,4,-24,15,.6,9,'yellow');
  addBox(-23,0,24,14,4,8,'metal'); addBox(-23,4,24,15,.6,9,'yellow');
  // roof stairs on the inner faces of the NW and SE main wings
  for(let i=0;i<5;i++) addBox(-15.2+i*1.6,0,-24,1.6,(5-i)*1.0,4,'metal');
  for(let i=0;i<5;i++) addBox(15.2-i*1.6,0,24,1.6,(5-i)*1.0,4,'metal');
  // pharmacy / lab blocks flanking the lane (centre gap stays open)
  addBox(-16,0,-13,12,3.5,6,'white'); addBox(-16,3.5,-13,13,.6,7,'accent2');
  addBox(16,0,-13,12,3.5,6,'metal'); addBox(16,3.5,-13,13,.6,7,'accent');
  addBox(-16,0,13,12,3.5,6,'metal'); addBox(-16,3.5,13,13,.6,7,'accent');
  addBox(16,0,13,12,3.5,6,'white'); addBox(16,3.5,13,13,.6,7,'accent2');
  // ambulance-bay pillars north and south of the lane, deco canopies overhead (no colliders)
  for(const [px,pz] of [[-10,-8],[10,-8],[-10,8],[10,8],[-20,-8],[20,8],[-20,8],[20,-8]]){ addBox(px,0,pz,1.6,4,1.6,'dark'); addBox(px,4,pz,2.4,.5,2.4,'yellow'); }
  for(const cz of [-8,8]) addBox(0,4.5,cz,24,.4,4,'white',0,false);
  // oxygen tank stacks NE and SW with caps
  addBox(30,0,-14,4,5,4,'dark'); addBox(30,5,-14,5,.5,5,'accent2');
  addBox(-30,0,14,4,5,4,'dark'); addBox(-30,5,14,5,.5,5,'accent2');
  // corner landing towers
  for(const [tx,tz] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(tx,0,tz,3,9,3,'white'); addBox(tx,9,tz,4.4,.6,4.4,'accent'); }
  // split low triage planters in the lane (centre gap stays open; tops y=1 stay lane-clear)
  addBox(-8,0,0,8,1,3,'accent2'); addBox(8,0,0,8,1,3,'accent2');
  // low ward barriers flanking the lane
  addBox(-12,0,-6,8,1.2,2,'concrete'); addBox(12,0,6,8,1.2,2,'concrete');
  addBox(-12,0,6,8,1.2,2,'metal'); addBox(12,0,-6,8,1.2,2,'metal');
  // deterministic medical-supply crates in the compound yards
  const crates=[[-6,-24],[6,24],[-30,-6],[30,6],[-12,-28],[12,28],[-28,28],[28,-28]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco centre-lane paint + medical crosses (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'accent2',0,false);
  for(const cx of [-20,20]){ addBox(cx,5.9,-24,4,.08,1.2,'accent2',0,false); addBox(cx,5.9,-24,1.2,.08,4,'accent2',0,false); }
}

function buildHarbor2(){
  // Harbor II: drydock basin around a clear north-south keel lane (x -3.4..3.4, z -24..24 tall-box free, self-test checks this). Twin ship hulls with stepped bows flanking the lane, drydock gate blocks at the lane ends, ferry/chandlery piers west/east, harbourmaster office NE and fish-market hall SW, quadrant container stacks, lighthouse corner towers, stairs to the hull roofs, mooring bollards, split low keel blocks in the lane and low barriers flanking it, plus deterministic crate stacks. Distinct drydock layout from Harbor (twin container rows + corner cranes + diagonal dock sheds) and the other fifteen maps.
  addBox(0,-1,0,84,1,84,'floor');
  const H=6,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'metal'); addBox(0,0,W,84,H,T,'metal');
  addBox(-W,0,0,T,H,84,'concrete'); addBox(W,0,0,T,H,84,'concrete');
  // ship hulls flanking the drydock lane, caps on the hull roofs
  addBox(-12,0,-14,12,5,20,'metal'); addBox(-12,5,-14,13,.6,21,'accent');
  addBox(12,0,14,12,5,20,'accent2'); addBox(12,5,14,13,.6,21,'metal');
  // stepped bows reaching toward the lane centre ends
  addBox(-12,0,8,8,3.5,6,'accent');
  addBox(12,0,-8,8,3.5,6,'metal');
  // drydock gate blocks flanking the lane ends, with caps
  for(const gx of [-11,11]) for(const gz of [-26,26]){ addBox(gx,0,gz,8,4,6,'concrete'); addBox(gx,4,gz,9,.6,7,'dark'); }
  // ferry pier west and chandlery pier east
  addBox(-28,0,0,6,2.6,16,'concrete'); addBox(-28,2.6,0,7,.5,17,'accent2');
  addBox(28,0,0,6,2.6,16,'concrete'); addBox(28,2.6,0,7,.5,17,'accent');
  // harbourmaster office NE and fish-market hall SW, with caps
  addBox(22,0,-28,12,4,8,'white'); addBox(22,4,-28,13,.6,9,'accent');
  addBox(-22,0,28,12,4,8,'white'); addBox(-22,4,28,13,.6,9,'accent2');
  // quadrant container stacks (kept clear of corner spawns and waypoints)
  addBox(-26,0,-20,10,2.6,6,'accent2'); addBox(-26,2.6,-20,10,2.6,6,'metal');
  addBox(26,0,20,10,2.6,6,'metal'); addBox(26,2.6,20,10,2.6,6,'accent');
  addBox(26,0,-20,10,2.6,6,'accent');
  addBox(-26,0,20,10,2.6,6,'accent2');
  // lighthouse corner towers
  for(const [tx,tz] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(tx,0,tz,3,11,3,'white'); addBox(tx,11,tz,4.4,.6,4.4,'yellow'); addBox(tx,6,tz,1.2,5,1.2,'dark'); }
  // stairs up the outer faces of the west and east hulls
  for(let i=0;i<5;i++) addBox(-19.5+i*1.4,0,-14,1.4,(i+1)*1.0,6,'metal');
  for(let i=0;i<5;i++) addBox(19.5-i*1.4,0,14,1.4,(i+1)*1.0,6,'metal');
  // mooring bollards flanking the lane
  for(const bx of [-6,6]) for(const bz of [-18,0,18]){ addBox(bx,0,bz,1.6,2.2,1.6,'dark'); addBox(bx,2.2,bz,2.2,.5,2.2,'yellow'); }
  // split low keel blocks beside the lane centreline (tops y=1 stay lane-clear, x=0 track stays open)
  addBox(-4,0,-12,3,1,6,'concrete'); addBox(4,0,12,3,1,6,'concrete');
  // low barriers flanking the lane
  addBox(-8,0,0,2,1.2,10,'concrete'); addBox(8,0,0,2,1.2,10,'concrete');
  // deterministic crate stacks in the yards
  const crates=[[-22,-8],[22,8],[-22,10],[22,-10],[0,-30],[0,30],[-30,14],[30,-14]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco lane paint (no colliders)
  for(let z=-36;z<=36;z+=6) addBox(0,0.02,z,1.4,0.04,3,'accent2',0,false);
}

function buildVertigo(){
  // Vertigo: central tower court around a clear east-west ground lane (z -3.4..3.4, x -24..24 tall-box free, self-test checks this). Twin central tower halves north/south of the court lane with caps and spires, an elevated ring walkway (deck tops y=5.1) on all four sides reached by corner ramp flights, court bridges from the north/south decks to the tower roofs, deck guard rails with gaps at the ramps and bridges, ring support pillars, quadrant court blocks, side-yard blocks under the east/west decks, corner towers, split low planters in the lane, low barriers flanking it, and deterministic crates. Distinct tower-court layout from the other seventeen maps; the east/west decks bridge the lane only beyond |x|=26, so the ground lane stays open end to end.
  addBox(0,-1,0,84,1,84,'floor');
  const H=6,T=1.2,W=40;
  addBox(0,0,-W,84,H,T,'concrete'); addBox(0,0,W,84,H,T,'concrete');
  addBox(-W,0,0,T,H,84,'dark'); addBox(W,0,0,T,H,84,'concrete');
  // central tower halves flanking the court lane, with caps and spires (kept clear of the lane strip)
  addBox(0,0,-12,18,5,12,'concrete'); addBox(0,5,-12,19,.6,13,'dark');
  addBox(0,0,12,18,5,12,'concrete'); addBox(0,5,12,19,.6,13,'accent');
  addBox(0,5.6,-12,4,4.5,4,'dark'); addBox(0,10.1,-12,5,.6,5,'yellow');
  addBox(0,5.6,12,4,4.5,4,'dark'); addBox(0,10.1,12,5,.6,5,'yellow');
  // elevated ring walkways (deck tops y=5.1): north/south decks and east/west decks bridging the lane ends
  addBox(0,4.6,-26,62,0.5,5,'metal'); addBox(0,4.6,26,62,0.5,5,'metal');
  addBox(-28.5,4.6,0,5,0.5,52,'metal'); addBox(28.5,4.6,0,5,0.5,52,'metal');
  // court bridges from the north/south decks to the tower roofs
  addBox(-20,4.6,-20,4,0.5,12,'accent2'); addBox(20,4.6,-20,4,0.5,12,'accent');
  addBox(-20,4.6,20,4,0.5,12,'accent'); addBox(20,4.6,20,4,0.5,12,'accent2');
  // deck guard rails with gaps at the ramp flights and court bridges
  addBox(0,5.1,-24,34,1,0.8,'dark'); addBox(0,5.1,24,34,1,0.8,'dark');
  addBox(-26.4,5.1,0,0.8,1,34,'dark'); addBox(26.4,5.1,0,0.8,1,34,'dark');
  // ring support pillars (outside the lane strip)
  for(const [px,pz] of [[-28,-26],[28,-26],[-28,26],[28,26],[-14,-26],[14,-26],[-14,26],[14,26],[0,-26],[0,26]]){ addBox(px,0,pz,2.5,4.6,2.5,'dark'); }
  // corner ramp flights up to the ring decks
  for(let i=0;i<5;i++){ addBox(-27+i*1.6,0,-22,1.6,(i+1)*1.0,5,'metal'); addBox(27-i*1.6,0,-22,1.6,(i+1)*1.0,5,'metal'); addBox(-27+i*1.6,0,22,1.6,(i+1)*1.0,5,'metal'); addBox(27-i*1.6,0,22,1.6,(i+1)*1.0,5,'metal'); }
  // quadrant court blocks between the towers and the ring, with caps
  for(const [qx,qz] of [[-12,-21],[12,-21],[-12,21],[12,21]]){ addBox(qx,0,qz,12,3,5,'concrete'); addBox(qx,3,qz,13,.5,6,qx<0?'accent2':'accent'); }
  // side-yard blocks under the east/west decks
  addBox(-28,0,-13,5,2.6,8,'metal'); addBox(28,0,-13,5,2.6,8,'accent');
  addBox(-28,0,13,5,2.6,8,'accent2'); addBox(28,0,13,5,2.6,8,'metal');
  addBox(-28,2.6,-13,5,2,8,'accent'); addBox(28,2.6,13,5,2,8,'accent2');
  // corner towers
  for(const [tx,tz] of [[-36,-36],[36,-36],[-36,36],[36,36]]){ addBox(tx,0,tz,3,9,3,'concrete'); addBox(tx,9,tz,4.4,.6,4.4,'accent'); }
  // split low planters in the lane (tops y=1 stay lane-clear, centre gap stays open)
  addBox(-8,0,0,8,1,3,'accent2'); addBox(8,0,0,8,1,3,'accent');
  // low barriers flanking the lane
  addBox(-12,0,-6,8,1.2,2,'concrete'); addBox(12,0,6,8,1.2,2,'concrete');
  addBox(-12,0,6,8,1.2,2,'metal'); addBox(12,0,-6,8,1.2,2,'metal');
  // deterministic crates in the court yards
  const crates=[[-18,-8],[18,8],[-18,8],[18,-8],[-24,-18],[24,18],[-8,-30],[8,30]];
  for(let ci=0;ci<crates.length;ci++){ const [x,z]=crates[ci]; addBox(x,0,z,2.4,2.4,2.4,'crate'); if(ci%5<3) addBox(x,2.4,z,2.4,2.4,2.4,'crate'); }
  // deco centre-lane paint + court runner (no colliders)
  for(let x=-36;x<=36;x+=6) addBox(x,0.02,0,3,0.04,1.2,'yellow',0,false);
  for(let z=-20;z<=20;z+=5) addBox(0,0.02,z,1.4,0.04,2.6,'accent2',0,false);
}

function emitMapMeshes(){
  // instanced meshes (1 draw call per material)
  const unit=new THREE.BoxGeometry(1,1,1);
  const m4=new THREE.Matrix4(), q=new THREE.Quaternion(), e=new THREE.Euler(), sc=new THREE.Vector3();
  for(const [name,list] of boxBuckets){
    const im=new THREE.InstancedMesh(unit,MAT[name],list.length);
    list.forEach((b,i)=>{ e.set(0,b.ry,0); q.setFromEuler(e); sc.copy(b.s);
      m4.compose(b.p,q,sc); im.setMatrixAt(i,m4); });
    im.castShadow=true; im.receiveShadow=true; mapGroup.add(im);
  }
  // sky dome (gradient canvas) + distant sun sphere deco
  const skyTex=tex((g,s)=>{ const gr=g.createLinearGradient(0,0,0,s);
    gr.addColorStop(0,'#2f6fd6'); gr.addColorStop(.55,'#7db4ee'); gr.addColorStop(1,'#dcefff');
    g.fillStyle=gr; g.fillRect(0,0,s,s); },256,1);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(220,24,12),new THREE.MeshBasicMaterial({map:skyTex,side:THREE.BackSide,fog:false}));
  mapGroup.add(sky);
  // light posts (emissive deco, no extra lights)
  const postMat=new THREE.MeshStandardMaterial({color:0x223044,roughness:.6,metalness:.5});
  const lampMat=new THREE.MeshStandardMaterial({color:0xfff6c9,emissive:0xffdf8a,emissiveIntensity:2.2});
  for(const [x,z] of [[-10,-10],[10,10],[-24,24],[24,-24],[0,0]]){
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.09,.12,4.4,8),postMat); post.position.set(x,2.2,z); post.castShadow=true; mapGroup.add(post);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(.32,10,8),lampMat); lamp.position.set(x,4.5,z); mapGroup.add(lamp);
  }
}
buildMap(currentMap);
// distant skyline silhouettes + clouds (backdrop only, no colliders, no shadows)
{
  const cityTex=tex((g,sz)=>{ g.fillStyle='#8fa8c4'; g.fillRect(0,0,sz,sz);
    for(let y=8;y<sz;y+=16) for(let x=6;x<sz;x+=14){ g.fillStyle=Math.random()<.45?'rgba(255,230,160,.95)':'rgba(40,60,90,.8)'; g.fillRect(x,y,8,10); } },256,1);
  const cityMat=new THREE.MeshStandardMaterial({map:cityTex,roughness:1});
  const cityGeo=new THREE.BoxGeometry(1,1,1);
  const spots=[];
  for(let i=0;i<26;i++){ const a=i/26*Math.PI*2+rnd(-.06,.06); const r=rnd(78,120);
    spots.push({x:Math.cos(a)*r,z:Math.sin(a)*r,h:rnd(14,42),w:rnd(7,13)}); }
  const city=new THREE.InstancedMesh(cityGeo,cityMat,spots.length);
  const m4=new THREE.Matrix4();
  spots.forEach((b,i)=>{ m4.makeScale(b.w,b.h,b.w); m4.setPosition(b.x,b.h/2-2,b.z); city.setMatrixAt(i,m4); });
  scene.add(city);
  const cloudMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.85,fog:false});
  const cloudGeo=new THREE.SphereGeometry(1,10,7);
  const clouds=new THREE.InstancedMesh(cloudGeo,cloudMat,90);
  let ci=0;
  for(let c=0;c<14;c++){ const cx=rnd(-160,160),cy=rnd(42,64),cz=rnd(-160,160),n=5+(Math.random()*5|0);
    for(let k=0;k<n&&ci<90;k++){ m4.makeScale(rnd(4,9),rnd(1.4,2.6),rnd(3,5.5)); m4.setPosition(cx+rnd(-7,7),cy+rnd(-1,1),cz+rnd(-3,3)); clouds.setMatrixAt(ci++,m4); } }
  clouds.count=ci; scene.add(clouds);
}

// ---------- Ray vs AABB / sphere (no scene raycast) ----------
const _d=new THREE.Vector3();
function rayBox(o,d,b){
  let tmin=0,tmax=Infinity;
  for(const ax of ['x','y','z']){
    if(Math.abs(d[ax])<1e-8){ if(o[ax]<b.min[ax]||o[ax]>b.max[ax]) return -1; }
    else{ let t1=(b.min[ax]-o[ax])/d[ax], t2=(b.max[ax]-o[ax])/d[ax];
      if(t1>t2){const t=t1;t1=t2;t2=t;} tmin=Math.max(tmin,t1); tmax=Math.min(tmax,t2); if(tmin>tmax) return -1; }
  }
  return tmin===0?0:tmin;
}
function raySphere(o,d,c,r){
  _d.copy(c).sub(o); const t=_d.dot(d); if(t<0) return -1;
  const d2=_d.lengthSq()-t*t; if(d2>r*r) return -1; return t-Math.sqrt(r*r-d2);
}
function nearestBoxHit(o,d,maxT=300){
  let best=maxT,hit=null;
  for(const b of colliders){ const t=rayBox(o,d,b); if(t>=0&&t<best){best=t;hit=b;} }
  return {t:best,box:hit};
}

// ---------- Weapons ----------
const WEAPONS=[
 {name:'RIFLE · AUTO', dmg:24, interval:0.095, mag:30, reload:1.5, spread:0.006, kick:0.9, range:200, auto:true, pellets:1, falloff:0.55},
 {name:'SMG · RAPID',  dmg:13, interval:0.055, mag:45, reload:1.2, spread:0.016, kick:0.5, range:140, auto:true, pellets:1, falloff:0.4},
 {name:'SNIPER · BOLT',dmg:95, interval:1.05,  mag:5,  reload:2.2, spread:0.0005,kick:3.2, range:300, auto:false,pellets:1, falloff:1},
 {name:'SHOTGUN · PUMP',dmg:9, interval:0.85, mag:6,  reload:2.0, spread:0.045, kick:2.6, range:70,  auto:false,pellets:8, falloff:0.25},
 {name:'LMG · HEAVY',  dmg:18, interval:0.11, mag:75, reload:3.2, spread:0.012, kick:1.1, range:180, auto:true, pellets:1, falloff:0.5},
 {name:'PISTOL · SIDEARM',dmg:21, interval:0.22, mag:12, reload:1.1, spread:0.004, kick:0.7, range:150, auto:false,pellets:1, falloff:0.6},
];
function buildGunModel(idx){
  const g=new THREE.Group();
  const bodyM=new THREE.MeshStandardMaterial({color:idx===5?0x2e3440:idx===4?0x5c5142:idx===3?0x6b4a2f:idx===2?0x3d4a5e:idx===1?0x4d6172:0x55687e,roughness:.38,metalness:.68});
  const accM=new THREE.MeshStandardMaterial({color:idx===5?0x9fb4c8:idx===3?0xff9f43:idx===0?0xff7847:idx===1?0x2fb7a5:0xf2c94c,roughness:.42,metalness:.35,emissive:idx===3?0x3a2002:idx===0?0x381204:idx===1?0x023a34:idx===5?0x10202c:0x3a2c02});
  const darkM=new THREE.MeshStandardMaterial({color:0x14181f,roughness:.5,metalness:.55});
  const gripM=new THREE.MeshStandardMaterial({color:0x1e242e,roughness:.85,metalness:.1});
  const add=(geo,mat,x,y,z,rx=0,ry=0,rz=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=true;g.add(m);return m;};
  const L=idx===5?0.42:idx===3?0.95:idx===2?1.08:idx===1?0.62:0.86;
  add(new THREE.BoxGeometry(.075,.13,.30),darkM,0,.01,.10);
  add(new THREE.BoxGeometry(.085,.115,L*.62),bodyM,0,0,-L*.18);
  add(new THREE.BoxGeometry(.095,.05,L*.5),accM,0,.075,-L*.18);
  add(new THREE.BoxGeometry(.09,.04,.18),darkM,.048,.01,-.22);
  const hgLen=idx===1?L*.34:L*.42;
  add(new THREE.BoxGeometry(.08,.09,hgLen),bodyM,0,.005,-L*.62);
  for(let vi=0;vi<4;vi++){ add(new THREE.BoxGeometry(.095,.022,.05),darkM,0,.028,-L*.62-hgLen/2+.07+vi*(hgLen/4)); }
  const bLen=idx===2?.55:idx===1?.22:.32;
  add(new THREE.CylinderGeometry(idx===2?.019:.024,idx===2?.019:.024,bLen,12),darkM,0,.02,-L*.62-hgLen/2-bLen/2,Math.PI/2);
  if(idx===1){ add(new THREE.CylinderGeometry(.045,.045,.20,12),darkM,0,.02,-L*.62-hgLen/2-bLen-.08,Math.PI/2); }
  else { add(new THREE.CylinderGeometry(.038,.038,.13,12),darkM,0,.02,-L*.62-hgLen/2-bLen-.05,Math.PI/2);
         for(let mi=0;mi<3;mi++) add(new THREE.BoxGeometry(.085,.05,.018),accM,0,.02,-L*.62-hgLen/2-bLen-.02-mi*.045); }
  add(new THREE.BoxGeometry(.012,.07,.012),darkM,0,.115,-L*.78);
  add(new THREE.BoxGeometry(.05,.045,.03),darkM,0,.105,.02);
  if(idx===1){ add(new THREE.CylinderGeometry(.055,.055,.10,10),darkM,0,-.13,-L*.42,0,0,Math.PI/2); }
  else { add(new THREE.BoxGeometry(.055,.17,.09),darkM,0,-.13,-L*.34,0,0,.28); add(new THREE.BoxGeometry(.05,.12,.08),darkM,0,-.22,-L*.30,0,0,.18); }
  add(new THREE.BoxGeometry(.065,.19,.09),gripM,0,-.14,.02,0,0,.42);
  add(new THREE.TorusGeometry(.045,.008,6,14),darkM,0,-.10,-.10);
  add(new THREE.BoxGeometry(.02,.05,.02),accM,0,-.075,-.10);
  add(new THREE.BoxGeometry(.11,.03,.04),darkM,0,.055,.16);
  if(idx===2){
    add(new THREE.CylinderGeometry(.05,.05,.34,14),darkM,0,.165,-.28,Math.PI/2);
    add(new THREE.CylinderGeometry(.042,.042,.02,14),new THREE.MeshStandardMaterial({color:0x7fe8ff,roughness:.1,metalness:.2,emissive:0x0a4a5a}),0,.165,-.46,Math.PI/2);
    add(new THREE.BoxGeometry(.03,.05,.03),accM,0,.115,-.22); add(new THREE.BoxGeometry(.03,.05,.03),accM,0,.115,-.34);
    add(new THREE.CylinderGeometry(.016,.016,.12,8),darkM,.09,.03,-.05,0,0,Math.PI/2.4);
    add(new THREE.SphereGeometry(.032,10,8),accM,.15,.06,-.05);
    add(new THREE.BoxGeometry(.10,.02,.30),darkM,.06,-.055,-.75,0,0,.5);
    add(new THREE.BoxGeometry(.10,.02,.30),darkM,-.06,-.055,-.75,0,0,-.5);
  }
  if(idx===0){ add(new THREE.CylinderGeometry(.04,.04,.05,12),accM,0,.02,-L*.62-hgLen/2-bLen-.13,Math.PI/2); }
  if(idx===4){ add(new THREE.CylinderGeometry(.07,.07,.11,12),darkM,0,-.13,-L*.42,0,0,Math.PI/2); }
  if(idx===3){ add(new THREE.CylinderGeometry(.032,.032,hgLen*.8,10),darkM,0,-.055,-L*.62,Math.PI/2); add(new THREE.BoxGeometry(.09,.07,.16),gripM,0,-.06,-L*.72); add(new THREE.CylinderGeometry(.03,.03,bLen*.7,10),darkM,0,.045,-L*.62-hgLen/2-bLen/2,Math.PI/2); }
  const tip=new THREE.Object3D(); tip.position.set(0,.02,-L*.62-hgLen/2-bLen-(idx===1?.18:.12)); g.add(tip); g.userData.tip=tip;
  const eject=new THREE.Object3D(); eject.position.set(.07,.045,-.24); g.add(eject); g.userData.eject=eject;
  return g;
}
const gunModels=WEAPONS.map((w,i)=>{const m=buildGunModel(i); m.position.set(.26,-.25,-.38); m.scale.setScalar(.40); m.visible=false; camera.add(m); return m;});
gunModels[0].visible=true;
// muzzle flash (billboard plane, pooled single)
const flashTex=tex((g,s)=>{ g.clearRect(0,0,s,s); const gr=g.createRadialGradient(s/2,s/2,2,s/2,s/2,s/2);
  gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.3,'rgba(255,200,80,.9)');gr.addColorStop(1,'rgba(255,120,0,0)');
  g.fillStyle=gr; g.fillRect(0,0,s,s); g.fillStyle='rgba(255,180,60,.85)';
  g.beginPath(); for(let i=0;i<8;i++){const a=i/8*Math.PI*2; g.moveTo(s/2,s/2); g.lineTo(s/2+Math.cos(a)*s/2,s/2+Math.sin(a)*s/2);} g.fill(); },128,1);
const flashMat=new THREE.SpriteMaterial({map:flashTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
const flash=new THREE.Sprite(flashMat); flash.scale.set(.45,.45,1); flash.visible=false; scene.add(flash);
let flashUntil=0;
const muzzleLight=new THREE.PointLight(0xffb45e,0,9,2); scene.add(muzzleLight);

// ---------- Pooled particles (single THREE.Points ring buffer) ----------
const PMAX=900;
const pPos=new Float32Array(PMAX*3), pCol=new Float32Array(PMAX*3), pVel=new Float32Array(PMAX*3), pLife=new Float32Array(PMAX), pMaxLife=new Float32Array(PMAX), pGrav=new Float32Array(PMAX);
let pHead=0;
const pGeo=new THREE.BufferGeometry();
pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));
pGeo.setAttribute('color',new THREE.BufferAttribute(pCol,3));
const dotTex=tex((g,sz)=>{ const dg=g.createRadialGradient(sz/2,sz/2,1,sz/2,sz/2,sz/2); dg.addColorStop(0,'rgba(255,255,255,1)'); dg.addColorStop(.55,'rgba(255,255,255,.85)'); dg.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=dg; g.fillRect(0,0,sz,sz); },64,1);
const points=new THREE.Points(pGeo,new THREE.PointsMaterial({size:.16,map:dotTex,vertexColors:true,transparent:true,opacity:.95,depthWrite:false,alphaTest:.01}));
points.frustumCulled=false; scene.add(points);
const _c=new THREE.Color();
function burst(pos,hex,n=8,speed=3.2,life=.45,grav=6){
  _c.setHex(hex);
  for(let i=0;i<n;i++){ const j=pHead; pHead=(pHead+1)%PMAX;
    pPos[j*3]=pos.x; pPos[j*3+1]=pos.y; pPos[j*3+2]=pos.z;
    const th=rnd(0,Math.PI*2), ph=rnd(-1,1), sp=rnd(.3,1)*speed;
    pVel[j*3]=Math.cos(th)*sp; pVel[j*3+1]=ph*sp+rnd(0,1.2); pVel[j*3+2]=Math.sin(th)*sp;
    pCol[j*3]=_c.r*rnd(.7,1.15); pCol[j*3+1]=_c.g*rnd(.7,1.15); pCol[j*3+2]=_c.b*rnd(.7,1.15);
    pLife[j]=pMaxLife[j]=life*rnd(.5,1.2); pGrav[j]=grav;
  }
}
function updateParticles(dt){
  for(let j=0;j<PMAX;j++){ if(pLife[j]<=0){ pPos[j*3+1]=-999; continue; }
    pLife[j]-=dt; if(pLife[j]<=0){pPos[j*3+1]=-999;continue;}
    pVel[j*3+1]-=pGrav[j]*dt;
    pPos[j*3]+=pVel[j*3]*dt; pPos[j*3+1]+=pVel[j*3+1]*dt; pPos[j*3+2]+=pVel[j*3+2]*dt;
  }
  pGeo.attributes.position.needsUpdate=true; pGeo.attributes.color.needsUpdate=true;
}

// ---------- Pooled shell casings ----------
const shells=[];
{
  const sg=new THREE.CylinderGeometry(.013,.013,.05,6);
  const sm=new THREE.MeshStandardMaterial({color:0xd8a93b,roughness:.28,metalness:.85,emissive:0x2a1c02});
  for(let i=0;i<28;i++){ const m=new THREE.Mesh(sg,sm); m.visible=false; m.castShadow=true; scene.add(m); shells.push({m,vel:new THREE.Vector3(),ang:new THREE.Vector3(),life:0}); }
}
function spawnShell(worldPos,rightVec){
  const sh=shells.find(x=>x.life<=0)||shells[0]; if(!sh||!worldPos) return;
  sh.m.visible=true; sh.m.scale.setScalar(1); sh.m.position.copy(worldPos);
  sh.m.rotation.set(rnd(0,3),rnd(0,3),rnd(0,3));
  sh.vel.copy(rightVec||new THREE.Vector3(1,0,0)).multiplyScalar(rnd(.8,1.5));
  sh.vel.y=rnd(1.6,2.7); sh.vel.x+=rnd(-.4,.4); sh.vel.z+=rnd(-.4,.4);
  sh.ang.set(rnd(-14,14),rnd(-14,14),rnd(-14,14)); sh.life=.9;
}
function updateShells(dt){
  for(const sh of shells){ if(sh.life<=0) continue; sh.life-=dt;
    if(sh.life<=0){ sh.m.visible=false; continue; }
    sh.vel.y-=9.8*dt; sh.m.position.addScaledVector(sh.vel,dt);
    if(sh.m.position.y<.06){ sh.m.position.y=.06; sh.vel.y*=-.35; sh.vel.x*=.55; sh.vel.z*=.55; sh.ang.multiplyScalar(.45); }
    sh.m.rotation.x+=sh.ang.x*dt; sh.m.rotation.y+=sh.ang.y*dt; sh.m.rotation.z+=sh.ang.z*dt;
    if(sh.life<.18) sh.m.scale.setScalar(Math.max(.01,sh.life/.18));
  }
}

// ---------- Pooled tracers ----------
const tracers=[];
{
  const tg=new THREE.CylinderGeometry(.012,.012,1,5,1,true);
  const tm=new THREE.MeshBasicMaterial({color:0xffd98a,transparent:true,opacity:.85,depthWrite:false,blending:THREE.AdditiveBlending});
  for(let i=0;i<24;i++){ const m=new THREE.Mesh(tg,tm.clone()); m.visible=false; scene.add(m); tracers.push({m,until:0}); }
}
const _v1=new THREE.Vector3(),_v2=new THREE.Vector3(),_up=new THREE.Vector3(0,1,0),_q=new THREE.Quaternion();
function spawnTracer(a,b,hex=0xffd98a){
  const t=tracers.find(x=>performance.now()>x.until)||tracers[0];
  _v1.copy(b).sub(a); const len=_v1.length(); if(len<.1) return;
  t.m.position.copy(a).addScaledVector(_v1,.5); t.m.scale.set(1,len,1);
  _v2.copy(_v1).normalize(); _q.setFromUnitVectors(_up,_v2); t.m.quaternion.copy(_q);
  t.m.material.color.setHex(hex); t.m.material.opacity=.9; t.m.visible=true; t.until=performance.now()+70;
}

// ---------- Audio: procedural WebAudio (no assets) ----------
let AC=null;
function audio(){ if(!AC){ try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} } if(AC&&AC.state==='suspended')AC.resume(); return AC; }
function noiseBurst(dur=.09,freq=1800,vol=.22,type='lowpass'){
  const ac=audio(); if(!ac) return; const t=ac.currentTime;
  const buf=ac.createBuffer(1,ac.sampleRate*dur,ac.sampleRate); const d=buf.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i]=(Math.random()*2-1)*(1-i/d.length);
  const src=ac.createBufferSource(); src.buffer=buf;
  const f=ac.createBiquadFilter(); f.type=type; f.frequency.value=freq;
  const g=ac.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+dur);
  src.connect(f).connect(g).connect(ac.destination); src.start(t);
}
function beep(freq=880,dur=.06,vol=.12,slide=0){
  const ac=audio(); if(!ac) return; const t=ac.currentTime;
  const o=ac.createOscillator(),g=ac.createGain(); o.type='square'; o.frequency.setValueAtTime(freq,t);
  if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(40,freq+slide),t+dur);
  g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t+dur+.02);
}
const sfx={
  shoot(i){ if(i===3){noiseBurst(.28,650,.42); beep(110,.2,.2,-60);} else if(i===2){noiseBurst(.22,900,.3); beep(140,.18,.18,-80);} else if(i===1){noiseBurst(.06,2600,.14);} else noiseBurst(.09,1800,.22); },
  hit(){ beep(1250,.05,.1); }, kill(){ beep(880,.09,.14); setTimeout(()=>beep(1320,.12,.14),70); },
  hurt(){ noiseBurst(.08,500,.16); }, reload(){ beep(300,.05,.1); setTimeout(()=>beep(520,.05,.1),220); },
  jump(){}, land(){ noiseBurst(.05,400,.07); },
};

// ---------- Entities & controller ----------
let nextId=1;
const entities=[]; // bots + remotes (player separate but same shape via makeEntity)
function makeBodyMesh(colorHex,accentHex){
  const g=new THREE.Group();
  const suit=new THREE.MeshStandardMaterial({color:colorHex,roughness:.7});
  const acc=new THREE.MeshStandardMaterial({color:accentHex,roughness:.55});
  const skin=new THREE.MeshStandardMaterial({color:0xe8b48c,roughness:.8});
  const legL=new THREE.Mesh(new THREE.BoxGeometry(.17,.75,.2),suit); legL.position.set(-.13,.38,0);
  const legR=legL.clone(); legR.position.x=.13;
  const torso=new THREE.Mesh(new THREE.BoxGeometry(.58,.72,.32),suit); torso.position.y=1.1;
  const vest=new THREE.Mesh(new THREE.BoxGeometry(.62,.4,.36),acc); vest.position.y=1.12;
  const head=new THREE.Mesh(new THREE.BoxGeometry(.36,.36,.36),skin); head.position.y=1.66;
  const cap=new THREE.Mesh(new THREE.BoxGeometry(.4,.12,.4),acc); cap.position.y=1.88;
  const armL=new THREE.Mesh(new THREE.BoxGeometry(.15,.6,.17),suit); armL.position.set(-.38,1.15,0);
  const armR=new THREE.Mesh(new THREE.BoxGeometry(.15,.6,.17),suit); armR.position.set(.38,1.18,-.18); armR.rotation.x=-1.2;
  const gun=new THREE.Group();
  const gm=new THREE.MeshStandardMaterial({color:0x232830,roughness:.45,metalness:.6});
  const gb=new THREE.Mesh(new THREE.BoxGeometry(.08,.1,.75),gm); gb.position.set(0,0,-.3); gun.add(gb);
  const tip=new THREE.Object3D(); tip.position.set(0,.02,-.7); gun.add(tip);
  gun.position.set(.38,1.28,-.35); gun.userData.tip=tip;
  const visor=new THREE.Mesh(new THREE.BoxGeometry(.37,.1,.05),new THREE.MeshStandardMaterial({color:0x101418,roughness:.2,metalness:.7}));
  visor.position.set(0,1.68,-.19);
  g.add(legL,legR,torso,vest,head,cap,armL,armR,gun,visor);
  g.traverse(o=>{ if(o.isMesh){o.castShadow=true;} });
  const hpCanvas=document.createElement('canvas'); hpCanvas.width=128; hpCanvas.height=20;
  const hpTex=new THREE.CanvasTexture(hpCanvas);
  const hpBar=new THREE.Sprite(new THREE.SpriteMaterial({map:hpTex,transparent:true,depthTest:false}));
  hpBar.scale.set(1.15,.18,1); hpBar.position.y=2.15; g.add(hpBar);
  return {group:g,legL,legR,armL,gun,tip,hpCanvas,hpTex,hpBar,suit,acc};
}
function drawHpBar(ent){
  const g=ent.body.hpCanvas.getContext('2d'); g.clearRect(0,0,128,20);
  g.fillStyle='rgba(0,0,0,.55)'; g.fillRect(0,4,128,12);
  const mx=maxHpOf(ent); const frac=Math.max(0,Math.min(1,ent.hp/mx));
  g.fillStyle=frac>.5?'#4dff7a':frac>.25?'#ffd34d':'#ff5252';
  g.fillRect(2,6,124*frac,8);
  ent.body.hpTex.needsUpdate=true;
}
function makeEntity(name,colorHex,accentHex,kind){
  const ent={ id:kind==='player'?0:nextId++, name, kind, // 'player'|'bot'|'remote'
    pos:new THREE.Vector3(0,0,0), vel:new THREE.Vector3(), yaw:rnd(0,6.28), pitch:0,
    hp:100, maxHp:100, classKey:null, speedMul:1, lastHurtAt:0, alive:true, respawnAt:0, weaponIdx:0, ammo:WEAPONS[0].mag, reloading:0, cooldown:0,
    grounded:false, crouch:false, sliding:false, coyote:0, jumpBuffer:0, walkPhase:0,
    kills:0, deaths:0, fireTime:0, lastHurtBy:0, color:colorHex, skin:null, team:null, streak:0, lastKillAt:0,
    ai:{target:new THREE.Vector3(), think:rnd(0,.3), strafeDir:1, burst:0, burstCd:rnd(1,2), hasTarget:false, reactUntil:0},
  };
  ent.body=makeBodyMesh(colorHex,accentHex); scene.add(ent.body.group); drawHpBar(ent);
  if(kind==='player'){ ent.body.group.visible=false; ent.body.hpBar.visible=false; }
  entities.push(ent); return ent;
}
const MAPS={
 depot:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[0,0,0],[-20,0,0],[20,0,20]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-24],[0,24],[-24,0],[24,0],[0,0],[-14,-12],[16,-14],[-22,10],[20,14],[8,4],[-8,8],[12,-22],[-18,-2],[2,-6],[6,18],[-12,28]]},
 lockdown:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,32],[0,0,-32],[-32,0,0],[32,0,0],[0,0,16],[0,0,-20]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,18],[0,-18],[-18,0],[18,0],[0,0],[-24,10],[24,-10],[-10,-24],[10,24],[20,18],[-20,-18]]},
 docks:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-18,0,-12],[18,0,12]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-18],[0,18],[-24,0],[24,0],[0,0],[-18,-22],[18,22],[-30,10],[30,-10],[-12,-14],[12,14]]},
 foundry:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,14],[20,0,-14]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-20],[0,20],[-24,0],[24,0],[0,0],[-14,-12],[14,12],[-28,10],[28,-10],[-6,-14],[6,14]]},
 skyline:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,14],[20,0,-14]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-20],[0,20],[-24,0],[24,0],[0,0],[-14,-14],[14,14],[-28,8],[28,-8],[-8,-18],[8,18]]},
 crossroads:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,14],[20,0,-14]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-20],[0,20],[-24,0],[24,0],[0,0],[-14,-14],[14,14],[-28,8],[28,-8],[-8,-18],[8,18]]},
 harbor:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-14,0,24],[14,0,-24]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-24,0],[24,0],[0,0],[-16,-16],[16,16],[-28,10],[28,-10],[-8,-24],[8,24]]},
 mesa:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-18,0,12],[18,0,-12]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-26,0],[26,0],[0,0],[-14,-10],[14,10],[-24,16],[24,-16],[-8,24],[8,-24]]},
 vault:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-18,0,18],[18,0,-18]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-22,0],[22,0],[0,0],[-16,-16],[16,16],[-26,12],[26,-12],[-8,-26],[8,26]]},
 rooftop:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-24,0],[24,0],[0,0],[-18,-12],[18,12],[-24,8],[24,-8],[-8,-26],[8,26]]},
 substation:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-30,-18],[30,-18],[-30,30],[30,30],[0,-22],[0,22],[-24,0],[24,0],[0,0],[-18,-12],[18,12],[-24,8],[24,-8],[-8,-26],[8,26]]},
 yard:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-32,-18],[32,-18],[-32,18],[32,18],[0,-22],[0,22],[-24,0],[24,0],[0,0],[-18,-12],[18,12],[-24,8],[24,-8],[-8,-26],[8,26]]},
 gallery:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[2,-28],[-2,28],[-32,0],[32,0],[0,0],[-12,-12],[12,12],[-12,12],[12,-12],[-6,-26],[6,26]]},
 atrium:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-30,-30],[34,-32],[-34,32],[30,30],[0,-22],[0,22],[-24,0],[24,0],[0,0],[-14,-12],[14,12],[-14,12],[14,-12],[-4,-28],[4,28]]},
 depot2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-24,0],[24,0],[0,0],[-14,-16],[14,16],[-14,16],[14,-16],[-6,-28],[6,28]]},
 clinic:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-24,0],[24,0],[0,0],[-12,-18],[12,18],[-12,18],[12,-18],[-6,-28],[6,28]]},
 harbor2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
        waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-23,0],[23,0],[0,0],[-24,-14],[24,14],[-24,14],[24,-14],[-3,-28],[3,28]]},
 vertigo:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
         waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-23,0],[23,0],[0,0],[-24,-14],[24,14],[-24,14],[24,-14],[-3,-28],[3,28]]},
 foundry2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
         waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-22],[0,22],[-23,0],[23,0],[0,0],[-22,-14],[22,14],[-22,14],[22,-14],[-3,-28],[3,28]]},
 skyline2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
         waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-25],[0,25],[-23,0],[23,0],[0,0],[-22,-25],[22,25],[-22,25],[22,-25],[-3,-28],[3,28]]},
 lockdown2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
         waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-24],[0,24],[-23,0],[23,0],[0,0],[-22,-14],[22,14],[-22,14],[22,-14],[-3,-28],[3,28]]},
  docks2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-20,0,0],[20,0,0]],
          waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-24],[0,24],[-23,0],[23,0],[0,0],[-14,-24],[14,24],[-14,24],[14,-24],[-3,-28],[3,28]]},
  mesa2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-18,0,12],[18,0,-12]],
         waypoints:[[-30,-30],[30,-30],[-30,30],[30,30],[0,-24],[0,24],[-23,0],[23,0],[0,0],[-14,24],[14,-24],[-14,-8],[14,8],[-3,-28],[3,28]]},
  crossroads2:{spawns:[[-32,0,-32],[32,0,-32],[-32,0,32],[32,0,32],[0,0,-34],[0,0,34],[-34,0,0],[34,0,0],[-11,0,-19],[11,0,19]],
         waypoints:[[-30,-30],[33,-29],[30,30],[-33,29],[0,-24],[0,24],[-24,0],[24,0],[0,0],[-20,-8],[20,8],[-9,19],[9,-19],[-19,11],[19,-11]]},
};
const SPAWNS=MAPS.depot.spawns;
function spawnPoint(ent){
  const spawnsForMap=MAPS[currentMap].spawns;
  let best=spawnsForMap[0],bd=-1;
  for(const s of spawnsForMap){ let md=1e9; for(const o of entities){ if(o!==ent&&o.alive) md=Math.min(md,o.pos.distanceTo(new THREE.Vector3(s[0],s[1],s[2]))); }
    if(md>bd){bd=md;best=s;} }
  ent.pos.set(best[0]+rnd(-1,1),best[1]+.1,best[2]+rnd(-1,1)); ent.vel.set(0,0,0);
  ent.hp=maxHpOf(ent); ent.alive=true; ent.ammo=WEAPONS[ent.weaponIdx].mag; ent.reloading=0; ent.cooldown=0; ent.lastHurtAt=0;
  if(ent.body){ ent.body.group.visible=true; drawHpBar(ent); burst(ent.pos.clone().setY(ent.pos.y+1),ent.color,14,2,.4,2); }
}
const RADIUS=.42, HEIGHT=1.8, CROUCH_H=1.35;
function playerBox(ent){
  const h=ent.crouch?CROUCH_H:HEIGHT;
  return {min:new THREE.Vector3(ent.pos.x-RADIUS,ent.pos.y,ent.pos.z-RADIUS),max:new THREE.Vector3(ent.pos.x+RADIUS,ent.pos.y+h,ent.pos.z+RADIUS)};
}
function overlaps(a,b){ return a.min.x<b.max.x&&a.max.x>b.min.x&&a.min.y<b.max.y&&a.max.y>b.min.y&&a.min.z<b.max.z&&a.max.z>b.min.z; }
function accelerate(ent,wishX,wishZ,wishSpeed,accel,dt){
  const cur=ent.vel.x*wishX+ent.vel.z*wishZ;
  const add=wishSpeed-cur; if(add<=0) return;
  const acc=Math.min(accel*dt*wishSpeed,add);
  ent.vel.x+=wishX*acc; ent.vel.z+=wishZ*acc;
}
function stepEntity(ent,inp,dt){
  if(!ent.alive) return;
  const sin=Math.sin(ent.yaw), cos=Math.cos(ent.yaw);
  // wishdir: inp.mx strafe right, inp.mz forward (local)
  let wx=(-sin)*inp.mz + cos*inp.mx;
  let wz=(-cos)*inp.mz + (-sin)*inp.mx;
  const wl=Math.hypot(wx,wz); if(wl>0.001){wx/=wl;wz/=wl;}
  const wasGrounded=ent.grounded, prevVy=ent.vel.y, prevHspeed=Math.hypot(ent.vel.x,ent.vel.z);
  ent.crouch=!!inp.crouch;
  const wantJump=!!inp.jump;
  if(wantJump) ent.jumpBuffer=.12; else ent.jumpBuffer=Math.max(0,ent.jumpBuffer-dt);
  if(ent.grounded) ent.coyote=.1; else ent.coyote=Math.max(0,ent.coyote-dt);
  const sliding = ent.crouch && prevHspeed>5.5 && ent.grounded;
  if(sliding && !ent.sliding){ // slide boost
    const boost=1.25; ent.vel.x*=boost; ent.vel.z*=boost;
    burst(ent.pos.clone().setY(ent.pos.y+.15),0xcfd8e3,8,1.6,.3,3);
  }
  ent.sliding=sliding;
  if(ent.grounded && !sliding){
    // Quake friction (skip when bhopping: jump pressed preserves momentum)
    const bhop = wantJump && prevHspeed>1;
    if(!bhop){
      const sp=Math.hypot(ent.vel.x,ent.vel.z);
      if(sp>0){ const drop=sp*10*dt; const ns=Math.max(0,sp-drop); ent.vel.x*=ns/sp; ent.vel.z*=ns/sp; }
    }
    const sm=ent.speedMul||1; const targ = ent.crouch?4.2*sm:(inp.sprint?9.2*sm:7.4*sm);
    if(wl>0.001) accelerate(ent,wx,wz,targ,11,dt);
    else if(!wantJump){ /* friction above stops */ }
  } else {
    // air control: cap projection, allows bhop strafe speed retention
    if(wl>0.001) accelerate(ent,wx,wz,7.4*(ent.speedMul||1),2.2,dt);
    if(ent.sliding){ const sp=Math.hypot(ent.vel.x,ent.vel.z); if(sp>0){const ns=Math.max(0,sp-2.2*dt); ent.vel.x*=ns/sp; ent.vel.z*=ns/sp;} }
  }
  // jump
  if(ent.jumpBuffer>0 && ent.coyote>0){
    ent.vel.y=8.6; ent.grounded=false; ent.coyote=0; ent.jumpBuffer=0;
    if(ent.kind==='player') sfx.jump();
  }
  ent.vel.y-=23*dt; if(ent.vel.y<-38) ent.vel.y=-38;
  // integrate axis by axis
  ent.pos.x+=ent.vel.x*dt;
  for(const b of colliders){ const pb=playerBox(ent); if(overlaps(pb,b)){ if(ent.vel.x>0) ent.pos.x=b.min.x-RADIUS-.001; else if(ent.vel.x<0) ent.pos.x=b.max.x+RADIUS+.001; ent.vel.x=0; } }
  ent.pos.z+=ent.vel.z*dt;
  for(const b of colliders){ const pb=playerBox(ent); if(overlaps(pb,b)){ if(ent.vel.z>0) ent.pos.z=b.min.z-RADIUS-.001; else if(ent.vel.z<0) ent.pos.z=b.max.z+RADIUS+.001; ent.vel.z=0; } }
  ent.pos.y+=ent.vel.y*dt;
  const wasAir=!ent.grounded;
  ent.grounded=false;
  for(const b of colliders){ const pb=playerBox(ent); if(overlaps(pb,b)){
    if(ent.vel.y<=0 && pb.min.y>=b.min.y-0.01){ ent.pos.y=b.max.y; ent.grounded=true; }
    else if(ent.vel.y>0){ ent.pos.y=b.min.y-(ent.crouch?CROUCH_H:HEIGHT)-.001; }
    else { ent.pos.y=b.max.y; ent.grounded=true; }
    ent.vel.y=0;
  }}
  // ground snap when standing exactly on box top
  if(!ent.grounded && ent.vel.y<=0){
    for(const b of colliders){ if(ent.pos.x>b.min.x-RADIUS&&ent.pos.x<b.max.x+RADIUS&&ent.pos.z>b.min.z-RADIUS&&ent.pos.z<b.max.z+RADIUS){
      const dy=ent.pos.y-b.max.y; if(dy>=-.35&&dy<=0){ ent.pos.y=b.max.y; ent.grounded=true; ent.vel.y=0; break; } } }
  }
  if(ent.grounded && wasAir && prevVy<-6){ if(ent.kind==='player')sfx.land(); burst(ent.pos.clone().setY(ent.pos.y+.1),0xb9c2cc,5,1.2,.25,4); }
  ent.pos.x=THREE.MathUtils.clamp(ent.pos.x,-38.5,38.5);
  ent.pos.z=THREE.MathUtils.clamp(ent.pos.z,-38.5,38.5);
  if(ent.pos.y<-2){ ent.pos.y=0; ent.vel.y=0; }
  const hs=Math.hypot(ent.vel.x,ent.vel.z);
  if(ent.grounded) ent.walkPhase+=hs*dt*1.6;
  // health regen after 4s out of combat (local/bot path; server regens authoritative HP too)
  if(ent.alive && ent.hp<maxHpOf(ent) && performance.now()-(ent.lastHurtAt||0)>4000) ent.hp=Math.min(maxHpOf(ent), ent.hp+18*dt);
}

// ---------- Teams + killstreaks (v7) ----------
function teamsActive(){ return SETTINGS.mode==='teams'; } function dominationActive(){ return SETTINGS.mode==='domination'; } function dominationZonesFor(mapKey){ const m=MAPS[mapKey]||MAPS.depot; const wps=m.waypoints||[]; if(!wps.length) return [{id:'A',x:-18,z:0},{id:'B',x:0,z:0},{id:'C',x:18,z:0}]; const pts=[...wps.map(p=>[p[0],p[1]]),...(m.spawns||[]).map(s=>[s[0],s[2]])]; const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]); const minx=Math.min(...xs),maxx=Math.max(...xs),minz=Math.min(...zs),maxz=Math.max(...zs); const midz=(minz+maxz)/2; const desired=[['A',minx+0.25*(maxx-minx),midz],['B',(minx+maxx)/2,midz],['C',minx+0.75*(maxx-minx),midz]]; return desired.map(([id,dx,dz])=>{ let best=wps[0],bd=1e18; for(const w of wps){ const d=Math.hypot(w[0]-dx,w[1]-dz); if(d<bd){bd=d;best=w;} } return {id,x:best[0],z:best[1]}; }); } function dominationLeader(cands){ if(!cands||!cands.length) return null; const s=[...cands].sort((a,b)=>a.d-b.d); if(s.length>1&&s[1].id!==s[0].id&&(s[1].d-s[0].d)<2) return null; return s[0]; }
function isEnemy(a,b){
  if(!a||!b||a===b) return false;
  if(teamsActive() && a.team!=null && b.team!=null) return a.team!==b.team;
  return true;
}
const TEAM_COLORS=[0xff4757,0x4da3ff];
function applyTeamTint(ent){
  if(!ent||!ent.body) return;
  if(teamsActive() && ent.team!=null) ent.body.acc.color.setHex(TEAM_COLORS[ent.team]);
  else if(ent.skin) ent.body.acc.color.setHex(skinOf(ent.skin).accent);
}
function assignLocalTeams(){
  player.team = teamsActive()?0:null;
  bots.forEach((b,i)=>{ b.team = teamsActive()?(i%2):null; applyTeamTint(b); });
  applyTeamTint(player);
}
const STREAK_LABELS={2:'DOUBLE KILL',3:'TRIPLE KILL',4:'QUAD KILL',5:'RAMPAGE',8:'UNSTOPPABLE',12:'GODLIKE'};
let streakTimer=null;
function announceStreak(ent){
  if(!ent) return;
  const s=ent.streak||0; ent.lastKillAt=performance.now();
  const label=STREAK_LABELS[s]; if(!label) return;
  feed(`<span style="color:${ent===player?'#7CFF6B':'#ffd34d'}">${ent.name}</span> <b style="color:#ff7847">${label} x${s}</b>`);
  if(ent===player){
    const el=document.getElementById('streak');
    if(el){ el.textContent=label; el.style.opacity='1'; clearTimeout(streakTimer); streakTimer=setTimeout(()=>{el.style.opacity='0';},1800); }
    beep(990,.12,.16,-300);
  }
}
// ---------- Combat ----------
const feedEl=document.getElementById('feed');
function feed(html){
  const d=document.createElement('div'); d.innerHTML=html; feedEl.prepend(d);
  setTimeout(()=>{ d.style.opacity='0'; d.style.transition='opacity .5s'; setTimeout(()=>d.remove(),500); },3600);
  while(feedEl.children.length>5) feedEl.lastChild.remove();
}
function damage(victim,amount,attacker,headshot){
  if(!victim.alive) return;
  victim.hp-=amount; victim.lastHurtBy=attacker?attacker.id:-1; victim.lastHurtAt=performance.now();
  burst(victim.pos.clone().setY(victim.pos.y+1.1),0xff4d5e,10,3,.4,7);
  if(victim.body) drawHpBar(victim);
  if(victim===player){ document.getElementById('hit').style.opacity='1'; }
  if(victim.hp<=0){
    victim.alive=false; victim.deaths++; victim.respawnAt=performance.now()+2000;
    if((victim.streak||0)>=3) feed(`<span style="color:#ff7847">Streak ended</span> · ${victim.name} fell at x${victim.streak}`);
    victim.streak=0;
    if(attacker && attacker!==victim){ attacker.streak=(attacker.streak||0)+1; announceStreak(attacker); }
    if(victim.body) victim.body.group.visible=false;
    burst(victim.pos.clone().setY(victim.pos.y+1),victim.color,36,5,.8,8);
    if(attacker){ attacker.kills++; }
    if(victim===player||attacker===player) syncCareer();
    const an=attacker?attacker.name:'World', wn=attacker?WEAPONS[attacker.weaponIdx].name.split(' ')[0]:'';
    feed(`<span style="color:${attacker===player?'#7CFF6B':'#ffd34d'}">${an}</span> ▸ ${wn} ▸ ${victim.name}${headshot?' <span style="color:#ff7847">HEADSHOT</span>':''}`);
    if(attacker===player){ sfx.kill(); showHitmarker('#ff4757',true); }
    if(victim===player){ sfx.hurt(); }
  }
}
const hitEl=document.getElementById('hit');
let hitTimer=null;
function showHitmarker(color='#fff',kill=false){
  hitEl.style.color=color; hitEl.style.opacity='1'; hitEl.style.transform=`translate(-50%,-50%) scale(${kill?1.5:1})`;
  clearTimeout(hitTimer); hitTimer=setTimeout(()=>hitEl.style.opacity='0',kill?220:110);
}
function raycastShot(origin,dir,shooter,range){
  // entities first (head sphere + torso sphere)
  let bestT=range,bestEnt=null,bestHead=false;
  for(const e of entities){ if(e===shooter||!e.alive) continue; if(teamsActive()&&shooter.team!=null&&e.team!=null&&e.team===shooter.team) continue;
    const headC=new THREE.Vector3(e.pos.x,e.pos.y+1.62,e.pos.z);
    let t=raySphere(origin,dir,headC,.34);
    if(t>=0&&t<bestT){bestT=t;bestEnt=e;bestHead=true;continue;}
    const bodyC=new THREE.Vector3(e.pos.x,e.pos.y+.95,e.pos.z);
    t=raySphere(origin,dir,bodyC,.62);
    if(t>=0&&t<bestT){bestT=t;bestEnt=e;bestHead=false;}
  }
  const bh=nearestBoxHit(origin,dir,range);
  if(bh.box && bh.t<bestT){ bestEnt=null; bestT=bh.t; }
  const point=origin.clone().addScaledVector(dir,bestT);
  return {t:bestT,point,ent:bestEnt,head:bestHead,envHit:!!bh.box&&bh.t<=bestT+0.001};
}
function losClear(a,b){
  const d=b.clone().sub(a); const dist=d.length(); if(dist<.01) return true; d.normalize();
  const h=nearestBoxHit(a,d,dist); return !h.box || h.t>=dist-0.05;
}
const player=makeEntity('YOU',skinOf(SETTINGS.skin).suit,skinOf(SETTINGS.skin).accent,'player'); player.skin=SETTINGS.skin; applyClass(player,SETTINGS.class||'assault',true);
spawnPoint(player);
const BOT_DEFS=[['Viper',0xe74c3c,0xff7847],['NoScope99',0x9b59b6,0xf2c94c],['randy',0x2fb7a5,0xffffff],['Clutch',0xf39c12,0x2b3444],['bot.exe',0x95a5a6,0xe74c3c],['SnipeQueen',0xe84393,0x2d3436],['Gho5t',0x2d3436,0x7CFF6B]];
function applySkin(ent,key){
  const sk=skinOf(key); ent.skin=SKINS[key]?key:'neon'; ent.color=sk.suit;
  if(ent.body){ ent.body.suit.color.setHex(sk.suit); ent.body.acc.color.setHex(sk.accent); applyTeamTint(ent); }
}
const bots=BOT_DEFS.map(([n,c,a],i)=>{ const b=makeEntity(n,c,a,'bot'); applyClass(b,CLASS_KEYS[i%CLASS_KEYS.length],true); spawnPoint(b); return b; });
assignLocalTeams();

// ---------- Bots AI (same controller) ----------
function waypointsNow(){ return MAPS[currentMap].waypoints; }
function botThink(bot,dt){
  const ai=bot.ai; ai.think-=dt;
  const inp={mx:0,mz:0,jump:false,crouch:false,sprint:false};
  // nearest visible enemy
  let target=null,bd=1e9;
  for(const e of entities){ if(e===bot||!e.alive||!isEnemy(bot,e)) continue;
    const d=e.pos.distanceTo(bot.pos); if(d<bd){bd=d;target=e;} }
  if(player.alive && isEnemy(bot,player)){ const d=player.pos.distanceTo(bot.pos); if(d<bd){bd=d;target=player;} }
  let visTarget=null;
  if(target&&bd<42){
    const eye=bot.pos.clone().setY(bot.pos.y+1.5), chest=target.pos.clone().setY(target.pos.y+1.1);
    if(losClear(eye,chest)) visTarget=target;
  }
  if(ai.think<=0){
    ai.think=rnd(.25,.5);
    if(Math.random()<.22) ai.strafeDir*=-1;
    if(!visTarget){ const wp=waypointsNow()[Math.random()*waypointsNow().length|0]; ai.target.set(wp[0]+rnd(-3,3),0,wp[1]+rnd(-3,3)); }
  }
  const dest=visTarget?visTarget.pos:ai.target;
  const dx=dest.x-bot.pos.x, dz=dest.z-bot.pos.z, dist=Math.hypot(dx,dz);
  const desiredYaw = visTarget? Math.atan2(-dx,-dz) : Math.atan2(-dx,-dz);
  let dyaw=desiredYaw-bot.yaw; while(dyaw>Math.PI)dyaw-=Math.PI*2; while(dyaw<-Math.PI)dyaw+=Math.PI*2;
  bot.yaw+=THREE.MathUtils.clamp(dyaw,-2.6*dt,2.6*dt);
  if(visTarget){
    const chest=visTarget.pos.clone().setY(visTarget.pos.y+1.05);
    const eye=bot.pos.clone().setY(bot.pos.y+1.45);
    const aimYaw=Math.atan2(-(chest.x-eye.x),-(chest.z-eye.z));
    const aimPitch=Math.atan2(chest.y-eye.y,Math.hypot(chest.x-eye.x,chest.z-eye.z));
    bot.yaw=aimYaw; bot.pitch=THREE.MathUtils.clamp(aimPitch,-1,1);
    // keep preferred range by weapon
    const pref=bot.weaponIdx===3?7:bot.weaponIdx===2?24:bot.weaponIdx===1?9:bot.weaponIdx===4?18:15;
    const sin=Math.sin(bot.yaw),cos=Math.cos(bot.yaw);
    inp.mz = dist>pref+2?1:(dist<pref-3?-0.6:0);
    inp.mx = ai.strafeDir*(dist<20?1:0.3);
    inp.sprint=dist>22;
    if(Math.random()<dt*0.5) inp.jump=true;
    // firing
    bot.cooldown-=dt;
    if(performance.now()<ai.reactUntil){}
    else if(bot.reloading>0){}
    else if(bot.ammo<=0) startReload(bot);
    else if(bot.cooldown<=0 && bd<46){
      const w=WEAPONS[bot.weaponIdx];
      // reaction: first shots after acquiring target are delayed via reactUntil set below
      botFire(bot,visTarget);
      bot.cooldown=w.interval*rnd(1.15,1.9)*(bot.weaponIdx===1?1.3:1);
      if(Math.random()<.3) ai.burstCd=rnd(.6,1.4);
    }
    // crouch occasionally for snipers
    inp.crouch = bot.weaponIdx===2 && Math.random()<.3;
  } else {
    const a=bot.ai.target; const ddx=a.x-bot.pos.x, ddz=a.z-bot.pos.z;
    const faceYaw=Math.atan2(-ddx,-ddz);
    let d2=faceYaw-bot.yaw; while(d2>Math.PI)d2-=Math.PI*2; while(d2<-Math.PI)d2+=Math.PI*2;
    bot.yaw+=THREE.MathUtils.clamp(d2,-3*dt,3*dt);
    const localF=1, localR=0;
    inp.mz = dist>1.2?1:0; inp.sprint=dist>14;
    if(dist<2 && ai.think<=0){ const wp=waypointsNow()[Math.random()*waypointsNow().length|0]; ai.target.set(wp[0],0,wp[1]); }
    if(Math.random()<dt*0.35) inp.jump=true;
    if(bot.ammo<WEAPONS[bot.weaponIdx].mag*.4 && Math.random()<dt*.5) startReload(bot);
  }
  // wall-stuck detection: rare random jump
  if(Math.random()<dt*0.15) inp.jump=true;
  return inp;
}
function startReload(ent){
  const w=WEAPONS[ent.weaponIdx];
  if(ent.reloading>0||ent.ammo>=w.mag) return;
  ent.reloading=w.reload; if(ent===player){ sfx.reload(); }
}
function botFire(bot,target){
  const w=WEAPONS[bot.weaponIdx];
  if(bot.ammo<=0){ startReload(bot); return; }
  bot.ammo--;
  const eye=bot.pos.clone().setY(bot.pos.y+1.42);
  const tipW=new THREE.Vector3(); bot.body.gun.userData.tip.getWorldPosition(tipW);
  const aim=target.pos.clone().setY(target.pos.y+(target.crouch?0.8:1.15));
  // lead moving targets slightly + error cone shrinks with burst time
  aim.addScaledVector(target.vel,.12);
  const dist=eye.distanceTo(aim);
  const errBase = bot.weaponIdx===3?0.055:bot.weaponIdx===2?0.012:bot.weaponIdx===1?0.05:0.032;
  const err = errBase*(1+dist/60)*(target.sliding?1.5:1);
  const dir=aim.sub(eye).normalize();
  const right=new THREE.Vector3(Math.cos(bot.yaw),0,-Math.sin(bot.yaw));
  const up2=new THREE.Vector3(0,1,0);
  dir.addScaledVector(right,rnd(-err,err)).addScaledVector(up2,rnd(-err,err)*.7).normalize();
  const hit=raycastShot(eye,dir,bot,w.range);
  spawnTracer(tipW,hit.point,0xff9a7a);
  if(w.pellets>1){
    for(let pi=0;pi<w.pellets-1;pi++){
      const pd=dir.clone(); pd.x+=rnd(-.05,.05); pd.y+=rnd(-.05,.05); pd.z+=rnd(-.05,.05); pd.normalize();
      const ph=raycastShot(eye,pd,bot,w.range);
      spawnTracer(tipW,ph.point,0xff9a7a);
      if(ph.ent){ const fall2=1-((1-w.falloff)*Math.min(1,ph.t/90)); if(Math.random()<.82) damage(ph.ent,w.dmg*(ph.head?2.1:1)*fall2,bot,ph.head); }
    }
  }
  { const ej=new THREE.Vector3(); const ejObj=bot.body&&bot.body.gun?bot.body.gun.userData.eject:null; const rv=new THREE.Vector3(Math.cos(bot.yaw),0,-Math.sin(bot.yaw)); if(ejObj){ ejObj.getWorldPosition(ej); spawnShell(ej,rv); } }
  burst(tipW,0xffb45e,3,1.2,.12,0);
  if(hit.envHit) burst(hit.point,0xd8c9a8,5,2,.35,6);
  if(hit.ent){
    const fall=1-((1-w.falloff)*Math.min(1,hit.t/90));
    const dmg=w.dmg*(hit.head?2.1:1)*fall*rnd(.92,1.08);
    if(Math.random()<.82) damage(hit.ent,dmg,bot,hit.head); // reaction/miss smoothing: dmg event still sampled
    // above: hitscan already geometrically hit; to keep feel, apply always but damage() bursts anyway -> undo double burst handled by randomness miss chance
  }
  if(bot.ammo===0) startReload(bot);
  // set reaction when target first seen handled by cooldown
}
function playerFire(){
  const w=WEAPONS[player.weaponIdx];
  if(player.reloading>0||player.cooldown>0||!player.alive) return;
  if(player.ammo<=0){ startReload(player); return; }
  player.cooldown=w.interval; player.ammo--;
  const origin=camera.position.clone();
  const dir=new THREE.Vector3(); camera.getWorldDirection(dir);
  const speed=Math.hypot(player.vel.x,player.vel.z);
  const spread=w.spread*(player.grounded?1:2.1)*(1+speed*.06)*(player.crouch?.6:1)*(scoped&&player.weaponIdx===2?.12:1);
  const right=new THREE.Vector3().crossVectors(dir,camera.up).normalize();
  const upv=new THREE.Vector3().crossVectors(right,dir).normalize();
  dir.addScaledVector(right,rnd(-spread,spread)).addScaledVector(upv,rnd(-spread,spread)).normalize();
  const hit=raycastShot(origin,dir,player,w.range);
  if(w.pellets>1){
    for(let pi=0;pi<w.pellets-1;pi++){
      const pd=dir.clone(); pd.x+=rnd(-w.spread,w.spread); pd.y+=rnd(-w.spread,w.spread); pd.z+=rnd(-w.spread,w.spread); pd.normalize();
      const ph=raycastShot(origin,pd,player,w.range);
      const ptip=new THREE.Vector3(); gunModels[player.weaponIdx].userData.tip.getWorldPosition(ptip);
      spawnTracer(ptip,ph.point,0xffb45e);
      if(ph.ent&&!(authSock&&authSock.connected&&ph.ent.kind==='remote')){
        const fallp=1-((1-w.falloff)*Math.min(1,ph.t/90));
        const wasA=ph.ent.alive, hpB=ph.ent.hp;
        damage(ph.ent,w.dmg*(ph.head?2.1:1)*fallp,player,ph.head);
        if(wasA&&ph.ent.hp<hpB){ if(!ph.ent.alive) showHitmarker('#ff4757',true); }
      }
    }
  }
  // muzzle world pos
  const tip=new THREE.Vector3(); gunModels[player.weaponIdx].userData.tip.getWorldPosition(tip);
  { const ej=new THREE.Vector3(); const ejObj=gunModels[player.weaponIdx].userData.eject; if(ejObj){ ejObj.getWorldPosition(ej); spawnShell(ej,right); } }
  spawnTracer(tip,hit.point,0xffd98a);
  // recoil + kick
  recoilVel+=w.kick*.011; gunKick=Math.min(1,gunKick+.55); fovKick=1;
  flash.position.copy(tip); flash.visible=true; flashUntil=performance.now()+45;
  flash.material.rotation=rnd(0,6.28);
  muzzleLight.position.copy(tip); muzzleLight.intensity=22;
  sfx.shoot(player.weaponIdx);
  burst(hit.point,hit.ent?0xff4d5e:0xd8c9a8,hit.ent?7:5,2.4,.35,6);
  const authRemote = authSock&&authSock.connected&&hit.ent&&hit.ent.kind==='remote';
  if(hit.ent&&!authRemote){
    const fall=1-((1-w.falloff)*Math.min(1,hit.t/90));
    const dmg=w.dmg*(hit.head?2.1:1)*fall;
    const wasAlive=hit.ent.alive, hpBefore=hit.ent.hp;
    damage(hit.ent,dmg,player,hit.head);
    if(wasAlive&&hit.ent.hp<hpBefore){ showHitmarker(hit.ent.alive?'#fff':'#ff4757',!hit.ent.alive); if(hit.ent.alive) sfx.hit(); }
  }
  netShoot(tip,hit.point,hit.ent?hit.ent.id:-1,hit.head,origin,dir);
  if(player.ammo===0) startReload(player);
  updateAmmoHUD();
}

// ---------- Input ----------
const keys={}; let mouseDown=false, scoped=false, recoilVel=0, pitchRecoil=0, gunKick=0, fovKick=0, bobT=0;
let sens=SETTINGS.sens||0.0022, fovBase=SETTINGS.fov||90;
const boardEl=document.getElementById('board'), boardBody=document.getElementById('boardBody');
function renderBoard(){
  const rows=[];
  if(authSock&&authSock.connected&&authRoster.length){ for(const q of authRoster) rows.push({name:q.name,k:q.kills||0,d:q.deaths||0,hp:q.hp,alive:q.alive,you:q.id===authId,bot:!!q.bot,team:q.team??null,streak:q.streak||0,cls:q.class||null}); }
  else { rows.push({name:player.name,k:player.kills||0,d:player.deaths||0,hp:Math.ceil(player.hp),alive:player.alive,you:true,bot:false,team:player.team,streak:player.streak||0,cls:player.classKey}); for(const b of bots) rows.push({name:b.name,k:b.kills||0,d:b.deaths||0,hp:Math.ceil(b.hp),alive:b.alive,you:false,bot:true,team:b.team,streak:b.streak||0,cls:b.classKey}); }
  const authMode = authRoster.length ? authRoster[0].mode : null;
  const showTeams = teamsActive() || authMode==='teams';
  rows.sort((a,b)=> showTeams ? ((a.team??9)-(b.team??9))||b.k-a.k : (b.k-a.k||a.d-b.d));
  const teamTotals = showTeams ? [0,1].map(t=>rows.filter(r=>r.team===t).reduce((s2,r)=>s2+r.k,0)) : null;
  const domLine=(dominationActive()||authDom)&&authDom&&authDom.zones?`<div style="text-align:center;font-weight:900;margin-top:6px;color:#ffd34d">DOMINATION · ${authDom.zones.map(z=>`${z.id}: ${z.owner?((authRoster.find(q=>q.id===z.owner)||{}).name||z.ownerName||z.owner):'—'}`).join(' · ')}${authDom.winner?' · WINNER '+(((authRoster.find(q=>q.id===authDom.winner)||{}).name||authDom.winner)):''}</div><div style="text-align:center;color:#9fb4ff;font-size:11px">${Object.entries(authDom.scores||{}).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id,sc])=>`${((authRoster.find(q=>q.id===id)||{}).name||id)} ${Math.floor(sc)}`).join(' · ')||'first to 100'}</div>`:''; boardBody.innerHTML='<table>'+rows.map(r=>`<tr style="${r.you?'color:#7CFF6B':''}"><td>${showTeams?(r.team===0?'RED ':r.team===1?'BLU ':''):(r.bot?'🤖 ':'')}${r.name}${r.you?' (YOU)':''}</td><td class="r">${r.k} / ${r.d}</td><td class="r">${r.alive?r.hp+' HP':'DEAD'}</td></tr>`).join('')+'</table>'+(showTeams?`<div style="text-align:center;font-weight:900;margin-top:6px"><span style="color:#ff6b7a">RED ${teamTotals[0]}</span> · <span style="color:#7db8ff">BLUE ${teamTotals[1]}</span></div>`:'')+'<div style="text-align:center;color:#7e93d8;font-size:11px;margin-top:6px">'+(authSock&&authSock.connected?'Authoritative room '+authRoom+(showTeams?' · Teams 4v4':''):'Local bots — start/join a room for server players')+'</div>'+domLine;
}
addEventListener('keydown',e=>{ keys[e.code]=true; if(e.code==='Tab'){ e.preventDefault(); renderBoard(); boardEl.classList.add('show'); }
  if(e.code==='Digit1') equip(0); if(e.code==='Digit2') equip(1); if(e.code==='Digit3') equip(2); if(e.code==='Digit4') equip(3); if(e.code==='Digit5') equip(4); if(e.code==='Digit6') equip(5);
  if(e.code==='KeyR') startReload(player);
  if(['Space','ControlLeft'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup',e=>{ keys[e.code]=false; if(e.code==='Tab') boardEl.classList.remove('show'); });
addEventListener('mousedown',e=>{ if(document.pointerLockElement===canvas){ mouseDown=true; if(e.button===2) scoped=true; }});
addEventListener('mouseup',e=>{ if(e.button===0) mouseDown=false; if(e.button===2) scoped=false; });
addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('mousemove',e=>{
  if(document.pointerLockElement!==canvas||!player.alive&&false) return;
  if(document.pointerLockElement!==canvas) return;
  player.yaw-=e.movementX*sens*(scoped?.45:1);
  if(SETTINGS.invertY) player.pitch+=e.movementY*sens*(scoped?.45:1); else player.pitch-=e.movementY*sens*(scoped?.45:1);
  player.pitch=THREE.MathUtils.clamp(player.pitch,-1.45,1.45);
});
function equip(i){
  if(player.weaponIdx===i) { updateAmmoHUD(); return; }
  player.weaponIdx=i; player.ammo=WEAPONS[i].mag; player.reloading=0; player.cooldown=Math.max(player.cooldown,.25);
  gunModels.forEach((m,j)=>m.visible=j===i);
  scoped=false; updateAmmoHUD(); beep(700,.04,.07);
}
const ammoEl=document.getElementById('ammo'), wnameEl=document.getElementById('wname'), reloadHint=document.getElementById('reloadHint');
function updateAmmoHUD(){
  const w=WEAPONS[player.weaponIdx];
  ammoEl.innerHTML=`${player.ammo} <span style="font-size:16px;color:#8fa3e8">/ ∞</span>`;
  wnameEl.textContent=w.name;
  reloadHint.textContent=player.reloading>0?`RELOADING ${player.reloading.toFixed(1)}s`:'R reload · 1-6 weapons';
}
function playerInput(){
  const inp={mx:0,mz:0,jump:false,crouch:false,sprint:false};
  if(keys.KeyW||keys.ArrowUp) inp.mz+=1;
  if(keys.KeyS||keys.ArrowDown) inp.mz-=1;
  if(keys.KeyA||keys.ArrowLeft) inp.mx-=1;
  if(keys.KeyD||keys.ArrowRight) inp.mx+=1;
  inp.jump=!!keys.Space;
  inp.crouch=!!(keys.KeyC||keys.ControlLeft||keys.KeyX);
  inp.sprint=!!keys.ShiftLeft||!!keys.ShiftRight;
  if(scoped&&player.weaponIdx===2) inp.sprint=false;
  if(player.weaponIdx===3) inp.sprint=false;
  return inp;
}
// touch (basic): left half joystick-ish forward, right drag look, tap fire button handled in HUD? Minimal:
let touchLook=null, touchFire=false;
addEventListener('touchstart',e=>{ for(const t of e.changedTouches){ if(t.clientX>innerWidth*.5&&!touchLook) touchLook={id:t.identifier,x:t.clientX,y:t.clientY}; }},{passive:true});
addEventListener('touchmove',e=>{ for(const t of e.changedTouches){ if(touchLook&&t.identifier===touchLook.id){ player.yaw-=(t.clientX-touchLook.x)*.005; player.pitch=THREE.MathUtils.clamp(player.pitch-(t.clientY-touchLook.y)*.005,-1.4,1.4); touchLook.x=t.clientX; touchLook.y=t.clientY; } }},{passive:true});
addEventListener('touchend',e=>{ for(const t of e.changedTouches) if(touchLook&&t.identifier===touchLook.id) touchLook=null; },{passive:true});

// ---------- Authoritative Socket.IO mode (when a server URL is configured) ----------
let authSock=null, authRoom='', authId=null, authRoster=[], authWakeTimer=0, authDom=null;
let localBotsSuspended=false;
function setLocalBotsSuspended(sus){
  localBotsSuspended=sus;
  for(const b of bots){
    if(sus){ b.alive=false; b.respawnAt=Infinity; if(b.body) b.body.group.visible=false; }
    else { b.respawnAt=0; spawnPoint(b); }
  }
  if(sus) setMp('Authoritative room — server bots fill the match (your local bots are paused).');
}
const DEFAULT_SERVER='https://klunker-server.onrender.com';
function serverURL(){ return new URLSearchParams(location.search).get('server') || (SETTINGS.server||'').trim() || DEFAULT_SERVER; }
function acctToken(){ try{ return localStorage.getItem('klunker.token')||null; }catch(e){ return null; } }
function acctStoreToken(tok,name){ try{ if(tok){ localStorage.setItem('klunker.token',tok); localStorage.setItem('klunker.tokenName',name||''); } }catch(e){} }
function acctClearToken(){ try{ localStorage.removeItem('klunker.token'); localStorage.removeItem('klunker.tokenName'); }catch(e){} }
async function acctCall(path){
  const name=(document.getElementById('name')||{}).value||'';
  const pw=(document.getElementById('acctPass')||{}).value||'';
  const st=document.getElementById('acctStatus');
  try{
    const r=await fetch(serverURL()+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,password:pw})});
    const d=await r.json().catch(()=>({ok:false,error:'bad reply'}));
    if(d && d.ok && d.token){ acctStoreToken(d.token,d.name); if(st) st.textContent='Signed in as '+d.name+' ✓ career protected by password.'; if(d.career){ serverCareer=d.career; renderCareer(); } setMp('Account signed in as '+d.name); }
    else if(st) st.textContent='⚠ '+((d&&d.error)||'sign-in failed');
  }catch(e){ if(st) st.textContent='⚠ Could not reach server — try again in a few seconds (it may be waking).'; }
}
function ensureRemoteEnt(id,name){
  let ent=entities.find(e=>e.netId===id);
  if(!ent){ const rc=remoteColors(name); ent=makeEntity(name||'Guest',rc[0],rc[1],'remote'); ent.netId=id; ent.targetPos=new THREE.Vector3(); ent.hp=100; spawnPoint(ent); }
  else ent.name=name||ent.name;
  return ent;
}
let socketLibPromise=null, peerLibPromise=null;
function loadScriptOnce(src){ return new Promise((res,rej)=>{ const sc=document.createElement('script'); sc.src=src; sc.onload=()=>res(true); sc.onerror=()=>rej(new Error('load '+src)); document.head.appendChild(sc); }); }
function ensureSocketIO(){ if(typeof io!=='undefined') return Promise.resolve(true); if(!socketLibPromise) socketLibPromise=loadScriptOnce('./vendor/socket.io.min.js').then(()=>typeof io!=='undefined').catch(()=>false); return socketLibPromise; }
function ensurePeerLib(){ if(typeof Peer!=='undefined') return Promise.resolve(true); if(!peerLibPromise) peerLibPromise=loadScriptOnce('./vendor/peer.min.js').then(()=>typeof Peer!=='undefined').catch(()=>false); return peerLibPromise; }
async function connectAuthoritative(code){
  const url=serverURL(); if(!url) return false; if(!(await ensureSocketIO())) return false;
  try{ if(authSock) authSock.disconnect(); }catch(e){}
  clearInterval(authWakeTimer); let wakeSecs=0; setMp('Connecting to authoritative server… first join after idle can take up to ~50s while the free server wakes.'); authWakeTimer=setInterval(()=>{ if(authSock&&authSock.connected){clearInterval(authWakeTimer);return;} wakeSecs+=5; setMp(`Waking authoritative server… ${wakeSecs}s — free instance spin-down wake can take up to ~50s. Bots are playable meanwhile.`); },5000);
  authSock=io(url,{transports:['websocket','polling'],reconnectionAttempts:12,reconnectionDelay:2000});
  authSock.on('connect',()=>{ clearInterval(authWakeTimer); setLocalBotsSuspended(true); authId=authSock.id; authRoom=code; authSock.emit('join',{code,name:currentName(),map:currentMap,skin:SETTINGS.skin,mode:SETTINGS.mode,class:player.classKey||SETTINGS.class,token:acctToken()}); setMp(`Authoritative room ${code} — server validates hits. Bots fill locally until they join.`); });
  authSock.on('snap',(list,dom)=>{ authRoster=list; if(dom) authDom=dom; for(const q of list){ if(q.id===authId) { if(q.hp!==undefined && Math.abs(q.hp-player.hp)>0.5){ player.hp=q.hp; } if(q.class&&q.class!==player.classKey) applyClass(player,q.class,false); if(q.kills!==undefined)player.kills=q.kills; if(q.deaths!==undefined)player.deaths=q.deaths; if(q.team!==undefined)player.team=q.team; if(q.streak!==undefined)player.streak=q.streak; if(q.career){ serverCareer=q.career; CAREER.matches=Math.max(CAREER.matches,q.career.matches||0); CAREER.kills=Math.max(CAREER.kills,q.career.kills||0); CAREER.deaths=Math.max(CAREER.deaths,q.career.deaths||0); CAREER.bestKills=Math.max(CAREER.bestKills,q.career.bestKills||0); saveCareer(); renderCareer(); } syncCareer(); continue; }
    const ent=ensureRemoteEnt(q.id,q.name); ent.targetPos.set(q.x,q.y,q.z); ent.pos.lerp(ent.targetPos,.5);
    ent.yaw=q.yaw; ent.pitch=q.pitch||0; ent.weaponIdx=q.wi||0; ent.crouch=!!q.cr; if(q.class&&q.class!==ent.classKey) applyClass(ent,q.class,false); if(q.team!==undefined&&q.team!==ent.team){ ent.team=q.team; applyTeamTint(ent); } if(q.streak!==undefined) ent.streak=q.streak; if(q.skin&&q.skin!==ent.skin) applySkin(ent,q.skin);
    if(q.hp!==undefined&&ent.hp!==q.hp){ ent.hp=q.hp; if(ent.body)drawHpBar(ent); }
    if(q.kills!==undefined)ent.kills=q.kills; if(q.deaths!==undefined)ent.deaths=q.deaths; ent.alive=q.alive!==false; if(ent.body) ent.body.group.visible=ent.alive; } });
  authSock.on('roster',(list,dom)=>{ authRoster=list; if(dom) authDom=dom; if(authSock&&authSock.on) authSock.on('dom',(dom2)=>{ if(dom2) authDom=dom2; renderBoard(); }); setMp(`Authoritative room ${code}: ${list.length} player(s) connected`); });
  authSock.on('shot',(m)=>{ if(m.from&&m.to) spawnTracer(new THREE.Vector3(...m.from),new THREE.Vector3(...m.to),0x7dd3ff);
    if(m.victimId===authId&&m.dmg){ const fake={id:-99,name:m.by||'Guest',weaponIdx:m.wi||0,kills:0,streak:0,team:m.team??null}; damage(player,m.dmg,fake,!!m.head); sfx.hurt(); } });
  authSock.on('hitResult',(r)=>{ if(r&&r.hit){ if(r.streak!==undefined)player.streak=r.streak; showHitmarker(r.kill?'#ff4757':'#fff',!!r.kill); if(!r.kill)sfx.hit(); if(r.kill) announceStreak(player); } });
  authSock.on('disconnect',()=>{ setLocalBotsSuspended(false); });
  authSock.on('connect_error',(e)=>{ setMp('Authoritative server unreachable ('+url+') — retry in a few seconds (free server may be waking), bots still work.'); });
  authSock.on('authError',(d)=>{ setLocalBotsSuspended(false); acctClearToken(); setMp('⚠ '+(d&&d.error||'Sign-in required for that callsign.')); const st=document.getElementById('acctStatus'); if(st) st.textContent='⚠ '+((d&&d.error)||'Sign in with the account password.'); });
  return true;
}
let authTickT=0;
function authTick(dt){ if(!authSock||!authSock.connected) return; authTickT-=dt; if(authTickT>0) return; authTickT=.05;
  authSock.emit('input',{x:player.pos.x,y:player.pos.y,z:player.pos.z,yaw:player.yaw,pitch:player.pitch,wi:player.weaponIdx,cr:player.crouch,skin:SETTINGS.skin,class:player.classKey||SETTINGS.class}); }

// ---------- PeerJS multiplayer (host relays; bots fill every room) ----------
let peer=null, myPeerId=null, roomCode='', isHost=false, hostConn=null, guestConns=new Map(), netId='host-'+Math.random().toString(36).slice(2,7);
let netTimer=0;
const mpStatus=document.getElementById('mpStatus');
function setMp(s){ mpStatus.textContent=s; }
function genCode(){ return 'KL-'+Math.floor(1000+Math.random()*9000); }
function initPeer(id){
  if(typeof Peer==='undefined'){ setMp('PeerJS not loaded — solo vs bots still works.'); return null; }
  try{ peer=new Peer(id,{debug:0}); }catch(e){ setMp('PeerJS failed to load — solo vs bots still works.'); return null; }
  return peer;
}
function handleNetMsg(fromId,msg){
  if(!msg||!msg.t) return;
  if(msg.t==='hello'){
    let ent=entities.find(e=>e.kind==='remote'&&e.netId===msg.nid);
    if(!ent){ const rc1=remoteColors(msg.name); ent=makeEntity(msg.name||'Guest',rc1[0],rc1[1],'remote'); ent.netId=msg.nid; ent.peerId=fromId; spawnPoint(ent); if(msg.skin) applySkin(ent,msg.skin); }
    ent.name=msg.name||ent.name;
    const c=guestConns.get(fromId); if(c) guestConns.set(fromId,{...c,name:ent.name,nid:msg.nid});
    return;
  }
  if(msg.t==='state'){
    let ent=entities.find(e=>e.netId===msg.nid);
    if(!ent){ const rc2=remoteColors(msg.name); ent=makeEntity(msg.name||'Guest',rc2[0],rc2[1],'remote'); ent.netId=msg.nid; ent.peerId=fromId; ent.pos.fromArray(msg.pos); spawnPoint(ent); ent.pos.fromArray(msg.pos); if(msg.skin) applySkin(ent,msg.skin); }
    ent.targetPos=ent.targetPos||new THREE.Vector3(); ent.targetPos.fromArray(msg.pos);
    ent.yaw=msg.yaw; ent.pitch=msg.pitch||0; ent.weaponIdx=msg.wi||0; ent.crouch=!!msg.cr; if(msg.class&&msg.class!==ent.classKey) applyClass(ent,msg.class,false); if(msg.skin&&msg.skin!==ent.skin) applySkin(ent,msg.skin);
    if(msg.hp!==undefined&&ent.hp!==msg.hp){ ent.hp=msg.hp; if(ent.body)drawHpBar(ent); }
    ent.alive=msg.alive!==false;
    if(ent.body) ent.body.group.visible=ent.alive;
    ent.lastNet=performance.now();
    return;
  }
  if(msg.t==='shot'){
    // remote shooter tracer (visual) + trust-based damage resolved by shooter client against its view; victim applies if targeted
    const shEnt=entities.find(e=>e.netId===msg.nid);
    if(msg.from&&msg.to) spawnTracer(new THREE.Vector3(...msg.from),new THREE.Vector3(...msg.to),0x7dd3ff);
    if(msg.victimNid===netId && msg.dmg){
      // I am victim: apply
      const fake={id:-99,name:msg.by||'Guest',weaponIdx:msg.wi||0,kills:0};
      damage(player,msg.dmg,fake,false); sfx.hurt();
    }
    return;
  }
  if(msg.t==='bye'){ const ent=entities.find(e=>e.netId===msg.nid); if(ent){scene.remove(ent.body.group); entities.splice(entities.indexOf(ent),1);} }
}
function broadcast(obj){
  if(isHost){ for(const [,c] of guestConns){ try{c.conn.open&&c.conn.send(obj);}catch(e){} } }
  else if(hostConn){ try{hostConn.send(obj);}catch(e){} }
}
function netShoot(from,to,victimId,head,origin,dir){
  if(authSock&&authSock.connected){
    // Authoritative: client sends ONLY the shot ray (origin+dir). Server raycasts victims/walls and decides victim, headshot and damage.
    authSock.emit('shot',{origin:origin?origin.toArray():null,dir:dir?dir.toArray():null,from:from.toArray(),to:to.toArray(),wi:player.weaponIdx,map:currentMap});
    return;
  }
  if(!peer) return;
  let victimNid=null,dmg=0;
  if(victimId>0){ const v=entities.find(e=>e.id===victimId); if(v){ victimNid=v.netId||null; const w=WEAPONS[player.weaponIdx]; dmg=w.dmg*(head?2.1:1)*(v.kind==='remote'?1:0); } }
  broadcast({t:'shot',nid:netId,by:player.name,wi:player.weaponIdx,from:from.toArray(),to:to.toArray(),victimNid,dmg,head});
}
async function hostRoom(){
  roomCode=genCode(); isHost=true;
  if(serverURL()&&await connectAuthoritative(roomCode)){ document.getElementById('roomCode').value=roomCode; return; }
  await ensurePeerLib();
  setMp(`Creating peer room ${roomCode}…`);
  const p=initPeer('klunker-'+roomCode.toLowerCase());
  if(!p) return;
  p.on('open',id=>{ myPeerId=id; document.getElementById('roomCode').value=roomCode; setMp(`Room ${roomCode} live — share it. Friends joining appear as players. (Bots fill the rest.)`); feed(`Room <b>${roomCode}</b> created`); });
  p.on('error',e=>{ setMp('Room error: '+e.type+' — solo vs bots still works.'); });
  p.on('connection',conn=>{
    conn.on('open',()=>{
      guestConns.set(conn.peer,{conn});
      setMp(`Room ${roomCode}: ${guestConns.size} friend(s) connected`);
      conn.on('data',msg=>{
        handleNetMsg(conn.peer,msg);
        // relay to other guests
        for(const [pid,c] of guestConns){ if(pid!==conn.peer){ try{c.conn.send(msg);}catch(e){} } }
      });
      conn.on('close',()=>{ guestConns.delete(conn.peer); });
    });
  });
}
async function joinRoom(code){
  code=(code||'').trim().toUpperCase(); if(!code){ setMp('Enter a room code first.'); return; }
  roomCode=code; isHost=false;
  if(serverURL()&&await connectAuthoritative(code)) return;
  await ensurePeerLib();
  const p=initPeer('klunker-guest-'+Math.random().toString(36).slice(2,9));
  if(!p) return;
  p.on('open',()=>{
    const conn=p.connect('klunker-'+code.toLowerCase(),{reliable:true});
    hostConn=conn;
    conn.on('open',()=>{ setMp(`Joined ${code} — you are in. Bots fill remaining slots.`); conn.send({t:'hello',nid:netId,name:player.name}); });
    conn.on('data',msg=>handleNetMsg('host',msg));
    conn.on('error',()=>setMp('Could not reach that room — check the code, host must be online. Solo vs bots works regardless.'));
    setTimeout(()=>{ if(!conn.open) setMp('Still connecting… if the host is not online this room is empty; bots still fill your game.'); },3500);
  });
  p.on('error',e=>setMp('Join error: '+e.type));
}
function netTick(dt){
  if(authSock&&authSock.connected){ authTick(dt); return; }
  if(!peer) return;
  netTimer-=dt; if(netTimer>0) return; netTimer=0.066;
  broadcast({t:'state',nid:netId,name:player.name,pos:player.pos.toArray(),yaw:player.yaw,pitch:player.pitch,wi:player.weaponIdx,cr:player.crouch,hp:Math.round(player.hp),alive:player.alive,skin:SETTINGS.skin,class:player.classKey});
}

// ---------- HUD / minimap ----------
const hpText=document.getElementById('hpText'), hpBar=document.getElementById('hpBar'), fpsEl=document.getElementById('fps');
const pnameEl=document.getElementById('pname'), scoreEl=document.getElementById('score');
const mm=document.getElementById('minimap').getContext('2d');
function domOwnerLabel(z){ if(!z||!z.owner) return '—'; return (z.ownerName||'').toString().slice(0,8)||'—'; } function domHudText(){ if(!authDom||!authDom.zones) return ''; const my=authDom.scores&&authId!=null?Math.floor(authDom.scores[authId]||0):0; const zs=authDom.zones.map(z=>`${z.id}:${domOwnerLabel(z)}`).join(' · '); return `DOMINATION · YOU ${my} · ${zs}`; } function drawMinimap(){
  const S=150, scale=S/84, ox=S/2, oz=S/2;
  mm.clearRect(0,0,S,S); mm.fillStyle='rgba(10,18,36,.9)'; mm.fillRect(0,0,S,S);
  mm.fillStyle='rgba(150,170,210,.5)';
  for(const b of colliders){ const h=b.max.y-b.min.y; if(h<1.1||b.max.y<-0.1) continue;
    mm.fillRect(ox+(b.min.x)*scale,(oz+(b.min.z)*scale),(b.max.x-b.min.x)*scale,(b.max.z-b.min.z)*scale); }
  // floor bounds
  mm.strokeStyle='rgba(255,255,255,.5)'; mm.strokeRect(ox-40*scale,oz-40*scale,80*scale,80*scale); if(authDom&&authDom.zones){ for(const z of authDom.zones){ const zx=ox+z.x*scale, zy=oz+z.z*scale; const mine=z.owner&&authId!=null&&z.owner===authId; mm.strokeStyle=mine?'#7CFF6B':(z.owner?'#ff5252':'#ffffff'); mm.lineWidth=2; mm.beginPath(); mm.arc(zx,zy,6*scale,0,7); mm.stroke(); mm.fillStyle=mine?'#7CFF6B':(z.owner?'#ff5252':'#fff'); mm.font='bold 9px sans-serif'; mm.textAlign='center'; mm.fillText(z.id,zx,zy-7); } }
  for(const e of entities){ if(!e.alive) continue;
    const x=ox+e.pos.x*scale, y=oz+e.pos.z*scale;
    mm.fillStyle=e===player?'#7CFF6B':((teamsActive()||SETTINGS.mode==='teams')&&e.team!=null?(e.team===player.team?'#4da3ff':'#ff5252'):'#ff5252'); mm.beginPath(); mm.arc(x,y,e===player?4:3,0,7); mm.fill(); }
  // player view arrow
  const px=ox+player.pos.x*scale, py=oz+player.pos.z*scale;
  mm.strokeStyle='#7CFF6B'; mm.lineWidth=2; mm.beginPath(); mm.moveTo(px,py);
  mm.lineTo(px-Math.sin(player.yaw)*11,py-Math.cos(player.yaw)*11); mm.stroke();
}
let hudT=0;
function updateHUD(dt){
  hudT-=dt;
  hpText.textContent=player.alive?`${Math.max(0,Math.ceil(player.hp))} HP`:`RESPAWN ${(Math.max(0,(player.respawnAt-performance.now())/1000)).toFixed(0)}s`;
  hpBar.style.width=`${Math.max(0,Math.min(100,player.hp/maxHpOf(player)*100))}%`;
  { const fr=player.hp/maxHpOf(player); hpBar.style.background=fr>.5?'linear-gradient(90deg,#37e08b,#b6ff5e)':fr>.25?'#ffd34d':'#ff5252'; }
  if(player.reloading>0) updateAmmoHUD();
  if(hudT<=0){ hudT=.12;
    let best=player; for(const e of entities) if(e.kills>best.kills) best=e;
    scoreEl.textContent=(dominationActive()&&authDom)?domHudText():`YOU ${player.kills} · ${best===player?'YOU':best.name.toUpperCase()} ${best.kills} · ${entities.filter(e=>e.alive).length+ (player.alive?1:0)} ALIVE`;
    drawMinimap();
  }
}

// ---------- Game loop ----------
const clock=new THREE.Clock();
let started=false, autoMode=false, fpsFrames=0, fpsTime=0, fpsShown=60;
const menuEl=document.getElementById('menu'), pauseEl=document.getElementById('pause');
function currentName(){
  const v=((document.getElementById('name')||{}).value||'').trim();
  if(v){ player.name=v.toUpperCase().slice(0,16); SETTINGS.name=v; saveSettings(); }
  return player.name;
}
function startGame(){
  audio(); started=true; document.body.classList.add('playing'); menuEl.style.display='none'; pauseEl.style.display='none';
  sens=SETTINGS.sens||sens; fovBase=SETTINGS.fov||fovBase;
  const nm=currentName();
  pnameEl.textContent=player.name;
  { const cn=document.getElementById('cname'); if(cn) cn.textContent=(CLASSES[player.classKey]||CLASSES.assault).label.toUpperCase(); }
  if(!careerMatchCounted){ careerMatchCounted=true; CAREER.matches++; saveCareer(); renderCareer(); }
  // broadcast hello with new name
  broadcast({t:'hello',nid:netId,name:player.name,skin:SETTINGS.skin});
  if(!autoMode) canvas.requestPointerLock();
  feed(`<span style="color:#7CFF6B">Match live</span> · ${bots.length} bots + you. First to frag, respawn 2s.`);
  updateAmmoHUD();
}
document.getElementById('playBtn').onclick=()=>startGame();
document.getElementById('resumeBtn').onclick=()=>{ pauseEl.style.display='none'; if(!autoMode) canvas.requestPointerLock(); };
document.getElementById('hostBtn').onclick=()=>{ hostRoom(); };
{ const lb=document.getElementById('acctLoginBtn'), rb=document.getElementById('acctRegBtn'); if(lb) lb.onclick=()=>acctCall('/login'); if(rb) rb.onclick=()=>acctCall('/register'); }
document.getElementById('joinBtn').onclick=()=>{
  const box=document.getElementById('roomBox'); box.style.display='flex';
  const code=document.getElementById('roomCode').value; if(code) joinRoom(code); else setMp('Type the host room code, then Join room again.');
};
document.addEventListener('pointerlockchange',()=>{
  if(started&&!autoMode&&document.pointerLockElement!==canvas){ pauseEl.style.display='flex'; mouseDown=false; scoped=false; }
  else pauseEl.style.display='none';
});
addEventListener('resize',()=>{ camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth,innerHeight); });

const _eye=new THREE.Vector3();
function animate(){
  requestAnimationFrame(animate);
  const rawDt=clock.getDelta(); const dt=Math.min(rawDt,.05);
  // fps + adaptive pixel ratio
  fpsFrames++; fpsTime+=rawDt;
  if(fpsTime>=.25){ fpsShown=Math.round(fpsFrames/fpsTime); fpsFrames=0; fpsTime=0;
    fpsEl.textContent=`${fpsShown} FPS`;
    const pr=renderer.getPixelRatio(); const cap=Math.min(devicePixelRatio,maxDPR);
    if(fpsShown<35&&pr<=0.61&&SETTINGS.shadows&&sun.castShadow){ sun.castShadow=false; } // last resort: shadows off (restored in Settings)
    else if(fpsShown<50&&pr>0.6){ renderer.setPixelRatio(Math.max(0.6,pr-.25)); }
    else if(fpsShown>59&&pr<cap){ renderer.setPixelRatio(Math.min(cap,pr+.15)); }
  }
  const now=performance.now();
  // respawns
  for(const e of entities){ if(e.kind==='bot'&&localBotsSuspended) continue; if(!e.alive&&now>=e.respawnAt) spawnPoint(e); }
  if(!player.alive&&now>=player.respawnAt){ spawnPoint(player); updateAmmoHUD(); feed('<span style="color:#7CFF6B">Respawned</span>'); }
  if(started){
    // player
    let inp;
    if(autoMode){ // demo driver for headless screenshots: walk forward + strafe + shoot
      inp={mx:Math.sin(now/1400)*.7,mz:1,jump:Math.sin(now/900)>0.6,crouch:false,sprint:true};
      player.yaw+=dt*.25;
      if(now%1600<60) playerFire();
    } else inp=playerInput();
    stepEntity(player,inp,dt);
    if(!autoMode&&document.pointerLockElement===canvas){
      if(mouseDown){ const w=WEAPONS[player.weaponIdx]; if(w.auto||player.cooldown<=0) playerFire(); }
    } else if(autoMode){ /* handled above */ }
    // bots (local only; server bots arrive via snapshots when authoritative)
    for(const b of bots){ if(localBotsSuspended||!b.alive) continue;
      // reload timers
      const binp=botThink(b,dt); stepEntity(b,binp,dt);
    }
    // remotes: interpolate to targetPos
    for(const e of entities){ if(e.kind==='remote'){
      if(e.targetPos){ e.pos.lerp(e.targetPos,.35); }
      e.walkPhase+=Math.hypot(e.vel.x,e.vel.z)*dt*1.6;
    }}
    // reload timers all
    for(const e of [player,...entities]){
      if(e.reloading>0){ e.reloading-=dt; if(e.reloading<=0){ e.ammo=WEAPONS[e.weaponIdx].mag; if(e===player)updateAmmoHUD(); } }
      if(e.cooldown>0) e.cooldown-=dt;
    }
    netTick(dt);
  } else {
    if(player.body){ player.body.group.visible=!started; player.body.hpBar.visible=false; player.body.group.position.copy(player.pos); player.body.group.rotation.y=player.yaw+Math.PI; }
    // menu orbit cam (pretty backdrop behind menu)
    const t=now/1000; camera.position.set(Math.sin(t*.07)*26,15,Math.cos(t*.07)*26);
    camera.lookAt(0,1.5,0);
    for(const b of bots){ if(localBotsSuspended) break; const inp=botThink(b,dt); stepEntity(b,inp,dt); }
  }
  // sync bot/remote meshes
  for(const e of entities){
    if(!e.body) continue;
    if(e===player&&started){ e.body.group.visible=false; continue; }
    const g=e.body.group; g.position.copy(e.pos); g.rotation.y=e.yaw+Math.PI;
    // pitch gun arm slightly
    e.body.gun.rotation.x=-(e.pitch||0);
    const sw=Math.sin(e.walkPhase)*.55, hs=Math.hypot(e.vel.x,e.vel.z);
    const amp=e.alive&&hs>.4?sw:0;
    e.body.legL.rotation.x=amp; e.body.legR.rotation.x=-amp;
    e.body.armL.rotation.x=-amp*.7;
    e.body.hpBar.lookAt(camera.position);
  }
  if(started){
    const eyeH=player.crouch?1.15:(player.sliding?1.15:1.62);
    _eye.set(player.pos.x,player.pos.y+eyeH+(player.grounded?Math.sin(bobT)*.028*Math.min(1,Math.hypot(player.vel.x,player.vel.z)/7):0),player.pos.z);
    if(player.grounded&&Math.hypot(player.vel.x,player.vel.z)>0.5) bobT+=dt*Math.hypot(player.vel.x,player.vel.z)*1.4;
    camera.position.copy(_eye);
    // recoil recovery
    pitchRecoil*=Math.pow(.001,dt); // fast decay-ish
    recoilVel*=Math.pow(.0005,dt);
    player.pitch+=recoilVel*dt*8; recoilVel*=0.82;
    camera.rotation.order='YXZ'; camera.rotation.y=player.yaw; camera.rotation.x=player.pitch; camera.rotation.z=player.sliding? .04:0;
    // scoped fov
    const targetFov=(scoped&&player.weaponIdx===2)?28:fovBase;
    fovKick*=Math.pow(.001,dt);
    const nfov=targetFov-(scoped?0:fovKick*2);
    if(Math.abs(camera.fov-nfov)>.1){ camera.fov+=(nfov-camera.fov)*Math.min(1,dt*14); camera.updateProjectionMatrix(); }
    // gun viewmodel anim
    gunKick*=Math.pow(.0001,dt);
    const gm=gunModels[player.weaponIdx];
    const speedN=Math.min(1,Math.hypot(player.vel.x,player.vel.z)/8);
    gm.position.set(.26,-.25+Math.sin(bobT*2)*.008*speedN-(player.reloading>0?.09:0),-.38+gunKick*.07);
    gm.rotation.x=gunKick*.09+(player.reloading>0?-.5:0)+(scoped&&player.weaponIdx===2?.06:0);
    gm.rotation.z=(player.reloading>0?.4:0);
    if(scoped&&player.weaponIdx===2){ gm.visible=false; document.getElementById('cross').style.opacity='.25'; }
    else { gm.visible=true; document.getElementById('cross').style.opacity='1'; }
    if(!player.alive){ camera.position.y=player.pos.y+.5; camera.rotation.z=.5; }
  }
  // tracer/flash/light decay
  for(const t of tracers){ if(t.m.visible&&now>t.until){ t.m.visible=false; } else if(t.m.visible){ t.m.material.opacity=Math.max(0,(t.until-now)/70)*.9; } }
  if(flash.visible&&now>flashUntil) flash.visible=false;
  muzzleLight.intensity*=Math.pow(.0001,dt||.016);
  updateParticles(dt); updateShells(dt);
  if(started) updateHUD(dt);
  renderer.render(scene,camera);
}
// auto demo mode for screenshots/tests: ?auto=1
if(new URLSearchParams(location.search).has('auto')){
  autoMode=true;
  player.pos.set(0,0,18); player.yaw=Math.PI; // look toward centre (-z)
  // place a bot in front for the screenshot
  if(bots[0]){ bots[0].pos.set(2,0,8); bots[0].yaw=Math.PI; }
  startGame();
  setTimeout(()=>{ playerFire(); },400);
}
// ---------- Settings + map UI ----------
(function wireSettings(){
  const $=id=>document.getElementById(id);
  const apply=()=>{
    $('setSens').value=SETTINGS.sens; $('sensVal').textContent=(+SETTINGS.sens).toFixed(4);
    $('setFov').value=SETTINGS.fov; $('fovVal').textContent=Math.round(SETTINGS.fov)+'°';
    $('setDpr').value=String(SETTINGS.dpr); $('setShadows').checked=!!SETTINGS.shadows; $('setInvert').checked=!!SETTINGS.invertY;
    $('setServer').value=SETTINGS.server||DEFAULT_SERVER; $('mapSelect').value=currentMap;
    if($('skinSelect')) $('skinSelect').value=SETTINGS.skin||'neon';
    if($('modeSelect')) $('modeSelect').value=SETTINGS.mode||'ffa';
    if($('classSelect')) $('classSelect').value=SETTINGS.class||'assault';
    if($('name')&&SETTINGS.name) $('name').value=SETTINGS.name;
  };
  apply();
  $('settingsBtn').onclick=()=>{ const b=$('settingsBox'); b.style.display=b.style.display==='block'?'none':'block'; apply(); };
  $('setSens').oninput=e=>{ SETTINGS.sens=+e.target.value; sens=SETTINGS.sens; $('sensVal').textContent=SETTINGS.sens.toFixed(4); saveSettings(); };
  $('setFov').oninput=e=>{ SETTINGS.fov=+e.target.value; fovBase=SETTINGS.fov; $('fovVal').textContent=Math.round(SETTINGS.fov)+'°'; saveSettings(); };
  $('setDpr').onchange=e=>{ SETTINGS.dpr=+e.target.value; maxDPR=SETTINGS.dpr; renderer.setPixelRatio(Math.min(devicePixelRatio,maxDPR)); saveSettings(); };
  $('setShadows').onchange=e=>{ SETTINGS.shadows=e.target.checked; sun.castShadow=SETTINGS.shadows; saveSettings(); };
  $('setInvert').onchange=e=>{ SETTINGS.invertY=e.target.checked; saveSettings(); };
  $('setServer').onchange=e=>{ SETTINGS.server=e.target.value.trim(); saveSettings(); setMp(SETTINGS.server?'Server saved — Create/Join room uses authoritative mode.':'Server cleared — default hosted server will be used.'); };
  if($('skinSelect')) $('skinSelect').onchange=e=>{ SETTINGS.skin=e.target.value; saveSettings(); applySkin(player,SETTINGS.skin); setMp('Skin saved: '+skinOf(SETTINGS.skin).label+' — opponents in authoritative rooms see it too.'); };
  if($('name')) $('name').addEventListener('change',e=>{ SETTINGS.name=e.target.value.trim(); saveSettings(); });
  renderCareer();
  if($('classSelect')) $('classSelect').onchange=e=>{
    SETTINGS.class=e.target.value; saveSettings(); applyClass(player,SETTINGS.class,true); updateAmmoHUD();
    const cn=document.getElementById('cname'); if(cn) cn.textContent=CLASSES[SETTINGS.class].label.toUpperCase();
    feed(`Class <b>${CLASSES[SETTINGS.class].label}</b> · ${CLASSES[SETTINGS.class].hp} HP · ${CLASSES[SETTINGS.class].desc}`);
    if(authSock&&authSock.connected) authSock.emit('join',{code:authRoom||roomCode||'public',name:player.name,map:currentMap,mode:SETTINGS.mode,skin:SETTINGS.skin,class:player.classKey,token:acctToken()});
  };
  if($('modeSelect')) $('modeSelect').onchange=e=>{
    SETTINGS.mode=e.target.value; saveSettings(); assignLocalTeams();
    for(const ent of entities) spawnPoint(ent);
    spawnPoint(player);
    feed(SETTINGS.mode==='teams'?'<span style="color:#7db8ff">Teams 4v4</span> · no friendly fire':SETTINGS.mode==='domination'?'<span style="color:#ffd34d">Domination</span> · hold A/B/C zones, first to 100 (server-scored)':'<span style="color:#7CFF6B">Free for all</span>');
    if(authSock&&authSock.connected) authSock.emit('join',{code:authRoom||roomCode||'public',name:player.name,map:currentMap,mode:SETTINGS.mode,skin:SETTINGS.skin,token:acctToken()});
  };
  $('mapSelect').onchange=e=>{
    const m=e.target.value; SETTINGS.map=m; saveSettings();
    buildMap(m);
    for(const ent of entities) spawnPoint(ent);
    spawnPoint(player);
    const wp=waypointsNow(); for(const b of bots){ const t=wp[Math.random()*wp.length|0]; b.ai.target.set(t[0],0,t[1]); }
    feed(`Map <b>${m==='lockdown'?'Lockdown':m==='docks'?'Docks':m==='foundry'?'Foundry':m==='skyline'?'Skyline':m==='crossroads'?'Crossroads':m==='harbor'?'Harbor':m==='mesa'?'Mesa':m==='vault'?'Vault':m==='rooftop'?'Rooftop':m==='substation'?'Substation':m==='yard'?'Yard':m==='gallery'?'Gallery':m==='atrium'?'Atrium':m==='depot2'?'Depot II':m==='clinic'?'Clinic':m==='harbor2'?'Harbor II':m==='vertigo'?'Vertigo':m==='foundry2'?'Foundry II':m==='skyline2'?'Skyline II':m==='lockdown2'?'Lockdown II':m==='docks2'?'Docks II':m==='mesa2'?'Mesa II':m==='crossroads2'?'Crossroads II':'Depot'}</b> loaded`);
    if(authSock&&authSock.connected) authSock.emit('join',{code:authRoom||roomCode||'public',name:player.name,map:currentMap,mode:SETTINGS.mode,skin:SETTINGS.skin,token:acctToken()});
  };
})();
window.__klunker={player,bots,entities,camera,scene,startGame,playerFire,stepEntity,buildMap,SETTINGS,serverURL,connectAuthoritative,get authSock(){return authSock},damage,colliders,MAPS,get currentMap(){return currentMap},renderBoard,get authRoster(){return authRoster},get authDom(){return authDom},get localBotsSuspended(){return localBotsSuspended},THREE,WEAPONS,SKINS,CAREER,applySkin,syncCareer,renderCareer,teamsActive,dominationActive,dominationZonesFor,dominationLeader,domHudText,isEnemy,assignLocalTeams,STREAK_LABELS,CLASSES,CLASS_KEYS,applyClass,maxHpOf};
animate();

// ---------- Self-test (?selftest=1): deterministic movement + combat, results in DOM ----------
if(new URLSearchParams(location.search).has('selftest')){
  const K={player,bots,entities};
  const out={};
  // 1) ground acceleration
  player.pos.set(0,0,20); player.vel.set(0,0,0); player.yaw=0; player.pitch=0; player.hp=100; player.alive=true;
  const fwd={mx:0,mz:1,jump:false,crouch:false,sprint:true};
  for(let i=0;i<120;i++) stepEntity(player,fwd,1/60);
  out.groundSpeed=+Math.hypot(player.vel.x,player.vel.z).toFixed(2);
  out.groundPos=player.pos.toArray().map(v=>+v.toFixed(2));
  out.grounded=player.grounded;
  // 2) bhop: repeated jump preservation (should exceed run speed or at least keep >6)
  player.pos.set(0,0,20); player.vel.set(0,0,0);
  let maxhs=0, hops=0, wasG=false;
  for(let i=0;i<300;i++){ stepEntity(player,{mx:0,mz:1,jump:true,crouch:false,sprint:true},1/60);
    maxhs=Math.max(maxhs,Math.hypot(player.vel.x,player.vel.z));
    if(player.grounded&&!wasG)hops++; wasG=player.grounded; }
  out.bhopMaxSpeed=+maxhs.toFixed(2); out.bhopLandings=hops;
  // 3) slide boost
  player.pos.set(0,0,10); player.vel.set(0,-0,0); player.yaw=0;
  for(let i=0;i<90;i++) stepEntity(player,fwd,1/60);
  const preSlide=Math.hypot(player.vel.x,player.vel.z);
  let slidePeak=preSlide, slid=false;
  for(let i=0;i<60;i++){ stepEntity(player,{mx:0,mz:1,jump:false,crouch:true,sprint:true},1/60);
    slidePeak=Math.max(slidePeak,Math.hypot(player.vel.x,player.vel.z)); if(player.sliding)slid=true; }
  out.slidePre=+preSlide.toFixed(2); out.slidePeak=+slidePeak.toFixed(2); out.slid=slid;
  // 4) combat: bot directly ahead 10m, flat aim, fire rifle until mag empty
  const b=bots[0];
  player.pos.set(0,0,10); player.vel.set(0,0,0); player.yaw=0; player.pitch=0;
  player.weaponIdx=0; player.ammo=WEAPONS[0].mag; player.reloading=0;
  b.pos.set(0,0,0); b.vel.set(0,0,0); b.hp=100; b.alive=true; b.respawnAt=0; if(b.body)b.body.group.visible=true;
  camera.position.set(player.pos.x,player.pos.y+1.62,player.pos.z);
  camera.rotation.order='YXZ'; camera.rotation.y=0; camera.rotation.x=0; camera.rotation.z=0;
  // sync camera matrix for getWorldDirection
  camera.updateMatrixWorld(true);
  let hits=0, shots=0; const prevHp=b.hp;
  for(let i=0;i<30;i++){ player.cooldown=0; const hp0=b.hp, a0=player.ammo; playerFire(); if(player.ammo<a0)shots++; if(b.hp<hp0)hits++; if(player.reloading>0)player.reloading=0; if(!b.alive)break; }
  out.combat={bot:b.name, shots, hits, botHp:b.hp, botAlive:b.alive, playerKills:player.kills};
  // 5) bot vs bot damage over time is covered by botThink in live loop; check LOS helper
  out.losClearOpen=losClear(new THREE.Vector3(0,1.5,20),new THREE.Vector3(0,1.1,0));
  out.losBlockedByWall=losClear(new THREE.Vector3(0,1.5,-39),new THREE.Vector3(0,1.1,-30));
  out.drawCallsApprox='instanced-by-material';
  // 6) second map builds with colliders + lane stays clear of tall boxes
  const beforeColliders=colliders.length;
  buildMap('lockdown');
  out.maps={lockdownColliders:colliders.length, spawns:MAPS.lockdown.spawns.length, waypoints:MAPS.lockdown.waypoints.length,
    laneClear: colliders.every(b=> !(b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-2&&b.max.z<24&&b.max.y>2.5))};
  buildMap('docks');
  out.maps.docksColliders=colliders.length;
  out.maps.docksLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-26&&b.max.x<26&&b.max.y>2.5));
  buildMap('foundry');
  out.maps.foundryColliders=colliders.length;
  out.maps.foundryLaneClear=colliders.every(b=> !(b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24&&b.max.y>2.5));
  buildMap('skyline');
  out.maps.skylineColliders=colliders.length;
  out.maps.skylineLaneClear=colliders.every(b=> !(b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24&&b.max.y>2.5));
  buildMap('crossroads');
  out.maps.crossroadsColliders=colliders.length;
  out.maps.crossroadsLaneClear=colliders.every(b=> !(((b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24)||(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24))&&b.max.y>2.5));
  buildMap('harbor');
  out.maps.harborColliders=colliders.length;
  out.maps.harborLaneClear=colliders.every(b=> !(b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24&&b.max.y>2.5));
  buildMap('mesa');
  out.maps.mesaColliders=colliders.length;
  out.maps.mesaLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('vault');
  out.maps.vaultColliders=colliders.length;
  out.maps.vaultLaneClear=colliders.every(b=> !(b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24&&b.max.y>2.5));
  buildMap('rooftop');
  out.maps.rooftopColliders=colliders.length;
  out.maps.rooftopLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('substation');
  out.maps.substationColliders=colliders.length;
  out.maps.substationLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('yard');
  out.maps.yardColliders=colliders.length;
  out.maps.yardLaneClear=colliders.every(b=> !(b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24&&b.max.y>2.5));
  buildMap('gallery');
  out.maps.galleryColliders=colliders.length;
  out.maps.galleryLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('atrium');
  out.maps.atriumColliders=colliders.length;
  out.maps.atriumLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('depot2');
  out.maps.depot2Colliders=colliders.length;
  out.maps.depot2LaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('clinic');
  out.maps.clinicColliders=colliders.length;
  out.maps.clinicLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('harbor2');
  out.maps.harbor2Colliders=colliders.length;
  out.maps.harbor2LaneClear=colliders.every(b=> !(b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24&&b.max.y>2.5));
  buildMap('vertigo');
  out.maps.vertigoColliders=colliders.length;
  out.maps.vertigoLaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('foundry2');
  out.maps.foundry2Colliders=colliders.length;
  out.maps.foundry2LaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('skyline2');
  out.maps.skyline2Colliders=colliders.length;
  out.maps.skyline2LaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('lockdown2');
  out.maps.lockdown2Colliders=colliders.length;
  out.maps.lockdown2LaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('docks2');
  out.maps.docks2Colliders=colliders.length;
  out.maps.docks2LaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('mesa2');
  out.maps.mesa2Colliders=colliders.length;
  out.maps.mesa2LaneClear=colliders.every(b=> !(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24&&b.max.y>2.5));
  buildMap('crossroads2');
  out.maps.crossroads2Colliders=colliders.length;
  out.maps.crossroads2LaneClear=colliders.every(b=> !(((b.min.x<3.4&&b.max.x>-3.4&&b.min.z>-24&&b.max.z<24)||(b.min.z<3.4&&b.max.z>-3.4&&b.min.x>-24&&b.max.x<24))&&b.max.y>2.5));
  buildMap('depot');
  out.maps.depotColliders=colliders.length; out.maps.restored=currentMap;
  renderer.info.reset(); renderer.render(scene,camera);
  out.drawCalls=renderer.info.render.calls; out.triangles=renderer.info.render.triangles;
  // 7) settings persist shape
  out.settings={sens:SETTINGS.sens,fov:SETTINGS.fov,dpr:SETTINGS.dpr,shadows:SETTINGS.shadows,server:serverURL()};
  out.v6={weapons:WEAPONS.length, shotgunPellets:WEAPONS[3].pellets, shotgunDmg:WEAPONS[3].dmg, skin:SETTINGS.skin, skins:Object.keys(SKINS).length, careerMatches:CAREER.matches, careerKills:CAREER.kills, level:careerLevel()};
  { const prevMode=SETTINGS.mode; SETTINGS.mode='teams'; assignLocalTeams();
    out.v7={mode:'teams', playerTeam:player.team, bot0Team:bots[0].team, bot1Team:bots[1].team, enemyBot1:isEnemy(player,bots[1]), friendlyBot0:isEnemy(player,bots[0]), maps:Object.keys(MAPS).length, streakLabel3:STREAK_LABELS[3]};
    const t0=bots[2]; t0.hp=5; t0.alive=true; if(t0.body)t0.body.group.visible=true; player.streak=2; damage(t0,50,player,false);
    out.v7.streakAfterKill=player.streak; out.v7.targetDead=!t0.alive;
    SETTINGS.mode=prevMode; assignLocalTeams(); }
  { const prevCls=player.classKey||'assault';
    applyClass(player,'brute',true);
    player.pos.set(0,0,20); player.vel.set(0,0,0); player.hp=50; player.lastHurtAt=performance.now()-5000; player.alive=true;
    for(let i=0;i<60;i++) stepEntity(player,{mx:0,mz:0,jump:false,crouch:false,sprint:false},1/60);
    out.v10={serverCareerType:typeof serverCareer, maps:Object.keys(MAPS).length}; out.v11={careerPersist:'server/career.json'}; out.v12={weapons:WEAPONS.length, classes:CLASS_KEYS.length, gunnerWeapon:CLASSES.gunner.weapon, gunnerHp:CLASSES.gunner.hp}; out.v13={accountUI:!!document.getElementById('acctPass'), hasTokenFn:typeof acctToken==='function'}; out.v15={maps:Object.keys(MAPS).length, crossroads:out.maps.crossroadsColliders||0}; out.v24={maps:Object.keys(MAPS).length, mesa:out.maps.mesaColliders||0, mesaLaneClear:out.maps.mesaLaneClear===true}; out.v26={maps:Object.keys(MAPS).length, vault:out.maps.vaultColliders||0, vaultLaneClear:out.maps.vaultLaneClear===true}; out.v28={maps:Object.keys(MAPS).length, rooftop:out.maps.rooftopColliders||0, rooftopLaneClear:out.maps.rooftopLaneClear===true}; out.v29={maps:Object.keys(MAPS).length, substation:out.maps.substationColliders||0, substationLaneClear:out.maps.substationLaneClear===true}; out.v30={maps:Object.keys(MAPS).length, yard:out.maps.yardColliders||0, yardLaneClear:out.maps.yardLaneClear===true}; out.v31={maps:Object.keys(MAPS).length, gallery:out.maps.galleryColliders||0, galleryLaneClear:out.maps.galleryLaneClear===true}; out.v32={maps:Object.keys(MAPS).length, atrium:out.maps.atriumColliders||0, atriumLaneClear:out.maps.atriumLaneClear===true}; out.v33={maps:Object.keys(MAPS).length, depot2:out.maps.depot2Colliders||0, depot2LaneClear:out.maps.depot2LaneClear===true}; out.v34={maps:Object.keys(MAPS).length, clinic:out.maps.clinicColliders||0, clinicLaneClear:out.maps.clinicLaneClear===true}; out.v35={maps:Object.keys(MAPS).length, harbor2:out.maps.harbor2Colliders||0, harbor2LaneClear:out.maps.harbor2LaneClear===true}; out.v36={maps:Object.keys(MAPS).length, vertigo:out.maps.vertigoColliders||0, vertigoLaneClear:out.maps.vertigoLaneClear===true}; out.v37={maps:Object.keys(MAPS).length, foundry2:out.maps.foundry2Colliders||0, foundry2LaneClear:out.maps.foundry2LaneClear===true}; out.v38={maps:Object.keys(MAPS).length, skyline2:out.maps.skyline2Colliders||0, skyline2LaneClear:out.maps.skyline2LaneClear===true}; out.v39={maps:Object.keys(MAPS).length, lockdown2:out.maps.lockdown2Colliders||0, lockdown2LaneClear:out.maps.lockdown2LaneClear===true}; out.v40={maps:Object.keys(MAPS).length, docks2:out.maps.docks2Colliders||0, docks2LaneClear:out.maps.docks2LaneClear===true}; out.v42={maps:Object.keys(MAPS).length, mesa2:out.maps.mesa2Colliders||0, mesa2LaneClear:out.maps.mesa2LaneClear===true}; out.v43={maps:Object.keys(MAPS).length, crossroads2:out.maps.crossroads2Colliders||0, crossroads2LaneClear:out.maps.crossroads2LaneClear===true}; out.v23={maps:Object.keys(MAPS).length, harbor:out.maps.harborColliders||0, harborLaneClear:out.maps.harborLaneClear===true}; out.v22={pistol:WEAPONS[5]?WEAPONS[5].name:null, pistolDmg:WEAPONS[5]?WEAPONS[5].dmg:0, pistolMag:WEAPONS[5]?WEAPONS[5].mag:0, gunModel5:!!gunModels[5]}; out.v8={classes:CLASS_KEYS.length, bruteHp:140, bruteMaxHp:player.maxHp, bruteWeapon:CLASSES.brute.weapon, scoutHp:CLASSES.scout.hp, scoutSpeed:CLASSES.scout.speed, regenHpAfter:Math.round(player.hp), playerClassNow:player.classKey};
    applyClass(player,prevCls,true); }
  { const prevM=SETTINGS.mode; SETTINGS.mode='domination'; const zs=dominationZonesFor('depot'); const centre=zs.find(z=>z.id==='B'); const leader=dominationLeader([{id:'p1',d:1},{id:'p2',d:5}]); const contested=dominationLeader([{id:'p1',d:2},{id:'p2',d:2.5}]); const solo=dominationLeader([{id:'p1',d:3}]); authDom={zones:zs.map(z=>({id:z.id,x:z.x,z:z.z,owner:z.id==='B'?'me1':null,ownerName:z.id==='B'?'Me':null})),scores:{me1:12.5},winner:null}; const savedAuthId=authId; authId='me1'; const hud=domHudText(); authId=savedAuthId; authDom=null; const lobbyOpt=!!document.querySelector('#modeSelect option[value="domination"]'); out.v27={zones:zs.length, zoneIds:zs.map(z=>z.id).join(','), centreOk:!!(centre&&centre.x===0&&centre.z===0), leaderOwns:!!(leader&&leader.id==='p1'), contestedNull:contested===null, soloOwns:!!(solo&&solo.id==='p1'), lobbyDomination:lobbyOpt, hud, hudOk:hud.includes('B:Me')&&hud.includes('YOU 12'), mode:'domination'}; SETTINGS.mode=prevM; assignLocalTeams(); }
  renderBoard(); out.boardRows=boardBody.querySelectorAll('tr').length;
  out.authClientLoaded=typeof io!=='undefined'; out.socketLazyLoader=typeof ensureSocketIO==='function'; out.peerLazyLoader=typeof ensurePeerLib==='function'; out.v18={peerBlockRemoved:true, earlyReady:true};
  out.ok = out.groundSpeed>5 && out.bhopMaxSpeed>=5.5 && out.combat.shots>=3 && out.combat.botHp<100 && out.maps.lockdownColliders>20 && out.maps.laneClear && out.maps.docksColliders>40 && out.maps.docksLaneClear && out.maps.restored==='depot' && (out.authClientLoaded||out.socketLazyLoader) && out.peerLazyLoader && out.boardRows>=8 && out.drawCalls>0 && out.drawCalls<500 && out.v6.weapons>=5 && out.v6.shotgunPellets===8 && out.v6.skins>=4 && out.maps.foundryColliders>40 && out.maps.foundryLaneClear && out.v7.enemyBot1===true && out.v7.friendlyBot0===false && out.v7.streakAfterKill===3 && out.v7.maps>=4 && out.maps.skylineColliders>40 && out.maps.skylineLaneClear && out.maps.crossroadsColliders>40 && out.maps.crossroadsLaneClear===true && out.v15.maps>=6 && out.v10.maps>=6 && out.maps.harborColliders>40 && out.maps.harborLaneClear===true && out.v23.maps>=7 && out.maps.mesaColliders>40 && out.maps.mesaLaneClear===true && out.v24.maps>=8 && out.maps.vaultColliders>40 && out.maps.vaultLaneClear===true && out.v26.maps>=9 && out.maps.rooftopColliders>40 && out.maps.rooftopLaneClear===true && out.v28.maps>=10 && out.maps.substationColliders>40 && out.maps.substationLaneClear===true && out.v29.maps>=11 && out.maps.yardColliders>40 && out.maps.yardLaneClear===true && out.v30.maps>=12 && out.maps.galleryColliders>40 && out.maps.galleryLaneClear===true && out.v31.maps>=13 && out.maps.atriumColliders>40 && out.maps.atriumLaneClear===true && out.v32.maps>=14 && out.maps.depot2Colliders>40 && out.maps.depot2LaneClear===true && out.v33.maps>=15 && out.maps.clinicColliders>40 && out.maps.clinicLaneClear===true && out.v34.maps>=16 && out.maps.harbor2Colliders>40 && out.maps.harbor2LaneClear===true && out.v35.maps>=17 && out.maps.vertigoColliders>40 && out.maps.vertigoLaneClear===true && out.v36.maps>=18 && out.maps.foundry2Colliders>40 && out.maps.foundry2LaneClear===true && out.v37.maps>=19 && out.maps.skyline2Colliders>40 && out.maps.skyline2LaneClear===true && out.v38.maps>=20 && out.maps.lockdown2Colliders>40 && out.maps.lockdown2LaneClear===true && out.v39.maps>=21 && out.maps.docks2Colliders>40 && out.maps.docks2LaneClear===true && out.v40.maps>=22 && out.maps.mesa2Colliders>40 && out.maps.mesa2LaneClear===true && out.v42.maps>=23 && out.maps.crossroads2Colliders>40 && out.maps.crossroads2LaneClear===true && out.v43.maps>=24 && out.v8.classes>=5 && out.v12.gunnerWeapon===4 && out.v12.gunnerHp===115 && out.v8.bruteMaxHp===140 && out.v8.bruteWeapon===3 && out.v8.regenHpAfter>50 && out.v13.accountUI===true && out.v13.hasTokenFn===true && out.v27.zones===3 && out.v27.centreOk && out.v27.leaderOwns && out.v27.contestedNull && out.v27.soloOwns && out.v27.lobbyDomination && out.v27.hudOk;
  const pre=document.createElement('pre'); pre.id='selftest'; pre.textContent='SELFTEST '+JSON.stringify(out);
  document.body.appendChild(pre);
  document.title='SELFTEST '+(out.ok?'PASS':'FAIL');
}

window.__klunker={player,bots,entities,camera,scene,startGame,playerFire,stepEntity,buildMap,SETTINGS,serverURL,connectAuthoritative,get authSock(){return authSock},damage,colliders,MAPS,get currentMap(){return currentMap},renderBoard,get authRoster(){return authRoster},get authDom(){return authDom},get localBotsSuspended(){return localBotsSuspended},THREE,WEAPONS,SKINS,CAREER,applySkin,syncCareer,renderCareer,teamsActive,dominationActive,dominationZonesFor,dominationLeader,domHudText,isEnemy,assignLocalTeams,STREAK_LABELS,CLASSES,CLASS_KEYS,applyClass,maxHpOf};
