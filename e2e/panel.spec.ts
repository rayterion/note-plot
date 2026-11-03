import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  closePanel,
  fillPanel,
  launch,
  openNoteInPanel,
  panelEditor,
  pickFolder,
  readNoteMeta,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

// Prompt grande (~5 mil palavras), como os que o usuário guarda.
const BIG =
  'Prompt de revisão de código\n' +
  Array.from(
    { length: 450 },
    (_, i) => `${i + 1}. Verifique entradas vazias, nulas e enormes.`
  ).join('\n')

let launched: Launched
let win: Page
let folder: string

test.beforeEach(async () => {
  folder = await tempDir('notes')
  await seedFolder(folder, {
    notes: [
      { id: 'NBIG', text: BIG, position: { x: 0, y: 0 }, categoryId: null },
      { id: 'NCURTA', text: 'Lembrete\ncomprar pão', position: { x: 300, y: 0 }, categoryId: null }
    ]
  })
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, folder)
  win = launched.win
})

test.afterEach(async () => {
  await launched.app.close()
})

// O nome do .txt segue o título ao salvar (decisão 6): lê pelo nome guardado no metadado.
const filePath = async (id: string) =>
  join(folder, (await readNoteMeta(folder, id)).fileName as string)
const file = async (id: string) => readFile(await filePath(id), 'utf8')
/** Simula a outra máquina gravando a nota (no nome atual do arquivo). */
const writeOutside = async (id: string, text: string) => writeFile(await filePath(id), text)
const clipboard = () => launched.app.evaluate(({ clipboard }) => clipboard.readText())
const card = (id: string) => win.locator(`[data-note-id="${id}"]`).getByTestId('note-card')

test('cartão compacto: nota longa mostra título e tamanho; curta mostra o texto', async () => {
  await expect(card('NBIG')).toContainText('Prompt de revisão de código')
  await expect(card('NBIG').getByTestId('note-size')).toHaveText(/palavras/)
  await expect(card('NBIG').getByTestId('note-body')).toHaveCount(0)
  await expect(card('NCURTA').getByTestId('note-body')).toHaveText('comprar pão')
})

test('abre um arquivo grande no painel, edita e salva sozinho com LF', async () => {
  await openNoteInPanel(win, 'NBIG')
  await expect(win.getByTestId('panel-words')).toHaveText(/palavras/)
  await expect(panelEditor(win)).toContainText('Prompt de revisão de código')

  await panelEditor(win).press('Control+End')
  await panelEditor(win).pressSequentially('\nFIM')
  await expect(win.getByTestId('panel-status')).toHaveText('Salvo', { timeout: 5000 })

  expect(await file('NBIG')).toBe(BIG + '\nFIM')
})

test('Ctrl+S salva na hora', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'Lembrete\ncomprar pão e leite')

  await panelEditor(win).press('Control+s')

  await expect.poll(() => file('NCURTA')).toBe('Lembrete\ncomprar pão e leite')
})

test('mudança feita por fora, sem edição pendente, aparece no painel', async () => {
  await openNoteInPanel(win, 'NCURTA')

  await writeOutside('NCURTA', 'Lembrete\ncomprar café (editado no Windows)')

  await expect(panelEditor(win)).toContainText('comprar café', { timeout: 5000 })
  await expect(win.getByTestId('panel-status')).toHaveText('Salvo')
})

test('conflito: o arquivo muda por fora durante a edição; "manter a minha" grava o meu texto', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'Lembrete\nmeu texto')
  await writeOutside('NCURTA', 'Lembrete\ntexto do outro PC')

  await expect(win.getByRole('alert')).toContainText('mudou fora do app', { timeout: 5000 })
  await expect(panelEditor(win)).toContainText('meu texto')

  await win.getByRole('button', { name: 'Manter a minha' }).click()

  await expect(win.getByTestId('panel-status')).toHaveText('Salvo')
  expect(await file('NCURTA')).toBe('Lembrete\nmeu texto')
})

