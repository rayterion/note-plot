import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  launch,
  pickFolder,
  readNoteMetas,
  seedFolder,
  tempDir,
  txtFiles,
  type Launched
} from './helpers'

const open: Launched[] = []
test.afterEach(async () => {
  await Promise.all(open.splice(0).map((l) => l.app.close()))
})

async function start(folder: string, userData?: string): Promise<Launched> {
  const l = await launch(userData ?? (await tempDir('cfg')))
  open.push(l)
  await pickFolder(l, folder)
  return l
}

test('Ctrl+N cria uma nota já em edição; digitar e sair grava o .txt', async () => {
  const folder = await tempDir('notes')
  const { win } = await start(folder)
  await win.locator('.react-flow__pane').click()

  await win.keyboard.press('Control+n')
  const editor = win.locator('textarea.note-editor')
  await expect(editor).toBeFocused()
  // fill() é atômico: digitação tecla a tecla pode receber teclas do teclado real da máquina.
  await editor.fill('Criada pelo atalho\nsegunda linha')
  await editor.press('Escape')

  await expect(win.getByText('Criada pelo atalho')).toBeVisible()
  await expect
    .poll(() => txtFiles(folder))
    .toEqual([expect.stringMatching(/-criada-pelo-atalho\.txt$/)])
})

test('Ctrl+B cria um bloco; Ctrl+0 enquadra tudo', async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [{ id: 'NLONGE', text: 'Bem longe', position: { x: 8000, y: 8000 }, categoryId: null }]
  })
  const { win } = await start(folder)
  await win.locator('.react-flow__pane').click()

  await win.keyboard.press('Control+b')
  await expect(win.getByTestId('block-card')).toHaveCount(1)

  await win.locator('.react-flow__controls-zoomin').click()
  await win.locator('.react-flow__controls-zoomin').click()
  await win.keyboard.press('Control+0')
  await expect(win.locator('[data-note-id="NLONGE"]')).toBeInViewport()
  await expect(win.getByTestId('block-card')).toBeInViewport()
})

test('F1 mostra os atalhos e Esc fecha', async () => {
  const { win } = await start(await tempDir('notes'))
  await win.locator('.react-flow__pane').click()

  await win.keyboard.press('F1')
  await expect(win.getByRole('dialog', { name: 'Atalhos' })).toContainText('Ctrl+N')

  await win.keyboard.press('Escape')
  await expect(win.getByRole('dialog')).toHaveCount(0)
})

test('menu da pasta: troca para uma pasta recente sem diálogo', async () => {
  const userData = await tempDir('cfg')
  const a = await tempDir('a')
  const b = await tempDir('b')
  await seedFolder(a, {
    notes: [{ id: 'NA', text: 'Nota da pasta A', position: { x: 0, y: 0 }, categoryId: null }]
  })
  await seedFolder(b, {
    notes: [{ id: 'NB', text: 'Nota da pasta B', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const l = await start(a, userData)
  await l.app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as never
  }, b)
  await l.win.keyboard.press('Control+o')
  await expect(l.win.getByText('Nota da pasta B')).toBeVisible()

  await l.win.getByTestId('folder-path').click()
  await l.win.getByRole('menuitem', { name: a }).click()

  await expect(l.win.getByText('Nota da pasta A')).toBeVisible()
  await expect(l.win.getByTestId('folder-path')).toHaveText(a)
})

test('duas instâncias na mesma pasta (como Windows e Ubuntu no mesmo drive) se enxergam', async () => {
  const folder = await tempDir('shared')
  await seedFolder(folder, {
    blocks: [{ id: 'BCASA', name: 'Casa', position: { x: 0, y: 0 } }],
    notes: [{ id: 'N1', text: 'Nota inicial', position: { x: 0, y: 100 }, categoryId: 'BCASA' }]
  })
  const pc1 = await start(folder)
  const pc2 = await start(folder)

  // PC1 edita; PC2 vê.
  await pc1.win.locator('[data-note-id="N1"]').getByTestId('note-card').dblclick()
  await pc1.win.locator('textarea.note-editor').fill('Nota editada no PC1')
  await pc1.win.locator('textarea.note-editor').press('Escape')
  await expect(pc2.win.getByText('Nota editada no PC1')).toBeVisible({ timeout: 5000 })

  // PC2 cria; PC1 vê.
  await pc2.win.getByRole('button', { name: '+ nota' }).click()
  await pc2.win.locator('textarea.note-editor').fill('Criada no PC2')
  await pc2.win.locator('textarea.note-editor').press('Escape')
  await expect(pc1.win.getByText('Criada no PC2')).toBeVisible({ timeout: 5000 })
  await expect(pc1.win.locator('.react-flow__edge.edge-note-block')).toHaveCount(2)

  // Nada se perdeu nem duplicou no disco.
  expect(await txtFiles(folder)).toHaveLength(2)
  expect(await readNoteMetas(folder)).toHaveLength(2)
  const texts = await Promise.all(
    (await txtFiles(folder)).map((f) => readFile(join(folder, f), 'utf8'))
  )
  expect(texts.sort()).toEqual(['Criada no PC2', 'Nota editada no PC1'])
})
