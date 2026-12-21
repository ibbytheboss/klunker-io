import {
  worlds,
  guns,
  clamp,
  eye,
  move,
  DT,
  idle,
  wrap,
  overlap,
  wall,
  direction,
  ray,
  height,
} from './world.js'
export const CAP = 8,
  ROUND = 240,
  LIMIT = 25
const botNames = ['Kyro', 'Mochi', 'Byte', 'Echo', 'Nori', 'Reverb', 'Ash', 'Pix']
export function cleanName(s) {
  return typeof s === 'string' && s.trim()
    ? s
        .replace(/[^A-Za-z0-9._ -]/g, '')
        .trim()
        .slice(0, 16) || 'Runner'
    : 'Runner'
}
const choice = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0)
const num = (x) => (Number.isFinite(x) ? x : 0)
export function options(o = {}) {
  return {
    map: choice(o.map, worlds.length),
    mode: choice(o.mode, 2),
    gun: choice(o.gun, guns.length),
    name: cleanName(o.name),
    bots: o.bots !== false,
    difficulty: choice(o.difficulty ?? 1, 3),
  }
}
const round = (v) => Math.round(v * 1000) / 1000
export function pack(p) {
  let out = {}
  for (const k of [
    'id',
    'name',
    'team',
    'bot',
    'gun',
    'nextGun',
    'ground',
    'hp',
    'ammo',
    'kills',
    'deaths',
    'heads',
    'streak',
    'best',
    'ack',
    'life',
    'aim',
  ])
    out[k] = p[k]
  for (const k of [
    'x',
    'y',
    'z',
    'vx',
    'vy',
    'vz',
    'yaw',
    'pitch',
    'reload',
    'slide',
    'dash',
    'boost',
    'grace',
    'dead',
    'shield',
    'cool',
  ])
    out[k] = round(p[k])
  return out
}

