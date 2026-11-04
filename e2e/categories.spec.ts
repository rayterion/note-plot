// Nota sem categoria posta num bloco, nota em dois blocos, tirar de um bloco e o traçado dos fios.

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  edgeMidpoint,
  launch,
  pickFolder,
  readNoteMeta,
  seedFolder,
  tempDir,
  type Launched,
  type SvgPath
} from './helpers'

let launched: Launched
let folder: string

const CASA = { id: 'BCASA', name: 'Casa', position: { x: 0, y: 0 } }
const TRABALHO = { id: 'BTRAB', name: 'Trabalho', position: { x: 900, y: 0 } }

const note = (win: Page, id: string) => win.locator(`[data-note-id="${id}"]`)
const block = (win: Page, id: string) => win.locator(`[data-block-id="${id}"]`)
const edge = (win: Page, id: string) => win.getByTestId(`rf__edge-${id}`)
const categoryWires = (win: Page) => win.locator('.react-flow__edge.edge-note-block')
const categoriesOf = async (id: string) => (await readNoteMeta(folder, id)).categoryIds

async function center(locator: Locator) {
  const b = (await locator.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

async function drag(win: Page, from: { x: number; y: number }, to: Locator) {
  const target = await center(to)
  await win.mouse.move(from.x, from.y)
  await win.mouse.down()
  await win.mouse.move(target.x, target.y, { steps: 15 })
  await win.mouse.up()
}

test.afterEach(async () => {
  await launched.app.close()
})

test.describe('pôr e tirar notas de categorias', () => {
  test.beforeEach(async () => {
    folder = await tempDir('notes')
    await seedFolder(folder, {
      blocks: [CASA, TRABALHO],
      notes: [
        { id: 'NLAMP', text: 'Trocar lâmpada', position: { x: 0, y: 160 }, categoryId: CASA.id },
        { id: 'NSOLTA', text: 'Ideia solta', position: { x: 450, y: 450 }, categoryId: null }
      ]
    })
    launched = await launch(await tempDir('cfg'))
    await pickFolder(launched, folder)
  })

  test('nota sem categoria: arrastar o ponto dela até um bloco a põe nele', async () => {
    const win = launched.win
    await expect(categoryWires(win)).toHaveCount(1)
    await note(win, 'NSOLTA').hover()

    await drag(
      win,
      await center(note(win, 'NSOLTA').locator('.link-handle')),
      block(win, TRABALHO.id)
    )

    await expect.poll(() => categoriesOf('NSOLTA')).toEqual([TRABALHO.id])
    expect((await readNoteMeta(folder, 'NSOLTA')).categoryId).toBe(TRABALHO.id)
    await expect(edge(win, `cat-NSOLTA-${TRABALHO.id}`)).toHaveCount(1)
    await expect(categoryWires(win)).toHaveCount(2)
  })

  test('arrastar o ponto do bloco até uma nota sem categoria a põe nele', async () => {
    const win = launched.win
    await block(win, TRABALHO.id).hover()

    await drag(
      win,
      await center(block(win, TRABALHO.id).locator('.cat-handle')),
      note(win, 'NSOLTA')
    )

    await expect.poll(() => categoriesOf('NSOLTA')).toEqual([TRABALHO.id])
    await expect(edge(win, `cat-NSOLTA-${TRABALHO.id}`)).toHaveCount(1)
  })

  test('a mesma nota em dois blocos pelo menu, e tirar de um deles', async () => {
    const win = launched.win
    await note(win, 'NLAMP').getByTestId('note-card').click({ button: 'right' })
    const item = (name: string) => win.getByRole('menuitemcheckbox', { name })
    await expect(item('Casa')).toHaveAttribute('aria-checked', 'true')
    await expect(item('Trabalho')).toHaveAttribute('aria-checked', 'false')

    await item('Trabalho').click()

    await expect.poll(() => categoriesOf('NLAMP')).toEqual([CASA.id, TRABALHO.id])
    await expect(item('Trabalho')).toHaveAttribute('aria-checked', 'true')
    await expect(edge(win, `cat-NLAMP-${CASA.id}`)).toHaveCount(1)
    await expect(edge(win, `cat-NLAMP-${TRABALHO.id}`)).toHaveCount(1)

    await item('Casa').click()

    await expect.poll(() => categoriesOf('NLAMP')).toEqual([TRABALHO.id])
    await expect(categoryWires(win)).toHaveCount(1)
    await expect(edge(win, `cat-NLAMP-${TRABALHO.id}`)).toHaveCount(1)
  })

  test('a nota em dois blocos continua nos dois depois de reabrir o app', async () => {
    const win = launched.win
    await note(win, 'NLAMP').getByTestId('note-card').click({ button: 'right' })
    await win.getByRole('menuitemcheckbox', { name: 'Trabalho' }).click()
    await expect.poll(() => categoriesOf('NLAMP')).toEqual([CASA.id, TRABALHO.id])
    await launched.app.close()

    launched = await launch(await tempDir('cfg'))
    await pickFolder(launched, folder)

    await expect(categoryWires(launched.win)).toHaveCount(2)
  })

  test('selecionar o fio de categoria e apertar Delete tira a nota do bloco', async () => {
    const win = launched.win
    const wire = edge(win, `cat-NLAMP-${CASA.id}`)
    const mid = await edgeMidpoint(wire)

    await win.mouse.click(mid.x, mid.y)
    await expect(wire).toHaveClass(/selected/)
    await win.keyboard.press('Delete')

    await expect.poll(() => categoriesOf('NLAMP')).toEqual([])
    await expect(categoryWires(win)).toHaveCount(0)
    // A nota e os blocos ficam.
    await expect(win.getByTestId('note-card')).toHaveCount(2)
    await expect(win.getByTestId('block-card')).toHaveCount(2)
  })
})

test.describe('traçado dos fios', () => {
  test.beforeEach(async () => {
    folder = await tempDir('notes')
    await seedFolder(folder, {
      blocks: [
        { id: 'BBAIXO', name: 'Embaixo', position: { x: 0, y: 700 } },
        { id: 'BLONGE', name: 'Longe', position: { x: 900, y: 0 } }
      ],
      notes: [
        // Nota acima do próprio bloco.
        { id: 'NCIMA', text: 'Acima do bloco', position: { x: 0, y: 300 }, categoryId: 'BBAIXO' },
        // Nota bem abaixo do bloco, com uma nota solta no caminho.
        { id: 'NFUNDO', text: 'Lá no fundo', position: { x: 900, y: 900 }, categoryId: 'BLONGE' },
        { id: 'NMEIO', text: 'No caminho', position: { x: 900, y: 400 }, categoryId: null }
      ]
    })
    launched = await launch(await tempDir('cfg'))
    await pickFolder(launched, folder)
  })

  test('nota acima do bloco: o fio sobe pelo vão, sem passar por cima do bloco nem da nota', async () => {
    const win = launched.win
    const wire = edge(win, 'cat-NCIMA-BBAIXO').locator('path.react-flow__edge-path')
    await expect(wire).toHaveCount(1)
    const path = (await wire.boundingBox())!
    const blockBox = (await block(win, 'BBAIXO').boundingBox())!
    const noteBox = (await note(win, 'NCIMA').boundingBox())!

    // O fio fica todo entre a base da nota e o topo do bloco (folga de meio ponto de ligação).
    expect(path.y).toBeGreaterThanOrEqual(noteBox.y + noteBox.height - 6)
    expect(path.y + path.height).toBeLessThanOrEqual(blockBox.y + 6)
  })

  test('um fio que cruza um cartão passa por baixo dele', async () => {
    const win = launched.win
    const wire = edge(win, 'cat-NFUNDO-BLONGE').locator('path.react-flow__edge-path')
    await expect(wire).toHaveCount(1)
    const box = (await note(win, 'NMEIO').boundingBox())!
    // Ponto do fio na altura do meio do cartão que está no caminho.
    const crossing = await wire.evaluate(
      (path, y) => {
        const p = path as unknown as SvgPath
        const m = p.getScreenCTM()!
        const total = p.getTotalLength()
        let best = { x: 0, y: Infinity }
        for (let i = 0; i <= 200; i++) {
          const pt = p.getPointAtLength((total * i) / 200)
          const screen = { x: pt.x * m.a + pt.y * m.c + m.e, y: pt.x * m.b + pt.y * m.d + m.f }
          if (Math.abs(screen.y - y) < Math.abs(best.y - y)) best = screen
        }
        return best
      },
      box.y + box.height / 2
    )
    expect(crossing.x).toBeGreaterThan(box.x)
    expect(crossing.x).toBeLessThan(box.x + box.width)

    // Ali, quem aparece é o cartão, não o fio.
    const topmost = await win.evaluate(({ x, y }) => {
      type Hit = { closest(sel: string): { getAttribute(name: string): string | null } | null }
      const doc = (
        globalThis as unknown as {
          document: { elementFromPoint(x: number, y: number): Hit | null }
        }
      ).document
      return doc.elementFromPoint(x, y)?.closest('[data-note-id]')?.getAttribute('data-note-id')
    }, crossing)
    expect(topmost).toBe('NMEIO')
  })
})
