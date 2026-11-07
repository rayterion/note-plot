import { expect, test, type Page } from '@playwright/test'
import { computedStyle, launch, pickFolder, seedFolder, tempDir, type Launched } from './helpers'

// Tinta da memória: os cartões da aba Estudos desbotam conforme a chance de lembrar cai. FSRS de
// verdade; o relógio do app é adiantado com NOTE_PLOT_CLOCK_OFFSET_DAYS.

let folder: string
let userData: string
const open: Launched[] = []

test.beforeEach(async () => {
  folder = await tempDir('notes')
  userData = await tempDir('cfg')
  await seedFolder(folder, {
    notes: [
      {
        id: 'NMIT',
        text: 'Fases da mitose\nprófase, metáfase',
        position: { x: 0, y: 0 },
        categoryId: null,
        space: 'study'
      },
      {
        id: 'NKREBS',
        text: 'Ciclo de Krebs\nmatriz mitocondrial',
        position: { x: 300, y: 0 },
        categoryId: null,
        space: 'study'
      },
      {
        id: 'NATP',
        text: 'ATP\nmoeda de energia',
        position: { x: 600, y: 0 },
        categoryId: null,
        space: 'study'
      }
    ]
  })
})

test.afterEach(async () => {
  await Promise.all(open.splice(0).map((l) => l.app.close()))
})

async function start(offsetDays = 0, dir = userData): Promise<Page> {
  const l = await launch(dir, {
    NOTE_PLOT_SEMANTIC: 'off',
    NOTE_PLOT_CLOCK_OFFSET_DAYS: String(offsetDays)
  })
  open.push(l)
  const folderScreen = l.win.getByTestId('folder-screen')
  await expect(folderScreen.or(l.win.getByTestId('canvas'))).toBeVisible()
  if ((await folderScreen.count()) > 0) await pickFolder(l, folder)
  await l.win.getByTestId('canvas').waitFor()
  return l.win
}

async function reopen(offsetDays: number): Promise<Page> {
  await open.pop()!.app.close()
  return start(offsetDays)
}

const node = (win: Page, id: string) => win.locator(`[data-note-id="${id}"]`)
const title = (win: Page, id: string) => node(win, id).locator('.note-title')

async function studyTab(win: Page) {
  await win.getByRole('tab', { name: /estudos/i }).click()
  await expect(node(win, 'NMIT')).toBeVisible()
}

async function reviewAll(win: Page, answer: 'Errei' | 'Bom') {
  await win.getByRole('button', { name: /revisar agora/i }).click()
  const session = win.getByTestId('review-session')
  while (!(await session.getByText(/tudo revisado por agora/i).isVisible())) {
    await win.keyboard.press(' ')
    await session.getByRole('button', { name: new RegExp(`^${answer}`) }).click()
  }
  await session.getByRole('button', { name: /voltar/i }).click()
}

/** Cor em 0–255, seja "rgb(…)" ou "color(srgb …)" (o que o color-mix devolve). */
async function colorOf(locator: ReturnType<Page['locator']>): Promise<string> {
  const value = await computedStyle(locator, 'color')
  const nums = (value.match(/[\d.]+/g) ?? []).map(Number)
  const channels = value.startsWith('color(') ? nums.map((n) => n * 255) : nums
  return channels
    .slice(0, 3)
    .map((n) => Math.round(n))
    .join(',')
}

/** Tira o mouse de cima dos cartões: passar o mouse devolve a tinta inteira. */
const mouseAway = (win: Page) => win.mouse.move(5, 300)

test('desbota com o tempo e volta ao revisar, sem reabrir o app', async () => {
  let win = await start()
  await studyTab(win)
  // Card novo não tem memória: tinta inteira.
  await expect(node(win, 'NMIT')).not.toHaveAttribute('data-ink')
  await reviewAll(win, 'Bom')
  await expect(node(win, 'NMIT')).not.toHaveAttribute('data-ink')
  await mouseAway(win)
  const full = await colorOf(title(win, 'NMIT'))

  // 3 dias depois do primeiro "Bom", o card vence: r ≈ 0,88, "desbotando".
  win = await reopen(3)
  await studyTab(win)
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '2')
  await expect(node(win, 'NMIT')).toHaveAttribute('title', 'Memória: desbotando')

  // 30 dias depois: apagada; o app abre direto em Estudos (atraso).
  win = await reopen(30)
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '0')
  await mouseAway(win)
  await expect.poll(() => colorOf(title(win, 'NMIT'))).not.toBe(full)

  // Revisar devolve a tinta na hora.
  await reviewAll(win, 'Bom')
  await expect(node(win, 'NMIT')).not.toHaveAttribute('data-ink')
  await expect(node(win, 'NKREBS')).not.toHaveAttribute('data-ink')
})

