import { expect, test } from '@playwright/test'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { startUpdateServer, type TestUpdateServer } from '../src/main/adapters/testUpdateServer'
import type { NotePlotApi } from '../src/shared/ipc'
import { launch, tempDir, type Launched } from './helpers'

// Atualização automática contra um servidor local (NOTE_PLOT_UPDATE_URL, só fora do app instalado).
// O app roda a versão do package.json; o servidor publica uma maior.

let server: TestUpdateServer | null = null
let launched: Launched | null = null

test.afterEach(async () => {
  await launched?.app.close()
  launched = null
  await server?.close()
  server = null
})

/** userData e cache do download (XDG_CACHE_HOME) na mesma pasta temporária. */
async function launchWith(env: Record<string, string>): Promise<{ dir: string } & Launched> {
  const dir = await tempDir('update')
  launched = await launch(join(dir, 'userData'), {
    NOTE_PLOT_SEMANTIC: 'off',
    XDG_CACHE_HOME: join(dir, 'cache'),
    ...env
  })
  return { dir, ...launched }
}

test('a newer version is found, downloaded and offered for restart', async () => {
  server = await startUpdateServer({
    version: '999.0.0',
    installer: Buffer.from('MZ instalador de mentira '.repeat(20_000))
  })
  const { dir, win } = await launchWith({ NOTE_PLOT_UPDATE_URL: server.url })

  const restart = win.getByRole('button', { name: 'Reiniciar e atualizar' })
  await expect(restart).toBeVisible({ timeout: 15_000 })
  await expect(restart).toHaveAttribute('title', /999\.0\.0/)
  expect(server.requests).toContain('/Note-Plot-Setup-999.0.0.exe')

  const cached = await readdir(join(dir, 'cache'), { recursive: true })
  expect(cached.some((f) => f.endsWith('.exe'))).toBe(true)
})

test('same version published: nothing shows up', async () => {
  const { version } = (await import('../package.json', { with: { type: 'json' } })).default
  server = await startUpdateServer({ version, installer: Buffer.from('MZ') })
  const { win } = await launchWith({ NOTE_PLOT_UPDATE_URL: server.url })

  await expect.poll(() => server!.requests.some((p) => p.endsWith('.yml'))).toBe(true)
  await expect(win.locator('.update-badge')).toHaveCount(0)
})

test('update server failing: a discreet notice, and the app keeps working', async () => {
  server = await startUpdateServer(null)
  const { win } = await launchWith({ NOTE_PLOT_UPDATE_URL: server.url })

  await expect(win.getByRole('button', { name: 'Falha ao atualizar' })).toBeVisible({
    timeout: 15_000
  })
  await expect(win.getByRole('button', { name: /escolher/i })).toBeVisible()
})

test('outside the installed Windows app, without a test server: updates stay off', async () => {
  const { win } = await launchWith({})

  await expect(win.getByRole('button', { name: /escolher/i })).toBeVisible()
  const status = await win.evaluate(() =>
    (globalThis as unknown as { notePlot: NotePlotApi }).notePlot.getUpdateStatus()
  )
  expect(status).toEqual({ state: 'disabled' })
  await expect(win.locator('.update-badge')).toHaveCount(0)
})
