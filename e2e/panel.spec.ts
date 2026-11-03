import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  closePanel,
  computedStyle,
  fillPanel,
  setPanelTitle,
  launch,
  openNoteInPanel,
  panelEditor,
  pickFolder,
  readNoteMeta,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

// Prompt grande (~5 mil palavras), como os que o usuário guarda. O título fica no metadado.
const BIG_TITLE = 'Prompt de revisão de código'
const BIG = Array.from(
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
      { id: 'NBIG', text: `${BIG_TITLE}\n${BIG}`, position: { x: 0, y: 0 }, categoryId: null },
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
  await expect(card('NBIG')).toContainText(BIG_TITLE)
  await expect(card('NBIG').getByTestId('note-size')).toHaveText(/palavras/)
  await expect(card('NBIG').getByTestId('note-body')).toHaveCount(0)
  await expect(card('NCURTA').getByTestId('note-body')).toHaveText('comprar pão')
})

test('abre um arquivo grande no painel, edita e salva sozinho com LF', async () => {
  await openNoteInPanel(win, 'NBIG')
  await expect(win.getByTestId('panel-words')).toHaveText(/palavras/)
  await expect(win.getByRole('textbox', { name: 'Título' })).toHaveValue(BIG_TITLE)
  await expect(panelEditor(win)).toContainText('1. Verifique entradas vazias')
  // Números de linha, como no VS Code.
  await expect(
    win.locator('.cm-lineNumbers .cm-gutterElement').filter({ hasText: /^1$/ })
  ).toHaveCount(1)

  await panelEditor(win).press('Control+End')
  await panelEditor(win).pressSequentially('\nFIM')
  await expect(win.getByTestId('panel-status')).toHaveText('Salvo', { timeout: 5000 })

  expect(await file('NBIG')).toBe(BIG + '\nFIM')
})

test('Ctrl+S salva na hora', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'comprar pão e leite')

  await panelEditor(win).press('Control+s')

  await expect.poll(() => file('NCURTA')).toBe('comprar pão e leite')
})

test('mudança feita por fora, sem edição pendente, aparece no painel', async () => {
  await openNoteInPanel(win, 'NCURTA')

  await writeOutside('NCURTA', 'comprar café (editado no Windows)')

  await expect(panelEditor(win)).toContainText('comprar café', { timeout: 5000 })
  await expect(win.getByTestId('panel-status')).toHaveText('Salvo')
})

test('conflito: o arquivo muda por fora durante a edição; "manter a minha" grava o meu texto', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'meu texto')
  await writeOutside('NCURTA', 'texto do outro PC')

  await expect(win.getByRole('alert')).toContainText('mudou fora do app', { timeout: 5000 })
  await expect(panelEditor(win)).toContainText('meu texto')

  await win.getByRole('button', { name: 'Manter a minha' }).click()

  await expect(win.getByTestId('panel-status')).toHaveText('Salvo')
  expect(await file('NCURTA')).toBe('meu texto')
})

test('conflito: "usar a versão do disco" troca o texto do editor', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'meu texto')
  await writeOutside('NCURTA', 'texto do outro PC')
  await expect(win.getByRole('alert')).toBeVisible({ timeout: 5000 })

  await win.getByRole('button', { name: 'Usar a versão do disco' }).click()

  await expect(panelEditor(win)).toContainText('texto do outro PC')
  expect(await file('NCURTA')).toBe('texto do outro PC')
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
  await fillPanel(win, 'ainda não salvo')

  await win.getByTestId('side-panel').getByRole('button', { name: 'Copiar' }).click()

  await expect.poll(clipboard).toBe('ainda não salvo')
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

  await expect.poll(clipboard).toBe('comprar pão')
})

test('menu de contexto: copiar com título, cor e ícone (no metadado, nunca no .txt)', async () => {
  await card('NCURTA').click({ button: 'right' })
  await win.getByRole('menuitem', { name: 'Copiar com título' }).click()
  await expect.poll(clipboard).toBe('Lembrete\n\ncomprar pão')

  await card('NCURTA').click({ button: 'right' })
  await win.getByRole('menuitemradio', { name: 'azul' }).click()
  await card('NCURTA').click({ button: 'right' })
  await win.getByRole('menuitemradio', { name: 'Lista' }).click()

  await expect(card('NCURTA')).toHaveAttribute('data-color', 'azul')
  await expect(card('NCURTA').locator('[data-icon="lista"]')).toHaveCount(1)
  await expect.poll(async () => (await readNoteMeta(folder, 'NCURTA')).color).toBe('azul')
  expect(await file('NCURTA')).toBe('comprar pão')

  await win.getByRole('searchbox').fill('cor:azul')
  await expect(win.getByRole('option')).toHaveCount(1)
  await expect(win.getByRole('option')).toContainText('Lembrete')
})