test('olhar devolve a tinta: passar o mouse, a busca; o selo não desbota', async () => {
  let win = await start()
  await studyTab(win)
  await reviewAll(win, 'Bom')
  await mouseAway(win)
  const badgeBefore = await colorOf(node(win, 'NMIT').getByTestId('study-badge'))
  const full = await colorOf(title(win, 'NMIT'))

  win = await reopen(30)
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '0')
  await mouseAway(win)
  await expect.poll(() => colorOf(title(win, 'NMIT'))).not.toBe(full)

  // O selo muda de estado (Atrasada), mas sua cor própria não é desbotada pela tinta.
  const badge = node(win, 'NMIT').getByTestId('study-badge')
  await expect(badge).toHaveAttribute('data-status', 'overdue')
  expect(await colorOf(badge)).not.toBe(badgeBefore) // cor de "atrasada"
  expect(await colorOf(badge)).toBe('179,38,30') // --danger, inteira

  await node(win, 'NMIT').hover()
  await expect.poll(() => colorOf(title(win, 'NMIT'))).toBe(full)

  await mouseAway(win)
  await win.getByRole('searchbox').fill('mitose')
  await expect(node(win, 'NMIT')).toHaveAttribute('data-match', 'text')
  await expect.poll(() => colorOf(title(win, 'NMIT'))).toBe(full)
})

test('errar não deixa o card com cara de novo', async () => {
  const win = await start()
  await studyTab(win)
  await reviewAll(win, 'Errei')
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '1')
  await expect(node(win, 'NMIT')).toHaveAttribute('title', 'Memória: fraca')
})

test('de longe o cartão também desbota', async () => {
  let win = await start()
  await studyTab(win)
  await reviewAll(win, 'Bom')
  win = await reopen(30)
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '0')
  for (let i = 0; i < 6; i++) await win.locator('.react-flow__controls-zoomout').click()
  await expect(node(win, 'NMIT').locator('.note-card.far')).toBeVisible()
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '0')
  await mouseAway(win)
  const far = await colorOf(node(win, 'NMIT').locator('.far-title'))
  await node(win, 'NMIT').hover()
  await expect.poll(() => colorOf(node(win, 'NMIT').locator('.far-title'))).not.toBe(far)
})

test('o botão desliga a tinta, e a escolha sobrevive a reabrir o app', async () => {
  let win = await start()
  await studyTab(win)
  await reviewAll(win, 'Bom')
  win = await reopen(30)
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '0')

  await win.getByRole('checkbox', { name: /tinta da memória/i }).uncheck()
  await expect(node(win, 'NMIT')).not.toHaveAttribute('data-ink')

  win = await reopen(30)
  await expect(node(win, 'NMIT')).toBeVisible()
  await expect(win.getByRole('checkbox', { name: /tinta da memória/i })).not.toBeChecked()
  await expect(node(win, 'NMIT')).not.toHaveAttribute('data-ink')

  await win.getByRole('checkbox', { name: /tinta da memória/i }).check()
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '0')
})

test('a aba Notas nunca desbota', async () => {
  let win = await start()
  await studyTab(win)
  await reviewAll(win, 'Bom')
  win = await reopen(30)
  await expect(node(win, 'NMIT')).toHaveAttribute('data-ink', '0')
  await win.getByRole('tab', { name: /notas/i }).click()
  await expect(win.locator('[data-ink]')).toHaveCount(0)
})

test('duas instâncias na mesma pasta: a revisão feita numa devolve a tinta na outra', async () => {
  let pc1 = await start()
  await studyTab(pc1)
  await reviewAll(pc1, 'Bom')
  pc1 = await reopen(30)
  const pc2 = await start(30, await tempDir('cfg2'))
  await expect(node(pc2, 'NMIT')).toHaveAttribute('data-ink', '0')

  await reviewAll(pc1, 'Bom')

  await expect(node(pc2, 'NMIT')).not.toHaveAttribute('data-ink', { timeout: 15000 })
})

