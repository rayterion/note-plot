// Nota sem categoria posta num bloco, nota em dois blocos, tirar de um bloco e o traçado dos fios.

import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  edgeMidpoint,
  launch,
  linkFiles,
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

test.describe('botão × no fio', () => {
  test.beforeEach(async () => {
    folder = await tempDir('notes')
    await seedFolder(folder, {
      blocks: [CASA, TRABALHO],
      notes: [
        {
          id: 'NLAMP',
          text: 'Trocar lâmpada',
          position: { x: 0, y: 260 },
          categoryId: CASA.id,
          categoryIds: [CASA.id, TRABALHO.id]
        }
      ]
    })
    launched = await launch(await tempDir('cfg'))
    await pickFolder(launched, folder)
  })

  const removeButton = (win: Page) => win.getByRole('button', { name: 'Tirar a nota deste bloco' })

  test('passar o mouse no fio mostra o ×; clicar tira a nota só daquele bloco', async () => {
    const win = launched.win
    await expect(removeButton(win)).toHaveCount(0)
    const mid = await edgeMidpoint(edge(win, `cat-NLAMP-${CASA.id}`))

    await win.mouse.move(mid.x, mid.y)
    await expect(removeButton(win)).toHaveCount(1)
    await removeButton(win).click()

    await expect.poll(() => categoriesOf('NLAMP')).toEqual([TRABALHO.id])
    await expect(edge(win, `cat-NLAMP-${CASA.id}`)).toHaveCount(0)
    await expect(edge(win, `cat-NLAMP-${TRABALHO.id}`)).toHaveCount(1)
    // A nota fica.
    await expect(note(win, 'NLAMP')).toHaveCount(1)
  })

  test('o × some quando o mouse sai do fio', async () => {
    const win = launched.win
    const mid = await edgeMidpoint(edge(win, `cat-NLAMP-${CASA.id}`))
    await win.mouse.move(mid.x, mid.y)
    await expect(removeButton(win)).toHaveCount(1)

    await win.mouse.move(mid.x + 400, mid.y + 300)

    await expect(removeButton(win)).toHaveCount(0)
    expect(await categoriesOf('NLAMP')).toEqual([CASA.id, TRABALHO.id])
  })

  test('clicar no meio do fio só seleciona; não acerta o ×', async () => {
    const win = launched.win
    const wire = edge(win, `cat-NLAMP-${CASA.id}`)
    const mid = await edgeMidpoint(wire)

    await win.mouse.move(mid.x, mid.y)
    await expect(removeButton(win)).toHaveCount(1)
    await win.mouse.click(mid.x, mid.y)

    await expect(wire).toHaveClass(/selected/)
    await win.waitForTimeout(300)
    expect(await categoriesOf('NLAMP')).toEqual([CASA.id, TRABALHO.id])
  })

  test('com o fio selecionado (clique), o × continua lá mesmo sem o mouse em cima', async () => {
    const win = launched.win
    const wire = edge(win, `cat-NLAMP-${TRABALHO.id}`)
    const mid = await edgeMidpoint(wire)

    await win.mouse.click(mid.x, mid.y)
    await expect(wire).toHaveClass(/selected/)
    await win.mouse.move(mid.x + 400, mid.y + 300)
    await win.waitForTimeout(500)
    await removeButton(win).click()

    await expect.poll(() => categoriesOf('NLAMP')).toEqual([CASA.id])
  })
})

test('o × também remove a ligação entre duas notas', async () => {
  folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      { id: 'N1', text: 'Um', position: { x: 0, y: 0 }, categoryId: null },
      { id: 'N2', text: 'Dois', position: { x: 600, y: 0 }, categoryId: null }
    ]
  })
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, folder)
  const win = launched.win
  await note(win, 'N1').hover()
  await drag(win, await center(note(win, 'N1').locator('.link-handle')), note(win, 'N2'))
  await expect.poll(() => linkFiles(folder)).toHaveLength(1)

  const mid = await edgeMidpoint(win.locator('.react-flow__edge.edge-note-note'))
  await win.mouse.move(mid.x, mid.y)
  await win.getByRole('button', { name: 'Remover ligação' }).click()

  await expect.poll(() => linkFiles(folder)).toHaveLength(0)
  await expect(win.getByTestId('note-card')).toHaveCount(2)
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

test.describe('organizar', () => {
  test.beforeEach(async () => {
    folder = await tempDir('notes')
    await seedFolder(folder, {
      blocks: [CASA, TRABALHO],
      notes: [
        { id: 'NA', text: 'A', position: { x: 600, y: 900 }, categoryId: CASA.id },
        { id: 'NB', text: 'B', position: { x: -500, y: 400 }, categoryId: CASA.id },
        { id: 'NT', text: 'T', position: { x: 300, y: 1200 }, categoryId: TRABALHO.id },
        { id: 'NS', text: 'Solta', position: { x: 1500, y: 900 }, categoryId: null }
      ]
    })
    launched = await launch(await tempDir('cfg'))
    await pickFolder(launched, folder)
  })

  const position = async (id: string) =>
    (await readNoteMeta(folder, id)).position as { x: number; y: number }

  test('"Organizar" no bloco põe as notas dele em grade embaixo dele; "Desfazer" volta', async () => {
    const win = launched.win
    const before = { NA: await position('NA'), NB: await position('NB'), NT: await position('NT') }

    await block(win, CASA.id).getByRole('button', { name: 'Organizar' }).click()

    // Ordem de leitura: NB (mais acima) primeiro, depois NA.
    await expect.poll(() => position('NB')).toEqual({ x: 0, y: 100 })
    expect(await position('NA')).toEqual({ x: 240, y: 100 })
    expect(await position('NT')).toEqual(before.NT)
    await expect(win.getByRole('status')).toHaveText('2 notas organizadas em grade')

    await win.getByRole('button', { name: 'Desfazer' }).click()

    await expect.poll(() => position('NA')).toEqual(before.NA)
    expect(await position('NB')).toEqual(before.NB)
  })

  test('"Organizar tudo" arruma cada bloco e põe as sem categoria à esquerda', async () => {
    const win = launched.win

    await win.getByRole('button', { name: 'Organizar tudo' }).click()

    await expect.poll(() => position('NT')).toEqual({ x: TRABALHO.position.x, y: 100 })
    expect(await position('NB')).toEqual({ x: 0, y: 100 })
    const solta = await position('NS')
    expect(solta.x + 240).toBeLessThanOrEqual(0)
    // Nada se sobrepõe na tela (depois de os cartões deslizarem até o lugar novo).
    await expect.poll(() => cardsOverlap(win)).toBe(false)
  })
})

async function cardsOverlap(win: Page): Promise<boolean> {
  const boxes = await win.getByTestId('note-card').evaluateAll((els) =>
    els.map((el) => {
      const r = (el as unknown as { getBoundingClientRect(): DOMRectLike }).getBoundingClientRect()
      return { x: r.x, y: r.y, w: r.width, h: r.height }
    })
  )
  return boxes.some((a, i) =>
    boxes
      .slice(i + 1)
      .some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
  )
}

interface DOMRectLike {
  x: number
  y: number
  width: number
  height: number
}
