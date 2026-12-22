// End-to-end test exclusively inside a newly created, unlisted test room.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { wall, worlds, eye } from '../src/world.js'
const base = process.argv[2] || 'http://localhost:3000'
const post = async (path, body) => {
  const r = await fetch(base + '/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok) throw Error(path + ' failed with HTTP ' + r.status)
  return r.json()
}
const { transport } = await (await fetch(base + '/api/ping')).json()
async function join(name, room) {
  const opts = { name, kind: room ? 'join' : 'host', code: room, map: 0, mode: 0, bots: false }
  if (transport === 'edge') {
    const { id, code, ticket } = await post('join', opts)
    return {
      id,
      code,
      tick: (frames) => post('tick', { code, ticket, frames }),
      leave: () => post('leave', { code, ticket }),
    }
  }
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/match')
    ws.onerror = reject
    ws.onopen = () => ws.send(JSON.stringify(opts))
    let latest
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.error) {
        ws.close()
        reject(Error(m.error))
        return
      }
      if (m.snapshot) {
        latest = m.snapshot
        resolve({
          id: m.id,
          code: m.code,
          tick: (frames) => {
            if (frames?.length) ws.send(JSON.stringify(frames))
            return latest
          },
          leave: () => ws.close(),
        })
      } else latest = m
    }
  })
}
const clients = []
try {
  for (let i = 0; i < 8; i++) clients.push(await join('Tester' + (i + 1), clients[0]?.code))
  assert.equal(new Set(clients.map((c) => c.id)).size, 8)
  assert.equal(new Set(clients.map((c) => c.code)).size, 1)
  let state
  for (let i = 0; i < 14; i++) {
    await sleep(130)
    state = await clients[i % 8].tick([])
    if (state.players.length === 8 && state.players.every((p) => !p.shield)) break
  }
  assert.equal(state.players.length, 8)
  // Find an unobstructed sight line between two players in the fixture.
  let pair = []
  for (let a of state.players)
    for (let b of state.players)
      if (a !== b) {
        let x = b.x - a.x,
          z = b.z - a.z,
          d = Math.hypot(x, z)
        if (wall(worlds[0], a.x, eye(a), a.z, x, 0, z, 1) >= 1) pair.push({ a, b, x, z, d })
      }
  let { a, b, x, z, d } = pair.sort((a, b) => a.d - b.d)[0]
  const shooter = clients.find((c) => c.id === a.id),
    target = clients.find((c) => c.id === b.id)
  let n = 0
  for (let i = 0; i < 15; i++) {
    const batch = Array.from({ length: 6 }, () => ({
      n: ++n,
      life: a.life,
      gun: 0,
      yaw: Math.atan2(x, -z),
      pitch: Math.atan2(-0.44, d),
      fire: true,
      aim: true,
    }))
    state = await shooter.tick(batch)
    await sleep(100)
    if (state.players.find((p) => p.id === a.id).kills) break
  }
  const victimView = await target.tick([])
  assert.equal(state.players.find((p) => p.id === a.id).kills, 1)
  assert.equal(victimView.players.find((p) => p.id === b.id).deaths, 1)
  assert.equal(victimView.players.find((p) => p.id === b.id).hp, 0)
  for (let i = 0; i < 16; i++) {
    await sleep(200)
    const fresh = await target.tick([])
    if (fresh.players.find((p) => p.id === b.id).life > b.life) break
  }
  const result = await shooter.tick([])
  const respawn = result.players.find((p) => p.id === b.id)
  assert.equal(respawn.hp, 100)
  assert.equal(respawn.life, b.life + 1)
  console.log(transport + ' passed with 8 players, shared kill, death and respawn')
} finally {
  for (let c of clients) await c.leave()
}
