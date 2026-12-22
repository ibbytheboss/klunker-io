# Klunker.io · Rooftops

[Play a match](https://klunker.foggy-fox-3670.chatgpt.site)

An original WebGL 2 arena shooter. Pick Neon Heights or Sunset Port, then play free-for-all or team clash. Quick play fills quiet rooms with bots. Host Game creates an unlisted room for up to eight players. Copy the invite with **C** or through the match menu. Practice runs entirely in the browser after the game loads.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm test
npm start
```

Open [localhost:3000](http://localhost:3000). The standalone server serves the game and accepts WebSocket connections at `/match`. Set `PORT` to change the port. Use HTTPS and a reverse proxy that forwards the Host and WebSocket upgrade headers for internet play. Each process owns its rooms in memory.

```sh
EDGE=1 PORT=3001 npm start
```

This runs the hosted protocol locally against an in-memory SQLite database. The hosted edition uses a Cloudflare Worker and D1. `npm run build` bundles client, artwork, fonts and server into `dist/server/index.js`. Bind a D1 database as `DB` and apply the ordered migrations in `drizzle/` before serving that build. The GitHub edition leaves hosting identity out of source control.

## Multiplayer verification

With a server running, execute `node scripts/smoke.js http://localhost:3000` or use port 3001 for the local edge service. The test creates its own room, connects eight clients, checks synchronized elimination and respawn, and disconnects. Use an instance you control.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Walk and strafe | W A S D |
| Look | Mouse |
| Shoot and aim | Left and right mouse buttons |
| Reload | R |
| Slide and jump | Shift, then Space |
| Directional dash | E, with a four-second recharge |
| Auto-hop | Hold Space |
| Scoreboard | Hold Tab |
| Copy room invite | C |
| Settings, loadout or leave | Escape |

On touch devices, use the left stick to move and drag on the right to aim. Landscape orientation gives the widest view. Sensitivity, sound, resolution, player name, loadout and online career stats are stored in the current browser. Changing weapons during a game takes effect on respawn.

Rooftop movement rewards combining slides, jumps and an air dash. The radar shows teammates and the last position of an enemy who fired during the previous second.

## Architecture

- `src/gl.js` implements the WebGL 2 renderer, transformed mesh batches, materials, shaders, sky projection and camera. `src/scene.js` builds the arenas, character rigs and weapon models. No external 3D engine is required.
- `src/world.js` contains collision geometry, ray queries, weapon data and the shared movement controller. `src/sim.js` owns health, shots, spawns, bot navigation, scoring and the 60 Hz simulation.
- `src/game.js` predicts local movement, reconciles input acknowledgments and smooths remote players. `src/hud.js` renders the display separately from the adaptive-resolution arena.
- `server.js` and `src/rooms.js` provide the standalone WebSocket service with 30 Hz snapshots. `src/edge.js` advances the same fixed-step simulation on demand using versioned room state and player input records in D1. The browser polls over HTTPS. Network update rates depend on round-trip latency and differ from the simulation frequency.
- The hosted service is for small matches. It has no account system, ranked matchmaking or fleet orchestration. Codes allow joining by possession. The server validates movement and combat. Local career totals are cosmetic. Abandoned room records are pruned on later joins.
- Original generated artwork is stored in `public/`. Map thumbnails come from the renderer. Font licenses for Anton, Barlow and Barlow Condensed are in `licenses/`.