test('"N apagando" acende os cards apagando pela busca; memoria: também se digita', async () => {
  let win = await start()
  await studyTab(win)
  await reviewAll(win, 'Bom')
  win = await reopen(30)
  // Um card fica firme: revisado agora, no dia 30.
  await win.getByRole('button', { name: /revisar agora/i }).click()
  const session = win.getByTestId('review-session')
  await win.keyboard.press(' ')
  await session.getByRole('button', { name: /^Bom/ }).click()
  await session
    .getByRole('button', { name: /encerrar|fechar|voltar/i })
    .first()
    .click()
  await expect(win.locator('[data-ink]')).toHaveCount(2)
  const fadingIds = await win
    .locator('[data-ink]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-note-id')!))
  const firmId = ['NMIT', 'NKREBS', 'NATP'].find((id) => !fadingIds.includes(id))!

  await win.getByRole('button', { name: '2 apagando' }).click()
  await expect(win.getByRole('searchbox')).toHaveValue('memoria:apagada memoria:fraca')
  for (const id of fadingIds) await expect(node(win, id)).toHaveAttribute('data-match', 'text')
  await expect(node(win, firmId)).not.toHaveAttribute('data-match')

  await win.getByRole('searchbox').fill('memória:firme')
  await expect(node(win, firmId)).toHaveAttribute('data-match', 'text')
  for (const id of fadingIds) await expect(node(win, id)).not.toHaveAttribute('data-match')
})

/** Shift+arrastar no fundo do canvas, de um canto a outro dos cartões. */
async function boxSelect(win: Page, ids: string[]) {
  const boxes = await Promise.all(ids.map((id) => node(win, id).boundingBox()))
  const left = Math.min(...boxes.map((b) => b!.x)) - 30
  const top = Math.min(...boxes.map((b) => b!.y)) - 30
  const right = Math.max(...boxes.map((b) => b!.x + b!.width)) + 30
  const bottom = Math.max(...boxes.map((b) => b!.y + b!.height)) + 30
  await win.keyboard.down('Shift')
  await win.mouse.move(left, top)
  await win.mouse.down()
  await win.mouse.move((left + right) / 2, (top + bottom) / 2, { steps: 5 })
  await win.mouse.move(right, bottom, { steps: 5 })
  await win.mouse.up()
  await win.keyboard.up('Shift')
}

test('Shift+arrastar sobre os cartões revisa só os vencidos da seleção', async () => {
  let win = await start()
  await studyTab(win)
  await reviewAll(win, 'Bom')
  win = await reopen(30)
  await expect(win.locator('[data-ink="0"]')).toHaveCount(3)
  // Um deles fica em dia: revisado agora, ele sai da seleção.
  await win.getByRole('button', { name: /revisar agora/i }).click()
  const session = win.getByTestId('review-session')
  await win.keyboard.press(' ')
  await session.getByRole('button', { name: /^Bom/ }).click()
  await session.getByTitle('Encerrar (Esc)').click()
  await expect(win.locator('[data-ink]')).toHaveCount(2)
  const fading = await win
    .locator('[data-ink]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-note-id')))

  await boxSelect(win, ['NMIT', 'NKREBS', 'NATP'])
  const bar = win.getByTestId('selection-review')
  await expect(bar.getByRole('button')).toHaveText('Revisar seleção (2 de 3)')

  // Delete com a seleção não apaga nenhuma nota.
  await win.keyboard.press('Delete')
  await expect(win.locator('[data-note-id]')).toHaveCount(3)

  await bar.getByRole('button').click()
  let answered = 0
  while (!(await session.getByText(/tudo revisado por agora/i).isVisible())) {
    answered++
    await win.keyboard.press(' ')
    await session.getByRole('button', { name: /^Bom/ }).click()
  }
  expect(answered).toBe(2)
  await session.getByRole('button', { name: /voltar/i }).click()

  await expect(win.locator('[data-ink]')).toHaveCount(0)
  for (const id of fading) await expect(node(win, id!)).not.toHaveAttribute('data-ink')
  await expect(bar.getByRole('button')).toHaveText('Nada vencido na seleção')
})
