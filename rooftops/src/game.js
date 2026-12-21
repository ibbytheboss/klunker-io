import { worlds, guns, move, DT, DASH, clamp, eye, idle, wrap, wall } from './world.js'
import { Renderer, Batch } from './gl.js'
import { arena, weapon, runner } from './scene.js'
import { fire, ding, land, loadGun, dash } from './audio.js'
import { drawHUD } from './hud.js'
let renderer,
  loaded = -1
export function warmUp(map) {
  const canvas = document.querySelector('#arena')
  if (!renderer || renderer.gl.isContextLost()) {
    renderer = new Renderer(canvas)
    loaded = -1
  }
  if (loaded !== map) {
    arena(renderer, map)
    loaded = map
  }
}
export class Game {
  constructor(data, link, prefs, ui) {
    this.ui = ui
    this.prefs = prefs
    this.link = link
    this.id = data.id
    this.code = data.code
    this.map = data.map
    this.mode = data.mode
    this.world = worlds[data.map]
    this.canvas = document.querySelector('#arena')
    this.hud = document.querySelector('#hud').getContext('2d')
    warmUp(data.map)
    this.r = renderer
    this.rigs = new Batch(18000)
    this.weapon = new Batch(2400)
    this.pending = []
    this.n = 0
    this.event = data.snapshot.events.at(-1)?.e || 0
    this.keys = new Set()
    this.c = idle()
    this.paused = false
    this.others = new Map()
    this.ctrl = new AbortController()
    this.time = 0
    this.flash = 0
    this.marker = 0
    this.kick = 0
    this.hurt = 0
    this.sway = [0, 0]
    this.zoom = 0
    this.crouch = 0
    this.phase = 0
    this.nextFire = 0
    this.confirm = 0
    this.radar = new Map()
    this.traces = []
    this.debris = []
    this.feed = []
    this.names = []
    this.badge = null
    this.fps = 0
    this.scale = renderer.software ? 0.51 : 1
    this.samples = 0
    this.lastStep = -1
    this.correction = [0, 0, 0]
    this.lastHit = 0
    this.damage = 0
    this.receive(data.snapshot)
  }
  start() {
    const on = (el, name, f) => el.addEventListener(name, f, { signal: this.ctrl.signal })
    on(window, 'keydown', (e) => {
      if (this.paused) return
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
        e.preventDefault()
      if (e.code === 'KeyC' && !e.repeat) this.ui.copy()
      if (e.code === 'KeyE' && !e.repeat) this.c.dash = true
      if (e.code === 'KeyR') this.c.reload = true
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.c.slide = true
      this.keys.add(e.code)
    })
    on(window, 'keyup', (e) => this.keys.delete(e.code))
    on(this.canvas, 'mousedown', (e) => {
      if (this.paused || this.ui.touch) return
      if (!document.pointerLockElement) this.canvas.requestPointerLock?.()?.catch(() => {})
      if (e.button === 0) {
        this.c.fire = true
        this.tap = true
      }
      if (e.button === 2) this.c.aim = true
    })
    on(window, 'mouseup', (e) => {
      if (e.button === 0) this.c.fire = false
      if (e.button === 2) this.c.aim = false
    })
    on(document, 'mousemove', (e) => {
      if (this.paused || this.ui.touch) return
      if (document.pointerLockElement || e.buttons || e.target === this.canvas)
        this.turn(e.movementX, e.movementY)
    })
    if (this.ui.touch) {
      const pad = document.getElementById('pad'),
        pointers = new Map()
      on(window, 'pointerdown', (e) => {
        if (this.paused) return
        const t = e.target.closest('[data-control],#pad')
        if (t) {
          t.setPointerCapture(e.pointerId)
          const key = t === pad ? 'stick' : t.dataset.control
          pointers.set(e.pointerId, { key })
          if (key !== 'stick') this.c[key] = true
          if (key === 'fire') this.tap = true
        } else if (e.target === this.canvas) {
          pointers.set(e.pointerId, { key: 'look', x: e.clientX, y: e.clientY })
        }
      })
      on(window, 'pointermove', (e) => {
        let p = pointers.get(e.pointerId)
        if (!p || this.paused) return
        if (p.key === 'look') {
          this.turn((e.clientX - p.x) * 2, (e.clientY - p.y) * 2)
          p.x = e.clientX
          p.y = e.clientY
        } else if (p.key === 'stick') {
          let r = pad.getBoundingClientRect(),
            x = e.clientX - r.left - r.width / 2,
            y = e.clientY - r.top - r.height / 2
          let f = 40 / Math.max(40, Math.hypot(x, y))
          pad.firstChild.style.transform = 'translate(' + x * f + 'px,' + y * f + 'px)'
          this.c.forward = Math.abs(y) > 10 ? -Math.sign(y) : 0
          this.c.right = Math.abs(x) > 13 ? Math.sign(x) : 0
        }
      })
      const up = (e) => {
        let p = pointers.get(e.pointerId)
        if (!p) return
        if (p.key === 'stick') {
          this.c.forward = this.c.right = 0
          pad.firstChild.style.transform = ''
        } else if (!['reload', 'dash', 'slide', 'jump'].includes(p.key)) this.c[p.key] = false
        else if (p.key === 'jump') this.c.jump = false
        pointers.delete(e.pointerId)
      }
      on(window, 'pointerup', up)
      on(window, 'pointercancel', up)
    }
    this.before = this.sampleAt = performance.now()
    this.acc = 0
    const loop = (now) => {
      const dt = clamp((now - this.before) * 0.001, 0, 0.15)
      this.before = now
      if (!this.paused || this.code) {
        this.time += dt
        this.acc += dt
        while (this.acc >= DT) {
          this.frame()
          this.acc -= DT
        }
        if (!this.paused) this.paint(dt)
      }
      this.samples++
      if (now - this.sampleAt >= 750) {
        this.fps = Math.round((this.samples * 1000) / (now - this.sampleAt))
        if (!this.paused) {
          if (this.fps < 49) this.scale = Math.max(this.r.software ? 0.4 : 0.56, this.scale - 0.13)
          if (this.fps > 58) this.scale = Math.min(1, this.scale + 0.04)
        }
        this.sampleAt = now
        this.samples = 0
      }
      this.raf = requestAnimationFrame(loop)
    }
    loop(this.before)
  }
  pause(v) {
    this.paused = v
    this.link.paused = v
    this.keys.clear()
    this.c = idle()
    this.tap = false
    this.before = performance.now()
  }
  stop() {
    this.ctrl.abort()
    cancelAnimationFrame(this.raf)
  }
  turn(x, y) {
    const sens =
      ((0.00206 * this.prefs.sensitivity) / 100) * (1 - this.zoom * (this.me.gun === 2 ? 0.68 : 0.32))
    this.me.yaw = wrap(this.me.yaw + x * sens)
    this.me.pitch = clamp(this.me.pitch - y * sens, -1.52, 1.52)
    this.sway[0] = clamp(this.sway[0] - x * 0.000164, -0.024, 0.024)
    this.sway[1] = clamp(this.sway[1] + y * 0.00015, -0.017, 0.017)
  }
  frame() {
    const p = this.me,
      c = this.c,
      k = this.keys
    if (!this.ui.touch) {
      c.forward = +(k.has('KeyW') || k.has('ArrowUp')) - +(k.has('KeyS') || k.has('ArrowDown'))
      c.right = +(k.has('KeyD') || k.has('ArrowRight')) - +(k.has('KeyA') || k.has('ArrowLeft'))
      c.jump = k.has('Space')
    }
    const cmd = {
      ...c,
      fire: c.fire || !!this.tap,
      n: ++this.n,
      life: p.life,
      gun: this.prefs.gun,
      yaw: p.yaw,
      pitch: p.pitch,
    }
    this.tap = false
    c.reload = c.slide = c.dash = false
    this.pending.push(cmd)
    if (this.pending.length > 60) this.pending.shift()
    this.link.send(cmd)
    if (!p.hp || this.state.pause) return
    const onFloor = p.ground,
      slide = p.slide,
      boosting = p.dash
    move(p, cmd, this.world)
    if (!boosting && p.dash) dash()
    if (!onFloor && p.ground) land(0.25)
    if (!slide && p.slide) land(0.36)
    if (!p.reload && p.ammo && cmd.fire && this.time >= this.nextFire && !cmd.reload) {
      const gun = guns[p.gun]
      this.nextFire = Math.max(this.nextFire + gun.delay, this.time + gun.delay - 0.012)
      this.kick = gun.kick
      this.flash = 0.065
      fire(p.gun)
      this.turn(0, -gun.kick * 38)
    }
  }
  receive(state) {
    if (this.state && state.tick <= this.state.tick) return
    const me = state.players.find((p) => p.id === this.id)
    if (!me) return
    const old = this.me,
      previous = this.state
    this.state = state
    this.me = { ...me, dash: me.dash || 0 }
    this.pending = this.pending.filter((c) => c.n > me.ack)
    if (old?.life === me.life) {
      const p = this.me
      if (p.hp && !state.pause)
        for (let c of this.pending) {
          if (c.life !== p.life) continue
          p.yaw = c.yaw
          move(p, c, this.world)
        }
      p.yaw = old.yaw
      p.pitch = old.pitch
      for (let [i, key] of ['x', 'y', 'z'].entries())
        this.correction[i] = clamp(this.correction[i] + old[key] - p[key], -0.27, 0.27)
      if (!old.reload && p.reload) loadGun()
      if (me.hp < old.hp) this.hurt = 0.45
    } else {
      this.pending = []
      this.correction.fill(0)
      this.hurt = 0
      this.zoom = 0
      this.nextFire = 0
      this.radar.clear()
      this.c = idle()
      this.killer = ''
    }
    for (let p of state.players)
      if (p.id !== this.id) {
        const r = this.others.get(p.id)
        if (r && r.life === p.life) {
          r.target = p
          r.age = 0
        } else this.others.set(p.id, { ...p, target: p, age: 0 })
      }
    for (let id of this.others.keys())
      if (!state.players.some((p) => p.id === id)) {
        this.others.delete(id)
        this.radar.delete(id)
      }
    for (let e of state.events) {
      if (e.e <= this.event) continue
      this.event = e.e
      this.effect(e)
    }
    if (previous && this.code) {
      const last = previous.players.find((p) => p.id === this.id)
      let c = this.ui.career,
        dirty = false
      if (last)
        for (let key of ['kills', 'deaths', 'heads'])
          if (me[key] > last[key]) {
            c[key] += me[key] - last[key]
            dirty = true
          }
      if (state.pause && !previous.pause) {
        c.rounds++
        dirty = true
      }
      if (me.best > c.best) {
        c.best = me.best
        dirty = true
      }
      if (dirty) this.ui.save()
    }
  }
  effect(e) {
    const me = this.me,
      t = this.time
    if (e.type === 'shot') {
      this.radar.set(e.by, { at: e.start, t })
      let [x, y, z] = e.start,
        dx = x - me.x,
        dz = z - me.z,
        d = Math.hypot(dx, dz)
      let pan = clamp((dx * Math.cos(me.yaw) + dz * Math.sin(me.yaw)) / Math.max(d, 1), -1, 1)
      if (e.by !== me.id) fire(e.gun, Math.min(0.56, 2.5 / (d + 1)), pan)
      this.traces.push({ ...e, t })
      if (Math.hypot(e.end[0] - x, e.end[2] - z) < 50)
        for (let i = 0; i < 5; i++)
          this.debris.push({
            at: e.end,
            t,
            dx: Math.random() * 4 - 2,
            dz: Math.random() * 4 - 2,
            dy: Math.random() * 3,
          })
    } else {
      const a = this.state.players.find((p) => p.id === e.by),
        b = this.state.players.find((p) => p.id === e.to)
      if (!a || !b) return
      if (e.by === this.id) {
        this.marker = 0.22
        this.lastHit = e.damage
        this.head = e.head
        this.confirm = e.kill ? 0.33 : 0
        ding(e.kill)
        if (e.kill) this.badge = { name: b.name, head: e.head, t }
      }
      if (e.to === this.id) {
        this.hurt = 0.48
        this.angle = Math.atan2(a.x - me.x, me.z - a.z)
        if (e.kill) this.killer = a.name
      }
      if (e.kill) {
        this.feed.unshift({ by: a, to: b, t })
        if (this.feed.length > 4) this.feed.pop()
      }
    }
  }
  paint(dt) {
    const p = this.me,
      g = guns[p.gun],
      d = this.rigs,
      r = this.r,
      c = this.c,
      f = 1 - Math.exp(-dt * 16)
    this.zoom += (+(c.aim && p.hp > 0 && !p.reload) - this.zoom) * f
    this.crouch += (+(p.slide > 0) - this.crouch) * f
    const speed = Math.hypot(p.vx, p.vz),
      walk = p.ground ? Math.min(speed * 0.1, 1) : 0
    this.phase += speed * dt * 1.48
    if (walk > 0.45 && this.time - this.lastStep > 0.31 && !p.slide) {
      land(0.078)
      this.lastStep = this.time
    }
    this.kick *= Math.exp(-dt * 17)
    this.sway[0] *= 1 - f
    this.sway[1] *= 1 - f
    this.hurt = Math.max(0, this.hurt - dt)
    this.marker = Math.max(0, this.marker - dt)
    this.confirm = Math.max(0, this.confirm - dt)
    for (let i = 0; i < 3; i++) this.correction[i] *= 1 - f
    let ratio = this.prefs.scale === 'auto' ? this.scale : Number(this.prefs.scale)
    const fov =
      ((this.prefs.fov * Math.PI) / 180) * (1 - (1 - g.zoom) * this.zoom) +
      this.crouch * 0.113 +
      clamp((p.dash - DASH + 0.31) * 0.48, 0, 0.15)
    const [dx, dy, dz] = this.correction
    const sub = p.hp && !this.state.pause ? this.acc : 0
    r.camera(
      {
        x: p.x + dx + p.vx * sub,
        y:
          p.y +
          dy +
          p.vy * sub +
          (p.hp ? 1.6 - this.crouch * 0.7 + Math.sin(this.phase * 2) * walk * 0.012 : 0.54),
        z: p.z + dz + p.vz * sub,
        yaw: p.yaw,
        pitch: p.hp ? p.pitch + this.kick * 0.36 : 0.11,
        roll: p.hp ? -0.017 * c.right - this.crouch * 0.045 : 0.15,
        fov,
      },
      ratio * Math.min(devicePixelRatio, 1.5, 1920 / innerWidth),
    )
    d.reset()
    this.weapon.reset()
    this.names.length = 0
    for (let other of this.others.values()) {
      let o = other.target
      if (!o.hp) continue
      other.age += dt
      const t = Math.min(0.073, other.age),
        alpha = 1 - Math.exp(-dt * 22)
      other.x += (o.x + o.vx * t - other.x) * alpha
      other.z += (o.z + o.vz * t - other.z) * alpha
      other.y += (o.y - other.y) * alpha
      other.yaw += wrap(o.yaw - other.yaw) * alpha
      other.pitch = o.pitch
      other.slide = o.slide
      other.dash = o.dash
      other.shield = o.shield
      other.vx = o.vx
      other.vz = o.vz
      const friend = this.mode && p.team === o.team
      const point = r.project(other.x, eye(other) + 0.54, other.z)
      if (point && point[0] > -160 && point[0] < innerWidth + 160) {
        runner(d, other, friend, this.time)
        if (o.dash > DASH - 0.21) {
          for (let i of [-1, 1])
            d.beam(
              [other.x + i * 0.23, o.y + 0.8, other.z],
              [other.x - o.vx * 0.076 + i * 0.23, o.y + 0.8, other.z - o.vz * 0.076],
              0.051,
              friend ? 0x35fbff : 0xff496b,
            )
        }
        if (wall(this.world, p.x, eye(p), p.z, other.x - p.x, eye(other) - eye(p), other.z - p.z, 1) > 0.995)
          this.names.push({ point, o, friend })
      }
    }
    this.traces = this.traces.filter((s) => this.time - s.t < 0.077)
    for (let s of this.traces) {
      let a = s.start,
        b = s.end
      if (s.by === p.id)
        a = [
          p.x + Math.sin(p.yaw) * 0.84 + Math.cos(p.yaw) * 0.18,
          eye(p) - 0.17,
          p.z - Math.cos(p.yaw) * 0.84 + Math.sin(p.yaw) * 0.18,
        ]
      d.beam(a, b, 0.02, s.by === p.id ? 0xffda52 : 0xff5944)
    }
    this.debris = this.debris.filter((s) => this.time - s.t < 0.22)
    for (let s of this.debris) {
      let [x, y, z] = s.at,
        a = this.time - s.t
      d.box(x + s.dx * a, y + s.dy * a - a * a * 8, z + s.dz * a, 0.024, 0.061, 0.023, 0xffd550, 1)
    }
    if (p.hp)
      weapon(
        this.weapon,
        p.gun,
        this.zoom,
        this.kick,
        this.phase,
        p.reload / g.reload,
        this.crouch,
        walk,
        this.sway,
      )
    r.render(d, this.weapon)
    drawHUD(this)
  }
}
