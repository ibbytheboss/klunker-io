import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, CAP } from '../src/sim.js'
import { Lobby } from '../src/rooms.js'
import { worlds, move, idle, overlap, wall, DT } from '../src/world.js'
import { api } from '../src/edge.js'
import { database } from './database.js'

function fixture(mode = 0) {
  const m = new Match({ bots: false, mode })
  m.add('one')
  m.add('two')
  let [a, b] = m.players
  Object.assign(a, { x: 0, z: 5, y: 0, yaw: 0, pitch: 0, shield: 0 })
  Object.assign(b, { x: 0, z: 1, y: 0, shield: 0 })
  return { m, a, b }
}
test('a slide jump conserves speed and no actor can leave the arena', () => {
  for (let world of worlds) {
    let { a } = fixture()
    a.z = 18
    const cmd = { ...idle(), forward: 1, slide: true }
    move(a, cmd, world)
    assert.ok(a.slide > 0)
    move(a, { ...cmd, jump: true }, world)
    assert.ok(a.vy > 0 && a.vz < -10)
    for (let i = 0; i < 400; i++) {
      move(a, cmd, world)
      assert.ok(a.z >= -23 && a.z <= 23)
      for (const box of world.boxes) assert.ok(box.h <= a.y + 0.015 || !overlap(a.x, a.z, box))
    }
  }
})
test('authoritative fire, shields, team protection, respawn and reload', () => {
  let { m, a, b } = fixture()
  b.shield = 1
  m.shoot(a)
  assert.equal(b.hp, 100)
  b.shield = 0
  for (let i = 0; i < 4; i++) m.shoot(a)
  assert.equal(a.kills, 1)
  assert.equal(b.deaths, 1)
  assert.equal(b.hp, 0)
  a.ammo = 0
  for (let i = 0; i < 180; i++) m.step()
  assert.equal(b.hp, 100)
  assert.equal(a.ammo, 30)
  assert.equal(b.life, 2)
  m.opts.mode = 1
  b.team = a.team
  b.shield = 0
  m.shoot(a)
  assert.equal(b.hp, 100)
})
test('obstacles stop hits and do not let an actor walk through them', () => {
  const { m, a, b } = fixture()
  a.x = b.x = 2
  b.z = -5
  assert.ok(wall(m.world, 2, 1.6, 5, 0, 0, -1) < 5)
  m.shoot(a)
  assert.equal(b.hp, 100)
  for (let i = 0; i < 90; i++) move(a, { ...idle(), forward: 1 }, m.world)
  assert.ok(a.z > 1)
})
test('input replay, out-of-range values, speed hacks and forged state', () => {
  let { m, a } = fixture()
  let c = {
    n: 1,
    life: 1,
    gun: 5000,
    forward: 9000,
    hp: 999,
    kills: 99,
    x: 666,
    pitch: 900,
    yaw: NaN,
    fire: true,
  }
  m.input(a.id, [c, c, c])
  assert.equal(a.queue.length, 1)
  m.step()
  assert.equal(a.x, 0)
  assert.equal(a.hp, 100)
  assert.equal(a.kills, 0)
  assert.equal(a.pitch, 1.52)
  assert.equal(a.gun, 0)
  assert.ok(Math.abs(a.z - 5) < 10 * DT)
  m.input(a.id, [c])
  assert.equal(a.queue.length, 0)
  m.input(
    a.id,
    Array.from({ length: 150 }, (_, n) => ({ ...c, n: n + 2 })),
  )
  assert.ok(a.queue.length <= 12)
})
test('end of round resets stats, time and players', () => {
  let { m, a } = fixture()
  a.kills = 25
  m.step()
  assert.ok(m.break > 0)
  for (let i = 0; i < 480; i++) m.step()
  assert.equal(m.round, 2)
  assert.equal(a.kills, 0)
  assert.equal(m.time, 240)
})
test('matchmaking splits full rooms, separates modes and releases empty rooms', () => {
  const lobby = new Lobby()
  let first,
    peers = []
  for (let i = 0; i < CAP; i++) {
    let p = {}
    peers.push(p)
    let welcome = lobby.connect({ kind: 'quick', name: 'P' + i }, p)
    first ??= welcome.code
    assert.equal(welcome.code, first)
  }
  assert.match(lobby.connect({ kind: 'join', code: first }, {}).error, /full/)
  assert.notEqual(lobby.connect({ kind: 'quick' }, {}).code, first)
  assert.notEqual(lobby.connect({ kind: 'quick', mode: 1 }, {}).code, first)
  peers.forEach((p) => p.close())
  assert.ok(!lobby.rooms.has(first))
})
test('hosted room joins, shared movement, ticket checks and cleanup', async () => {
  let db = await database()
  let post = async (route, obj) => {
    const req = new Request('https://game.local/api/' + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(obj),
    })
    let r = await api(req, db)
    return r.json()
  }
  let a = await post('join', { kind: 'host', name: 'alpha', map: 1, bots: false }),
    code = a.code
  let b = await post('join', { kind: 'join', code, name: 'bravo' })
  assert.equal(b.snapshot.players.length, 2)
  assert.equal(b.map, 1)
  assert.notEqual(a.ticket, b.ticket)
  assert.ok((await post('tick', { code, ticket: crypto.randomUUID() })).error)
  await new Promise((r) => setTimeout(r, 85))
  let snap = await post('tick', { code, ticket: b.ticket, frames: [{ n: 1, life: 1, forward: 1 }] })
  let other = await post('tick', { code, ticket: a.ticket })
  assert.equal(snap.players[1].ack, 1)
  assert.equal(other.players[1].ack, 1)
  assert.notEqual(other.players[1].z, b.snapshot.players[1].z)
  assert.ok(!JSON.stringify(snap).includes(b.ticket))
  await post('leave', { code, ticket: a.ticket })
  assert.equal((await post('tick', { code, ticket: b.ticket })).players.length, 1)
  await post('leave', { code, ticket: b.ticket })
  assert.ok((await post('join', { kind: 'join', code })).error)
})
test('dash can turn a jump, has a cooldown and respects cover', () => {
  const { m, a } = fixture()
  a.z = 18
  move(a, { ...idle(), jump: true, forward: 1 }, m.world)
  move(a, { ...idle(), dash: true, right: 1 }, m.world)
  assert.ok(a.vx > 20 && a.dash > 3)
  move(a, { ...idle(), dash: true, right: -1 }, m.world)
  assert.ok(a.vx > 0)
  for (let i = 0; i < 260; i++) {
    move(a, { ...idle(), right: 1 }, m.world)
    assert.ok(!m.world.near(a.x, a.z).some((b) => b.h > a.y + 0.015 && overlap(a.x, a.z, b)))
  }
  assert.equal(a.dash, 0)
})
test('human players replace bot slots and team counts stay balanced', () => {
  const m = new Match({ mode: 1 })
  m.add('Host')
  m.fill()
  for (let i = 1; i < 8; i++) {
    m.add('Human' + i)
    m.fill()
    assert.equal(m.players.length, Math.max(6, i + 1))
    assert.ok(Math.abs(m.players.reduce((s, v) => s + (v.team ? 1 : -1), 0)) <= 1)
  }
  assert.ok(!m.players.some((p) => p.bot))
})
