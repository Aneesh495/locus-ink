import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {assert} from './ast.js'

const type = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8'}

export async function serve(port) {
  assert(Number.isInteger(port) && port >= 0 && port <= 65535, 'port', 'invalid loopback port')
  const root = new URL('../', import.meta.url)
  const server = createServer(async (request, response) => {
    try {
      const path = request.url?.split('?')[0]
      const target = path === '/' ? '/web/index.html' : path
      if (request.method !== 'GET' || !/^\/(?:web\/[a-z-]+\.(?:html|js|css)|src\/[a-z-]+\.js|models\/proposal\.json)$/.test(target)) {
        response.writeHead(404).end()
        return
      }
      const file = await readFile(fileURLToPath(new URL('.' + target, root)))
      response.writeHead(200, {
        'content-type': type[target.slice(target.lastIndexOf('.'))],
        'x-content-type-options': 'nosniff', 'cache-control': 'no-store',
        'content-security-policy': "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
      }).end(file)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  return server
}
