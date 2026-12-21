// A room is a versioned server checkpoint. Authenticated input mailboxes let
// any edge instance advance the same 60 Hz simulation, even across regions.
import { Match, CAP } from './sim.js'
import { requestOptions, pool, advance, validCode, welcome, roomCode } from './rooms.js'
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
function encode(m) {
  const { world, ...rest } = m
  rest.events = m.events.slice(-20)
  return JSON.stringify(rest)
}
function restore(state) {
  const data = JSON.parse(state)
  return Object.assign(new Match(data.opts), data)
}
const missing = () => json({ error: 'Room not found or expired.' }, 404)
async function join(db, body, now) {
  const o = requestOptions(body),
    key = pool(o),
    ticket = crypto.randomUUID()
  if (o.kind === 'join' && !validCode(o.code)) return missing()
  // Expired rooms are removed in small batches even after an unclean disconnect.
  await db.batch([
    db
      .prepare('DELETE FROM inputs WHERE rowid IN (SELECT rowid FROM inputs WHERE updated < ? LIMIT 64)')
      .bind(now - 60000),
    db
      .prepare('DELETE FROM matches WHERE rowid IN (SELECT rowid FROM matches WHERE touched < ? LIMIT 32)')
      .bind(now - 60000),
  ])
  for (let i = 0; i < 5; i++) {
    let row
    if (o.kind === 'join') {
      row = await db
        .prepare('SELECT * FROM matches WHERE code=? AND touched>?')
        .bind(o.code, now - 20000)
        .first()
      if (!row) return missing()
    } else if (key) {
      row = await db
        .prepare('SELECT * FROM matches WHERE pool=? AND touched>? AND seats<? ORDER BY seats DESC LIMIT 1')
        .bind(key, now - 10000, CAP)
        .first()
    }
    let m = row ? restore(row.state) : new Match(o),
      id = m.add(o.name, o.gun)
    if (!id) return json({ error: 'This room is full.' }, 409)
    m.fill()
    const code = row?.code || roomCode(),
      state = encode(m)
    // The ticket insert depends on the success of the version check in the
    // immediately preceding statement, all inside one atomic D1 batch.
    const result = await db.batch([
      row
        ? db
            .prepare(
              'UPDATE matches SET state=?, seats=seats+1, revision=revision+1 WHERE code=? AND revision=?',
            )
            .bind(state, code, row.revision)
        : db.prepare('INSERT OR IGNORE INTO matches VALUES (?,?,1,?,1,?)').bind(code, key, now, state),
      db.prepare("INSERT INTO inputs SELECT ?,?,?,?,'[]' WHERE changes()=1").bind(ticket, code, id, now),
    ])
    if (result[1].meta.changes) return json({ ...welcome(m, id, code), ticket })
  }
  return json({ error: 'The room is busy. Try again.' }, 409)
}
async function exchange(db, b, now, leave) {
  if (!validCode(b.code) || typeof b.ticket !== 'string' || b.ticket.length !== 36) return missing()
  const frames = Array.isArray(b.frames) ? b.frames.slice(-22) : []
  let [, read, input] = await db.batch([
    db
      .prepare('UPDATE inputs SET frames=?, updated=? WHERE ticket=? AND code=? AND updated<=? AND updated>0')
      .bind(JSON.stringify(frames), leave ? 0 : now, b.ticket, b.code, now),
    db
      .prepare(
        'SELECT * FROM matches WHERE code=? AND EXISTS (SELECT 1 FROM inputs WHERE ticket=? AND code=?)',
      )
      .bind(b.code, b.ticket, b.code),
    db
      .prepare('SELECT player,frames,updated,ticket=? AS mine FROM inputs WHERE code=? AND updated>?')
      .bind(b.ticket, b.code, now - 15000),
  ])
  let row = read.results[0]
  if (!row || now - row.touched > 20000) return leave ? json({ ok: true }) : missing()
  const mine = input.results.find((i) => i.mine)
  if (!mine && !leave) return missing()
  for (let i = 0; i < 2; i++) {
    const m = restore(row.state)
    if (!leave && !m.players.some((p) => p.id === mine.player)) return missing()
    if (now - row.touched < 42 && !leave) return json(m.snapshot())
    for (let p of m.players.slice())
      if (!p.bot) {
        const record = input.results.find((c) => c.player === p.id)
        if (!record) {
          m.remove(p.id)
          continue
        }
        p.lag = 6
        m.input(p.id, JSON.parse(record.frames))
      }
    const seats = m.players.filter((p) => !p.bot).length
    let stamp = Math.max(now - 500, row.touched)
    stamp += advance(m, now - stamp)
    let changed = seats
      ? await db
          .prepare(
            'UPDATE matches SET state=?, seats=?, touched=?, revision=revision+1 WHERE code=? AND revision=?',
          )
          .bind(encode(m), seats, stamp, b.code, row.revision)
          .run()
      : await db.prepare('DELETE FROM matches WHERE code=? AND revision=?').bind(b.code, row.revision).run()
    if (changed.meta.changes) return json(leave ? { ok: true } : m.snapshot())
    row = await db.prepare('SELECT * FROM matches WHERE code=?').bind(b.code).first()
    if (!row) return missing()
    if (!leave) return json(restore(row.state).snapshot())
    input = await db
      .prepare('SELECT player,frames,updated FROM inputs WHERE code=? AND updated>?')
      .bind(b.code, now - 15000)
      .all()
  }
  return json({ ok: true })
}
export async function api(req, db) {
  const route = new URL(req.url).pathname
  if (route === '/api/ping') return json({ transport: 'edge' })
  if (req.method !== 'POST' || !req.headers.get('Content-Type')?.startsWith('application/json'))
    return json({ error: 'Invalid request.' }, 400)
  if (Number(req.headers.get('Content-Length')) > 8192) return json({ error: 'Request too large.' }, 413)
  const raw = await req.text()
  if (raw.length > 8192) return json({ error: 'Request too large.' }, 413)
  let body
  try {
    body = JSON.parse(raw)
  } catch {}
  if (!body || typeof body !== 'object') return json({ error: 'Invalid request.' }, 400)
  if (route === '/api/join') return join(db, body, Date.now())
  if (route === '/api/tick' || route === '/api/leave')
    return exchange(db, body, Date.now(), route === '/api/leave')
  return missing()
}
