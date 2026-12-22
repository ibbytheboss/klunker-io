import { Match, options, CAP } from './sim.js'
export function roomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (v) => chars[v % 32]).join('')
}
export const pool = (o) => (o.kind === 'quick' ? o.map + '-' + o.mode : '')
export const validCode = (c) => typeof c === 'string' && /^[A-Z0-9]{6}$/.test(c)
export function requestOptions(body) {
  const o = options(body)
  return { ...o, kind: ['host', 'join'].includes(body.kind) ? body.kind : 'quick', code: body.code }
}
export function advance(m, elapsed) {
  const n = Math.min(60, Math.floor((elapsed * 60) / 1000))
  for (let i = 0; i < n; i++) m.step()
  return (n * 1000) / 60
}
export function welcome(m, id, code) {
  return { id, code, map: m.opts.map, mode: m.opts.mode, snapshot: m.snapshot() }
}
export class Lobby {
  constructor() {
    this.rooms = new Map()
  }
  connect(body, peer) {
    let o = requestOptions(body),
      room
    if (o.kind === 'join') {
      room = this.rooms.get(o.code)
      if (!room) return { error: 'Room not found. Check the six-character code.' }
    } else {
      if (pool(o)) room = [...this.rooms.values()].find((r) => r.pool === pool(o) && r.peers.size < CAP)
      if (!room) {
        const code = roomCode()
        room = { code, pool: pool(o), match: new Match(o), peers: new Map(), at: performance.now(), last: -1 }
        this.rooms.set(code, room)
      }
    }
    let m = room.match,
      id = m.add(o.name, o.gun)
    if (!id) return { error: 'This room is full.' }
    m.fill()
    room.peers.set(id, peer)
    peer.input = (msg) => m.input(id, msg)
    peer.close = () => {
      room.peers.delete(id)
      m.remove(id)
      if (!room.peers.size) this.rooms.delete(room.code)
    }
    peer.latency = (ms) => {
      let p = m.players.find((p) => p.id === id)
      if (p) p.lag = Math.min(12, Math.round(ms * 0.03) + 3)
    }
    return welcome(m, id, room.code)
  }
  update(now) {
    for (let r of this.rooms.values()) {
      r.at += advance(r.match, now - r.at)
      if (r.match.tick - r.last >= 2) {
        r.last = r.match.tick
        let msg = JSON.stringify(r.match.snapshot())
        for (let peer of r.peers.values()) peer.send(msg)
      }
    }
  }
}
