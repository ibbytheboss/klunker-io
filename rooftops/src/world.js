// Right-handed world in metres. Y points up, yaw zero looks north (-Z).
export const maps = [
  { name: 'Neon Heights', sky: 0, accent: 0x00f6ff, sign: '夜市', accent2: 0xff328e },
  { name: 'Sunset Port', sky: 1, accent: 0xffbd37, sign: 'PORT', accent2: 0x52faff },
]
export const modes = ['Free for all', 'Team clash']
export const guns = [
  {
    name: 'Viper 4',
    type: 'Assault rifle',
    damage: 25,
    delay: 0.106,
    clip: 30,
    reload: 1.45,
    spread: 0.013,
    zoom: 0.74,
    kick: 0.027,
    speed: 1,
    tint: 0xffc427,
  },
  {
    name: 'Flux 9',
    type: 'Submachine gun',
    damage: 18,
    delay: 0.071,
    clip: 36,
    reload: 1.15,
    spread: 0.024,
    zoom: 0.8,
    kick: 0.021,
    speed: 1.12,
    tint: 0x48fff5,
  },
  {
    name: 'Longshot',
    type: 'Sniper rifle',
    damage: 86,
    delay: 1.02,
    clip: 6,
    reload: 1.88,
    spread: 0.045,
    zoom: 0.31,
    kick: 0.11,
    speed: 0.93,
    tint: 0xbd75ff,
  },
  {
    name: 'Breaker',
    type: 'Shotgun',
    damage: 16,
    delay: 0.67,
    clip: 8,
    reload: 1.62,
    spread: 0.093,
    zoom: 0.82,
    kick: 0.089,
    speed: 1.02,
    tint: 0xff6545,
    pellets: 9,
  },
]
export const HALF = 23,
  R = 0.36
export const clamp = (n, a, b) => Math.max(a, Math.min(n, b))
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export const direction = (yaw, pitch) => [
  Math.sin(yaw) * Math.cos(pitch),
  Math.sin(pitch),
  -Math.cos(yaw) * Math.cos(pitch),
]
export const height = (p) => (p.slide > 0 ? 1.13 : 1.83)
export const eye = (p) => p.y + height(p) - 0.23
export const lcg = (seed) => () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296

function buildArena(index) {
  const boxes = [],
    spawns = []
  function block(x, z, w, d, h, kind = 'crate', tone = 0) {
    boxes.push({ x, z, w, d, h, kind, tone, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 })
  }
  function mirror(x, z, w, d, h, kind, tone) {
    block(x, z, w, d, h, kind, tone)
    block(-x, -z, w, d, h, kind, tone === 1 ? 2 : tone)
  }
  for (let s of [-1, 1]) {
    block(0, 23.35 * s, 47.6, 0.7, 1.2, 'edge')
    block(23.35 * s, 0, 0.7, 46, 1.2, 'edge')
  }
  if (index === 0) {
    mirror(-12, -13, 9, 5, 5.2, 'shop', 1)
    mirror(11, -14, 7, 4, 3.5, 'shop', 2)
    mirror(18, -5, 4, 8, 4.65, 'shop', 1)
    mirror(-4.5, -7.5, 5, 2.5, 2.6, 'vent')
    mirror(6, -4, 3, 5, 2.35, 'crate', 1)
    mirror(-12, -1, 4, 5, 1.55, 'vent')
    mirror(-2, -16, 3, 3, 1.45, 'crate', 2)
    mirror(-5, -16, 2.85, 3, 2.95, 'crate', 1)
    mirror(13, -10.8, 2.7, 2.4, 1.4)
    mirror(-18, -10, 2.9, 2.8, 1.18)
    mirror(-20, 3.6, 3, 2, 1, 'crate', 1)
    mirror(-7.5, 4, 2.8, 2.8, 1.25)
    mirror(2.1, 0, 1.5, 2.15, 4.9, 'pillar', 1)
    mirror(-13, 6, 4, 2.5, 2.35, 'crate', 2)
    mirror(3.7, -21, 3, 3, 2.15, 'vent')
    mirror(17.5, 18.7, 3, 3, 1.8, 'vent')
  } else {
    mirror(-9, -12, 4, 12, 4.5, 'shop', 2)
    mirror(-14, -10, 6, 3.4, 2.75, 'crate', 1)
    mirror(-4, -17, 3, 3, 1.4)
    mirror(7, -13, 9, 4, 2.6, 'crate', 1)
    mirror(15, -16, 3, 6, 4.6, 'shop', 1)
    mirror(18, -5, 5, 4, 2.5, 'vent')
    mirror(11, -3, 3, 7, 3.2, 'crate', 2)
    mirror(-16, -3, 3, 3, 1.5)
    mirror(-15, 6, 7, 4, 2.4, 'crate', 2)
    mirror(-4, -3, 9, 3, 2.3, 'vent')
    mirror(4, -7, 3, 3, 1.1, 'crate', 1)
    mirror(7, -6, 3, 3, 1.85, 'crate')
    mirror(-5, 7, 3, 3, 2.5)
    mirror(-1, -21, 3, 2, 1.9, 'vent')
    mirror(-20, 11, 3, 3, 1.25)
  }
  for (let [x, z] of [
    [-20, -20],
    [0, -19],
    [20, -20],
    [20, -11],
    [21, 1],
    [20, 12],
    [-5, -11],
    [0, -6],
  ]) {
    for (let s of [-1, 1]) spawns.push([s * x, s * z])
  }
  // A uniform grid dispatches nearby colliders for prediction and server movement.
  const cells = Array.from({ length: 144 }, () => [])
  for (let b of boxes)
    for (let i = 0; i < 144; i++) {
      let x = (i % 12) * 4 - 22,
        z = Math.floor(i / 12) * 4 - 22
      if (Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(z - b.z) < b.d / 2 + 3) cells[i].push(b)
    }
  return {
    ...maps[index],
    boxes,
    spawns,
    near: (x, z) => cells[clamp(Math.floor(x / 4 + 6), 0, 11) + clamp(Math.floor(z / 4 + 6), 0, 11) * 12],
  }
}
export const worlds = maps.map((_, i) => buildArena(i))
export function overlap(x, z, b, r = R) {
  return x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r
}
export function ray(x, y, z, u, v, w, x0, y0, z0, x1, y1, z1) {
  const ax = (x0 - x) * u,
    bx = (x1 - x) * u,
    ay = (y0 - y) * v,
    by = (y1 - y) * v,
    az = (z0 - z) * w,
    bz = (z1 - z) * w
  const t = Math.max(0, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz))
  return Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz)) >= t ? t : Infinity
}
export function wall(world, x, y, z, dx, dy, dz, max = 110) {
  const u = 1 / (dx || 1e-9),
    v = 1 / (dy || 1e-9),
    w = 1 / (dz || 1e-9)
  let t = dy < 0 ? Math.min(max, -y * v) : max
  for (const b of world.boxes) {
    if (b.h < y && dy >= 0) continue
    t = Math.min(t, ray(x, y, z, u, v, w, b.x0, 0, b.z0, b.x1, b.h, b.z1))
  }
  return t
}
export const DT = 1 / 60,
  DASH = 4
