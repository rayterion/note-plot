// O mesmo servidor da Cloudflare, rodando no computador: a página do celular (dist-mobile) e a API
// numa porta só, com o handler de verdade e um armazenamento na memória (ou SQLite, se passado).
// Serve para os testes de ponta a ponta e para experimentar o app antes de publicar.
//
// `npm run serve:local` sobe com um token de teste; nada aqui vai para a internet.

import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { createHandler } from './handler'
import { MemorySyncStore } from './memoryStore'
import type { SyncStore } from './store'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml'
}

export interface LocalServerOptions {
  /** Pasta com o app do celular (dist-mobile). */
  staticDir: string
  token: string
  store?: SyncStore
  /** 0 = qualquer porta livre. */
  port?: number
}

export interface LocalServer {
  url: string
  close: () => Promise<void>
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

export async function startLocalServer(options: LocalServerOptions): Promise<LocalServer> {
  const handle = createHandler({
    store: options.store ?? new MemorySyncStore(),
    token: options.token,
    now: () => new Date()
  })
  const root = resolve(options.staticDir)

  const server: Server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (url.pathname.startsWith('/api/')) {
        const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
        const response = await handle(
          new Request(url, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: hasBody ? new Uint8Array(await readBody(req)) : undefined
          })
        )
        res.writeHead(response.status, Object.fromEntries(response.headers))
        res.end(Buffer.from(await response.arrayBuffer()))
        return
      }
      // Só arquivos de dentro da pasta; `/` e caminhos sem arquivo caem no index.html (como o Worker).
      const wanted = normalize(join(root, decodeURIComponent(url.pathname)))
      const inside = wanted === root || wanted.startsWith(root + sep)
      const file =
        inside && existsSync(wanted) && statSync(wanted).isFile()
          ? wanted
          : join(root, 'index.html')
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache'
      })
      createReadStream(file).pipe(res)
    })().catch(() => {
      res.writeHead(500)
      res.end()
    })
  })

  await new Promise<void>((resolveListen) => server.listen(options.port ?? 0, resolveListen))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://localhost:${port}`,
    close: () => new Promise((resolveClose) => server.close(() => resolveClose()))
  }
}
