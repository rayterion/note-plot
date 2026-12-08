import { expect, test, type Page } from '@playwright/test'
import { computedStyle, launch, pickFolder, seedFolder, tempDir, type Launched } from './helpers'

// Cartões legíveis de longe: com o zoom afastado, ícone e título crescem e a cor ocupa o cartão.

let launched: Launched
let win: Page

test.beforeEach(async () => {
  const folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      { id: 'NAZUL', text: 'Prompt de revisão\ncorpo', position: { x: 0, y: 0 }, categoryId: null },
      { id: 'NSEM', text: 'Lembrete\ncomprar pão', position: { x: 300, y: 0 }, categoryId: null }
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
const zoomOut = async (times: number) => {
  for (let i = 0; i < times; i++) await win.locator('.react-flow__controls-zoomout').click()
}
const zoom = () =>
  win
    .locator('.react-flow__viewport')
    .evaluate((el) => Number(/scale\(([\d.]+)\)/.exec(el.getAttribute('style') ?? '')?.[1]))

test('de longe: título maior, ícone e cor no cartão inteiro; de perto volta ao normal', async () => {
  await card('NAZUL').click({ button: 'right' })
  await win.getByRole('menuitemradio', { name: 'azul' }).click()
  await card('NAZUL').click({ button: 'right' })
  await win.getByRole('menuitemradio', { name: 'Estrela' }).click()
  await expect(card('NAZUL').locator('[data-icon="estrela"]')).toHaveCount(1)
  const nearHeight = (await card('NAZUL').boundingBox())!.height

  await zoomOut(6)
  await expect(card('NAZUL')).toHaveClass(/far/)
  const z = await zoom()
  expect(z).toBeLessThan(0.4)

  const titlePx = parseFloat(await computedStyle(card('NAZUL'), 'font-size'))
  expect(titlePx).toBeGreaterThan(16)
  // Na tela, o título fica perto de 12 px (o cartão encolhe com o zoom, a letra não tanto).
  expect(titlePx * z).toBeGreaterThan(9)
  await expect(card('NAZUL').locator('.far-title [data-icon="estrela"]')).toHaveCount(1)
  await expect(card('NAZUL')).toHaveText('Prompt de revisão')
  // A cor no cartão inteiro: o fundo deixa de ser o papel.
  const farBg = await computedStyle(card('NAZUL'), 'background-color')
  const plainBg = await computedStyle(card('NSEM'), 'background-color')
  expect(farBg).not.toBe(plainBg)

  // Mais longe, o título cresce mais (até o teto que cabe no cartão).
  await zoomOut(2)
  expect(parseFloat(await computedStyle(card('NAZUL'), 'font-size'))).toBeGreaterThanOrEqual(
    titlePx
  )
  // O cartão de longe tem tamanho fixo, dentro da área reservada para cada nota.
  const farBox = (await card('NAZUL').boundingBox())!
  expect(farBox.height / (await zoom())).toBeCloseTo(160, -1)

  for (let i = 0; i < 8; i++) await win.locator('.react-flow__controls-zoomin').click()
  expect(await zoom()).toBeGreaterThanOrEqual(0.4)
  await expect(card('NAZUL')).not.toHaveClass(/far/)
  await expect(card('NAZUL').getByRole('button', { name: 'Copiar' })).toHaveCount(1)
  expect((await card('NAZUL').boundingBox())!.height).toBeCloseTo(nearHeight * (await zoom()), -1)
})
