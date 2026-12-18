// Cliente HTTP do servidor de sincronização (server/). Usado pelo app do computador (Node) e pelo
// do celular (Safari): só `fetch`, sem nada específico de nenhum dos dois.

import { isReview } from '../core/guards'
import type { Review } from '../core/model'
import type { RemoteDeck, RemoteReviewPage, SyncRemote } from '../core/ports'
import { SyncError } from '../core/sync'

/** O pedaço de `fetch` que usamos; os testes passam o servidor de verdade por aqui. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface HttpSyncRemoteOptions {
  baseUrl: string
  token: string
  fetch?: FetchLike
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 20_000

/** http só vale para desenvolvimento local: o token e o baralho não andam em claro pela internet. */
function normalizeBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new SyncError('bad-response', 'Endereço do servidor inválido')
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new SyncError('bad-response', 'O endereço do servidor precisa começar com https://')
  }
  return trimmed
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export class HttpSyncRemote implements SyncRemote {
  private readonly base: string
  private readonly token: string
  private readonly doFetch: FetchLike
  private readonly timeoutMs: number

  constructor(options: HttpSyncRemoteOptions) {
    this.base = normalizeBase(options.baseUrl)
    this.token = options.token
    this.doFetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init))
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  }

  async ping(): Promise<void> {
    await this.request('GET', '/api/ping')
  }

  async getDeck(knownFingerprint?: string): Promise<RemoteDeck | 'unchanged' | null> {
    const response = await this.request(
      'GET',
      '/api/snapshot',
      undefined,
      knownFingerprint ? { 'if-none-match': `"${knownFingerprint}"` } : {},
      [304, 404]
    )
    if (response.status === 304) return 'unchanged'
    if (response.status === 404) return null
    const body = await this.json(response)
    if (
      !isObj(body) ||
      typeof body.sealed !== 'string' ||
      typeof body.fingerprint !== 'string' ||
      typeof body.updatedAt !== 'string'
    ) {
      throw new SyncError('bad-response', 'Resposta do servidor sem o baralho esperado')
    }
    return { sealed: body.sealed, fingerprint: body.fingerprint, updatedAt: body.updatedAt }
  }

  async putDeck(sealed: string, fingerprint: string): Promise<void> {
    await this.request('PUT', '/api/snapshot', { sealed, fingerprint })
  }

  async pushReviews(reviews: Review[]): Promise<void> {
    if (reviews.length === 0) return
    await this.request('POST', '/api/reviews', { reviews })
  }

  async pullReviews(after: number, limit?: number): Promise<RemoteReviewPage> {
    const query = new URLSearchParams({ after: String(after) })
    if (limit !== undefined) query.set('limit', String(limit))
    const body = await this.json(await this.request('GET', `/api/reviews?${query}`))
    if (
      !isObj(body) ||
      !Array.isArray(body.reviews) ||
      !body.reviews.every(isReview) ||
      typeof body.cursor !== 'number' ||
      typeof body.more !== 'boolean'
    ) {
      throw new SyncError('bad-response', 'Resposta do servidor sem as revisões esperadas')
    }
    return { reviews: body.reviews, cursor: body.cursor, more: body.more }
  }

  private async json(response: Response): Promise<unknown> {
    try {
      return JSON.parse(await response.text())
    } catch {
      throw new SyncError(
        'bad-response',
        'O endereço não respondeu como o servidor de sincronização'
      )
    }
  }

  /** `allow`: códigos que não são erro para quem chama (304, 404). */
  private async request(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    allow: number[] = []
  ): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    let response: Response
    try {
      response = await this.doFetch(`${this.base}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...headers
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        cache: 'no-store'
      })
    } catch {
      // A mensagem original pode citar o endereço; o token nunca aparece, mas não vale arriscar.
      throw new SyncError('network', 'Sem conexão com o servidor')
    } finally {
      clearTimeout(timer)
    }
    if (response.ok || allow.includes(response.status)) return response
    if (response.status === 401) throw new SyncError('auth', 'Token recusado pelo servidor')
    throw new SyncError('server', `Erro do servidor (${response.status})`)
  }
}
