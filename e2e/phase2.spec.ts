import { expect, test, type Locator, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  edgeMidpoint,
  launch,
  linkFiles,
  pickFolder,
  readNoteMeta,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

let launched: Launched
let folder: string

const CASA = { id: 'BCASA', name: 'Casa', position: { x: 0, y: 0 } }
const TRABALHO = { id: 'BTRAB', name: 'Trabalho', position: { x: 900, y: 0 } }

test.beforeEach(async () => {
  folder = await tempDir('notes')
  await seedFolder(folder, {
    blocks: [CASA, TRABALHO],
    notes: [
      { id: 'NLAMP', text: 'Trocar lâmpada', position: { x: 0, y: 100 }, categoryId: CASA.id },
      { id: 'NSOLTA', text: 'Ideia solta', position: { x: 450, y: 450 }, categoryId: null }
    ]
  })
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, folder)
})

test.afterEach(async () => {
  await launched.app.close()
})

const note = (win: Page, id: string) => win.locator(`[data-note-id="${id}"]`)
const block = (win: Page, id: string) => win.locator(`[data-block-id="${id}"]`)

async function drag(
  win: Page,
  from: { x: number; y: number },
  to: Locator | { x: number; y: number }
) {
  const target =
    'x' in to
      ? to
      : await to.boundingBox().then((b) => ({ x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 }))
  await win.mouse.move(from.x, from.y)
  await win.mouse.down()
  await win.mouse.move(target.x, target.y, { steps: 15 })
  await win.mouse.up()
}

async function center(locator: Locator) {
  const b = (await locator.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test('arrastar a ponta do fio até outro bloco muda a categoria e leva a nota até lá', async () => {
  const win = launched.win
  await expect(win.locator('.react-flow__edge.edge-note-block')).toHaveCount(1)
  const anchor = win.locator('.react-flow__edge.edge-note-block .react-flow__edgeupdater-source')

  await drag(win, await center(anchor), block(win, TRABALHO.id))

  await expect.poll(async () => (await readNoteMeta(folder, 'NLAMP')).categoryId).toBe(TRABALHO.id)
  const position = (await readNoteMeta(folder, 'NLAMP')).position as { x: number; y: number }
  expect(Math.abs(position.x - TRABALHO.position.x)).toBeLessThan(800)
  await expect(win.locator('.react-flow__edge.edge-note-block')).toHaveCount(1)
  // O cartão desliza até perto do novo bloco.
  await expect
    .poll(async () => (await center(note(win, 'NLAMP'))).x)
    .toBeGreaterThan((await center(block(win, TRABALHO.id))).x - 200)
})

test('soltar o fio no vazio não muda nada', async () => {
  const win = launched.win
  const anchor = win.locator('.react-flow__edge.edge-note-block .react-flow__edgeupdater-source')
  const a = await center(anchor)

  await drag(win, a, { x: a.x, y: a.y + 400 })

  await win.waitForTimeout(300)
  expect((await readNoteMeta(folder, 'NLAMP')).categoryId).toBe(CASA.id)
})

for (const corner of ['bottom-right', 'top-left'] as const) {
  test(`nota de categoria solta longe do bloco fica onde foi solta (${corner})`, async () => {
    const win = launched.win
    // Zoom out: o canto da janela fica bem longe do bloco.
    for (let i = 0; i < 4; i++) await win.locator('.react-flow__controls-zoomout').click()
    const viewport = await win.evaluate(() => {
      const w = globalThis as unknown as { innerWidth: number; innerHeight: number }
      return { width: w.innerWidth, height: w.innerHeight }
    })
    const target =
      corner === 'bottom-right'
        ? { x: viewport.width - 60, y: viewport.height - 60 }
        : { x: 120, y: 140 }

    const start = (await readNoteMeta(folder, 'NLAMP')).position

    await drag(win, await center(note(win, 'NLAMP')), target)

    await expect.poll(async () => (await readNoteMeta(folder, 'NLAMP')).position).not.toEqual(start)
    // E o cartão continua lá na tela, sem voltar.
    await win.waitForTimeout(500)
    const box = (await note(win, 'NLAMP').boundingBox())!
    expect(Math.abs(box.x + box.width / 2 - target.x)).toBeLessThan(150)
    expect((await readNoteMeta(folder, 'NLAMP')).categoryIds ?? [CASA.id]).toContain(CASA.id)
  })
}

test('arrastar um bloco leva junto as notas dele, e só as dele', async () => {
  const win = launched.win
  const solta = (await readNoteMeta(folder, 'NSOLTA')).position
  const header = block(win, CASA.id).locator('.block-header')
  const from = await center(header)

  await drag(win, from, { x: from.x, y: from.y + 150 })

  await expect
    .poll(async () => ((await readNoteMeta(folder, 'NLAMP')).position as { y: number }).y)
    .toBeGreaterThan(150)
  expect((await readNoteMeta(folder, 'NSOLTA')).position).toEqual(solta)
})

test('ligar duas notas pelo ponto lateral e remover o fio com Delete', async () => {
  const win = launched.win
  await note(win, 'NLAMP').hover()
  const handle = note(win, 'NLAMP').locator('.link-handle')

  await drag(win, await center(handle), note(win, 'NSOLTA'))

  await expect(win.locator('.react-flow__edge.edge-note-note')).toHaveCount(1)
  await expect.poll(() => linkFiles(folder)).toHaveLength(1)

  const mid = await edgeMidpoint(win.locator('.react-flow__edge.edge-note-note'))
  await win.mouse.click(mid.x, mid.y)
  await expect(win.locator('.react-flow__edge.edge-note-note.selected')).toHaveCount(1)
  await win.keyboard.press('Delete')

  await expect(win.locator('.react-flow__edge.edge-note-note')).toHaveCount(0)
  await expect.poll(() => linkFiles(folder)).toHaveLength(0)
  // Delete não apaga notas nem blocos.
  await expect(win.getByTestId('note-card')).toHaveCount(2)
  await expect(win.getByTestId('block-card')).toHaveCount(2)
})

test('mudanças feitas por fora aparecem sem reabrir o app', async () => {
  const win = launched.win

  await writeFile(
    join(folder, 'NLAMP-seed.txt'),
    'Trocar lâmpada\r\nda cozinha, editado no Windows'
  )
  await writeFile(join(folder, 'externa.txt'), 'Criada no outro PC')

  await expect(win.getByText('da cozinha, editado no Windows')).toBeVisible({ timeout: 5000 })
  // A nota nova entra na coluna de entrada, fora da tela: Ctrl+0 enquadra tudo.
  await expect
    .poll(async () => {
      await win.locator('.react-flow__pane').click()
      await win.keyboard.press('Control+0')
      return win.getByTestId('note-card').count()
    })
    .toBe(3)
  await expect(win.getByText('Criada no outro PC')).toBeVisible()
})
