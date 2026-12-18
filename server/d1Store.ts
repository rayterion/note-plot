// SyncStore em cima do D1 da Cloudflare (SQLite). O resto do servidor não sabe que é D1.
//
// Duas coisas moldam o código, e ambas valem no plano gratuito:
// - uma linha do D1 aceita ~2 MB: o baralho cifrado é guardado em pedaços;
// - uma consulta aceita 100 parâmetros e uma chamada ao Worker faz até 50 consultas: as revisões
//   entram em lotes de poucas linhas por INSERT.

import type { Review } from '../src/core/model'
import type { ReviewPage, StoredSnapshot, SyncStore } from './store'

/** O pedaço do D1 que usamos, descrito por nós para não depender dos tipos da Cloudflare. */
export interface D1Statement {
  bind(...values: unknown[]): D1Statement
  run(): Promise<unknown>
  all<T>(): Promise<{ results: T[] }>
  first<T>(): Promise<T | null>
}

export interface D1Like {
  prepare(sql: string): D1Statement
  batch(statements: D1Statement[]): Promise<unknown[]>
}

/** Rode uma vez: `wrangler d1 execute <banco> --file server/schema.sql` (gerado a partir daqui). */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS snapshot_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  fingerprint TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  chunks INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS snapshot_chunks (
  idx INTEGER PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL
);
`

/** Texto cifrado é ASCII (base64url): caracteres = bytes, folga grande abaixo dos ~2 MB. */
const CHUNK_CHARS = 900_000
/** 2 parâmetros por revisão: 40 linhas = 80 parâmetros, abaixo do limite de 100. */
const REVIEWS_PER_STATEMENT = 40

export class D1SyncStore implements SyncStore {
  constructor(private readonly db: D1Like) {}

  async getSnapshot(): Promise<StoredSnapshot | null> {
    const meta = await this.db
      .prepare('SELECT fingerprint, updated_at, chunks FROM snapshot_meta WHERE id = 1')
      .first<{ fingerprint: string; updated_at: string; chunks: number }>()
    if (!meta) return null
    const { results } = await this.db
      .prepare('SELECT data FROM snapshot_chunks WHERE idx < ? ORDER BY idx')
      .bind(meta.chunks)
      .all<{ data: string }>()
    return {
      sealed: results.map((r) => r.data).join(''),
      fingerprint: meta.fingerprint,
      updatedAt: meta.updated_at
    }
  }

  async putSnapshot(snapshot: StoredSnapshot): Promise<void> {
    const chunks: string[] = []
    for (let at = 0; at < snapshot.sealed.length; at += CHUNK_CHARS) {
      chunks.push(snapshot.sealed.slice(at, at + CHUNK_CHARS))
    }
    // Uma transação só: quem lê nunca vê metade do baralho novo com metade do antigo.
    await this.db.batch([
      this.db.prepare('DELETE FROM snapshot_chunks'),
      ...chunks.map((data, idx) =>
        this.db.prepare('INSERT INTO snapshot_chunks (idx, data) VALUES (?, ?)').bind(idx, data)
      ),
      this.db
        .prepare(
          'INSERT OR REPLACE INTO snapshot_meta (id, fingerprint, updated_at, chunks) VALUES (1, ?, ?, ?)'
        )
        .bind(snapshot.fingerprint, snapshot.updatedAt, chunks.length)
    ])
  }

  async addReviews(reviews: Review[]): Promise<void> {
    const statements: D1Statement[] = []
    for (let at = 0; at < reviews.length; at += REVIEWS_PER_STATEMENT) {
      const group = reviews.slice(at, at + REVIEWS_PER_STATEMENT)
      const rows = group.map(() => '(?, ?)').join(', ')
      statements.push(
        this.db
          .prepare(`INSERT OR IGNORE INTO reviews (id, body) VALUES ${rows}`)
          .bind(...group.flatMap((r) => [r.id, JSON.stringify(r)]))
      )
    }
    if (statements.length > 0) await this.db.batch(statements)
  }

  async reviewsAfter(after: number, limit: number): Promise<ReviewPage> {
    const { results } = await this.db
      .prepare('SELECT seq, body FROM reviews WHERE seq > ? ORDER BY seq LIMIT ?')
      .bind(after, limit + 1)
      .all<{ seq: number; body: string }>()
    const page = results.slice(0, limit)
    return {
      reviews: page.map((row) => JSON.parse(row.body) as Review),
      cursor: page.length > 0 ? (page[page.length - 1] as { seq: number }).seq : after,
      more: results.length > limit
    }
  }
}