export const idle = () => ({
  forward: 0,
  right: 0,
  jump: false,
  slide: false,
  dash: false,
  aim: false,
  fire: false,
  reload: false,
})
export function move(p, c, world, dt = DT) {
  let sx = Math.sin(p.yaw),
    cz = Math.cos(p.yaw),
    ax = c.forward * sx + c.right * cz,
    az = c.right * sx - c.forward * cz
  const scale = Math.hypot(ax, az) || 1
  ax /= scale
  az /= scale
  const speed = (c.aim ? 5.1 : 9.4) * guns[p.gun].speed
  p.slide = Math.max(0, p.slide - dt)
  p.boost = Math.max(0, p.boost - dt)
  p.grace = p.ground ? 0.085 : p.grace - dt
  p.dash = Math.max(0, (p.dash || 0) - dt)
  if (c.dash && !p.dash) {
    p.dash = DASH
    p.slide = 0
    p.boost = 0.4
    p.vx = (ax || az ? ax : sx) * 24
    p.vz = (ax || az ? az : -cz) * 24
    if (!p.ground) p.vy = Math.max(2.2, p.vy)
  }
  if (c.slide && p.ground && !p.boost && !c.aim) {
    p.slide = 0.53
    p.boost = 1.24
    p.vx = (ax || az ? ax : sx) * 16.5
    p.vz = (ax || az ? az : -cz) * 16.5
  }
  if (c.jump && p.grace > 0 && p.vy <= 0) {
    p.vy = 10.2
    p.ground = false
    p.grace = 0
    p.slide = 0
  }
  const a = p.dash > DASH - 0.152 ? 0 : p.slide ? 0.036 : p.ground ? (ax || az ? 0.32 : 0.4) : 0.077
  const limit = !p.ground || p.slide ? Math.max(speed, Math.hypot(p.vx, p.vz) * 0.994) : speed
  p.vx += (ax * limit - p.vx) * a
  p.vz += (az * limit - p.vz) * a
  const near = world.near(p.x, p.z)
  p.x = clamp(p.x + p.vx * dt, -HALF + R, HALF - R)
  for (let b of near)
    if (b.h > p.y + 0.015 && overlap(p.x, p.z, b)) {
      p.x = p.x < b.x ? b.x0 - R : b.x1 + R
      p.vx = 0
    }
  p.z = clamp(p.z + p.vz * dt, -HALF + R, HALF - R)
  for (let b of near)
    if (b.h > p.y + 0.015 && overlap(p.x, p.z, b)) {
      p.z = p.z < b.z ? b.z0 - R : b.z1 + R
      p.vz = 0
    }
  let floor = 0
  for (let b of near) if (b.h <= p.y + 0.015 && overlap(p.x, p.z, b)) floor = Math.max(floor, b.h)
  p.vy -= 26 * dt
  p.y += p.vy * dt
  p.ground = p.y <= floor
  if (p.ground) {
    p.vy = 0
    p.y = floor
  }
}
