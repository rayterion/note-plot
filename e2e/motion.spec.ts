import { expect, test, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  boxSelect,
  computedStyle,
  launch,
  pickFolder,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

const open: Launched[] = []
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((l) => l.app.close()))
})

/** Anota cada animação de chegada (nome e nota), antes de o app desenhar qualquer coisa. */
async function recordArrivals(win: Page): Promise<() => Promise<string[]>> {
  await win.evaluate(() => {
    const g = globalThis as unknown as {
      __seen: string[]
      document: { addEventListener(type: string, on: (e: unknown) => void, capture: boolean): void }
    }
    g.__seen = []
    g.document.addEventListener(
      'animationstart',
      (event) => {
        const e = event as {
          animationName: string
          target: { closest(s: string): { getAttribute(a: string): string | null } | null }
        }
        if (e.animationName !== 'np-bloom' && e.animationName !== 'np-draw') return
        const node = e.target.closest('[data-note-id]')?.getAttribute('data-note-id')
        g.__seen.push(node ? `${e.animationName} ${node}` : e.animationName)
      },
      true
    )
  })
  return () => win.evaluate(() => (globalThis as unknown as { __seen: string[] }).__seen)
}

async function start(folder: string): Promise<{ win: Page; seen: () => Promise<string[]> }> {
  const l = await launch(await tempDir('cfg'))
  open.push(l)
  const seen = await recordArrivals(l.win)
  await pickFolder(l, folder)
  return { win: l.win, seen }
}

test('a nota nova floresce uma vez; as que já estavam, nunca', async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      { id: 'NA', text: 'Uma', position: { x: 0, y: 0 }, categoryId: 'BX' },
      { id: 'NB', text: 'Outra', position: { x: 300, y: 0 }, categoryId: null }
    ],
    blocks: [{ id: 'BX', name: 'Bloco', position: { x: 0, y: -200 } }]
  })
  const { win, seen } = await start(folder)
  await expect(win.locator('[data-note-id]')).toHaveCount(2)
  await expect(win.locator('.react-flow__edge')).toHaveCount(1)
  expect(await seen()).toEqual([])

  await win.getByRole('button', { name: '+ nota' }).click()
  await expect(win.locator('[data-note-id]')).toHaveCount(3)
  // Dentro do bloco: floresce o cartão e se desenha o fio até ele.
  await expect
    .poll(async () => (await seen()).map((s) => s.split(' ')[0]).sort())
    .toEqual(['np-bloom', 'np-draw'])
  expect((await seen()).join()).not.toMatch(/NA|NB/)
  await expect(win.locator('[data-new], .np-draw')).toHaveCount(0)

  // Sair da tela desmonta os cartões; voltar não pode animar de novo.
  const pane = (await win.locator('.react-flow__pane').boundingBox())!
  const shove = async (dy: number) => {
    await win.mouse.move(pane.x + 40, pane.y + pane.height / 2)
    await win.mouse.down()
    await win.mouse.move(pane.x + 40, pane.y + pane.height / 2 + dy, { steps: 4 })
    await win.mouse.up()
  }
  await win.getByTestId('side-panel').getByRole('button', { name: 'Fechar' }).click()
  for (let i = 0; i < 5; i++) await shove(-300)
  await expect(win.locator('[data-note-id]')).toHaveCount(0)
  await win.keyboard.press('Control+0')
  await expect(win.locator('[data-note-id]')).toHaveCount(3)
  expect(await seen()).toHaveLength(2)
})

test('com "reduzir movimento" nada se mexe, e tudo continua funcionando', async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      { id: 'NA', text: 'Uma', position: { x: 0, y: 0 }, categoryId: null },
      { id: 'NB', text: 'Outra', position: { x: 300, y: 0 }, categoryId: null }
    ]
  })
  const { win } = await start(folder)
  await win.emulateMedia({ reducedMotion: 'reduce' })
  await win.locator('[data-note-id="NA"]').waitFor()

  await boxSelect(win, ['NA', 'NB'])
  const bar = win.getByTestId('selection-bar')
  await expect(bar).toBeVisible()
  expect(parseFloat(await computedStyle(bar, 'animation-duration'))).toBeLessThan(0.001)
})

