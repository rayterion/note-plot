import { expect, test, type Page } from '@playwright/test'
import {
  closePanel,
  fillPanel,
  launch,
  pickFolder,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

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

/**
 * Distância do centro da nota ao centro do canvas visível. O canvas é medido na hora: ao abrir a nota,
 * o painel lateral estreita o canvas, e a nota precisa terminar no centro do que sobrou.
 */
async function offCenter(id: string): Promise<number> {
  const canvas = (await win.getByTestId('canvas').boundingBox())!
  const b = (await node(id).boundingBox())!
  return Math.hypot(
    b.x + b.width / 2 - (canvas.x + canvas.width / 2),
    b.y + b.height / 2 - (canvas.y + canvas.height / 2)
  )
}

/** Centralizada e parada: duas medidas seguidas no centro (não um quadro de passagem da animação). */
async function expectSettledAtCenter(id: string): Promise<void> {
  await expect(async () => {
    expect(await offCenter(id)).toBeLessThan(20)
    await win.waitForTimeout(250)
    expect(await offCenter(id)).toBeLessThan(20)
  }).toPass()
}

test('clicar num resultado leva o canvas até a nota', async () => {
  const before = (await node('NLONGE').boundingBox())!

  await searchbox().fill('distante')
  await options().first().click()

  await expectSettledAtCenter('NLONGE')
  const after = (await node('NLONGE').boundingBox())!
  expect(after.width).toBeGreaterThan(before.width)
})

test('Enter vai até o primeiro resultado', async () => {
  await searchbox().fill('distante')
  await searchbox().press('Enter')

  await expectSettledAtCenter('NLONGE')
})

test('editar uma nota com busca ativa atualiza os resultados', async () => {
  // Uma nota fica bem distante, então o canvas abre no zoom de mapa, onde as notas de bloco somem
  // (decisão 70). Vai até o relatório pela busca (Enter aproxima nele), como o usuário faria.
  await searchbox().fill('relatório')
  await searchbox().press('Enter')
  await expectSettledAtCenter('NREL')

  await searchbox().fill('janela')
  await expect(win.getByText('Nada encontrado')).toBeVisible()

  await win.locator('[data-note-id="NREL"]').getByTestId('note-card').dblclick()
  await fillPanel(win, 'consertar a janela')
  await closePanel(win)

  await expect(options()).toHaveCount(1)
  // Enquadra tudo para ver também a nota que não casa.
  await win.locator('.react-flow__controls-fitview').click()
  await expect(node('NREL')).toHaveCSS('opacity', LIT)
  await expect(node('NLAMP')).toHaveCSS('opacity', DIM)
})

test('Ctrl+K coloca o foco na busca', async () => {
  await win.locator('.react-flow__pane').click()
  await win.keyboard.press('Control+k')
  await expect(searchbox()).toBeFocused()
})
