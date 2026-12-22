import { guns, modes, maps } from './world.js'
import { cleanName } from './sim.js'
import { Link, ping } from './net.js'
import { icons, icon, gunIcon } from './icons.js'
import { audio, click } from './audio.js'
import { Game, warmUp } from './game.js'

const $ = (id) => document.getElementById(id)
const dialog = $('dialog'),
  shade = $('shade')
function read(key) {
  try {
    return JSON.parse(localStorage.getItem('klunker:' + key)) || {}
  } catch {
    return {}
  }
}
function save(key, val) {
  try {
    localStorage.setItem('klunker:' + key, JSON.stringify(val))
  } catch {}
}
const prefs = {
  name: 'Guest' + Math.floor(1000 + Math.random() * 9000),
  map: 0,
  mode: 0,
  gun: 0,
  vol: 65,
  sensitivity: 100,
  fov: 86,
  scale: 'auto',
  fps: true,
  muted: false,
  difficulty: 1,
  bots: true,
  ...read('prefs'),
}
const career = { kills: 0, deaths: 0, heads: 0, rounds: 0, best: 0, ...read('career') }
let panel = '',
  game = null,
  link = null,
  timer
const params = new URLSearchParams(location.search)
const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
function update() {
  $('name').textContent = prefs.name
  $('weapon').textContent = guns[prefs.gun].name
  $('map').textContent = maps[prefs.map].name
  $('mode').textContent = modes[prefs.mode]
  $('thumb').src = '/map' + prefs.map + '.webp'
  $('gunpic').innerHTML = gunIcon(prefs.gun)
  const s = document.querySelector('[data-do=sound]')
  s.firstChild.innerHTML = icon(prefs.muted ? 'mute' : 'sound')
  s.title = prefs.muted ? 'Enable sound' : 'Mute sound'
  s.setAttribute('aria-label', s.title)
  save('prefs', prefs)
}
function toast(msg) {
  $('toast').textContent = msg
  $('toast').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => ($('toast').hidden = true), 3300)
}
function hide() {
  shade.hidden = true
  panel = ''
  dialog.innerHTML = ''
}
function button(action, label, cls = 'secondary') {
  return `<button data-do="${action}" class="${cls}">${label}</button>`
}
const primary = (action, label) => button(action, label, 'gold')
const field = (label, input) => `<label class="field">${label}${input}</label>`
const range = (key, label, min, max) =>
  field(
    `<span>${label}<b id="${key}Val">${prefs[key]}</b></span>`,
    `<input type="range" min="${min}" max="${max}" value="${prefs[key]}" data-key="${key}">`,
  )
const check = (key, label) =>
  field(label, `<input type="checkbox" data-key="${key}" ${prefs[key] ? 'checked' : ''}>`)
