import { build } from 'esbuild'
import { readFile, writeFile, readdir, mkdir, cp } from 'node:fs/promises'
const out = 'dist/server'
await mkdir(out, { recursive: true })
try {
  await cp('.openai', 'dist/.openai', { recursive: true })
} catch (e) {
  if (e.code !== 'ENOENT') throw e
}
await cp('drizzle', 'dist/drizzle', { recursive: true })
const mime = {
  css: 'text/css',
  html: 'text/html',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  webp: 'image/webp',
}
const assets = {}
for (let f of await readdir('public')) {
  const path = f === 'index.html' ? '/' : '/' + f
  assets[path] = [mime[f.split('.').pop()], (await readFile('public/' + f)).toString('base64')]
}
const client = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  write: false,
  target: 'es2022',
})
assets['/src/main.js'] = ['text/javascript', Buffer.from(client.outputFiles[0].contents).toString('base64')]
const worker = await build({
  stdin: {
    contents: `
  import {api} from './src/edge.js'
  const assets=${JSON.stringify(assets)}
  export default {
    async fetch(req,env){
      const pathname=new URL(req.url).pathname
      if(pathname.startsWith('/api/'))return api(req,env.DB)
      let asset=assets[pathname]
      if(!asset)return new Response('Not found',{status:404})
      const data=Uint8Array.from(atob(asset[1]),ch=>ch.charCodeAt(0))
      return new Response(req.method==='HEAD'?null:data,{headers:{
        'Content-Type':asset[0],'Cache-Control':/webp|woff2/.test(asset[0])?'public, max-age=86400':'no-cache',
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'
      }})
    }
  }`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  minify: true,
  write: false,
  target: 'es2022',
})
await writeFile(out + '/index.js', worker.outputFiles[0].contents)
const built = await import('../dist/server/index.js')
for (let path of Object.keys(assets)) {
  const r = await built.default.fetch(new Request('https://localhost' + path))
  if (r.status !== 200 || !(await r.arrayBuffer()).byteLength) throw Error('Missing asset ' + path)
}
console.log('Verified', Object.keys(assets).length, 'assets and Worker entry point')
