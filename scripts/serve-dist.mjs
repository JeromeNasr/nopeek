// Serves dist/ the way the host does: files first, then the page rewrite, with vercel.json's headers.
// usage: node scripts/serve-dist.mjs [port]
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = fileURLToPath(new URL('..', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }

export function serveDist(port = 0, dir = join(root, 'dist')) {
  const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
  const zipped = new Map()
  const rx = (s) => new RegExp(`^${s}$`)
  const server = createServer((req, res) => {
    let path = '/'
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    } catch {
      return res.writeHead(400).end('bad address')
    }
    let file = normalize(join(dir, path))
    if (!file.startsWith(dir)) return res.writeHead(403).end()
    if (!existsSync(file) || statSync(file).isDirectory()) {
      const rw = path === '/' ? { destination: '/index.html' } : cfg.rewrites.find((r) => rx(r.source).test(path))
      file = rw ? join(dir, rw.destination) : null
    }
    const headers = {}
    for (const rule of cfg.headers) if (rx(rule.source).test(path)) for (const h of rule.headers) headers[h.key] = h.value
    if (!file) return res.writeHead(404, headers).end('not found')
    headers['Content-Type'] = TYPES[extname(file)] ?? 'application/octet-stream'
    let body = readFileSync(file)
    if (/\.(html|js|css|svg|webmanifest)$/.test(file) && /gzip/.test(req.headers['accept-encoding'] ?? '')) {
      headers['Content-Encoding'] = 'gzip'
      body = zipped.get(file) ?? gzipSync(body)
      zipped.set(file, body)
    }
    res.writeHead(200, headers).end(body)
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` })))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serveDist(Number(process.argv[2] || 5300)).then(({ url }) => console.log(`serving dist on ${url}`))
