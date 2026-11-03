import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { chmod, cp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { readdirSync, readlinkSync } from 'node:fs'
import { join } from 'node:path'
import {
  sha512,
  startUpdateServer,
  type TestUpdateServer
} from '../src/main/adapters/testUpdateServer'
import type { NotePlotApi } from '../src/shared/ipc'
import { tempDir } from './helpers'

// Atualização do AppImage de verdade (gerado pelo electron-builder) contra um servidor local.
// Só roda por `npm run test:e2e:appimage-update`, que gera os dois AppImages antes.

const DIR = process.env['NOTE_PLOT_E2E_APPIMAGE_DIR']
const OLD = process.env['NOTE_PLOT_E2E_APPIMAGE_OLD'] ?? ''
const NEW = process.env['NOTE_PLOT_E2E_APPIMAGE_NEW'] ?? ''
const PORT = Number(process.env['NOTE_PLOT_E2E_APPIMAGE_PORT'] ?? 0)

test.skip(!DIR, 'gera os AppImages com npm run test:e2e:appimage-update')
test.setTimeout(180_000)

const oldName = `note-plot-${OLD}.AppImage`
const newName = `note-plot-${NEW}.AppImage`

let server: TestUpdateServer | null = null
let app: ElectronApplication | null = null
/** Pasta temporária do teste: o AppImage se extrai nela (TMPDIR), então os processos do app rodam dali. */
let home = ''

test.beforeEach(async () => {
  home = await tempDir('appimage')
  const installer = await readFile(join(DIR!, 'new', newName))
  server = await startUpdateServer(
    {
      version: NEW,
      installer,
      fileName: newName,
      yml: await readFile(join(DIR!, 'new', 'latest-linux.yml'), 'utf8')
    },
    PORT
  )
})

test.afterEach(async () => {
  killAppProcesses()
  await app?.close().catch(() => {})
  app = null
  await server?.close()
  server = null
  // Cada teste extrai um AppImage (~500 MB) na pasta temporária.
  await rm(home, { recursive: true, force: true })
})

/**
 * Processos vivos do app deste teste, pelo caminho do executável (dentro da pasta do teste). O ambiente
 * (/proc/<pid>/environ) não serve: o Chromium reescreve o título do processo por cima dele. Processos
 * que já terminaram (zumbis) não têm `exe` e ficam de fora.
 */
function appPids(): number[] {
  const pids: number[] = []
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    try {
      if (readlinkSync(`/proc/${entry}/exe`).startsWith(`${home}/`)) pids.push(Number(entry))
    } catch {
      // processo já terminou ou não é nosso
    }
  }
  return pids
}

function killAppProcesses(): void {
  for (const pid of appPids()) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // já terminou
    }
  }
}

/** Config e cache (XDG) numa pasta temporária: o app reaberto pelo atualizador também usa ela. */
function appEnv(home: string): Record<string, string> {
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    NOTE_PLOT_SEMANTIC: 'off',
    XDG_CONFIG_HOME: join(home, 'config'),
    XDG_CACHE_HOME: join(home, 'cache'),
    // Com APPIMAGE_EXTRACT_AND_RUN (sem FUSE), a cópia extraída também fica na pasta temporária.
    TMPDIR: home
  }
  delete env['ELECTRON_RUN_AS_NODE']
  delete env['APPIMAGE']
  return env
}

async function installOld(home: string): Promise<string> {
  const appImage = join(home, 'Apps', oldName)
  await cp(join(DIR!, 'old', oldName), appImage)
  await chmod(appImage, 0o755)
  return appImage
}

async function launch(executablePath: string, home: string): Promise<ElectronApplication> {
  app = await electron.launch({ executablePath, env: appEnv(home) })
  return app
}

async function versionOf(running: ElectronApplication): Promise<unknown> {
  const win = await running.firstWindow()
  return (
    await win.evaluate(() =>
      (globalThis as unknown as { notePlot: NotePlotApi }).notePlot.getAppInfo()
    )
  ).version
}

async function expectReplaced(home: string): Promise<void> {
  const apps = join(home, 'Apps')
  await expect.poll(() => readdir(apps), { timeout: 30_000 }).toEqual([newName])
  const installed = await readFile(join(apps, newName))
  expect(sha512(installed)).toBe(sha512(await readFile(join(DIR!, 'new', newName))))
}

test('"Reiniciar e atualizar": the AppImage is replaced and the new version reopens', async () => {
  const old = await launch(await installOld(home), home)
  expect(await versionOf(old)).toBe(OLD)

  const win = await old.firstWindow()
  const restart = win.getByRole('button', { name: 'Reiniciar e atualizar' })
  await expect(restart).toBeVisible({ timeout: 60_000 })
  // Download diferencial: só os blocos que mudaram, pedidos por intervalo (como no GitHub).
  expect(server!.rangeRequests).toBeGreaterThan(0)
  const oldPids = appPids()
  await restart.click()

  // O app antigo fecha por inteiro (nenhum processo dele sobra)…
  await expect
    .poll(() => oldPids.filter((pid) => appPids().includes(pid)), { timeout: 30_000 })
    .toEqual([])
  await expectReplaced(home)
  // …e o atualizador reabre o app a partir do arquivo novo.
  await expect
    .poll(() => appPids().filter((pid) => !oldPids.includes(pid)).length, { timeout: 30_000 })
    .toBeGreaterThan(0)
  // O app reaberto herda os pipes que o Playwright abriu para o antigo: encerrá-lo libera o `close`.
  killAppProcesses()
  await old.close().catch(() => {})
  app = null

  const reopened = await launch(join(home, 'Apps', newName), home)
  expect(await versionOf(reopened)).toBe(NEW)
  // Já está na versão publicada: a busca (10 s depois de abrir) não acha nada a avisar.
  await expect
    .poll(() => server!.requests.filter((p) => p.endsWith('.yml')).length, { timeout: 30_000 })
    .toBeGreaterThan(1)
  await expect((await reopened.firstWindow()).locator('.update-badge')).toHaveCount(0)
})

test('without clicking: closing the app installs the update, without reopening it', async () => {
  const old = await launch(await installOld(home), home)

  const win = await old.firstWindow()
  await expect(win.getByRole('button', { name: 'Reiniciar e atualizar' })).toBeVisible({
    timeout: 60_000
  })
  await old.close()
  app = null

  await expectReplaced(home)
  // Ao fechar, o novo AppImage roda só para concluir a instalação e sai.
  await expect.poll(appPids, { timeout: 15_000 }).toEqual([])

  const reopened = await launch(join(home, 'Apps', newName), home)
  expect(await versionOf(reopened)).toBe(NEW)
})

test('the same app outside an AppImage (as installed by the .deb): never checks, no notice', async () => {
  // O .deb instala exatamente o linux-unpacked, com a marca package-type = deb.
  const unpacked = join(home, 'linux-unpacked')
  await cp(join(DIR!, 'old', 'linux-unpacked'), unpacked, { recursive: true })
  await writeFile(join(unpacked, 'resources', 'package-type'), 'deb')
  const running = await launch(join(unpacked, 'note-plot'), home)

  const win = await running.firstWindow()
  await expect(win.getByRole('button', { name: /escolher/i })).toBeVisible()
  // Mais que os 10 s da primeira busca.
  await win.waitForTimeout(13_000)
  expect(server!.requests).toEqual([])
  await expect(win.locator('.update-badge')).toHaveCount(0)
  const status = await win.evaluate(() =>
    (globalThis as unknown as { notePlot: NotePlotApi }).notePlot.getUpdateStatus()
  )
  expect(status).toEqual({ state: 'disabled' })
})