test('de longe, o fio entre notas não engrossa', async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      { id: 'NA', text: 'Uma', position: { x: 0, y: 0 }, categoryId: null },
      { id: 'NB', text: 'Outra', position: { x: 2600, y: 1500 }, categoryId: null }
    ]
  })
  await mkdir(join(folder, '.noteplot', 'links'), { recursive: true })
  await writeFile(
    join(folder, '.noteplot', 'links', 'L1.json'),
    JSON.stringify({ id: 'L1', fromNoteId: 'NA', toNoteId: 'NB' })
  )
  const { win } = await start(folder)
  const edge = win.locator('.react-flow__edge.edge-note-note')
  await expect(edge).toHaveCount(1)
  await expect(win.getByTestId('canvas')).toHaveAttribute('data-tier', 'far')
  // O caminho largo que pega o mouse continua invisível.
  const grip = edge.locator('.react-flow__edge-interaction')
  expect(await computedStyle(grip, 'stroke-opacity')).toBe('0')
})

test('a lista de atalhos cabe numa janela baixa, e o teclado entra e sai dela', async () => {
  const { win } = await start(await tempDir('notes'))
  await win.setViewportSize({ width: 900, height: 520 })
  const button = win.getByRole('button', { name: /atalhos/i })
  await button.focus()
  await win.keyboard.press('Enter')

  const dialog = win.getByRole('dialog', { name: 'Atalhos' })
  const box = (await dialog.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(520)
  await expect(dialog.getByRole('button', { name: 'Fechar' })).toBeInViewport()

  await win.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button).toBeFocused()
})

test('revisão: a resposta se abre em 260 ms e, no fim, o anel se fecha uma vez em 900 ms', async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      {
        id: 'EA',
        text: 'Pergunta\nresposta',
        position: { x: 0, y: 0 },
        categoryId: null,
        space: 'study'
      }
    ]
  })
  const { win } = await start(folder)
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await win.getByRole('button', { name: /revisar agora/i }).click()
  const session = win.getByTestId('review-session')
  await session.getByRole('button', { name: /mostrar resposta/i }).click()
  const answer = session.locator('.review-unfold')
  expect(await computedStyle(answer, 'animation-duration')).toBe('0.26s')
  await expect(session.getByTestId('review-answer')).toBeInViewport()

  await session.getByRole('button', { name: /^Fácil/ }).click()
  const ring = session.locator('.ring-sweep .ring-value')
  await expect(ring).toHaveCount(1)
  expect(await computedStyle(ring, 'animation-duration')).toBe('0.9s')
  expect(await computedStyle(ring, 'animation-iteration-count')).toBe('1')
})

test('boas-vindas: a aurora anda de dia e fica parada à noite', async () => {
  const l = await launch(await tempDir('cfg'))
  open.push(l)
  const aurora = l.win.getByTestId('folder-screen').locator('.aurora')
  await expect(aurora).toHaveCount(1)
  expect(await computedStyle(aurora, 'animation-name')).toBe('np-drift')
  // O fundo é maior que a tela, mas não pode criar barras de rolagem.
  expect(await computedStyle(l.win.getByTestId('folder-screen'), 'overflow')).toBe('hidden')
  await l.win.emulateMedia({ colorScheme: 'dark' })
  expect(await computedStyle(aurora, 'animation-name')).toBe('none')
})

test('o menu da nota cabe inteiro na tela, mesmo medido durante a animação de abrir', async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [{ id: 'NA', text: 'Uma', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const { win } = await start(folder)
  await win.locator('[data-note-id="NA"]').click({ button: 'right' })
  const menu = win.getByRole('menu')
  await expect(menu.getByRole('menuitem', { name: 'Excluir nota' })).toBeInViewport({ ratio: 1 })
  await menu.evaluate((el) =>
    Promise.all(
      (el as unknown as { getAnimations(): { finished: Promise<unknown> }[] })
        .getAnimations()
        .map((a) => a.finished)
    )
  )
  await expect(menu).toBeInViewport({ ratio: 1 })
})
