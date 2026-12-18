import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SCHEMA } from './d1Store'
import { newSqliteD1 } from './testing/sqliteD1'
import worker from './worker'

const env = () => ({ DB: newSqliteD1(), TOKEN: 'tok' })
const auth = { authorization: 'Bearer tok' }

describe('worker', () => {
  it('serves the API on top of D1, end to end', async () => {
    const e = env()
    const put = await worker.fetch(
      new Request('https://x.test/api/snapshot', {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ sealed: 'np1$abc', fingerprint: 'f' })
      }),
      e
    )
    expect(put.status).toBe(204)

    const got = await worker.fetch(new Request('https://x.test/api/snapshot', { headers: auth }), e)
    expect(((await got.json()) as { sealed: string }).sealed).toBe('np1$abc')
  })

  it('without the TOKEN secret configured nothing is served', async () => {
    const res = await worker.fetch(new Request('https://x.test/api/ping', { headers: auth }), {
      DB: newSqliteD1(),
      TOKEN: ''
    })

    expect(res.status).toBe(401)
  })

  it('anything outside /api is not the worker’s business', async () => {
    expect((await worker.fetch(new Request('https://x.test/'), env())).status).toBe(404)
  })
})

describe('schema.sql', () => {
  it('is the same SQL the code uses, so `wrangler d1 execute` builds the right tables', () => {
    const file = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')

    expect(file.trim()).toBe(SCHEMA.trim())
  })
})
