// O servidor de sincronização do celular: quatro rotas, um token, nada além disso.
//
// - GET/PUT /api/snapshot: o baralho cifrado (o computador envia, o celular baixa).
// - POST/GET /api/reviews: as revisões das duas pontas (união por id, só acrescenta).
// - GET /api/ping: confere a conexão e o token.
//
// A página do celular sai do mesmo endereço (arquivos estáticos), então não há CORS. O handler só
// conhece `Request`/`Response` e a interface `SyncStore`: roda no Worker da Cloudflare e nos testes.

import { isReview } from '../src/core/guards'
import type { Review } from '../src/core/model'
import type { SyncStore } from './store'

export const MAX_SNAPSHOT_CHARS = 8 * 1024 * 1024
export const MAX_REVIEWS_PER_POST = 1000
const DEFAULT_PAGE = 500
const MAX_PAGE = 1000

export interface HandlerOptions {
  store: SyncStore
  token: string
  now: () => Date
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }
  })

const fail = (status: number, message: string) => json({ error: message }, status)

/** Comparação em tempo constante, para o token não vazar pelo tempo de resposta. */
function sameToken(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(expected)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

function authorized(request: Request, token: string): boolean {
  if (token === '') return false
  const header = request.headers.get('authorization') ?? ''
  if (!header.startsWith('Bearer ')) return false
  return sameToken(header.slice('Bearer '.length), token)
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return JSON.parse(await request.text())
  } catch {
    return undefined
  }
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Inteiro >= 0 numa query; `undefined` quando ausente, `null` quando inválido. */
function intParam(url: URL, name: string, min: number): number | undefined | null {
  const raw = url.searchParams.get(name)
  if (raw === null) return undefined
  if (!/^\d+$/.test(raw)) return null
  const value = Number(raw)
  return value >= min ? value : null
}

export function createHandler({ store, token, now }: HandlerOptions) {
  async function route(request: Request, url: URL): Promise<Response> {
    const { method } = request
    const path = url.pathname

    if (path === '/api/ping') {
      return method === 'GET' ? json({ ok: true }) : fail(405, 'Método não permitido')
    }

    if (path === '/api/snapshot') {
      if (method === 'GET') {
        const snapshot = await store.getSnapshot()
        if (!snapshot) return fail(404, 'Nenhum baralho enviado ainda')
        const etag = `"${snapshot.fingerprint}"`
        if (request.headers.get('if-none-match') === etag) {
          return new Response(null, { status: 304, headers: { etag } })
        }
        return json(snapshot, 200, { etag })
      }
      if (method === 'PUT') {
        const text = await request.text()
        if (text.length > MAX_SNAPSHOT_CHARS + 1024) return fail(413, 'Baralho grande demais')
        let body: unknown
        try {
          body = JSON.parse(text)
        } catch {
          return fail(400, 'JSON inválido')
        }
        if (
          !isObj(body) ||
          typeof body.sealed !== 'string' ||
          !body.sealed.startsWith('np1$') ||
          typeof body.fingerprint !== 'string' ||
          body.fingerprint === ''
        ) {
          return fail(400, 'Esperado { sealed, fingerprint } com texto cifrado')
        }
        if (body.sealed.length > MAX_SNAPSHOT_CHARS) return fail(413, 'Baralho grande demais')
        await store.putSnapshot({
          sealed: body.sealed,
          fingerprint: body.fingerprint,
          updatedAt: now().toISOString()
        })
        return new Response(null, { status: 204 })
      }
      return fail(405, 'Método não permitido')
    }

    if (path === '/api/reviews') {
      if (method === 'POST') {
        const body = await readJson(request)
        if (!isObj(body) || !Array.isArray(body.reviews)) {
          return fail(400, 'Esperado { reviews: [...] }')
        }
        if (body.reviews.length > MAX_REVIEWS_PER_POST)
          return fail(413, 'Revisões demais de uma vez')
        if (!body.reviews.every(isReview)) return fail(400, 'Revisão inválida')
        const reviews: Review[] = body.reviews
        await store.addReviews(reviews)
        return json({ accepted: reviews.length })
      }
      if (method === 'GET') {
        const after = intParam(url, 'after', 0)
        const limit = intParam(url, 'limit', 1)
        if (after === null || limit === null) return fail(400, 'Parâmetro inválido')
        return json(await store.reviewsAfter(after ?? 0, Math.min(limit ?? DEFAULT_PAGE, MAX_PAGE)))
      }
      return fail(405, 'Método não permitido')
    }

    return fail(404, 'Rota desconhecida')
  }

  return async function handle(request: Request): Promise<Response> {
    if (!authorized(request, token)) return fail(401, 'Não autorizado')
    try {
      return await route(request, new URL(request.url))
    } catch {
      // Nada do erro interno vai para fora.
      return fail(500, 'Erro no servidor')
    }
  }
}
