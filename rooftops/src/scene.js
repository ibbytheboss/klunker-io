import { Batch } from './gl.js'
import { lcg, worlds, guns, clamp } from './world.js'
const metal = 0x1e2037,
  black = 0x101225,
  gray = 0x606482,
  yellow = 0xffc22c,
  pink = 0xff267e,
  cyan = 0x30f1ff,
  white = 0xe7eaff
function paint(w, h) {
  let c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')
}
function atlas(day) {
  const ctx = paint(512, 2048)
  const text = day
    ? [
        'PORT  //  07',
        'TRANSIT',
        'FREIGHT',
        'RUSH',
        'A',
        'B',
        'NO STEP',
        'CAUTION',
        '>>>',
        'SOUTH',
        'NORTH',
        '07',
        'KL',
        'KAI',
        'JET',
        'SKY',
      ]
    : [
        'NEON  夜市',
        'TOKYO',
        'ラーメン',
        'ARCADE',
        'A',
        'B',
        'NO STEP',
        'CAUTION',
        '>>>',
        '夜   市',
        '電   気',
        '夜 市',
        'KL',
        'KAI',
        '寿 司',
        '24 / 7',
      ]
  text.forEach((t, i) => {
    ctx.save()
    ctx.translate(256, i * 128 + 66)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.font = '1000 108px Arial, sans-serif'
    ctx.scale(463 / ctx.measureText(t).width, 1)
    ctx.fillStyle = 'white'
    ctx.fillText(t, 0, 0)
    ctx.restore()
  })
  return ctx.canvas
}
function ground(world) {
  const ctx = paint(768, 768),
    scale = 768 / 52
  ctx.scale(scale, scale)
  ctx.translate(26, 26)
  ctx.fillStyle = world.sky ? '#583d44' : '#171934'
  ctx.fillRect(-26, -26, 52, 52)
  for (let b of world.boxes) {
    ctx.fillStyle = 'rgba(9,7,23,.8)'
    ctx.shadowBlur = 16
    ctx.shadowColor = '#070519'
    ctx.fillRect(b.x0 - 0.15, b.z0 - 0.15, b.w + 0.3, b.d + 0.3)
    ctx.shadowBlur = 0
    if (b.kind === 'edge' || b.kind === 'vent') continue
    ctx.globalCompositeOperation = 'lighter'
    const glow = (x, z, size, alpha) => {
      let g = ctx.createRadialGradient(x, z, 0, x, z, size)
      const color = b.tone === 1 ? world.accent : world.accent2
      g.addColorStop(0, '#' + color.toString(16).padStart(6, '0'))
      g.addColorStop(1, '#000000')
      ctx.globalAlpha = alpha
      ctx.fillStyle = g
      ctx.fillRect(x - size, z - size, size * 2, size * 2)
    }
    const shop = b.kind === 'shop' || b.kind === 'pillar'
    for (let s of [-1, 1]) glow(b.x, b.z + (b.d * s) / 2, shop ? 6.5 : 2, shop ? 0.32 : 0.105)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  return ctx.canvas
}
export function arena(renderer, index) {
  const w = worlds[index],
    g = new Batch(90000),
    box = g.box.bind(g),
    rand = lcg(800)
  const day = w.sky,
    base = day ? 0x665869 : 0x272944,
    wall = day ? 0x99695c : 0x414060
  for (let b of w.boxes) {
    let { x, z, w: width, h, d, kind, tone } = b
    const accent = tone === 1 ? w.accent : w.accent2
    const col = tone === 0 ? gray : tone === 1 ? (day ? 0xc77239 : 0x344c81) : day ? 0x467489 : 0x864169
    g.push(x, 0, z)
    if (kind === 'shop') {
      box(0, h / 2, 0, width, h, d, wall)
      box(0, h - 0.55, 0, width + 0.17, 0.84, d + 0.17, black)
      box(0, h - 0.1, 0, width + 0.39, 0.15, d + 0.39, metal)
      box(0, h - 0.19, 0, width + 0.31, 0.04, d + 0.31, accent, 1)
      for (let i = 0; i < 4; i++) {
        let a = i % 2 ? d : width,
          l = (i % 2 ? width : d) / 2
        g.push(0, 0, 0, (i * Math.PI) / 2)
        let k = day ? (tone + i) % 4 : (tone + i + (x > 0 ? 1 : 0)) % 4
        g.sign(0, h - 0.59, l + 0.094, Math.min(4, a * 0.78), 0.68, accent, k)
        box(0, 1.44, l + 0.02, a * 0.76, 2.88, 0.065, base)
        if (i % 2) {
          for (let j = 0; j < 8; j++) box(0, 0.33 + j * 0.32, l + 0.058, a * 0.74, 0.036, 0.04, metal)
          g.sign(0, 1.5, l + 0.09, 1.25, 1.33, white, tone === 1 ? 4 : 5)
        } else {
          box(0, 1.72, l + 0.06, a * 0.68, 1.6, 0.04, 0x251833, 1)
          for (let j = -2; j <= 2; j++) {
            box(j * a * 0.14, 1.72, l + 0.09, 0.062, 1.65, 0.055, gray)
            box(j * a * 0.14, 2.31, l + 0.079, a * 0.113, 0.067, 0.04, accent, 1)
          }
          box(0, 0.92, l + 0.09, a * 0.77, 0.13, 0.11, accent, 1)
        }
        for (let j of [-1, 1]) {
          box(j * (a * 0.5 - 0.16), h * 0.39, l, 0.25, h * 0.78, 0.21, metal)
          box(j * (a * 0.5 - 0.16), 1.5, l + 0.11, 0.044, 2.4, 0.02, accent, 1)
        }
        g.pop()
      }
      box(0.52, h + 0.39, 0, 2.25, 0.78, 1.64, gray)
      for (let j = 0; j < 4; j++) box(0.52, h + 0.18 + j * 0.14, 0.83, 1.8, 0.072, 0.1, metal)
      box(-1, h + 1.52, 0, 0.07, 3.04, 0.09, black)
      box(-1, h + 3.04, 0, 0.12, 0.12, 0.12, pink, 1)
    } else if (kind === 'crate') {
      box(0, h / 2, 0, width, h, d, col)
      for (let i = 0; i < 4; i++) {
        g.push(0, 0, 0, (i * Math.PI) / 2)
        let a = i % 2 ? d : width,
          l = (i % 2 ? width : d) / 2
        for (let j = 0; j < 6; j++) box(a * (j - 2.5) * 0.135, h * 0.5, l, 0.068, h - 0.15, 0.09, base)
        box(-a * 0.5 + 0.12, h * 0.5, l, 0.2, h, 0.12, metal)
        box(a * 0.5 - 0.12, h * 0.5, l, 0.2, h, 0.12, metal)
        box(-a * 0.23, h * 0.7, l + 0.061, a * 0.28, 0.41, 0.03, black)
        g.sign(-a * 0.23, h * 0.7, l + 0.084, a * 0.24, 0.29, yellow, 8)
        box(a * 0.3, 0.28, l + 0.06, 0.4, 0.13, 0.02, white)
        g.pop()
      }
      for (let y of [0.08, h - 0.068]) box(0, y, 0, width + 0.16, 0.16, d + 0.16, metal)
      box(0, h - 0.18, 0, width + 0.089, 0.045, d + 0.089, tone ? accent : yellow, 1)
    } else if (kind === 'pillar') {
      box(0, h / 2, 0, width, h, d, 0x502258)
      box(0, h * 0.5, 0, width - 0.23, h + 0.1, d + 0.05, black)
      for (let s of [-1, 1]) {
        g.push(0, 0, 0, s > 0 ? 0 : Math.PI)
        box(0, 2.65, d * 0.5 + 0.05, 1, 3.6, 0.05, 0x9a1060)
        g.sign(0, 3.45, d * 0.5 + 0.09, 0.84, 1.42, white, 11)
        g.sign(0, 1.92, d * 0.5 + 0.09, 0.84, 1.35, yellow, 8)
        for (let j of [-1, 1]) box(j * 0.68, h / 2, d * 0.5 + 0.07, 0.071, h, 0.09, pink, 1)
        g.pop()
      }
      box(0, h + 0.23, 0, 2, 0.56, d + 0.4, metal)
    } else if (kind === 'vent') {
      box(0, h / 2, 0, width, h, d, base)
      for (let i = 0; i < 4; i++) {
        g.push(0, 0, 0, (i * Math.PI) / 2)
        let a = i % 2 ? d : width,
          l = (i % 2 ? width : d) / 2
        for (let j = 0; j < 5; j++) box(0, ((j + 1) * h) / 6, l, a - 0.35, 0.095, 0.12, gray)
        box(a * 0.34, h * 0.75, l + 0.08, 0.19, 0.076, 0.04, cyan, 1)
        g.pop()
      }
      box(0, h - 0.073, 0, width + 0.09, 0.17, d + 0.09, gray)
    } else {
      box(0, h * 0.5, 0, width, h, d, base)
      box(0, h - 0.14, 0, width + 0.05, 0.042, d + 0.05, w.accent, 1)
      box(0, h, 0, width + 0.12, 0.12, d + 0.12, metal)
    }
    g.pop()
  }
  for (let j = 0; j < 4; j++) {
    g.push(0, 0, 0, (j * Math.PI) / 2)
    for (let x = -21; x <= 21; x += 3) {
      box(x, 0.014, 21, 2.6, 0.016, 0.08, 0xd6c7af)
      box(x, 0.016, 9.1, 1.24, 0.019, 0.079, 0xc79f51)
      box(x, 0.66, 22.92, 0.28, 1.44, 0.23, metal)
    }
    box(0, 0.011, 21.3, 46, 0.018, 0.085, yellow)
    for (let x of [-6, 6]) box(x, 0.01, 0, 0.078, 0.016, 19, 0x837b9c)
    // Roof silhouettes, hanging cables and towers are outside the play boundary.
    for (let i = -4; i <= 4; i++) {
      let x = i * 10,
        z = -(33 + rand() * 15),
        h = 1.2 + rand() * 16
      if (i % 3 !== 0) {
        box(x, h / 2 - 6, z, 5 + rand() * 3, h + 12, 9, rand() > 0.5 ? metal : base, 4)
        box(x, h + 0.075, z, 7.5, 0.23, 9.12, metal)
        box(x + 2, h + 1.3, z, 2.7, 3, 4, black)
        box(x + 2, h + 3.7, z, 0.1, 4, 0.1, black)
        box(x + 2, h + 5.7, z, 0.16, 0.2, 0.16, pink, 1)
        box(x, h - 2, z + 4.62, 6.9, 0.17, 0.11, i % 2 ? cyan : pink, 1)
        for (let j of [-1, 1]) box(x + 2.45 * j, h * 0.5, z + 4.54, 0.11, h, 0.1, gray)
        box(x, h - 0.32, z + 4.55, 6.98, 0.42, 0.1, black)
      }
      if (i % 2 === 1 || i === -1) {
        let tint = i < 0 ? w.accent2 : w.accent
        box(x, 5, -26, 5.8, 2.63, 0.32, black)
        box(x, 3, -26, 0.35, 6, 0.24, metal)
        g.sign(x, 5, -25.82, 5.16, 2, tint, day ? 2 : (i + j + 4) % 4)
        for (let s of [-1, 1]) box(x, 5 + s * 1.29, -25.82, 5.8, 0.07, 0.04, tint, 1)
      }
    }
    for (let x of [-19, 7]) {
      box(x, 5, -24, 0.27, 12, 0.27, metal)
      box(x, 10, -24, 0.2, 0.22, 2.6, metal)
    }
    for (let z of [-25, -24, -23]) {
      let ly = 10
      for (let i = 1; i <= 12; i++) {
        let y = 10 - Math.sin((i * Math.PI) / 12) * (1.1 + (z + 25) * 0.85)
        g.beam([-19 + ((i - 1) * 26) / 12, ly, z], [-19 + (i * 26) / 12, y, z], 0.054, black, 0)
        ly = y
      }
    }
    g.pop()
  }
  if (!day) {
    box(0, 5.38, 0, 8, 0.49, 2.64, 0x790e45)
    box(0, 5.65, 0, 8.5, 0.19, 2.95, metal)
    box(0, 5.22, 0, 8.11, 0.092, 2.82, pink, 1)
    box(0, 4.51, 0, 6, 0.23, 1.93, 0xa12354)
    for (let s of [-1, 1]) {
      g.push(0, 0, 0, s === 1 ? 0 : Math.PI)
      box(0, 5.1, 1.48, 2.7, 1, 0.13, black)
      g.sign(0, 5.1, 1.56, 2.37, 0.85, yellow, 9)
      g.pop()
    }
  } else {
    for (let z of [-29, 29]) {
      box(3, 8, z, 1, 16, 1, yellow)
      box(0, 15, z, 26, 0.7, 1, yellow)
      for (let j = -12; j < 11; j += 2) g.beam([j, 15, z], [j + 1, 16, z], 0.18, yellow)
      box(0, 16, z, 26, 0.18, 0.18, yellow)
      box(-9, 12, z, 0.14, 6, 0.14, metal)
      box(-9, 9, z, 1, 1, 1, black)
    }
  }
  box(0, -0.17, 0, 46, 0.34, 46, day ? 0x896959 : 0x464364, -1)
  renderer.setWorld(g, index, atlas(day), ground(w))
}
export function runner(g, p, friend, t) {
  const c = friend ? cyan : p.shield > 0 ? 0xfff1ae : 0xff493f,
    ink = 0x141327
  g.push(p.x, p.y, p.z, -p.yaw)
  const crouch = p.slide > 0,
    step = Math.sin(t * 16 + p.id) * clamp(Math.hypot(p.vx, p.vz) * 0.075, 0, 0.8)
  g.box(0, 0.026, 0, 0.83, 0.016, 0.66, black, 3)
  for (let i of [-1, 1]) {
    g.push(0.146 * i, crouch ? 0.24 : 0.8, 0, 0, crouch ? 1.1 : i * step)
    g.box(0, -0.25, 0, 0.231, 0.49, 0.28, ink, 2)
    g.box(0, -0.53, 0, 0.21, 0.37, 0.212, metal)
    g.box(0, -0.48, -0.112, 0.21, 0.16, 0.06, gray, 2)
    g.box(0, -0.71, -0.041, 0.235, 0.171, 0.35, ink)
    g.pop()
  }
  g.push(0, crouch ? 0.24 : 0.84, 0, -0.21, -0.11)
  g.box(0, 0.26, 0, 0.587, 0.615, 0.389, c, 1)
  g.box(0, 0.24, -0.18, 0.452, 0.527, 0.166, ink, 2)
  g.box(0, 0.05, 0, 0.633, 0.129, 0.414, metal)
  g.box(0, 0.39, 0.23, 0.4, 0.48, 0.16, ink)
  g.box(0, 0.5, 0.304, 0.34, 0.1, 0.043, c, 1)
  for (let s of [-1, 1]) {
    g.push(0.352 * s, 0.43, 0, s === 1 ? 0.34 : -0.58, 0.6 + p.pitch * 0.5)
    g.box(0, -0.092, 0, 0.217, 0.324, 0.285, c, 1)
    g.box(0, -0.222, -0.16, 0.181, 0.19, 0.445, ink, 2)
    g.pop()
  }
  g.push(0.13, 0.45, -0.47, 0.21, p.pitch)
  g.box(0, 0, 0, 0.17, 0.184, 0.725, metal, 2)
  g.box(0, 0, -0.43, 0.09, 0.117, 0.227, black)
  g.box(0, 0, -0.55, 0.07, 0.071, 0.03, yellow, 1)
  g.pop()
  g.push(0, 0.781, 0, 0.21, p.pitch)
  g.box(0, 0, 0, 0.518, 0.484, 0.467, c, 1)
  g.box(0, 0.193, 0, 0.442, 0.139, 0.462, c, 1)
  g.box(0, 0.012, -0.178, 0.44, 0.415, 0.245, ink, 2)
  for (let s of [-1, 1]) {
    g.push(0.104 * s, 0.06, -0.31, 0, 0, 0.251 * s)
    g.box(0, 0, 0, 0.156, 0.06, 0.03, yellow, 1)
    g.pop()
  }
  g.pop()
  g.pop()
  g.pop()
}
export function weapon(g, num, aim, kick, t, load, slide, walking, sway) {
  if (num === 2 && aim > 0.78) return
  const c = guns[num].tint,
    steel = 0x353451,
    ink = 0x131321
  const box = (x, y, z, w, h, d, col, mat = 2) => g.box(x, y, z, w, h, d, col, mat)
  const bob = Math.sin(t) * 0.013 * walking * (1 - aim)
  const raise = Math.sin(load * Math.PI),
    v = 1 - aim
  const len = [0.53, 0.42, 0.76, 0.6][num]
  g.push(
    0.22 * v + bob + raise * 0.095 + sway[0],
    -0.229 * v - 0.122 * aim + Math.abs(bob) * 0.66 - 0.109 * raise + kick * 0.38 - slide * 0.037 + sway[1],
    -0.404 + kick * 1.8 + 0.086 * aim + raise * 0.095,
    0.068 * v + raise * 0.24,
    kick * 1.92 + raise * 0.71,
    -raise * 0.64 - 0.054 * v - slide * 0.28,
  )
  // Barrel, vented muzzle brake, handguard, bolt and top rail
  box(0, 0, -len - 0.087, 0.055, 0.06, 0.29, ink)
  box(0, 0, -len - 0.242, 0.081, 0.082, 0.133, steel)
  for (let i = 0; i < 3; i++) box(0, 0, -len - 0.197 - 0.037 * i, 0.083, 0.084, 0.013, ink)
  box(0, 0, -len - 0.3, 0.084, 0.084, 0.012, c, 1)
  box(0, 0.003, -len / 2, 0.111, 0.118, len, ink)
  box(0, 0.036, -len * 0.54, 0.12, 0.061, len * 0.76, c)
  box(0, 0.071, -len * 0.51, 0.086, 0.022, len * 0.91, steel)
  for (let i = 0; i < 9; i++) {
    box(0, 0.085, -len * 0.35 - i * 0.039, 0.089, 0.013, 0.02, ink)
    if (i < 5) box(0, 0.03, -len + 0.075 + i * 0.036, 0.122, 0.021, 0.022, ink)
  }
  box(0, 0.008, 0.014, 0.134, 0.153, 0.384, steel)
  box(0, 0.066, 0.048, 0.143, 0.058, 0.282, c)
  box(0, 0.026, 0.164, 0.142, 0.085, 0.11, ink)
  box(0, 0.05, 0.223, 0.098, 0.041, 0.013, c)
  box(0, -0.004, 0.229, 0.096, 0.024, 0.015, metal)
  box(0, -0.052, 0.139, 0.135, 0.026, 0.147, ink)
  box(-0.072, 0.015, -0.016, 0.025, 0.044, 0.164, ink)
  box(-0.086, 0.012, -0.022, 0.006, 0.01, 0.086, cyan, 1)
  for (let j = 0; j < 3; j++) {
    g.push(-0.073, 0, 0.079 - j * 0.042, 0, -0.42)
    box(0, 0, 0, 0.013, 0.075, 0.019, c)
    g.pop()
  }
  box(0, 0.087, -0.05, 0.124, 0.031, 0.276, ink)
  if (num === 2) {
    box(0, 0.167, -0.052, 0.132, 0.125, 0.431, ink)
    for (let j of [-0.253, 0.144]) box(0, 0.167, j, 0.153, 0.155, 0.097, steel)
    box(0, 0.167, 0.195, 0.128, 0.128, 0.009, 0x501a92, 1)
    box(0, 0.17, 0.155, 0.158, 0.16, 0.013, c)
  } else {
    const h = num === 1 ? 0.052 : 0.081
    for (let s of [-1, 1]) box(0.046 * s, 0.1 + h / 2, -0.03, 0.011, h, 0.057, ink)
    box(0, 0.103 + h, -0.03, 0.096, 0.011, 0.057, ink)
    box(0, 0.095, -0.03, 0.111, 0.013, 0.069, gray)
    box(0, 0.113, -len, 0.009, 0.043, 0.016, c, 1)
  }
  if (num === 3) {
    box(0, -0.047, -len - 0.086, 0.067, 0.058, 0.237, steel)
    for (let i = 0; i < 4; i++) box(-0.082, 0.015, 0.097 - i * 0.046, 0.025, 0.102, 0.034, 0xee4525)
  }
  g.push(0, -0.112 - raise * 0.25, -0.128, 0, 0.274)
  box(0, -0.09, 0, 0.091, 0.295, 0.128, ink)
  box(0, -0.13, 0, 0.094, 0.031, 0.131, c)
  g.pop()
  // Supporting sleeve, cuff, palm and knuckles
  g.push(-0.132, -0.22 - raise * 0.16, -len * 0.74 + 0.092, 0, -0.67, -0.55)
  box(0, -0.067, 0.06, 0.141, 0.28, 0.162, c)
  box(0, 0.032, 0.05, 0.155, 0.074, 0.164, ink)
  box(0, 0.088, 0, 0.126, 0.127, 0.168, metal)
  g.pop()
  box(-0.051, -0.062, -len * 0.74, 0.116, 0.121, 0.175, ink)
  for (let i = 0; i < 4; i++) box(-0.077, -0.021, -len * 0.74 + 0.067 - i * 0.046, 0.056, 0.073, 0.039, steel)
  if (kick > 0.015 && load === 0) {
    g.push(0, 0, -len - 0.384, 0, 0, t)
    box(0, 0, 0, 0.094, 0.091, 0.21, 0xfff9b5, 1)
    for (let i = 0; i < 4; i++) {
      g.push(0, 0, 0, 0, 0, i * 0.78)
      box(0, 0, 0, 0.032, 0.16 + Math.random() * 0.13, 0.05, 0xffc141, 1)
      g.pop()
    }
    g.pop()
  }
  g.pop()
}
