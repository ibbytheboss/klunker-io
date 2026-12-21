import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { WebSocketServer } from 'ws'
import { Lobby } from './src/rooms.js'
import { api } from './src/edge.js'
const useEdge = process.env.EDGE === '1'
const port = Number(process.env.PORT) || 3000
const lobby = new Lobby(),
  ws = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false })
const db = useEdge ? await (await import('./test/database.js')).database() : null
const types = {
  js: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  webp: 'image/webp',
}
const server = http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path.startsWith('/api/')) {
      if (useEdge) {
        const init = { method: req.method, headers: req.headers }
        if (req.method === 'POST') {
          init.body = req
          init.duplex = 'half'
        }
        const response = await api(new Request('http://localhost' + path, init), db)
        res.writeHead(response.status, Object.fromEntries(response.headers))
        return res.end(await response.text())
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end('{"transport":"socket"}')
    }
    let file = path === '/' ? 'public/index.html' : path.startsWith('/src/') ? path.slice(1) : 'public' + path
    if (!/^(public|src)\/[a-zA-Z0-9_-]+\.(css|js|html|svg|webp|woff2)$/.test(file)) {
      res.writeHead(404)
      return res.end()
    }
    const content = await readFile(new URL(file, import.meta.url))
    res.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)], 'Cache-Control': 'no-cache' })
    res.end(content)
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(e)
    res.writeHead(e.code === 'ENOENT' ? 404 : 500)
    res.end()
  }
})
server.on('upgrade', (req, socket, head) => {
  if (useEdge || req.url !== '/match') return socket.destroy()
  if (req.headers.origin) {
    let origin = URL.parse(req.headers.origin)
    if (!origin || origin.host !== req.headers.host) return socket.destroy()
  }
  ws.handleUpgrade(req, socket, head, (s) => {
    let start = performance.now(),
      last = start,
      joined = false,
      count = 0,
      alive = true,
      sent = 0
    let peer = {
      send: (data) => {
        if (s.readyState === 1 && s.bufferedAmount < 50000) s.send(data)
      },
    }
    s.on('message', (buf) => {
      let now = performance.now()
      if (now - last >= 1000) {
        count = 0
        last = now
      }
      if (++count > 100) return s.close(1008)
      let msg
      try {
        msg = JSON.parse(buf)
      } catch {
        return s.close(1003)
      }
      if (!msg || typeof msg !== 'object') return s.close(1003)
      if (!joined) {
        const data = lobby.connect(msg, peer)
        peer.send(JSON.stringify(data))
        if (data.error) return s.close()
        joined = true
      } else if (Number.isFinite(msg.ping)) peer.send(JSON.stringify({ pong: msg.ping }))
      else peer.input(msg)
    })
    const heartbeat = setInterval(() => {
      if (!alive || (!joined && performance.now() - start > 10000)) return s.terminate()
      alive = false
      sent = performance.now()
      s.ping()
    }, 4000)
    s.on('pong', () => {
      alive = true
      peer.latency?.(performance.now() - sent)
    })
    s.on('close', () => {
      clearInterval(heartbeat)
      peer.close?.()
    })
    s.on('error', () => s.terminate())
  })
})
if (!useEdge) setInterval(() => lobby.update(performance.now()), 8)
server.listen(port, '0.0.0.0', () =>
  console.log('Klunker.io listening on port', port, useEdge ? '(edge simulation)' : '(WebSocket)'),
)
