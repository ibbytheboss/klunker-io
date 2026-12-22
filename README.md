# klunker.io

A faster, prettier Krunker-style browser FPS, rebuilt on a custom-feeling Three.js engine layer.

**Play:** serve this folder over http (ES modules need http, not file://):
`python3 -m http.server 8766` then http://localhost:8766
Overrides: `?auto=1` attract demo, `?selftest=1` deterministic checks (prints SELFTEST PASS/FAIL).

## What's in it
- Custom engine layer in `app.js`: instanced map (one draw call per material), pooled tracers/particles/muzzle flash, procedural canvas textures (no asset downloads), one shadow sun, ACES tone mapping + fog, adaptive pixel ratio, procedural WebAudio gunfire (no audio assets), distant skyline + clouds backdrop.
- Movement: Quake-style friction/acceleration, bunny-hop momentum, crouch-slide boosts, coyote time + jump buffering.
- Guns: Rifle auto, SMG rapid, Sniper scoped (right-click), Shotgun pump with 8 server-decided pellets (key 4). Modes: Free for all, Teams 4v4 (RED vs BLUE, no friendly fire), or Domination (v27, server-scored zones) with killstreak announcements. Classes: Assault (100 HP rifle), Scout (85 HP SMG, fastest), Marksman (90 HP sniper), Brute (140 HP shotgun, slowest) with health regen after 4s out of combat. Recoil, tracers, hitmarkers, killfeed, reload animation.
- 7 bots running the same controller (waypoints, LOS, reaction-delayed aim). Arena never empty.
- Multiplayer now: hosted authoritative rooms by default (Create room -> share KL-#### code -> Join room) on `klunker-server.onrender.com`. Bots fill every room locally.
- Authoritative server in `server/` (Node + Socket.IO, 20Hz snapshots, clamped inputs, /health, Dockerfile + fly.toml for Fly.io).
- HUD: health/ammo, crosshair, hitmarker, killfeed, minimap, FPS counter, Tab scoreboard (server kills/deaths in authoritative rooms, bots locally).
- Server bots (v5): the authoritative server simulates up to 7 bots per room (waypoint roaming, LOS combat, same server-decided damage), filling every room to 8 players. The client pauses its local bots while connected so nobody is duplicated.
- Wake UX: while the free Render server wakes (up to ~50s after idle) the lobby status counts up instead of looking stuck; bots remain playable.
- Body-ray note: server tests head sphere first only as nearest-hit candidate, otherwise body sphere — a miss means wall occlusion, rate-limit drop or target moved; head-by-ray damage is server-computed.

Controls: WASD, mouse, click shoot, Space bhop, C/Ctrl crouch-slide, Shift sprint, 1/2/3/4 weapons, R reload, right-click scope (sniper).
Stack: Three.js 0.160 minified (670,681 bytes, vendor/three.module.min.js) + PeerJS vendored in vendor/, Socket.IO server, zero build step, zero external assets.

## v2 (Dec 21 iteration)
- Three maps: Depot (open blocks + containers), Lockdown (symmetric fortress, clear central lane, raised platforms, corner fortresses) and Docks (container yards + warehouses, dock lane along X). Lobby map picker; per-map spawns/waypoints for bots.
- Settings (persisted in localStorage): sensitivity, FOV, max pixel ratio, shadows, invert-Y, optional authoritative server URL.
- Authoritative mode: when a server URL is set in Settings (or `?server=wss://...`), Create/Join room uses the Socket.IO server in `server/` instead of PeerJS. Server owns HP, rate-limits shots, validates range/falloff/headshots, rejects teleports, broadcasts 20Hz snapshots.
- Verified locally with two real Socket.IO clients: Alice's rifle shot applied 24 damage server-side (Bob 100 -> 76 HP), resolved shot broadcast to victim, teleport input rejected (Bob stayed at spawn).
- Server deploy: hosted on Render as `klunker-server` (`/health` -> `klunker-authoritative-v3`); client defaults to it. Redeploy with Docker/`fly.toml` in `server/` or any Node host with `PORT` env. PeerJS code remains only as legacy fallback history.

## v3 (Dec 21, second iteration after independent review)
- Server-decided hits: client sends only shot rays (origin+direction). Server raycasts the exported map AABBs (`server/maps.json`, dumped from the running client) and victim head/body spheres, decides victim/headshot/damage itself, and ignores client victim/head claims. Origin must be near the shooter's server eye.
- Server wall collision: input positions are resolved against map AABBs server-side (no walking through walls), plus speed/anti-teleport clamp, per-map spawns.
- Verified locally with two Socket.IO clients: fake-claim shot ignored, headshot-by-ray applied 49 damage server-side (head clears the low wall the body ray hit), wall-blocked shot missed, teleport input rejected.
- Visual pass: painted centre lanes + rooftop trim on both maps, lit-window skyline texture.
- Map generation frozen deterministically (crate stacks no longer random): Depot 63 colliders, Lockdown 70 — `server/maps.json` dumped from the running client matches every load. Re-proven after freezing: headshot-by-ray 49 dmg server-side, fake victim/head claim ignored, teleport rejected, wall-blocked shot missed.
- Hosted default: the client now defaults to `https://klunker-server.onrender.com` (Render, from `server/` in this repo), so Create/Join room runs authoritative server-decided rooms out of the box. `GET /health` returns `klunker-authoritative-v3`. Override in Settings or with `?server=…`. Note: the Render free instance spins down when idle, so the first connection after idle can take up to ~50s to wake.

## v4 (Dec 21, visual + content iteration)
- Richer procedural materials: panel seams, rivets, weather streaks and grime on concrete; cross-braced stencilled crates; seamed/riveted metal with rust weep; worn stained floors. Warm sun + cool fill light, slightly deeper fog for readability.
- Detailed gun models: layered receiver/stock, vented handguard, muzzle brakes/suppressor, drum and curved mags, trigger guard, sniper scope with lens glint, bolt handle/knob and folded bipod.
- Pooled brass shell casings eject on every shot (player and bots), bounce and fade; particles now render as soft sprites, not squares.
- Third map Docks with matching server data in `server/maps.json`; self-test also reports real draw calls/triangles for the built scene.

## v6 (Dec 21, payload + identity iteration)
- Payload cut: vendored Three.js switched from the 1,272,972-byte unminified build to the official 0.160 minified module (670,681 bytes) via the import map — same API, roughly half the renderer download before gzip.
- Fourth weapon: pump shotgun (key 4), 8 pellets. The authoritative server rolls per-pellet spread and applies each pellet through the same AABB/sphere raycast, so shotgun damage is fully server-decided; local bot/player pellet visuals mirror it.
- Player identity: callsign now persists in localStorage, four loadout skins (Neon Ops, Ember, Violet, Ghost) tint your character body, are saved in Settings, and are broadcast in authoritative joins/inputs and PeerJS state so opponents see your skin. Remote players get stable name-derived colours.
- Career profile: matches, kills, deaths, best match and level (1 per 25 career kills) persist in `klunker.career` on this browser and show under the lobby card. Career credits only count once a match has started, so menu-orbit bot fights do not inflate stats.
- Server now reports `klunker-authoritative-v6` on /health, accepts weapon index 3, and includes each player's skin in roster/snapshots.

## v7 (Dec 21, teams + Foundry + streaks iteration)
- Team mode: lobby MODE picker (Free for all / Teams 4v4). With Teams selected, players and bots balance 4v4, team tints show on bodies and the minimap, the Tab board groups RED vs BLUE with team frag totals, and the authoritative server skips teammates in hit resolution and bot targeting (no friendly fire, server-enforced). Local bots use the same team assignment when playing offline.
- Fourth map Foundry: furnace halls flanking a clear central lane, corner furnace stacks, side container rows and offset low cover. `server/maps.json` carries its 67 colliders, 10 spawns and 15 waypoints dumped from the running client, so server raycasts, collisions and bot routes match the playable map.
- Killstreaks: consecutive kills announce DOUBLE KILL, TRIPLE KILL, QUAD KILL, RAMPAGE, UNSTOPPABLE and GODLIKE in the feed, with a centre-screen banner and sound for your own streaks. The server tracks each player's streak, resets it on death/respawn, and returns it in hit results so authoritative play announces identically.
- Server now reports `klunker-authoritative-v7` on /health.

## v8 (Dec 21, classes iteration)
- Four classes in the lobby CLASS picker: Assault, Scout, Marksman, Brute. Each sets max HP (100/85/90/140), movement speed multiplier (1.0/1.15/0.95/0.85) and starting weapon (rifle/SMG/sniper/shotgun). You can still switch weapons 1-4 in match; class is your spawn loadout and body.
- The authoritative server enforces class: it sets HP and weapon on join, uses per-class max HP on respawn, scales its anti-teleport input clamp by class speed, scales server bot speed, and includes class/maxHp in roster and snapshots. Bots cycle through all four classes.
- Health regen: after 4 seconds without taking damage, HP regenerates at 18/s up to the class maximum, on the client controller and in the server tick.
- Graphics direction (owner decision, Dec 21): keep the custom engine layer on vendored Three.js rather than replacing it with a from-scratch renderer, as the best result per effort for FPS and feel.
- Server now reports `klunker-authoritative-v8` on /health.

## v8.1 (Dec 21, FPS fix)
- Real-hardware check on Ibrahim's MacBook Air showed 30 FPS in the HUD. Root cause: the old default 1.75x pixel ratio (saved in localStorage settings) at Retina resolution, plus a 2048px shadow map.
- Fix: default render resolution lowered to 1.25x, saved >=1.5x settings migrate down at boot, initial DPR hard-capped at 1.25, shadow map 2048 -> 1024, adaptive resolution now evaluates every 0.25s and can scale down to 0.6x to hold frame rate. Settings picker still allows higher sharpness manually.
- Same-machine sandbox load bench (headless Chromium, this box): Klunker playable (__klunker present) at 1.89s, 245,662 transfer bytes across 5 resources (three.module.min.js 169,144 encoded in browser). Krunker in the same sandbox Chromium only fetched its favicon (21,060 bytes, no canvas/game payload within 90s), so no fair same-machine Krunker load/FPS number could be taken from here; do not claim a Krunker comparison from that.
- Public authoritative proof added: two-human Socket.IO test on the hosted Render server (HumanAlice assault vs HumanBob scout, FFA Depot) landed on the first shot: Bob 85 -> 65 HP, hitResult {hit:true,dmg:20,victimId:<Bob>} server-decided, both clients saw 8-player roster with 2 humans + 6 bots. Plus an earlier first-shot bot hit (Gho5t 90 -> 70, dmg 20).

## v9 (Dec 21, Skyline + FPS proofs)
- Fifth map **Skyline** (rooftop arena, 57 colliders dumped from the running client into server/maps.json, lane-clear checked in self-test), wired in lobby picker and server allowlist; server reports `klunker-authoritative-v9`.
- v8.1 FPS fix (see above) is included. Real-hardware FPS on Ibrahim's MacBook Air was 30 pre-fix; recheck on the fixed build is still pending his reload (no claim made from headless numbers).

## v10 (Dec 21, server career + deeper auto-quality)
- Server-side career keyed by callsign (in-memory on the free server; lost on restart/deploy): server credits kills/deaths/matches from its own applyRay/join path (bots excluded), broadcasts `career` in pub()/snapshots, and serves `GET /career?name=`. Client merges server career (max) with localStorage career and shows `synced ✓` in the lobby career line. No passwords/accounts — callsign is the identity, same trust level as the roster name today.
- Deeper FPS fallback: if frame rate is still <35 FPS at the 0.6 DPR floor, shadows auto-disable (restore anytime in Settings). Earlier steps unchanged: DPR default 1.25, saved >=1.5 migrated down, 1024 shadow map, adaptive DPR every 0.25s.
- Server reports `klunker-authoritative-v10`.

## v11 (Dec 21, career persistence + fair load race)
- Server career now persists to `career.json` beside server.mjs (override with CAREER_FILE), debounced saves on credit; verified locally by killing the server process and restarting it (career row survives). Note: on Render's free ephemeral filesystem the file survives process restarts within a deploy but not redeploys/restarts of the instance disk — a real DB is still future work, stated plainly.
- Same-browser load race (shared signed-in Chromium, sequential, warm cache — not cold-cache): Klunker playable (`__klunker` set) at 2.31s, transfer 241,006 bytes / encoded 239,806 across 4 resources, nav load 770ms. Krunker canvas appeared at 1.58s, transfer 547,245 / encoded 3,286,143 across 64 resources, nav load 1,331ms. Honest read: Krunker canvas popped up sooner warmed, Klunker moved ~13x fewer encoded bytes and finished load sooner. Sandbox headless Krunker (favicon-only) numbers from earlier are superseded by this browser race.
- Server reports `klunker-authoritative-v11`.

## v12 (Dec 21, fifth class/weapon)
- Fifth weapon **LMG · HEAVY** (key 5, 18 dmg, 110ms auto, 75-round mag, 180 range) and fifth class **Gunner** (115 HP, 0.92x speed, spawns with LMG), selectable in lobby CLASS picker; server enforces Gunner HP/weapon/speed clamp, server bots cycle all five classes, weapon indices 0-4 validated server-side. Desk-checked locally: self-test asserts weapons>=5, classes>=5, gunner weapon 4 / 115 HP, Skyline still passes (see live proof in repo history / handoff for the public-server Gunner hit).
- Server reports `klunker-authoritative-v12`.

## v12.1 (Dec 21, polish)
- Lobby help now lists key 5 LMG; server root/log version strings corrected to v12 (health was already v12).

## v13 (Dec 21, accounts)
- Real password accounts: lobby ACCOUNT PASSWORD field + Sign in / Register. Server stores salted scrypt hashes (never plaintext) in career.json alongside careers (`{careers, accounts}`; old flat format migrates on load). Register a callsign to protect its career; signing in returns a session token the client stores and sends on join. Joining a room as a registered callsign without a valid token is refused (`authError`); guests still play instantly with no password. Tokens are in-memory (re-login after a server restart). Career kills/deaths for a signed-in player credit the account key. Server reports `klunker-authoritative-v13`.

## v14 (Dec 21, durable accounts)
- Accounts/careers now sync to a claimed MantleDB namespace (server-side key via MANTLE_NS/MANTLE_KEY env, never in repo or client) on every debounced save, and load back at boot (merged by max). The local career.json remains a fallback when env is unset. Server reports `klunker-authoritative-v14` with a `durable` flag on /health. Note: MantleDB free tier stores plaintext JSON server-side, so this stores salted password HASHES only (already the case) — never plaintext passwords.
- Cold-cache race (Dec 21, same signed-in browser, cache-busted URLs): Klunker playable (__klunker) 2,149ms, nav load 536ms, 240,608 encoded bytes / 4 resources; Krunker canvas 1,329ms, nav load 1,176ms, 4,022,294 encoded bytes / 154 resources. Klunker finishes loading sooner and moves ~17x fewer encoded bytes; Krunker's canvas still appears sooner. Split result, stated plainly.

## v15 (Dec 21, sixth map)
- New sixth map **Crossroads** (59 colliders): central cross kept tall-free so both lanes stay readable, quadrant blocks, corner towers, crate stacks. Dumped from the running client into server/maps.json (boxes/spawns/waypoints), so the authoritative server raycasts and collides on the exact same geometry. Selectable in the lobby MAP picker; server reports `klunker-authoritative-v15` (durable flag unchanged).

## v16 (Dec 21, durable load fix)
- Fixed a boot race found by a public redeploy test: v14/v15 loaded MantleDB fire-and-forget after listening, so an early login could miss accounts and an early save could overwrite the durable store with empty local state. v16 awaits the MantleDB load (8s timeout) before `listen`, and never writes to MantleDB until that load has finished. Proved locally and publicly: an account registered before a Render redeploy signs in again after it.

## v17 (Dec 21, durable overwrite guard)
- If the boot-time MantleDB load fails or times out, `durableLoaded` now stays false: local career.json still saves, but nothing writes to MantleDB until a successful load merges the durable state (boot load retries 3x before listening, and is retried in the background after 5s (then stores are rewritten)). This closes the residual edge where a failed load followed by a save could overwrite newer durable data with stale local state.

## v18 (Dec 21, faster time-to-playable)
- PeerJS (93KB) and Socket.IO client (50KB) were blocking `<script>` tags before the game module. They now lazy-load on demand: Socket.IO only when hosting/joining an authoritative room, PeerJS only for the legacy fallback room path. Solo/bot play and the first rendered frame no longer wait on either.
- `window.__klunker` (the ready/playable signal) is now set immediately before the render loop starts instead of after the self-test block.

## v19 (Dec 21, early server warm-up)
- Inline head script pings the authoritative server `/health` the moment the page loads, so the Render free-tier wake starts in parallel with the game download and lobby time instead of only after pressing Play/Host. It overlaps the wake; it does not eliminate the free-tier spin-down itself.

## v20 (Dec 21, restart-surviving sessions)
- Login tokens are now deterministic HMACs derived from the account's stored salt+hash instead of an in-memory map. A token issued before a server restart/redeploy still validates afterward, so signed-in players no longer have to re-login after a restart. Tokens issued before v20 were in-memory only and stop working once, requiring one fresh sign-in.

## v21 (Dec 21, CORS fix)
- Independent review found the v19 warm-up fetch was blocked from the browser: the HTTP handler sent no `Access-Control-Allow-Origin`. All HTTP responses now carry CORS headers (Origin env or `*`) and `OPTIONS` preflight returns 204, so the page-load `/health` warm-up and account POSTs work from the GitHub Pages origin.

## v22 (Dec 21, sixth weapon)
- Added PISTOL · SIDEARM on key 6 (21 dmg, semi-auto 220ms server interval, 12-round mag, 150 range) with its own short-slide viewmodel. Server weapon table and wi whitelist updated to six weapons; authoritative hit path unchanged.

## v23 (Dec 21, seventh map)
- Added Harbor: twin container rows flanking a clear central dock lane, corner crane towers, north/south dock sheds, deterministic crate stacks. Client builder, lobby option, spawns/waypoints, server map whitelists and server/maps.json colliders added together; authoritative hits on Harbor use the exported AABBs like every other map.

## v24 (Dec 21, eighth map)
- Added Mesa: raised central plateau with stairs, canyon walls flanking a clear cross lane, corner blocks and crane towers. Client builder, lobby option, spawns/waypoints, server whitelists and server/maps.json colliders shipped together.

## v25 (Dec 21, parallel module preload)
- Added `<link rel=modulepreload>` for `vendor/three.module.min.js` and `app.js` in the document head, so the engine (655KB) and game module begin downloading in parallel with the lobby HTML/CSS instead of only after the body scripts are reached. The importmap and module script remain at the end of body unchanged in behavior.

## v26 (Dec 21, ninth map)
- Added Vault: a concentric strongroom ring with centred entry gaps around a split central vault chamber flanking a clear north-south lane, corner strongrooms, vault-door pillars and deterministic crate stacks. Distinct layout from the eight existing maps; client builder (`buildVault`), lobby option, spawns/waypoints, both server map whitelists and `server/maps.json` colliders shipped together.
- Vault carries 68 colliders, 10 spawns and 15 waypoints dumped from the running client into `server/maps.json`, so authoritative raycasts, collisions and bot routes match the playable map. The other eight maps' dumped colliders were unchanged. Self-test reports `vaultColliders: 68` and `vaultLaneClear: true` (no tall box in the x -3.4..3.4, z -24..24 lane) and still passes overall.
- Verified end to end: `node --check` clean on `app.js` and `server/server.mjs`, headless `?selftest=1` PASS, GitHub Pages serving the new `index.html`/`app.js` hashes, Render `/health` reporting `klunker-authoritative-v26` with `durable:true, durableLoaded:true`, and a tester-owned public hit on Vault (tester VaultT26x, rifle wi0, chest ray at 26.2m, origin near the shooter's server eye; server returned `hit:true, dmg:21` on bot-Clutch, 140 -> 119 HP). No FPS claim is made from headless runs.

## v27 (Dec 21, third mode: Domination)
- Third lobby MODE option **Domination — hold A/B/C zones, first to 100**: three control zones per map derived from map bounds (centre B plus west/east flanks A/C, snapped to the nearest existing waypoints so routes and the client HUD agree on every one of the 9 maps), radius 6.
- Server-authoritative scoring: the server ticks zones every 50ms — sole or nearest player inside the radius (an opponent within 2m makes it contested) captures after 1.5s, each owned zone scores 1 pt/sec for its owner, first player to 100 wins (respawn and fighting continue until then). Zone ownership, capture progress, scores and winner are broadcast in every roster/snapshot (`dom` payload) and on win (`dom` event); disconnect clears that player's ownership/score.
- Bots capture without testers: in Domination rooms server bots path to zones via each zone's nearest waypoint and retarget every 3-5s (still fighting through LOS combat when they see an enemy), so zones change hands server-scored even with a single human in the room.
- Client HUD: top bar shows `DOMINATION · YOU <score> · A:<owner> · B:<owner> · C:<owner>`, Tab board adds a Domination zone/score line, and the minimap draws circled A/B/C zones (green = yours, red = enemy's, white = neutral). FFA and Teams are unchanged when the mode is not Domination (no `dom` payload is sent, bot roaming and team logic untouched).
- Server now reports `klunker-authoritative-v27` on /health. Verified locally before deploy: `node --check` clean on `app.js` and `server/server.mjs`, headless `?selftest=1` PASS including guarded v27 predicates (3 zones with centre at 0,0 on Depot, clear-leader/contested/solo capture rules, lobby option present, HUD text) with FFA self-test assertions still passing, and a local server smoke where one tester plus 7 server bots in a Domination Depot room saw bots capture A/C and accrue score in snapshots while an FFA room stayed dom-free.
- Honest limits, unchanged: no FPS claim is made from headless runs (still no post-fix real-hardware 60+ FPS reading); the free Render server still spins down when idle, so the first join after idle can take up to ~50s (the page-load warm-up only overlaps it); content breadth (maps/modes/classes/weapons/players vs Krunker) is still far behind — Domination narrows the modes gap, it does not close the overall breadth gap.

## v28 (Dec 21, tenth map: Rooftop)
- Added Rooftop: an HVAC farm around a clear east-west lane (no tall box in the z -3.4..3.4, x -24..24 lane), twin north/south HVAC rows with overhead ducts, vent stacks, corner water towers, antenna masts, stair bulkheads at the lane ends, a split skylight spine, and stairs to the north-west and south-east HVAC roofs. Distinct layout from Skyline and the other eight maps; client builder (`buildRooftop`), lobby option, spawns/waypoints, both server map whitelists (join and shot) and `server/maps.json` colliders shipped together.
- Rooftop carries 69 colliders, 10 spawns and 15 waypoints dumped from the running client into `server/maps.json`, so authoritative raycasts, collisions and bot routes match the playable map. The other nine maps' dumped colliders were unchanged (the new entry was appended textually; all nine prior entries are byte-identical). Self-test reports `rooftopColliders: 69` and `rooftopLaneClear: true` and `v28.maps: 10`, and still passes overall.
- Verified end to end: `node --check` clean on `app.js` and `server/server.mjs`, headless local `?selftest=1` PASS, GitHub Pages serving the new `index.html`/`app.js` hashes, Render `/health` reporting `klunker-authoritative-v28` with `durable:true, durableLoaded:true`, and tester-owned public hits on Rooftop against the deployed Render server (tester RoofTest28P, rifle wi0, map rooftop; first chest ray from origin [-32, 1.5, -32] missed as the target moved, second from the same origin with dir [0.997, -0.015, 0.073] at 32.7m returned `hit:true, dmg:20` on bot-SnipeQueen; a local v28 smoke landed the same first-shot 20 dmg pattern). No FPS claim is made from headless runs.
- Honest limits, unchanged: no FPS claim is made from headless runs (still no post-fix real-hardware 60+ FPS reading); the free Render server still spins down when idle, so the first join after idle can take up to ~50s (the page-load warm-up only overlaps it); content breadth (maps/modes/classes/weapons/players vs Krunker) is still far behind — Rooftop narrows the maps gap to ten, it does not close the overall breadth gap.

## v29 (Dec 21, eleventh map: Substation)
- Added Substation: an open electrical switchyard around a clear east-west bus lane (no tall box in the z -3.4..3.4, x -24..24 lane), twin transformer banks north/south with radiator fins and bushings, gantry frames at the lane ends, a control house NE with switchgear cabinets and roof stairs, a maintenance shed NW, a capacitor bank SW, battery containers SE, breaker rows flanking the lane and split low junction boxes. Distinct layout from the other ten maps; client builder (`buildSubstation`), lobby option, spawns/waypoints, both server map whitelists (join and shot) and `server/maps.json` colliders shipped together.
- Substation carries 77 colliders, 10 spawns and 15 waypoints dumped from the running client into `server/maps.json`, so authoritative raycasts, collisions and bot routes match the playable map. The other ten maps' dumped colliders were unchanged (the new entry was appended textually; all ten prior entries are byte-identical, proven by a byte-prefix check against the v28 file). Self-test reports `substationColliders: 77` and `substationLaneClear: true` and `v29.maps: 11`, and still passes overall.
- Verified end to end: `node --check` clean on `app.js` and `server/server.mjs`, headless local `?selftest=1` PASS, GitHub Pages serving the new `index.html`/`app.js` hashes, Render `/health` reporting `klunker-authoritative-v29` with `durable:true, durableLoaded:true`, and a tester-owned public hit on Substation against the deployed Render server (tester SubPub29, rifle wi0, map substation; chest ray from origin [-32, 1.5, -32] with dir [0.0462, -0.0098, 0.9989] at 55.9m returned `hit:true, dmg:17` on bot-randy, 90 -> 73 HP on the first shot; a local smoke on the same server file landed the same first-shot 17 dmg pattern at 55.3m). No FPS claim is made from headless runs.
- Honest limits, unchanged: no FPS claim is made from headless runs (still no post-fix real-hardware 60+ FPS reading); the free Render server still spins down when idle, so the first join after idle can take up to ~50s (the page-load warm-up only overlaps it); content breadth (maps/modes/classes/weapons/players vs Krunker) is still far behind — Substation narrows the maps gap to eleven, it does not close the overall breadth gap.

## v30 (Dec 21, twelfth map: Yard)
- Added Yard: an industrial scrapyard around a clear north-south haul lane (no tall box in the x -3.4..3.4, z -24..24 lane), twin east/west container walls, a scrap press NW with roof stairs, a shredder hall NE with intake hopper, an office trailer SW, fuel tanks SE, gantry crane legs with a deco overhead crossbeam, crushed-car stacks in the four quadrants, tyre piles, copper-spool blocks, low baffle walls and split low car hulks in the lane. Distinct layout from the other eleven maps; client builder (`buildYard`), lobby option, spawns/waypoints, feed label, both server map whitelists (join and shot) and `server/maps.json` colliders shipped together.
- Yard carries 83 colliders, 10 spawns and 15 waypoints dumped from the running client into `server/maps.json`, so authoritative raycasts, collisions and bot routes match the playable map. The other eleven maps' dumped colliders were unchanged (the new entry was appended textually; all eleven prior entries are byte-identical, proven by a byte-prefix check against the v29 file, and parsed spawns/waypoints for every prior map are unchanged). Self-test reports `yardColliders: 83` and `yardLaneClear: true` and `v30.maps: 12`, and still passes overall.
- Verified end to end: `node --check` clean on `app.js` and `server/server.mjs`, headless local `?selftest=1` PASS, GitHub Pages serving the new `index.html`/`app.js` hashes, Render `/health` reporting `klunker-authoritative-v30` with `durable:true, durableLoaded:true`, and a tester-owned public hit on Yard against the deployed Render server (tester YardPub30b, rifle wi0, map yard; first chest ray from origin [-32, 1.5, -32] with dir [0.9987, -0.0171, -0.0481] at 32.1m returned `hit:true, dmg:20` on bot-SnipeQueen, 100 HP before the shot, on the first shot fired; a local v30 smoke on the same server file landed the same first-shot 20 dmg pattern at 32.1m). No FPS claim is made from headless runs.
- Honest limits, unchanged: no FPS claim is made from headless runs (still no post-fix real-hardware 60+ FPS reading); the free Render server still spins down when idle, so the first join after idle can take up to ~50s (the page-load warm-up only overlaps it, it does not eliminate it); content breadth (maps/modes/classes/weapons/players vs Krunker) is still far behind — Yard narrows the maps gap to twelve, it does not close the overall breadth gap.

## v31 (Dec 21, thirteenth map: Gallery)
- Added Gallery: an indoor art museum around a clear east-west atrium lane (no tall box in the z -3.4..3.4, x -24..24 lane), partition walls at ±24 on all four sides with centred door gaps and lintels dividing corner galleries, wings and side corridors, mezzanine exhibit platforms NW/SE with stairs, sculpture columns with caps in the atrium quadrants, pedestal-and-art rows flanking the lane, corner plinth blocks with art caps, perimeter wall art panels, low benches and low baffle walls, deco overhead beams and storage crates in the corners. Distinct indoor layout from the other twelve maps; client builder (`buildGallery`), lobby option, spawns/waypoints, feed label, both server map whitelists (join and shot) and `server/maps.json` colliders shipped together.
- Gallery carries 91 colliders, 10 spawns and 15 waypoints dumped from the running client into `server/maps.json`, so authoritative raycasts, collisions and bot routes match the playable map. The other twelve maps' dumped colliders were unchanged (the new entry was appended textually; all twelve prior entries are byte-identical, proven by a byte-prefix check against the v30 file, and parsed spawns/waypoints for every prior map are unchanged). Self-test reports `galleryColliders: 91` and `galleryLaneClear: true` and `v31.maps: 13`, and still passes overall.
- Verified end to end: `node --check` clean on `app.js` and `server/server.mjs`, headless local and live (GitHub Pages) `?selftest=1` PASS, GitHub Pages and repo serving the new `index.html`/`app.js` hashes, Render `/health` reporting `klunker-authoritative-v31` with `durable:true, durableLoaded:true`, and a tester-owned public hit on Gallery against the deployed Render server (tester GalPub31z1, rifle wi0, map gallery; chest ray from origin [-38, 1.5, -30.057] with dir [0.1458, -0.0181, 0.9891] at 30.3m returned `hit:true, dmg:20` on bot-Gho5t, 85 HP before the shot, on the first shot fired). No FPS claim is made from headless runs.
- Honest limits, unchanged: no FPS claim is made from headless runs (still no post-fix real-hardware 60+ FPS reading); the free Render server still spins down when idle, so the first join after idle can take up to ~50s (the page-load warm-up only overlaps it, it does not eliminate it); content breadth (maps/modes/classes/weapons/players vs Krunker) is still far behind — Gallery narrows the maps gap to thirteen, it does not close the overall breadth gap.
