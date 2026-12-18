import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startLocalServer, type LocalServer } from './localServer'

let dir: string
let server: LocalServer
const secret = () => join(dir, '..', 'np-secret.txt')

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'np-local-'))
  await mkdir(join(dir, 'assets'))
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>app</title>')
  await writeFile(join(dir, 'assets', 'a.js'), 'console.log(1)')
  // Ao lado da pasta servida, não dentro dela.
  await writeFile(secret(), 'segredo fora da pasta')
  server = await startLocalServer({ staticDir: dir, token: 'tok' })
})

afterEach(async () => {
  await server.close()
  await rm(secret(), { force: true })
})

describe('startLocalServer', () => {
  it('serves the app, with the right content type', async () => {
    const page = await fetch(`${server.url}/`)
    const script = await fetch(`${server.url}/assets/a.js`)

    expect(await page.text()).toContain('<title>app</title>')
    expect(page.headers.get('content-type')).toContain('text/html')
    expect(script.headers.get('content-type')).toContain('javascript')
  })

  it('unknown paths fall back to the app, like the Worker does', async () => {
    expect(await (await fetch(`${server.url}/qualquer/coisa`)).text()).toContain(
      '<title>app</title>'
    )
  })

  it('never serves files outside the folder', async () => {
    const res = await fetch(`${server.url}/..%2Fnp-secret.txt`)

    expect(await res.text()).not.toContain('segredo')
  })

  it('serves the API with the real handler: token required, deck and reviews round-trip', async () => {
    expect((await fetch(`${server.url}/api/ping`)).status).toBe(401)
    const auth = { authorization: 'Bearer tok' }

    expect((await fetch(`${server.url}/api/ping`, { headers: auth })).status).toBe(200)
    const put = await fetch(`${server.url}/api/snapshot`, {
      method: 'PUT',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ sealed: 'np1$abc', fingerprint: 'f' })
    })
    expect(put.status).toBe(204)
    const got = await (await fetch(`${server.url}/api/snapshot`, { headers: auth })).json()
    expect(got).toMatchObject({ sealed: 'np1$abc', fingerprint: 'f' })
  })

  it('answers 304 to a matching If-None-Match, through real HTTP', async () => {
    const auth = { authorization: 'Bearer tok' }
    await fetch(`${server.url}/api/snapshot`, {
      method: 'PUT',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ sealed: 'np1$abc', fingerprint: 'f' })
    })

    const res = await fetch(`${server.url}/api/snapshot`, {
      headers: { ...auth, 'if-none-match': '"f"' }
    })

    expect(res.status).toBe(304)
  })
})