// A shared, coarse navigation grid. Path search runs at the bots' decision rate.
function navigation(world) {
  const n = 23,
    pos = (i) => [(i % n) * 2 - 22, Math.floor(i / n) * 2 - 22]
  const cells = Array.from({ length: n * n }, (_, i) => i).filter((i) => {
    let [x, z] = pos(i)
    return !world.near(x, z).some((b) => overlap(x, z, b, 0.52))
  })
  const adj = new Map(
    cells.map((i) => [
      i,
      [i - 1, i + 1, i - n, i + n].filter((j) => cells.includes(j) && Math.abs((i % n) - (j % n)) <= 1),
    ]),
  )
  function cell(p) {
    let best = Infinity,
      item
    for (let i of cells) {
      const d = ((i % n) * 2 - 22 - p.x) ** 2 + (Math.floor(i / n) * 2 - 22 - p.z) ** 2
      if (d < best) {
        best = d
        item = i
      }
    }
    return item
  }
  return function step(p, t) {
    let a = cell(p),
      b = cell(t),
      q = [b]
    if (a === b) return [t.x, t.z]
    let seen = new Set(q)
    for (let i = 0; i < q.length; i++)
      for (const j of adj.get(q[i])) {
        if (j === a) return pos(q[i])
        if (!seen.has(j)) {
          q.push(j)
          seen.add(j)
        }
      }
    return pos(b)
  }
}
const nav = worlds.map(navigation)
// Pick a clear path on spawn, favoring views toward the middle of the map.
function spawnAngle(world, p) {
  const center = Math.atan2(-p.x, p.z)
  let angle = center,
    best = -Infinity
  for (let i = -7; i <= 7; i++) {
    const a = center + i * 0.16
    let value = -Math.abs(i) * 1.6
    for (let offset of [0, -0.19, 0.19]) {
      const dir = a + offset
      value += wall(world, p.x, 1.2, p.z, Math.sin(dir), 0, -Math.cos(dir), 16)
    }
    if (value > best) {
      best = value
      angle = a
    }
  }
  return angle
}
function look(p, t) {
  let x = t.x - p.x,
    z = t.z - p.z,
    y = eye(t) - 0.42 - eye(p),
    d = Math.hypot(x, y, z)
  return { x, y, z, d, yaw: Math.atan2(x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) }
}
function think(m, p) {
  const c = idle(),
    lvl = m.opts.difficulty
  if (!p.goal || m.tick % 12 === p.id % 12) {
    let best = Infinity,
      t = null,
      see = false
    for (let e of m.players) {
      if (!m.enemy(p, e) || !e.hp) continue
      let { x, y, z, d } = look(p, e)
      const visible = wall(m.world, p.x, eye(p), p.z, x, y, z, 1) >= 0.995
      const score = d + (visible ? 0 : 30) + (e.shield > 0 ? 25 : 0) + (p.goal?.id === e.id ? -3 : 0)
      if (score < best) {
        best = score
        t = e
        see = visible
      }
    }
    if (!t) return c
    if (!see || p.goal?.id !== t.id || !p.goal.see)
      p.react = m.tick + Math.floor([40, 23, 11][lvl] + Math.random() * 13)
    p.goal = { id: t.id, see, step: nav[m.opts.map](p, t) }
  }
  let g = p.goal,
    t = m.players.find((o) => o.id === g.id)
  if (!t?.hp) {
    p.goal = null
    return c
  }
  const { d, yaw, pitch } = look(p, t)
  const [x, z] = g.step
  if (g.see) {
    const wiggle = m.tick * 0.071 + p.id * 711,
      err = [0.097, 0.049, 0.023][lvl] * Math.max(1, 9 / d)
    p.yaw += clamp(wrap(yaw + Math.sin(wiggle) * err - p.yaw), -0.137, 0.137)
    p.pitch = pitch + Math.cos(wiggle * 1.3) * err * 0.7
    c.fire =
      m.tick > p.react && Math.abs(wrap(yaw - p.yaw)) < 0.25 && (m.tick + 167 * p.id) % 95 < 52 + lvl * 14
    c.forward = d > (p.gun === 3 ? 5 : 13) ? 1 : d < 4 ? -1 : 0
    c.right = Math.sin(m.tick * 0.043 + p.id) > 0.2 ? 1 : -1
    c.aim = p.gun === 2 || d > 17
    c.slide = lvl === 2 && m.tick % 105 === 0
    c.dash = lvl === 2 && m.tick % 173 === p.id % 173
  } else {
    p.yaw += clamp(wrap(Math.atan2(x - p.x, p.z - z) - p.yaw), -0.24, 0.24)
    p.pitch *= 0.8
    c.forward = 1
    c.reload = p.ammo < guns[p.gun].clip * 0.42
    c.jump = Math.hypot(p.vx, p.vz) < 1.35
  }
  return c
}
export class Match {
  constructor(opts) {
    this.opts = options(opts)
    this.world = worlds[this.opts.map]
    this.players = []
    this.next = 1
    this.events = []
    this.tick = 0
    this.round = 1
    this.time = ROUND
    this.break = 0
    this.serial = 0
    this.score = [0, 0]
  }
  enemy(a, b) {
    return a !== b && (!this.opts.mode || a.team !== b.team)
  }
  add(name, gun = 0, bot = false) {
    if (!bot && this.players.length >= 6) {
      const slot = this.players.map((p) => p.bot).lastIndexOf(true)
      if (slot >= 0) this.players.splice(slot, 1)
    }
    if (this.players.length >= CAP) return
    const n = this.players.filter((p) => p.team === 0).length
    let p = {
      id: this.next++,
      name: cleanName(name),
      team: n <= this.players.length / 2 ? 0 : 1,
      bot,
      nextGun: choice(gun, guns.length),
      life: 0,
      kills: 0,
      heads: 0,
      deaths: 0,
      streak: 0,
      best: 0,
      ack: 0,
      received: 0,
      queue: [],
      control: idle(),
      lag: 0,
      history: [],
    }
    this.players.push(p)
    this.spawn(p)
    return p.id
  }
  fill() {
    if (!this.opts.bots) return
    for (let i = 0; this.players.length < 6; i++)
      if (!this.players.some((p) => p.bot && p.name === botNames[i])) this.add(botNames[i], i % 4, true)
  }
  remove(id) {
    this.players = this.players.filter((p) => p.id !== id)
    this.fill()
  }
  spawn(p) {
    let best = -Infinity
    for (let [x, z] of this.world.spawns) {
      if (this.world.boxes.some((b) => overlap(x, z, b))) continue
      let nearest = 40
      for (let t of this.players)
        if (t !== p && t.hp) {
          const d = Math.hypot(x - t.x, z - t.z)
          nearest = Math.min(nearest, d + (!this.enemy(p, t) ? 9 : 0))
        }
      const s = nearest + Math.random() * 7
      if (s > best) {
        p.x = x
        p.z = z
        best = s
      }
    }
    Object.assign(p, {
      y: 0,
      yaw: spawnAngle(this.world, p),
      pitch: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      ground: true,
      grace: 0,
      hp: 100,
      gun: p.nextGun,
      ammo: guns[p.nextGun].clip,
      cool: 0,
      dash: 0,
      slide: 0,
      boost: 0,
      dead: 0,
      aim: false,
      reload: 0,
      shield: 1.8,
      lastHit: -300,
      goal: null,
      life: p.life + 1,
      history: [],
    })
  }
  input(id, frames) {
    const p = this.players.find((q) => q.id === id && !q.bot)
    if (!p || !Array.isArray(frames)) return
    for (let c of frames.slice(-14)) {
      if (!c || !Number.isSafeInteger(c.n) || c.n <= p.received) continue
      p.received = c.n
      p.queue.push({
        n: c.n,
        forward: Math.sign(num(c.forward)),
        right: Math.sign(num(c.right)),
        yaw: wrap(num(c.yaw)),
        pitch: clamp(num(c.pitch), -1.52, 1.52),
        aim: !!c.aim,
        fire: !!c.fire,
        jump: !!c.jump,
        slide: !!c.slide,
        dash: !!c.dash,
        reload: !!c.reload,
        gun: choice(c.gun, guns.length),
        life: c.life,
      })
    }
    if (p.queue.length > 12) p.queue.splice(0, p.queue.length - 12)
  }
  emit(type, fields) {
    this.events.push({ e: ++this.serial, type, ...fields })
    if (this.events.length > 56) this.events.shift()
  }
  shoot(p) {
    let g = guns[p.gun],
      y = eye(p),
      hits = new Map(),
      end
    p.shield = 0
    p.ammo--
    p.cool += g.delay
    let spread = g.spread * (p.aim && p.gun !== 3 ? (p.gun === 2 ? 0.012 : 0.32) : 1)
    for (let i = 0; i < (g.pellets || 1); i++) {
      const a = Math.random() * 6.283,
        r = Math.random() ** 0.6 * spread
      const [dx, dy, dz] = direction(p.yaw + r * Math.cos(a), p.pitch + r * Math.sin(a))
      let dist = wall(this.world, p.x, y, p.z, dx, dy, dz),
        victim,
        head = false
      for (let t of this.players) {
        if (!t.hp || !this.enemy(p, t) || t.shield > 0) continue
        let b = t.history[t.history.length - 1 - p.lag] || t,
          h = height(b)
        let hit = ray(
          p.x,
          y,
          p.z,
          1 / (dx || 1e-9),
          1 / (dy || 1e-9),
          1 / (dz || 1e-9),
          b.x - 0.385,
          b.y,
          b.z - 0.385,
          b.x + 0.385,
          b.y + h,
          b.z + 0.385,
        )
        if (hit < dist) {
          dist = hit
          victim = t
          head = y + hit * dy > b.y + h - 0.4
        }
      }
      if (i === 0) end = [round(p.x + dx * dist), round(y + dy * dist), round(p.z + dz * dist)]
      if (victim) {
        let hit = hits.get(victim) || { damage: 0, head: false }
        hit.damage += Math.round(
          g.damage * (head ? 1.65 : 1) * (p.gun === 3 ? clamp(1.5 - dist / 15, 0.25, 1) : 1),
        )
        hit.head ||= head
        hits.set(victim, hit)
      }
    }
    this.emit('shot', { by: p.id, gun: p.gun, start: [round(p.x), round(y - 0.15), round(p.z)], end })
    for (let [t, h] of hits) {
      t.hp = Math.max(0, t.hp - h.damage)
      t.lastHit = this.tick
      if (!t.hp) {
        t.dead = 2.45
        t.deaths++
        t.streak = 0
        p.kills++
        p.streak++
        p.best = Math.max(p.best, p.streak)
        if (h.head) p.heads++
        this.score[p.team]++
      }
      this.emit('hit', { by: p.id, to: t.id, kill: t.hp === 0, head: h.head, damage: h.damage })
    }
  }
  step() {
    this.tick++
    if (this.break > 0) {
      if (--this.break === 0) {
        this.time = ROUND
        this.round++
        this.score = [0, 0]
        for (let p of this.players) {
          Object.assign(p, { kills: 0, deaths: 0, best: 0, heads: 0, streak: 0 })
          this.spawn(p)
        }
      }
      return
    }
    for (let p of this.players) {
      let c
      if (!p.bot) {
        if (p.queue.length) {
          c = p.control = p.queue.shift()
          p.ack = c.n
          p.got = this.tick
          p.nextGun = c.gun
          if (p.life === c.life) {
            p.yaw = c.yaw
            p.pitch = c.pitch
          }
        } else c = this.tick - p.got < 8 ? p.control : idle()
      }
      if (!p.hp) {
        p.dead -= DT
        if (p.dead <= 0) this.spawn(p)
        continue
      }
      if (p.bot) c = think(this, p)
      if (!p.bot && p.life !== c.life) c = idle()
      p.aim = c.aim
      move(p, c, this.world)
      p.history.push({ x: p.x, y: p.y, z: p.z, slide: p.slide })
      if (p.history.length > 14) p.history.shift()
      p.shield = Math.max(0, p.shield - DT)
      if (this.tick - p.lastHit > 270) p.hp = Math.min(100, p.hp + DT * 24)
      let g = guns[p.gun]
      p.cool = Math.max(-DT, p.cool - DT)
      if (p.reload > 0) {
        p.reload = Math.max(0, p.reload - DT)
        if (!p.reload) p.ammo = g.clip
      } else if (!p.ammo || (c.reload && p.ammo < g.clip)) p.reload = g.reload
      else if (c.fire && p.cool <= 0) this.shoot(p)
    }
    this.time -= DT
    if (
      this.time <= 0 ||
      (this.opts.mode ? Math.max(...this.score) >= 40 : this.players.some((p) => p.kills >= LIMIT))
    ) {
      this.time = 0
      this.break = 8 * 60
    }
  }
  snapshot() {
    return {
      tick: this.tick,
      time: Math.ceil(this.time),
      pause: Math.ceil(this.break / 60),
      round: this.round,
      score: [...this.score],
      players: this.players.map(pack),
      events: this.events.slice(-18),
    }
  }
}
