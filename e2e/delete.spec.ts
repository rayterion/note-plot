import { expect, test, type Page } from '@playwright/test'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  fillPanel,
  launch,
  openNoteInPanel,
  pickFolder,
  seedFolder,
  tempDir,
  txtFiles,
  type Launched
} from './helpers'

let launched: Launched
let win: Page
let folder: string

test.beforeEach(async () => {
  folder = await tempDir('notes')
  await seedFolder(folder, {
    blocks: [{ id: 'BCASA', name: 'Casa', position: { x: 0, y: 0 } }],
    notes: [
      {
        id: 'NLAMP',
        text: 'Trocar lâmpada\nda cozinha',
        position: { x: 0, y: 100 },
        categoryId: 'BCASA'
      },
      {
        id: 'NPROMPT',
        text: 'Prompt\ncorpo do prompt',
        position: { x: 600, y: 100 },
        categoryId: null
      }
    ]
  })
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, folder)
  win = launched.win
})

test.afterEach(async () => {
  await launched.app.close()
})

const card = (id: string) => win.locator(`[data-note-id="${id}"]`).getByTestId('note-card')
const trashDirs = () => readdir(join(folder, '.noteplot', 'trash')).catch(() => [] as string[])

test('excluir uma nota leva o .txt para a lixeira da pasta; "Desfazer" traz de volta', async () => {
  await card('NPROMPT').click({ button: 'right' })
  await win.getByRole('menuitem', { name: 'Excluir nota' }).click()

  await expect(card('NPROMPT')).toHaveCount(0)
  await expect(win.locator('.toast')).toContainText('Nota excluída')
  expect(await txtFiles(folder)).toEqual(['NLAMP-seed.txt'])
  const [trashId] = await trashDirs()
  expect(
    await readFile(join(folder, '.noteplot', 'trash', trashId!, 'NPROMPT-seed.txt'), 'utf8')
  ).toBe('corpo do prompt')

  await win.locator('.toast').getByRole('button', { name: 'Desfazer' }).click()

  await expect(card('NPROMPT')).toHaveCount(1)
  expect((await txtFiles(folder)).sort()).toEqual(['NLAMP-seed.txt', 'NPROMPT-seed.txt'])
  expect(await readFile(join(folder, 'NPROMPT-seed.txt'), 'utf8')).toBe('corpo do prompt')
  expect(await trashDirs()).toEqual([])
})

test('excluir pelo painel guarda na lixeira também o que ainda não tinha sido salvo', async () => {
  await openNoteInPanel(win, 'NPROMPT')
  await fillPanel(win, 'editado e não salvo')

  await win.getByTestId('side-panel').getByRole('button', { name: 'Excluir nota' }).click()

  await expect(win.getByTestId('side-panel')).toHaveCount(0)
  await expect(card('NPROMPT')).toHaveCount(0)
  const [trashId] = await trashDirs()
  const trashed = await readdir(join(folder, '.noteplot', 'trash', trashId!))
  const txt = trashed.find((f) => f.endsWith('.txt'))!
  expect(await readFile(join(folder, '.noteplot', 'trash', trashId!, txt), 'utf8')).toBe(
    'editado e não salvo'
  )
})

test('excluir uma categoria mantém as notas, sem categoria; "Desfazer" refaz o bloco e o fio', async () => {
  await expect(win.locator('.react-flow__edge.edge-note-block')).toHaveCount(1)
  await win.locator('.block-card').hover()

  await win.getByRole('button', { name: 'Excluir categoria' }).click()

  await expect(win.locator('.block-card')).toHaveCount(0)
  await expect(card('NLAMP')).toHaveCount(1)
  await expect(win.locator('.react-flow__edge.edge-note-block')).toHaveCount(0)
  await expect(win.locator('.toast')).toContainText('as notas ficaram')

  await win.locator('.toast').getByRole('button', { name: 'Desfazer' }).click()

  await expect(win.locator('.block-card')).toHaveCount(1)
  await expect(win.locator('.react-flow__edge.edge-note-block')).toHaveCount(1)
})
