import { expect, test, type Page } from '@playwright/test'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launch, pickFolder, readNoteMetas, tempDir, txtFiles, type Launched } from './helpers'

let launched: Launched
let notes: string

test.beforeEach(async () => {
  notes = await tempDir('notes')
})

test.afterEach(async () => {
  await launched?.app.close()
})

async function open(): Promise<Page> {
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, notes)
  return launched.win
}

async function editNote(win: Page, index: number, text: string): Promise<void> {
  await win.getByTestId('note-card').nth(index).dblclick()
  const editor = win.getByRole('textbox')
  await editor.fill(text)
  await editor.press('Escape')
}

test('um .txt criado por fora (CRLF) aparece como cartão com título', async () => {
  await writeFile(join(notes, 'do-windows.txt'), 'Vindo do Windows\r\nsegunda linha\r\n')

  const win = await open()

  await expect(win.getByTestId('note-card')).toHaveCount(1)
  await expect(win.getByText('Vindo do Windows')).toBeVisible()
  await expect(win.getByText('segunda linha')).toBeVisible()
})

test('criar e editar uma nota grava o .txt com LF e o metadado à parte', async () => {
  const win = await open()

  await win.getByRole('button', { name: 'Nova nota' }).click()
  await expect(win.getByTestId('note-card')).toHaveCount(1)
  await editNote(win, 0, 'Lista de compras\nleite')

  await expect(win.getByText('Lista de compras')).toBeVisible()
  await expect
    .poll(() => txtFiles(notes))
    .toEqual([expect.stringMatching(/-lista-de-compras\.txt$/)])
  const [file] = await txtFiles(notes)
  expect(await readFile(join(notes, file!), 'utf8')).toBe('Lista de compras\nleite')
  const [meta] = await readNoteMetas(notes)
  expect(meta).toMatchObject({ fileName: file, categoryId: null })
})

test('duplo clique no fundo cria uma nota ali', async () => {
  const win = await open()

  await win.locator('.react-flow__pane').dblclick({ position: { x: 400, y: 300 } })

  await expect(win.getByTestId('note-card')).toHaveCount(1)
  await expect.poll(async () => (await txtFiles(notes)).length).toBe(1)
})

test('bloco de categoria: criar, renomear e adicionar nota ligada por fio', async () => {
  const win = await open()

  await win.getByRole('button', { name: 'Novo bloco' }).click()
  await win.getByText('Nova categoria').dblclick()
  const input = win.getByRole('textbox')
  await input.fill('Casa')
  await input.press('Enter')
  await expect(win.getByText('Casa')).toBeVisible()

  await win.getByRole('button', { name: '+ nota' }).click()

  await expect(win.getByTestId('note-card')).toHaveCount(1)
  await expect(win.locator('.react-flow__edge.edge-note-block')).toHaveCount(1)
  await expect
    .poll(async () => (await readNoteMetas(notes))[0]?.categoryId)
    .toEqual(expect.any(String))
})

test('arrastar uma nota salva a nova posição e ela volta no mesmo lugar', async () => {
  const win = await open()
  await win.getByRole('button', { name: 'Nova nota' }).click()
  // Nota nova abre no editor (o foco chega quando o nó aparece); fecha antes de arrastar.
  await expect(win.locator('textarea.note-editor')).toBeFocused()
  await win.locator('textarea.note-editor').press('Escape')
  await expect(win.locator('textarea.note-editor')).toHaveCount(0)
  const card = win.getByTestId('note-card')
  await expect(card).toHaveCount(1)
  await expect(card).toBeVisible()
  await expect.poll(async () => (await readNoteMetas(notes)).length).toBe(1)
  const before = (await readNoteMetas(notes))[0]!.position as { x: number; y: number }

  const box = (await card.boundingBox())!
  await win.mouse.move(box.x + 20, box.y + 20)
  await win.mouse.down()
  await win.mouse.move(box.x + 220, box.y + 120, { steps: 10 })
  await win.mouse.up()

  await expect
    .poll(async () => ((await readNoteMetas(notes))[0]!.position as { x: number }).x)
    .toBeGreaterThan(before.x + 20)

  await launched.app.close()
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, notes)
  const after = (await readNoteMetas(notes))[0]!.position
  expect(after).not.toEqual(before)
})

test('arrastar um bloco salva a nova posição', async () => {
  const win = await open()
  await win.getByRole('button', { name: 'Novo bloco' }).click()
  const block = win.getByTestId('block-card')
  await expect(block).toHaveCount(1)
  const blockX = async () => {
    const dir = join(notes, '.noteplot', 'blocks')
    const [name] = await readdir(dir)
    return JSON.parse(await readFile(join(dir, name!), 'utf8')).position.x as number
  }
  const before = await blockX()

  const box = (await block.boundingBox())!
  await win.mouse.move(box.x + 30, box.y + 12)
  await win.mouse.down()
  await win.mouse.move(box.x + 230, box.y + 112, { steps: 10 })
  await win.mouse.up()

  await expect.poll(blockX).toBeGreaterThan(before + 20)
})