test('conflito: "usar a versão do disco" troca o texto do editor', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'Lembrete\nmeu texto')
  await writeOutside('NCURTA', 'Lembrete\ntexto do outro PC')
  await expect(win.getByRole('alert')).toBeVisible({ timeout: 5000 })

  await win.getByRole('button', { name: 'Usar a versão do disco' }).click()

  await expect(panelEditor(win)).toContainText('texto do outro PC')
  expect(await file('NCURTA')).toBe('Lembrete\ntexto do outro PC')
})

test('divisória: arrastar aumenta o painel e encolhe o canvas; maximizar esconde o canvas', async () => {
  await openNoteInPanel(win, 'NBIG')
  const panel = win.getByTestId('side-panel')
  const before = (await panel.boundingBox())!.width
  const divider = (await win.getByTestId('panel-divider').boundingBox())!

  await win.mouse.move(divider.x + 3, divider.y + 100)
  await win.mouse.down()
  await win.mouse.move(divider.x - 200, divider.y + 100, { steps: 10 })
  await win.mouse.up()

  expect((await panel.boundingBox())!.width).toBeGreaterThan(before + 150)

  await panel.getByRole('button', { name: 'Maximizar' }).click()
  await expect(win.getByTestId('canvas')).toBeHidden()
  await panel.getByRole('button', { name: 'Restaurar' }).click()
  await expect(win.getByTestId('canvas')).toBeVisible()
})

test('Esc fora do texto fecha o painel', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await win.locator('.react-flow__pane').click()

  await win.keyboard.press('Escape')

  await expect(win.getByTestId('side-panel')).toHaveCount(0)
})

test('copiar pelo botão do cartão põe o arquivo inteiro na área de transferência', async () => {
  await card('NBIG').hover()
  await card('NBIG').getByRole('button', { name: 'Copiar' }).click()

  await expect(win.getByRole('status')).toContainText('Copiado')
  expect(await clipboard()).toBe(BIG)
})

test('copiar pelo painel inclui o que ainda não foi salvo', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'Lembrete\nainda não salvo')

  await win.getByTestId('side-panel').getByRole('button', { name: 'Copiar' }).click()

  await expect.poll(clipboard).toBe('Lembrete\nainda não salvo')
})

test('Ctrl+Enter num resultado da busca copia sem abrir a nota', async () => {
  await win.getByRole('searchbox').fill('revisão')
  await expect(win.getByRole('option')).toHaveCount(1)

  await win.getByRole('searchbox').press('Control+Enter')

  await expect.poll(clipboard).toBe(BIG)
  await expect(win.getByTestId('side-panel')).toHaveCount(0)
})

test('Ctrl+Shift+C copia a nota selecionada', async () => {
  await card('NCURTA').click()

  await win.keyboard.press('Control+Shift+C')

  await expect.poll(clipboard).toBe('Lembrete\ncomprar pão')
})

test('menu de contexto: copiar sem título, cor e ícone (no metadado, nunca no .txt)', async () => {
  await card('NCURTA').click({ button: 'right' })
  await win.getByRole('menuitem', { name: 'Copiar sem título' }).click()
  await expect.poll(clipboard).toBe('comprar pão')

  await card('NCURTA').click({ button: 'right' })
  await win.getByRole('menuitemradio', { name: 'azul' }).click()
  await card('NCURTA').click({ button: 'right' })
  await win.getByRole('menuitemradio', { name: 'Lista' }).click()

  await expect(card('NCURTA')).toHaveAttribute('data-color', 'azul')
  await expect(card('NCURTA').locator('[data-icon="lista"]')).toHaveCount(1)
  await expect.poll(async () => (await readNoteMeta(folder, 'NCURTA')).color).toBe('azul')
  expect(await file('NCURTA')).toBe('Lembrete\ncomprar pão')

  await win.getByRole('searchbox').fill('cor:azul')
  await expect(win.getByRole('option')).toHaveCount(1)
  await expect(win.getByRole('option')).toContainText('Lembrete')
})

test('Ctrl+N abre a nota nova no painel; fechar salva o texto', async () => {
  await win.locator('.react-flow__pane').click()
  await win.keyboard.press('Control+n')
  await fillPanel(win, 'Nova pelo painel\ncorpo')

  await closePanel(win)

  await expect(win.getByText('Nova pelo painel')).toBeVisible()
})
