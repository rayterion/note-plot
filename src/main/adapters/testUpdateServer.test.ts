import { afterEach, describe, expect, it } from 'vitest'
import { startUpdateServer, type TestUpdateServer } from './testUpdateServer'

let server: TestUpdateServer | null = null
afterEach(async () => {
  await server?.close()
  server = null
})

const release = { version: '0.2.0', installer: Buffer.from('0123456789'), fileName: 'app.AppImage' }

describe('test update server', () => {
  it('serves the whole file and says it supports ranges, as GitHub does', async () => {
    server = await startUpdateServer(release)
    const res = await fetch(`${server.url}app.AppImage`)
    expect(res.status).toBe(200)
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(await res.text()).toBe('0123456789')
    expect(server.rangeRequests).toBe(0)
  })

  it('answers a single range with 206 and only those bytes', async () => {
    server = await startUpdateServer(release)
    const res = await fetch(`${server.url}app.AppImage`, { headers: { range: 'bytes=2-5' } })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(await res.text()).toBe('2345')
    expect(server.rangeRequests).toBe(1)
  })

  it('an open-ended range goes to the end of the file', async () => {
    server = await startUpdateServer(release)
    const res = await fetch(`${server.url}app.AppImage`, { headers: { range: 'bytes=7-' } })
    expect(res.status).toBe(206)
    expect(await res.text()).toBe('789')
  })

  it('a range past the end is refused (416)', async () => {
    server = await startUpdateServer(release)
    const res = await fetch(`${server.url}app.AppImage`, { headers: { range: 'bytes=20-30' } })
    expect(res.status).toBe(416)
  })

  it('serves a prebuilt yml as is', async () => {
    server = await startUpdateServer({ ...release, yml: 'version: 0.2.0\n' })
    expect(await (await fetch(`${server.url}latest-linux.yml`)).text()).toBe('version: 0.2.0\n')
  })
})