test('Ctrl+N abre a nota nova no painel; título no campo, conteúdo no editor', async () => {
  await win.locator('.react-flow__pane').click()
  await win.keyboard.press('Control+n')
  await setPanelTitle(win, 'Nova pelo painel')
  await fillPanel(win, 'corpo')

  await closePanel(win)

  await expect(win.locator('.note-title', { hasText: 'Nova pelo painel' })).toBeVisible()
})

test('renomear no campo de título muda o metadado e o nome do arquivo, não o conteúdo', async () => {
  await openNoteInPanel(win, 'NCURTA')

  await setPanelTitle(win, 'Mercado da semana')

  await expect(card('NCURTA')).toContainText('Mercado da semana')
  await expect
    .poll(async () => (await readNoteMeta(folder, 'NCURTA')).fileName)
    .toBe('NCURTA-mercado-da-semana.txt')
  expect(await file('NCURTA')).toBe('comprar pão')
})

test('selecionar um trecho não marca outras ocorrências iguais', async () => {
  await openNoteInPanel(win, 'NBIG')
  await panelEditor(win).locator('.cm-line').first().dblclick()

  await expect(win.locator('.cm-selectionMatch')).toHaveCount(0)
})

test('tamanho da fonte do editor: Ctrl+= / Ctrl+- e botões, sem zoom da janela, guardado na máquina', async () => {
  const cfg = await tempDir('cfg-font')
  await launched.app.close()
  launched = await launch(cfg)
  await pickFolder(launched, folder)
  win = launched.win

  await openNoteInPanel(win, 'NCURTA')
  const size = win.getByTestId('editor-font-size')
  const fontPx = () =>
    computedStyle(win.locator('[data-testid="side-panel"] .cm-editor'), 'font-size')
  const zoom = () =>
    launched.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.getZoomFactor()
    )
  await expect(size).toHaveText('14 px')

  await panelEditor(win).click()
  await win.keyboard.press('Control+Equal')
  await win.keyboard.press('Control+Equal')
  await expect(size).toHaveText('16 px')
  expect(await fontPx()).toBe('16px')
  await win.keyboard.press('Control+Minus')
  await expect(size).toHaveText('15 px')
  // Só o editor muda: a janela inteira não dá zoom (o menu padrão do Electron faria isso).
  expect(await zoom()).toBe(1)

  await win.getByRole('button', { name: 'Aumentar a fonte' }).click()
  await expect(size).toHaveText('16 px')
  // O texto não muda com os atalhos.
  await expect(panelEditor(win)).toHaveText('comprar pão')

  // Reabrir o app nesta máquina mantém o tamanho.
  await launched.app.close()
  launched = await launch(cfg)
  win = launched.win
  await win.getByTestId('canvas').waitFor()
  await openNoteInPanel(win, 'NCURTA')
  await expect(win.getByTestId('editor-font-size')).toHaveText('16 px')

  await panelEditor(win).click()
  await win.keyboard.press('Control+0')
  await expect(win.getByTestId('editor-font-size')).toHaveText('14 px')
})

test('template de prompt: preencher {{variáveis}} numa caixa e copiar, sem mudar o arquivo', async () => {
  await openNoteInPanel(win, 'NCURTA')
  await fillPanel(win, 'Revise {{arquivo}} em {{linguagem}}.\nDe novo: {{arquivo}}')
  await closePanel(win)
  const saved = await file('NCURTA')

  await card('NCURTA').click({ button: 'right' })
  await win.getByRole('menuitem', { name: /preenchendo/i }).click()
  const dialog = win.getByRole('dialog', { name: 'Preencher variáveis' })
  await expect(dialog.getByRole('textbox')).toHaveCount(2)
  await dialog.getByRole('textbox', { name: 'arquivo' }).fill('board.ts')
  await dialog.getByRole('textbox', { name: 'linguagem' }).fill('TypeScript')
  await dialog.getByRole('button', { name: 'Copiar' }).click()

  await expect(dialog).toHaveCount(0)
  await expect.poll(clipboard).toBe('Revise board.ts em TypeScript.\nDe novo: board.ts')
  await expect(win.locator('.toast')).toContainText('Copiado')
  expect(await file('NCURTA')).toBe(saved)

  // Sem variáveis, copia como está e avisa.
  await card('NBIG').click({ button: 'right' })
  await win.getByRole('menuitem', { name: /preenchendo/i }).click()
  await expect(win.locator('.toast')).toContainText('Sem variáveis')
  await expect(dialog).toHaveCount(0)
  await expect.poll(async () => (await clipboard()).startsWith('1. Verifique')).toBe(true)
})
