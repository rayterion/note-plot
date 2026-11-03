import { expect, test, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { launch, pickFolder, seedFolder, tempDir, type Launched } from './helpers'

// Usa o modelo já baixado em .models/ (ver docs/PLANO.md). Sem ele, a spec é pulada.
const MODELS_DIR = resolve('.models')
const hasModel = existsSync(
  join(MODELS_DIR, 'Xenova', 'multilingual-e5-small', 'onnx', 'model_quantized.onnx')
)

test.skip(!hasModel, 'modelo de embeddings não encontrado em .models/')
test.setTimeout(120_000)

let launched: Launched
let win: Page
let userData: string
let folder: string

async function open(): Promise<void> {
  launched = await launch(userData, { NOTE_PLOT_MODELS_DIR: MODELS_DIR })
  await pickFolder(launched, folder)
  win = launched.win
  // Espera o modelo carregar e as notas serem indexadas (o aviso de status some quando fica pronto).
  await expect(win.getByTestId('semantic-status')).toHaveCount(0, { timeout: 90_000 })
}

test.beforeEach(async () => {
  userData = await tempDir('cfg')
  folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      {
        id: 'NLAMP',
        text: 'Trocar lâmpada\nda cozinha',
        position: { x: 0, y: 0 },
        categoryId: null
      },
      {
        id: 'NLUZ',
        text: 'Pagar conta de luz\nvence dia 10',
        position: { x: 300, y: 0 },
        categoryId: null
      },
      {
        id: 'NPAO',
        text: 'Comprar pão, leite e ovos',
        position: { x: 600, y: 0 },
        categoryId: null
      },
      {
        id: 'NPIA',
        text: 'Ligar para o encanador\npia vazando',
        position: { x: 900, y: 0 },
        categoryId: null
      }
    ]
  })
})

test.afterEach(async () => {
  await launched?.app.close()
})

test('acha notas pelo significado, sem a palavra exata, e as marca à parte', async () => {
  await open()

  await win.getByRole('searchbox').fill('eletricidade')

  const lamp = win.getByRole('option').filter({ hasText: 'Trocar lâmpada' })
  await expect(lamp).toBeVisible()
  await expect(lamp).toContainText('por significado')
  await expect(win.getByRole('option').filter({ hasText: 'Comprar pão' })).toHaveCount(0)
  const card = win.locator('[data-note-id="NLAMP"]').getByTestId('note-card')
  await expect(card).toHaveCSS('border-top-style', 'dashed')
  await expect(win.locator('[data-note-id="NPAO"]')).toHaveCSS('opacity', '0.25')
})

test('o que casa pelo texto vem antes do que casa só pelo significado', async () => {
  await open()

  await win.getByRole('searchbox').fill('encanador')

  const first = win.getByRole('option').first()
  await expect(first).toContainText('Ligar para o encanador')
  await expect(first).not.toContainText('por significado')
})

test('guarda os vetores na pasta local da máquina, não na pasta de notas', async () => {
  await open()

  await expect
    .poll(() => readdir(join(userData, 'embeddings')).catch(() => []), { timeout: 60_000 })
    .toHaveLength(1)
  expect(await readdir(join(folder, '.noteplot'))).not.toContain('embeddings')
})
