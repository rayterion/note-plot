import { expect, test, type Page } from '@playwright/test'
import { launch, pickFolder, seedFolder, tempDir, type Launched } from './helpers'

let launched: Launched
let win: Page

test.beforeEach(async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    blocks: [
      { id: 'BCASA', name: 'Casa', position: { x: 0, y: 0 } },
      { id: 'BTRAB', name: 'Trabalho', position: { x: 900, y: 0 } }
    ],
    notes: [
      {
        id: 'NLAMP',
        text: 'Trocar lâmpada\nda cozinha #urgente',
        position: { x: 0, y: 100 },
        categoryId: 'BCASA'
      },
      {
        id: 'NREL',
        text: 'Relatório mensal\nentregar sexta',
        position: { x: 900, y: 100 },
        categoryId: 'BTRAB'
      },
      {
        id: 'NLONGE',
        text: 'Nota distante\nfalar da lâmpada do quintal',
        position: { x: 6000, y: 4000 },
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

const searchbox = () => win.getByRole('searchbox')
const options = () => win.getByRole('option')
const node = (id: string) => win.locator(`[data-note-id="${id}"]`)
const blockNode = (id: string) => win.locator(`[data-block-id="${id}"]`)
const LIT = '1'
const DIM = '0.25'

test('resultados aparecem enquanto digita, com título, trecho destacado e categoria', async () => {
  await searchbox().pressSequentially('lamp')

  await expect(options()).toHaveCount(2)
  await expect(options().first()).toContainText('Trocar lâmpada')
  await expect(options().first()).toContainText('Casa')
  await expect(options().nth(1)).toContainText('sem categoria')
  await expect(options().nth(1).locator('mark')).toHaveText('lâmpada')
})

test('no canvas, as notas que casam acendem e as outras esmaecem', async () => {
  await searchbox().fill('cozinha')

  await expect(node('NLAMP')).toHaveCSS('opacity', LIT)
  await expect(node('NLAMP').getByTestId('note-card')).toHaveCSS('border-top-style', 'solid')
  await expect(node('NREL')).toHaveCSS('opacity', DIM)
  await expect(blockNode('BTRAB')).toHaveCSS('opacity', DIM)
  await expect(blockNode('BCASA')).toHaveCSS('opacity', LIT)
})

test('Escape limpa a busca e o canvas volta ao normal', async () => {
  await searchbox().fill('cozinha')
  await expect(node('NREL')).toHaveCSS('opacity', DIM)

  await searchbox().press('Escape')

  await expect(searchbox()).toHaveValue('')
  await expect(win.locator('.canvas.searching')).toHaveCount(0)
  await expect(node('NREL')).toHaveCSS('opacity', LIT)
})

test('tolera erro de digitação', async () => {
  await searchbox().fill('relatoro')
  await expect(options()).toHaveCount(1)
  await expect(options().first()).toContainText('Relatório mensal')
})

test('filtros cat:, tag:, data: e ligada:', async () => {
  await searchbox().fill('cat:trabalho')
  await expect(options()).toHaveCount(1)
  await expect(options().first()).toContainText('Relatório')

  await searchbox().fill('tag:urgente')
  await expect(options()).toHaveCount(1)
  await expect(options().first()).toContainText('Trocar lâmpada')

  await searchbox().fill('data:2020')
  await expect(win.getByText('Nada encontrado')).toBeVisible()

  await searchbox().fill('ligada:sim')
  await expect(win.getByText('Nada encontrado')).toBeVisible()

  await searchbox().fill('data:amanhã')
  await expect(win.getByText('Data inválida em data:amanhã')).toBeVisible()
})

test('clicar num resultado leva o canvas até a nota', async () => {
  const canvas = (await win.getByTestId('canvas').boundingBox())!
  const before = (await node('NLONGE').boundingBox())!

  await searchbox().fill('distante')
  await options().first().click()

  await expect
    .poll(async () => {
      const b = (await node('NLONGE').boundingBox())!
      const dx = b.x + b.width / 2 - (canvas.x + canvas.width / 2)
      const dy = b.y + b.height / 2 - (canvas.y + canvas.height / 2)
      return Math.hypot(dx, dy)
    })
    .toBeLessThan(20)
  const after = (await node('NLONGE').boundingBox())!
  expect(after.width).toBeGreaterThan(before.width)
})

test('Enter vai até o primeiro resultado', async () => {
  const canvas = (await win.getByTestId('canvas').boundingBox())!
  await searchbox().fill('distante')
  await searchbox().press('Enter')

  await expect
    .poll(async () => {
      const b = (await node('NLONGE').boundingBox())!
      return Math.abs(b.x + b.width / 2 - (canvas.x + canvas.width / 2))
    })
    .toBeLessThan(20)
})

test('editar uma nota com busca ativa atualiza os resultados', async () => {
  await searchbox().fill('janela')
  await expect(win.getByText('Nada encontrado')).toBeVisible()

  // O canvas está de longe (uma nota fica bem distante): o duplo clique aproxima e abre o editor.
  await win.locator('[data-note-id="NREL"]').getByTestId('note-card').dblclick()
  const editor = win.locator('textarea.note-editor')
  await editor.fill('Relatório mensal\nconsertar a janela')
  await editor.press('Escape')

  await expect(options()).toHaveCount(1)
  await expect(node('NREL')).toHaveCSS('opacity', LIT)
  await expect(node('NLAMP')).toHaveCSS('opacity', DIM)
})

test('Ctrl+K coloca o foco na busca', async () => {
  await win.locator('.react-flow__pane').click()
  await win.keyboard.press('Control+k')
  await expect(searchbox()).toBeFocused()
})
