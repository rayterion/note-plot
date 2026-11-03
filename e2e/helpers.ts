import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface Launched {
  app: ElectronApplication
  win: Page
}

export async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), `note-plot-e2e-${prefix}-`))
}

/** Abre o app com uma pasta de config isolada (userData). */
export async function launch(userDataDir: string): Promise<Launched> {
  // Hosts como o VS Code definem ELECTRON_RUN_AS_NODE, que faria o Electron rodar como Node puro.
  const env = { ...process.env }
  delete env['ELECTRON_RUN_AS_NODE']
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: env as Record<string, string>
  })
  const win = await app.firstWindow()
  return { app, win }
}

/** Substitui o diálogo nativo de pasta, que o Playwright não consegue operar. */
export async function stubFolderDialog(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [picked] })) as never
  }, folder)
}

export async function pickFolder({ app, win }: Launched, folder: string): Promise<void> {
  await stubFolderDialog(app, folder)
  await win.getByRole('button', { name: /escolher/i }).click()
  await win.getByTestId('canvas').waitFor()
}

export async function readNoteMetas(folder: string): Promise<Record<string, unknown>[]> {
  const dir = join(folder, '.noteplot', 'notes')
  const names = await readdir(dir).catch(() => [] as string[])
  return Promise.all(names.map(async (n) => JSON.parse(await readFile(join(dir, n), 'utf8'))))
}

export async function txtFiles(folder: string): Promise<string[]> {
  return (await readdir(folder)).filter((n) => n.endsWith('.txt'))
}
