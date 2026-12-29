// Tema claro, da noite e o do sistema. O Playwright força o tema claro por padrão: aqui quem manda é
// o Electron (colorScheme: null).

import { _electron as electron, expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { e2eDisplayArgs } from '../scripts/e2eDisplayArgs'
import { computedStyle, seedFolder, tempDir, type Launched } from './helpers'

const NIGHT = 'rgb(28, 26, 32)'
const LIGHT = 'rgb(245, 245, 250)'

const open: Launched[] = []
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((l) => l.app.close()))
})

async function start(userData: string): Promise<Launched> {
  const env = { ...process.env, NOTE_PLOT_SEMANTIC: 'off' } as Record<string, string>
  delete env['ELECTRON_RUN_AS_NODE']
  const executablePath = process.env['NOTE_PLOT_E2E_EXECUTABLE']
  const app = await electron.launch({
    colorScheme: null,
    ...(executablePath ? { executablePath } : {}),
    args: [
      ...e2eDisplayArgs(process.platform, process.env),
      ...(executablePath ? [] : ['.']),
      `--user-data-dir=${userData}`
    ],
    env
  })
  const launched = { app, win: await app.firstWindow() }
  open.push(launched)
  await launched.win.getByTestId('canvas').waitFor()
  return launched
}

/** Pasta com uma nota, já escolhida na config, com o tema dado. */
async function prepare(theme?: string): Promise<{ userData: string; config: string }> {
  const folder = await tempDir('theme')
  await seedFolder(folder, {
    notes: [{ id: 'N1', text: 'Uma nota', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const userData = await tempDir('theme-cfg')
  await mkdir(userData, { recursive: true })
  const config = join(userData, 'config.json')
  await writeFile(config, JSON.stringify({ lastFolder: folder, recentFolders: [folder], theme }))
  return { userData, config }
}

const background = (win: Page) => computedStyle(win.locator('body'), 'background-color')
const pick = async (win: Page, name: string) => {
  await win.getByRole('button', { name: 'Tema' }).click()
  await win.getByRole('menuitemradio', { name }).click()
}

test('troca para a noite, guarda a escolha e volta nela depois de reabrir', async () => {
  const { userData, config } = await prepare('light')
  const { app, win } = await start(userData)
  expect(await background(win)).toBe(LIGHT)

  await pick(win, 'Noite')
  await expect.poll(() => background(win)).toBe(NIGHT)
  await expect
    .poll(async () => (JSON.parse(await readFile(config, 'utf8')) as { theme: string }).theme)
    .toBe('dark')

  await app.close()
  open.length = 0
  const again = await start(userData)
  expect(await background(again.win)).toBe(NIGHT)
})

test('abre direto na noite: a janela nunca é pintada de branco', async () => {
  const { userData } = await prepare('dark')
  const { app, win } = await start(userData)
  const color = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.getBackgroundColor()
  )
  expect(color.toLowerCase()).toBe('#1c1a20')
  expect(await background(win)).toBe(NIGHT)
})

test('sem escolha, segue o tema do sistema', async () => {
  const { userData } = await prepare()
  const { app, win } = await start(userData)
  const system = await app.evaluate(({ nativeTheme }) => ({
    source: nativeTheme.themeSource,
    dark: nativeTheme.shouldUseDarkColors
  }))
  expect(system.source).toBe('system')
  expect(await background(win)).toBe(system.dark ? NIGHT : LIGHT)
})

test('o conforto muda o brilho do texto na hora, e fica guardado', async () => {
  const { userData } = await prepare('dark')
  const { app, win } = await start(userData)
  const text = (w: Page) => computedStyle(w.locator('body'), 'color')
  const medium = await text(win)
  await pick(win, 'Suave')
  await expect.poll(() => text(win)).not.toBe(medium)
  const soft = await text(win)

  await app.close()
  open.length = 0
  expect(await text((await start(userData)).win)).toBe(soft)
})

test('Ctrl+K também muda o tema e cria uma nota', async () => {
  const { userData } = await prepare('light')
  const { win } = await start(userData)
  await win.keyboard.press('Control+k')
  await win.getByRole('option', { name: 'Tema da noite' }).click()
  await expect.poll(() => background(win)).toBe(NIGHT)

  await win.keyboard.press('Control+k')
  await win.getByRole('option', { name: /Nova nota/ }).click()
  await expect(win.getByRole('textbox', { name: 'Título' })).toBeFocused()
})
