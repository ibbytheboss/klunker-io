# klunker.io

A faster, prettier Krunker-style browser FPS, rebuilt on a custom-feeling Three.js engine layer.

**Play:** serve this folder over http (ES modules need http, not file://):
`python3 -m http.server 8766` then http://localhost:8766
Overrides: `?auto=1` attract demo, `?selftest=1` deterministic checks (prints SELFTEST PASS/FAIL).

## What's in it
- Custom engine layer in `app.js`: instanced map (one draw call per material), pooled tracers/particles/muzzle flash, procedural canvas textures (no asset downloads), one shadow sun, ACES tone mapping + fog, adaptive pixel ratio, procedural WebAudio gunfire (no audio assets), distant skyline + clouds backdrop.
- Movement: Quake-style friction/acceleration, bunny-hop momentum, crouch-slide boosts, coyote time + jump buffering.
- Guns: Rifle auto, SMG rapid, Sniper scoped (right-click). Recoil, tracers, hitmarkers, killfeed, reload animation.
- 7 bots running the same controller (waypoints, LOS, reaction-delayed aim). Arena never empty.
- Multiplayer now: PeerJS rooms (Create room -> share KL-#### code -> Join room). Bots fill every room.
- Authoritative server in `server/` (Node + Socket.IO, 20Hz snapshots, clamped inputs, /health, Dockerfile + fly.toml for Fly.io).
- HUD: health/ammo, crosshair, hitmarker, killfeed, minimap, FPS counter.

Controls: WASD, mouse, click shoot, Space bhop, C/Ctrl crouch-slide, Shift sprint, 1/2/3 weapons, R reload, right-click scope.
Stack: Three.js 0.160 + PeerJS vendored in vendor/, Socket.IO server, zero build step, zero external assets.
