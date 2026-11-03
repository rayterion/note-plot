import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

let app: ElectronApplication

test.beforeEach(async () => {
  // Hosts como o VS Code definem ELECTRON_RUN_AS_NODE, que faria o Electron rodar como Node puro.
  const env = { ...process.env }
  delete env['ELECTRON_RUN_AS_NODE']
  app = await electron.launch({ args: ['.'], env: env as Record<string, string> })
})

test.afterEach(async () => {
  await app.close()
})

test('abre uma janela com o título do app', async () => {
  const win = await app.firstWindow()
  await expect(win).toHaveTitle('Note Plot')
})

test('mostra o canvas ao abrir', async () => {
  const win = await app.firstWindow()
  await expect(win.getByTestId('canvas')).toBeVisible()
})

test('a janela recebe dados do processo principal pela ponte IPC', async () => {
  const win = await app.firstWindow()
  await expect(win.getByTestId('app-info')).toContainText(process.platform)
})

test('a janela não tem acesso direto ao Node', async () => {
  const win = await app.firstWindow()
  const hasRequire = await win.evaluate(() => typeof (globalThis as { require?: unknown }).require)
  expect(hasRequire).toBe('undefined')
})
