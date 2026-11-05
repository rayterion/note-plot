// Destaque por data: chega no dia marcado, fica até dispensar, e dispensar some do disco.

import { expect, test, type Page } from '@playwright/test'
import {
  launch,
  openNoteInPanel,
  pickFolder,
  readNoteMeta,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

/** Um dia antigo o bastante para já ter chegado em qualquer relógio. */
const PAST = '2020-03-15'
/** Longe o bastante para nunca chegar durante os testes. */
const FAR_FUTURE = '2090-01-01'

let launched: Launched
let folder: string
let userData: string

test.beforeEach(async () => {
  folder = await tempDir('highlight-notes')
  userData = await tempDir('highlight-config')
})

test.afterEach(async () => {
  await launched.app.close()
})

const card = (win: Page, id: string) => win.locator(`[data-note-id="${id}"] .note-card`)
const banner = (win: Page, id: string) =>
  win.locator(`[data-note-id="${id}"]`).getByTestId('note-highlight')
const tray = (win: Page) => win.getByTestId('highlight-tray')
const dateOnDisk = async (id: string) => (await readNoteMeta(folder, id))['highlightDate']

async function open(env: Record<string, string> = {}) {
  launched = await launch(userData, { NOTE_PLOT_SEMANTIC: 'off', ...env })
  await pickFolder(launched, folder)
  return launched.win
}

/** Abre de novo: a pasta já é a última usada, então o app a abre sozinho. */
async function reopen(env: Record<string, string>) {
  launched = await launch(userData, { NOTE_PLOT_SEMANTIC: 'off', ...env })
  await launched.win.getByTestId('canvas').waitFor()
  return launched.win
}

/** Dia local do relógio do teste, como o app o calcula. */
function dayFromNow(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

test('a date set in the panel waits for its day, then the note stays highlighted', async () => {
  await seedFolder(folder, {
    notes: [{ id: 'N1', text: 'Pagar conta', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const win = await open()
  const inFiveDays = dayFromNow(5)

  await openNoteInPanel(win, 'N1')
  await win.getByRole('button', { name: 'Data de destaque da nota' }).click()
  await win.getByLabel('Data de destaque', { exact: true }).fill(inFiveDays)

  // Hoje: gravada, mas a nota ainda está normal.
  await expect.poll(() => dateOnDisk('N1')).toBe(inFiveDays)
  await expect(banner(win, 'N1')).toHaveCount(0)
  await expect(tray(win)).toHaveCount(0)
  await launched.app.close()

  // No dia marcado, e sem ninguém mexer na nota, ela aparece em destaque.
  await expect(banner(await reopen({ NOTE_PLOT_CLOCK_OFFSET_DAYS: '5' }), 'N1')).toBeVisible()
  await launched.app.close()

  // Dias depois, continua: só sai dispensando.
  await expect(banner(await reopen({ NOTE_PLOT_CLOCK_OFFSET_DAYS: '30' }), 'N1')).toBeVisible()
})

test('the note context menu sets and removes the date', async () => {
  await seedFolder(folder, {
    notes: [{ id: 'N1', text: 'Pagar conta', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const win = await open()

  await card(win, 'N1').click({ button: 'right' })
  await win.getByLabel('Data de destaque', { exact: true }).fill(PAST)
  await expect(banner(win, 'N1')).toBeVisible()

  await win.getByRole('button', { name: 'Remover data' }).click()
  await expect(banner(win, 'N1')).toHaveCount(0)
  await expect.poll(() => dateOnDisk('N1')).toBeUndefined()
})

test('dismissing one note ends only its highlight, and can be undone', async () => {
  await seedFolder(folder, {
    notes: [
      { id: 'N1', text: 'Um', position: { x: 0, y: 0 }, categoryId: null, highlightDate: PAST },
      { id: 'N2', text: 'Dois', position: { x: 300, y: 0 }, categoryId: null, highlightDate: PAST }
    ]
  })
  const win = await open()

  await banner(win, 'N1').getByRole('button', { name: 'Dispensar destaque' }).click()

  await expect(banner(win, 'N1')).toHaveCount(0)
  await expect(banner(win, 'N2')).toBeVisible()
  await expect.poll(() => dateOnDisk('N1')).toBeUndefined()
  expect(await dateOnDisk('N2')).toBe(PAST)
  await expect(win.getByTestId('side-panel')).toHaveCount(0) // dispensar não abre a nota

  await win.getByRole('button', { name: 'Desfazer' }).click()
  await expect(banner(win, 'N1')).toBeVisible()
  await expect.poll(() => dateOnDisk('N1')).toBe(PAST)
})

test('"Dispensar todas" clears the open tab; the other tab keeps its mark', async () => {
  await seedFolder(folder, {
    notes: [
      { id: 'N1', text: 'Um', position: { x: 0, y: 0 }, categoryId: null, highlightDate: PAST },
      { id: 'N2', text: 'Dois', position: { x: 300, y: 0 }, categoryId: null, highlightDate: PAST },
      {
        id: 'N3',
        text: 'Depois',
        position: { x: 600, y: 0 },
        categoryId: null,
        highlightDate: FAR_FUTURE
      },
      {
        id: 'S1',
        text: 'Estudar',
        position: { x: 0, y: 0 },
        categoryId: null,
        highlightDate: PAST,
        space: 'study'
      }
    ]
  })
  const win = await open()
  const studyTab = win.getByRole('tab', { name: /Estudos/ })

  await expect(studyTab.getByLabel('1 em destaque')).toBeVisible()
  await tray(win).getByRole('button', { name: '2 em destaque' }).click()
  await tray(win).getByRole('button', { name: 'Dispensar todas' }).click()

  await expect(tray(win)).toHaveCount(0)
  await expect.poll(() => dateOnDisk('N1')).toBeUndefined()
  await expect.poll(() => dateOnDisk('N2')).toBeUndefined()
  expect(await dateOnDisk('N3')).toBe(FAR_FUTURE) // ainda não chegou
  expect(await dateOnDisk('S1')).toBe(PAST) // da outra aba

  await studyTab.click()
  await expect(banner(win, 'S1')).toBeVisible()
  await expect(tray(win)).toContainText('1 em destaque')
})

test('the tray finds a highlighted note that is far off the screen', async () => {
  await seedFolder(folder, {
    notes: [
      { id: 'N1', text: 'Perto', position: { x: 0, y: 0 }, categoryId: null },
      {
        id: 'N2',
        text: 'Muito longe',
        position: { x: 90_000, y: 90_000 },
        categoryId: null,
        highlightDate: PAST
      }
    ]
  })
  const win = await open()

  await tray(win).getByRole('button', { name: '1 em destaque' }).click()
  await tray(win)
    .getByRole('button', { name: /Muito longe/ })
    .click()

  await expect(win.getByTestId('side-panel')).toBeVisible()
  await expect(win.getByLabel('Título')).toHaveValue('Muito longe')
})

test('a highlighted note is visible from far away, where cards show only the title', async () => {
  await seedFolder(folder, {
    notes: [
      { id: 'N1', text: 'Um', position: { x: 0, y: 0 }, categoryId: null, highlightDate: PAST },
      { id: 'N2', text: 'Dois', position: { x: 12_000, y: 0 }, categoryId: null }
    ]
  })
  const win = await open()

  await expect(win.locator('.note-card.far.highlighted')).toHaveCount(1)
  await expect(win.locator('.note-card.far:not(.highlighted)')).toHaveCount(1)
})
