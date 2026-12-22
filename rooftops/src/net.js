import { Match } from './sim.js'
import { advance, welcome } from './rooms.js'
const probe = () =>
  fetch('/api/ping', { cache: 'no-store', signal: AbortSignal.timeout(4000) }).then((r) => r.json())
export async function ping() {
  let at = performance.now()
  await probe()
  return Math.round(performance.now() - at)
}
export class Link {
  constructor(got, fail) {
    this.got = got
    this.fail = fail
    this.ping = 0
    this.buffer = []
  }
  async open(o) {
    if (o.kind === 'practice') {
      let m = (this.local = new Match(o)),
        id = m.add(o.name, o.gun)
      m.fill()
      let at = performance.now(),
        sent = -1
      this.timer = setInterval(() => {
        let now = performance.now()
        if (this.paused) {
          at = now
          return
        }
        at += advance(m, Math.min(now - at, 150))
        if (now - at > 500) at = now
        if (m.tick !== sent) {
          sent = m.tick
          this.got(m.snapshot())
        }
      }, 1000 / 60)
      this.send = (frame) => m.input(id, [frame])
      return welcome(m, id, '')
    }
    const { transport } = await probe()
    if (this.closed) throw Error('Cancelled')
    if (transport === 'edge') return this.edge(o)
    return new Promise((resolve, reject) => {
      const socket = (this.ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/match',
      ))
      let ready = false
      this.alarm = setTimeout(() => reject(Error('Could not reach the arena.')), 8500)
      socket.onopen = () => socket.send(JSON.stringify(o))
      socket.onmessage = (e) => {
        const data = JSON.parse(e.data)
        if (data.error) return reject(Error(data.error))
        if (data.pong) {
          this.ping = Math.round(performance.now() - data.pong)
          return
        }
        if (!ready) {
          clearTimeout(this.alarm)
          ready = true
          resolve(data)
          this.timer = setInterval(() => {
            if (socket.readyState === 1) socket.send(JSON.stringify({ ping: performance.now() }))
          }, 1500)
        } else this.got(data)
      }
      socket.onclose = () => {
        if (!ready) reject(Error('Unable to join the server.'))
        else if (!this.closed) this.fail('Connection lost.')
      }
      this.send = (frame) => {
        this.buffer.push(frame)
        if (socket.readyState === 1 && this.buffer.length >= 2 && socket.bufferedAmount < 4096) {
          socket.send(JSON.stringify(this.buffer.slice(-12)))
          this.buffer.length = 0
        }
        if (this.buffer.length > 16) this.buffer.shift()
      }
    })
  }
  async edge(o) {
    const pending = new AbortController()
    const post = async (path, data) => {
      const res = await fetch('/api/' + path, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
        signal:
          path === 'join'
            ? AbortSignal.timeout(6000)
            : AbortSignal.any([pending.signal, AbortSignal.timeout(6000)]),
      })
      if (!res.headers.get('Content-Type')?.includes('json')) throw Error('Game service unavailable.')
      let result = await res.json()
      if (result.error) throw Error(result.error)
      return result
    }
    const data = await post('join', o)
    const { code, ticket, id } = data
    this.leave = () => {
      pending.abort()
      navigator.sendBeacon(
        '/api/leave',
        new Blob([JSON.stringify({ code, ticket })], { type: 'application/json' }),
      )
    }
    if (this.closed) {
      this.leave()
      throw Error('Cancelled')
    }
    this.send = (f) => {
      let last = this.buffer.at(-1)
      this.buffer.push(f)
      if (this.buffer.length > 22) this.buffer.shift()
      if (((f.fire && !last?.fire) || f.dash || f.reload || f.slide) && active < 2) sync()
    }
    let latest = -1,
      active = 0,
      last = performance.now()
    const sync = async () => {
      if (this.closed || active >= 3) return
      active++
      const sent = performance.now()
      try {
        const s = await post('tick', { code, ticket, frames: this.buffer })
        if (this.closed || s.tick <= latest) return
        latest = s.tick
        last = performance.now()
        this.ping = Math.round(last - sent)
        const ack = s.players.find((p) => p.id === id)?.ack
        while (this.buffer.length && this.buffer[0].n <= ack) this.buffer.shift()
        this.got(s)
      } catch (err) {
        if (!this.closed && performance.now() - last > 6800) this.fail(err.message)
      } finally {
        active--
      }
    }
    this.timer = setInterval(sync, 65)
    sync()
    return data
  }
  close() {
    if (this.closed) return
    this.closed = true
    clearInterval(this.timer)
    clearTimeout(this.alarm)
    this.ws?.close()
    this.leave?.()
  }
}