function select(key, label, list) {
  return field(
    label,
    '<select data-key="' +
      key +
      '">' +
      Object.entries(list)
        .map(([k, v]) => `<option value="${k}" ${String(prefs[key]) === k ? 'selected' : ''}>${v}</option>`)
        .join('') +
      '</select>',
  )
}
function option(key, i, label) {
  return `<button class="option ${prefs[key] === i ? 'selected' : ''}" data-do="choose" data-key="${key}" data-value="${i}">${label}</button>`
}
function matchFields() {
  return `<h3>Arena</h3><div class="fields">${maps.map((m, i) => option('map', i, `<img src="/map${i}.webp">${m.name}`)).join('')}</div>
 <h3>Mode</h3><div class="fields">${modes.map((m, i) => option('mode', i, m + '<small>' + (i ? 'First team to 40' : 'First to 25') + '</small>')).join('')}</div>`
}
function modal(title, content, wide = false) {
  shade.hidden = false
  dialog.classList.toggle('wide', wide)
  dialog.innerHTML =
    '<button class="icon" data-do="back" aria-label="Close"><i data-icon="close"></i></button><h2 id="heading">' +
    title +
    '</h2>' +
    content
  icons()
  dialog.querySelector('input[type=text]')?.select()
}
function openPanel(key) {
  panel = key
  const difficulty = select('difficulty', 'Bot skill', ['Chill', 'Normal', 'Hard'])
  switch (key) {
    case 'name':
      modal(
        'Player name',
        '<input aria-label="Player name" type="text" autocomplete="off" id="nickname" maxlength="16" placeholder="Runner">' +
          primary('saveName', 'Save name'),
      )
      $('nickname').value = prefs.name
      $('nickname').select()
      break
    case 'settings':
      modal(
        'Settings',
        range('sensitivity', 'Aim sensitivity', 15, 250) +
          range('fov', 'Vertical field of view', 60, 105) +
          range('vol', 'Sound volume', 0, 100) +
          check('muted', 'Mute sound') +
          select('scale', 'Render resolution', {
            auto: 'Adaptive',
            1: 'Native',
            0.85: '85%',
            0.65: '65%',
            0.5: '50%',
          }) +
          check('fps', 'Show FPS and ping') +
          primary('back', 'Done'),
      )
      break
    case 'match':
      modal('Match setup', matchFields() + primary('back', 'Done'))
      break
    case 'host':
      modal(
        'Host game',
        matchFields() +
          check('bots', 'Fill open slots with bots') +
          (prefs.bots ? difficulty : '') +
          '<p>Invite up to seven friends with a room code.</p>' +
          primary('create', 'Create room'),
      )
      break
    case 'practice':
      modal('Practice', matchFields() + difficulty + primary('train', 'Play against bots'))
      break
    case 'join':
      modal(
        'Join game',
        '<p>Enter a six-character room code.</p><input type="text" aria-label="Room code" autocomplete="off" maxlength="6" id="code" placeholder="ABC123" style="text-transform:uppercase;letter-spacing:3px">' +
          primary('connect', 'Join room'),
      )
      $('code').value = (params.get('room') || '').slice(0, 6)
      $('code').select()
      break
    case 'loadout': {
      const chosen = guns[prefs.gun]
      modal(
        'Loadout',
        `<div class="weapons">${guns.map((g, i) => option('gun', i, gunIcon(i) + g.name + '<small>' + g.type + '</small>')).join('')}</div>
      <div class="stats"><div><b>${chosen.damage}${chosen.pellets ? ' × 9' : ''}</b><span>Damage</span></div><div><b>${Math.round(60 / chosen.delay)}</b><span>RPM</span></div><div><b>${chosen.clip}</b><span>Magazine</span></div></div>` +
          (game ? '<p>Your new weapon equips on respawn.</p>' : '') +
          primary('back', 'Equip ' + chosen.name),
        true,
      )
      break
    }
    case 'career': {
      const c = career
      modal(
        'Career',
        `<div class="stats">${Object.entries({
          Kills: c.kills,
          Deaths: c.deaths,
          'K/D': (c.kills / Math.max(1, c.deaths)).toFixed(2),
          Headshots: c.heads,
          'Best streak': c.best,
          Rounds: c.rounds,
        })
          .map(([key, v]) => '<div><b>' + v + '</b><span>' + key + '</span></div>')
          .join('')}</div>
        <p>Online match stats saved on this device. Practice is excluded.</p>` + primary('back', 'Done'),
      )
      break
    }
    case 'controls': {
      let bindings = {
        Move: 'W A S D',
        Aim: 'Mouse',
        Fire: 'LMB',
        'Aim down sights': 'RMB',
        Reload: 'R',
        'Jump / auto-hop': 'Space',
        Slide: 'Shift',
        'Directional dash': 'E',
        Scoreboard: 'Tab',
        'Copy room link': 'C',
        Menu: 'Esc',
      }
      modal(
        'Controls',
        touch
          ? '<p>Drag the left stick to move. Swipe on the right to look. Use the on-screen buttons to aim, fire, reload, slide, dash and jump.</p>'
          : '<div class="help">' +
              Object.entries(bindings)
                .map(
                  ([k, v]) =>
                    '<div>' +
                    k +
                    '</div><span>' +
                    v
                      .split(' ')
                      .map((i) => '<kbd>' + i + '</kbd>')
                      .join(' ') +
                    '</span>',
                )
                .join('') +
              '</div>' +
              '<p>Jump out of a slide to carry speed. Dash with E in the air or on the ground. Shots reveal your position on radar.</p>' +
              primary('back', 'Done'),
      )
      break
    }
    case 'pause':
      modal(
        game.code ? 'Match menu' : 'Practice menu',
        (game.code
          ? `<button class="invite" data-do="copy">Copy invite link <b>${game.code}</b><i data-icon="copy"></i></button>`
          : '') +
          primary('resume', 'Resume') +
          '<div class="pair">' +
          button('loadout', 'Loadout') +
          button('settings', 'Settings') +
          '</div>' +
          button('controls', 'Controls') +
          button('exit', 'Leave match') +
          (game.code ? '<p>Online matches continue while this menu is open.</p>' : ''),
      )
      break
    case 'waiting':
      modal('Connecting', '<p>Joining the arena…</p>' + button('exit', 'Cancel'))
      break
  }
}
function back() {
  if (panel === 'waiting') exit()
  else if (game && panel !== 'pause') openPanel('pause')
  else if (game) resume()
  else hide()
}
function capture() {
  if (!touch && !document.pointerLockElement) {
    try {
      $('arena')
        .requestPointerLock?.()
        ?.catch(() => {})
    } catch {}
  }
}
function pause() {
  if (!game || panel) return
  game.pause(true)
  $('touch').hidden = true
  if (document.pointerLockElement) document.exitPointerLock()
  openPanel('pause')
}
function resume() {
  hide()
  capture()
  game?.pause(false)
  $('touch').hidden = !touch
}
function exit(msg) {
  let current = game
  game = null
  link?.close()
  link = null
  current?.stop()
  $('touch').hidden = true
  if (document.pointerLockElement) document.exitPointerLock()
  hide()
  $('lobby').hidden = false
  if (msg) toast(msg)
}
async function start(kind) {
  let code = $('code')?.value.toUpperCase().trim()
  if (kind === 'join' && !/^[A-Z0-9]{6}$/.test(code)) return toast('Enter the six-character code.')
  if (link) return
  capture()
  openPanel('waiting')
  const current = (link = new Link((s) => game?.receive(s), exit))
  try {
    const data = await current.open({
      kind,
      code,
      name: prefs.name,
      gun: prefs.gun,
      map: prefs.map,
      mode: prefs.mode,
      bots: kind === 'host' ? prefs.bots : true,
      difficulty: kind === 'quick' ? 1 : prefs.difficulty,
    })
    if (current !== link) return
    game = new Game(data, current, prefs, {
      pause,
      copy,
      touch,
      toast,
      career,
      save: () => save('career', career),
    })
    hide()
    $('lobby').hidden = true
    $('touch').hidden = !touch
    game.start()
    if (kind === 'host')
      toast('Room ' + game.code + (touch ? ' • Open the menu to invite' : ' • Press C to copy invite'))
  } catch (e) {
    if (current === link) exit(e.message || 'Could not join the game.')
  }
}
async function copy() {
  if (!game?.code) return
  const url = new URL(location.href)
  url.search = '?room=' + game.code
  try {
    await navigator.clipboard.writeText(url.href)
    toast('Invite link copied · ' + game.code)
  } catch {
    toast('Share room code ' + game.code)
  }
}
function audioUpdate() {
  audio(prefs.muted ? 0 : prefs.vol / 100)
}
function action(key, el) {
  audioUpdate()
  click()
  switch (key) {
    case 'home':
    case 'back':
      return back()
    case 'play':
      return start('quick')
    case 'create':
      return start('host')
    case 'connect':
      return start('join')
    case 'train':
      return start('practice')
    case 'exit':
      return exit()
    case 'resume':
      return resume()
    case 'pause':
      return pause()
    case 'sound':
      prefs.muted = !prefs.muted
      audioUpdate()
      break
    case 'full':
      if (document.fullscreenElement) document.exitFullscreen()
      else if (document.documentElement.requestFullscreen)
        document.documentElement.requestFullscreen().catch(() => toast('Fullscreen unavailable.'))
      else toast('Fullscreen unavailable.')
      return
    case 'choose':
      prefs[el.dataset.key] = +el.dataset.value
      openPanel(panel)
      break
    case 'saveName':
      prefs.name = cleanName($('nickname').value)
      hide()
      break
    case 'copy':
      return copy()
    default:
      openPanel(key)
  }
  update()
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]')
  if (el) action(el.dataset.do, el)
  else if (e.target === shade) back()
})
dialog.addEventListener('input', (e) => {
  let input = e.target,
    key = input.dataset.key
  if (!key) return
  prefs[key] = input.type === 'checkbox' ? input.checked : key === 'scale' ? input.value : +input.value
  if ($(key + 'Val')) $(key + 'Val').textContent = prefs[key]
  if (key === 'bots') openPanel('host')
  audioUpdate()
  update()
})
document.addEventListener('keydown', (e) => {
  if (e.repeat) return
  if (e.key === 'Escape') {
    if (panel) back()
    else if (game) pause()
  } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
    if (panel === 'name') action('saveName')
    else if (panel === 'join') action('connect')
    else if (!panel && !game) action('play')
  }
  if (e.key === 'Tab' && panel) {
    let items = Array.from(dialog.querySelectorAll('button,input,select'))
    if (
      !items.includes(document.activeElement) ||
      (!e.shiftKey && document.activeElement === items.at(-1)) ||
      (e.shiftKey && document.activeElement === items[0])
    ) {
      e.preventDefault()
      items[e.shiftKey ? items.length - 1 : 0].focus()
    }
  }
})
window.addEventListener('pagehide', () => link?.close())
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && game && !panel) pause()
})
window.addEventListener('blur', pause)
document.addEventListener('contextmenu', (e) => {
  if (game) e.preventDefault()
})
for (let i = 0; i < 26; i++) {
  let spark = document.createElement('span')
  spark.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 85 + 14}%;animation-delay:-${Math.random() * 12}s;animation-duration:${5 + Math.random() * 8}s`
  $('sparks').append(spark)
}
async function probeStatus() {
  if (game) return
  try {
    let ms = await ping()
    $('ping').textContent = ms + ' ms'
    $('ping').parentElement.classList.remove('off')
  } catch {
    $('ping').textContent = 'Offline'
    $('ping').parentElement.classList.add('off')
  }
}
icons()
update()
probeStatus()
setInterval(probeStatus, 20000)
if (params.has('room')) openPanel('join')
// Compile once while idle to reduce the time between joining and taking control.
function prepare() {
  if (game || link) return
  try {
    warmUp(prefs.map)
  } catch {
    /* Start reports an actionable error on unsupported devices. */
  }
}
if ('requestIdleCallback' in window) requestIdleCallback(prepare, { timeout: 3000 })
else setTimeout(prepare, 1200)
