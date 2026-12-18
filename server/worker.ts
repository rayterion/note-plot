// Ponto de entrada na Cloudflare. A página do celular sai dos arquivos estáticos (binding ASSETS);
// só /api/* chega aqui (wrangler.toml: run_worker_first). O token vem de um segredo do Worker.

import { createHandler } from './handler'
import { D1SyncStore, type D1Like } from './d1Store'

interface Env {
  DB: D1Like
  /** `wrangler secret put TOKEN` */
  TOKEN: string
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/api/')) return new Response('Não encontrado', { status: 404 })
    const handle = createHandler({
      store: new D1SyncStore(env.DB),
      token: env.TOKEN ?? '',
      now: () => new Date()
    })
    return handle(request)
  }
}
