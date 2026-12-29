// Modo IA: uma IA de verdade só tem ferramentas de arquivo, então este teste faz a mesma coisa de
// fora do app, gravando commands.json e lendo result.json, sem nenhum atalho pela janela.

import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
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

let launched: Launched
let folder: string
let userData: string
let batch = 0

test.beforeEach(async () => {
  folder = await tempDir('ai-notes')
  userData = await tempDir('ai-config')
  batch = 0
})

test.afterEach(async () => {
  await launched.app.close()
})

const aiFile = (name: string) => join(folder, '.noteplot', 'ai', name)
const overlay = (win: Page) => win.getByTestId('ai-overlay')
const sign = (win: Page) => win.locator('.ai-sign')

async function readJson(name: string): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse(await readFile(aiFile(name), 'utf8')) as Record<string, unknown>
  } catch {
    return null
  }
}

/** Escreve um lote e espera a resposta, como o prompt manda a IA fazer. */
async function send(ops: unknown[]): Promise<Record<string, unknown>> {
  const id = String(++batch)
  await mkdir(join(folder, '.noteplot', 'ai'), { recursive: true })
  await writeFile(aiFile('commands.json'), JSON.stringify({ id, ops }))
  await expect
    .poll(async () => (await readJson('result.json'))?.['id'], { timeout: 15_000 })
    .toBe(id)
  return (await readJson('result.json'))!
}

async function open() {
  launched = await launch(userData)
  await pickFolder(launched, folder)
  return launched.win
}

const begin = { op: 'begin', agent: 'Claude', task: 'Organizar receitas' }

test('the copied prompt names the open folder and the guide lands in it', async () => {
  const win = await open()

  await win.getByRole('button', { name: 'Prompt para IA' }).click()
  await expect(win.getByText(/Prompt copiado/)).toBeVisible()

  const copied = await launched.app.evaluate(({ clipboard }) => clipboard.readText())
  expect(copied).toContain(folder)
  expect(copied).toContain(aiFile('commands.json'))
  expect(copied).toContain('createNote')
  await expect(readFile(aiFile('README.md'), 'utf8')).resolves.toContain('Note Plot')
})

test('in the study tab the button copies the flashcard prompt, and the notes tab keeps its own', async () => {
  const win = await open()

  await win.getByRole('tab', { name: /Estudos/ }).click()
  await win.getByRole('button', { name: 'Prompt de flashcards' }).click()
  await expect(win.getByText(/Prompt de flashcards copiado/)).toBeVisible()
  const study = await launched.app.evaluate(({ clipboard }) => clipboard.readText())
  expect(study).toContain(aiFile('commands.json'))
  expect(study).toContain('# Note Plot: flashcard guide')
  expect(study).toContain('`space: "study"`')

  await win.getByRole('tab', { name: /Notas/ }).click()
  await win.getByRole('button', { name: 'Prompt para IA' }).click()
  await expect
    .poll(() => launched.app.evaluate(({ clipboard }) => clipboard.readText()))
    .not.toContain('flashcard guide')
})

test('a whole AI session, as the prompt describes it', async () => {
  await seedFolder(folder, {
    notes: [{ id: 'N1', text: 'Comprar pão', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const win = await open()
  await expect(overlay(win)).toHaveCount(0)

  // 1. Entra no modo IA: a janela muda sem clique nenhum.
  await send([begin])
  await expect(overlay(win)).toBeVisible()
  await expect(overlay(win)).toHaveAttribute('data-agent', 'claude')
  await expect(sign(win)).toContainText('Modo IA')
  await expect(sign(win)).toContainText('Claude')
  await expect(sign(win)).toContainText('Organizar receitas')

  // 2. board.json mostra o que já existe.
  const board = (await readJson('board.json'))!
  expect(board['notes']).toMatchObject([{ id: 'N1' }])

  // 3. Trabalha: cria, liga, coloca em bloco, data, exclui.
  const result = await send([
    { op: 'createBlock', ref: 'b', name: 'Receitas', position: { x: 400, y: 0 } },
    {
      op: 'createNote',
      ref: 'bolo',
      title: 'Bolo',
      text: 'Farinha\nOvos',
      blocks: ['b'],
      color: 'laranja',
      icon: 'lista'
    },
    { op: 'link', from: 'bolo', to: 'N1' },
    { op: 'setHighlight', id: 'bolo', date: '2020-03-15' },
    { op: 'createNote', ref: 'lixo', title: 'Rascunho', text: 'x' },
    { op: 'deleteNote', id: 'lixo' }
  ])
  expect(result).toMatchObject({ ok: true, aiMode: 'on' })

  // Na tela, sem recarregar.
  await expect(win.locator('.note-card', { hasText: 'Bolo' })).toBeVisible()
  await expect(win.locator('.note-card', { hasText: 'Rascunho' })).toHaveCount(0)
  await expect(win.getByTestId('highlight-tray')).toBeVisible()
  await expect(sign(win)).toContainText('6 ações')

  // No disco.
  const metas = await readNoteMetas(folder)
  const bolo = metas.find((m) => m['title'] === 'Bolo')!
  expect(bolo).toMatchObject({ color: 'laranja', icon: 'lista', highlightDate: '2020-03-15' })
  await expect(readFile(join(folder, String(bolo['fileName'])), 'utf8')).resolves.toBe(
    'Farinha\nOvos'
  )
  expect(metas.some((m) => m['title'] === 'Rascunho')).toBe(false)

  // 4. Sai do modo IA: a janela volta ao normal sozinha.
  await send([{ op: 'end', summary: 'Criei o bloco Receitas' }])
  await expect(overlay(win)).toHaveCount(0)
  await expect(win.getByText(/Claude terminou · 6 ações · Criei o bloco Receitas/)).toBeVisible()
})

test('an edit made straight in the .txt appears during the session', async () => {
  await seedFolder(folder, {
    notes: [{ id: 'N1', text: 'antes', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const win = await open()
  await send([begin])

  const [fileName] = await txtFiles(folder)
  await writeFile(join(folder, fileName!), 'depois da IA')

  await expect(win.locator('.note-card', { hasText: 'depois da IA' })).toBeVisible()
  await expect
    .poll(async () => JSON.stringify((await readJson('board.json'))?.['notes']), {
      timeout: 15_000
    })
    .toContain('"words":3')
})

test('the user can stop the AI, and its next command is refused', async () => {
  const win = await open()
  await send([begin])

  await sign(win).getByRole('button', { name: 'Encerrar' }).click()
  await expect(overlay(win)).toHaveCount(0)

  const late = await send([{ op: 'createNote', title: 'Tarde demais', text: '' }])
  expect(late).toMatchObject({ ok: false, aiMode: 'off' })
  expect(String(late['error'])).toMatch(/user stopped/i)
  expect(await txtFiles(folder)).toEqual([])
})

test('the app keeps working normally during AI mode', async () => {
  await seedFolder(folder, {
    notes: [{ id: 'N1', text: 'Oi', position: { x: 0, y: 0 }, categoryId: null }]
  })
  const win = await open()
  await send([begin])

  await win.locator('[data-note-id="N1"] .note-card').dblclick()

  await expect(win.locator('.side-panel')).toBeVisible()
})

test('a command file left behind does not act when the app opens', async () => {
  await mkdir(join(folder, '.noteplot', 'ai'), { recursive: true })
  await writeFile(
    aiFile('commands.json'),
    JSON.stringify({ id: 'velho', ops: [begin, { op: 'createNote', title: 'x', text: '' }] })
  )
  const old = new Date(Date.now() - 3_600_000)
  const { utimes } = await import('node:fs/promises')
  await utimes(aiFile('commands.json'), old, old)

  const win = await open()

  await expect.poll(async () => (await readJson('result.json'))?.['id']).toBe('velho')
  await expect(overlay(win)).toHaveCount(0)
  expect(await txtFiles(folder)).toEqual([])
})

test('works when the AI folder is deleted by hand', async () => {
  const win = await open()
  await send([begin])
  await send([{ op: 'end' }])
  await rm(join(folder, '.noteplot', 'ai'), { recursive: true })

  await send([begin])

  await expect(overlay(win)).toBeVisible()
})

// ---- A câmera acompanha a IA ----

/** Distância entre o centro do item e o centro do canvas visível. */
async function offCenter(win: Page, item: string): Promise<number> {
  const canvas = (await win.getByTestId('canvas').boundingBox())!
  const box = await win.locator(item).boundingBox()
  if (!box) return Infinity
  return Math.hypot(
    box.x + box.width / 2 - (canvas.x + canvas.width / 2),
    box.y + box.height / 2 - (canvas.y + canvas.height / 2)
  )
}

const expectCentered = (win: Page, item: string) =>
  expect.poll(() => offCenter(win, item), { timeout: 5000 }).toBeLessThan(30)

const CARD = (id: string) => `[data-note-id="${id}"] .note-card`
const BLOCK = '.react-flow__node-block'
const tab = (win: Page, name: string) => win.getByRole('tab', { name })

async function seededWindow() {
  await seedFolder(folder, {
    notes: [
      { id: 'N1', text: 'Primeira', position: { x: 0, y: 0 }, categoryId: null },
      { id: 'N2', text: 'Segunda', position: { x: 300, y: 0 }, categoryId: null }
    ]
  })
  return open()
}

test('a block created far to the right ends up in the center of the screen', async () => {
  const win = await seededWindow()
  await send([begin])

  await send([{ op: 'createBlock', name: 'Longe', position: { x: 4000, y: 300 } }])

  await expectCentered(win, BLOCK)
})

test('a note created far away is centered, and so is the next one', async () => {
  const win = await seededWindow()
  await send([begin])

  const result = await send([
    { op: 'createNote', ref: 'a', title: 'Longe', position: { x: -3000, y: 800 } }
  ])
  const { id } = (result['results'] as { id: string }[])[0]!
  await expectCentered(win, CARD(id))

  await send([{ op: 'moveNote', id: 'N1', position: { x: 2500, y: -900 } }])
  await expectCentered(win, CARD('N1'))
})

test('goes to the study tab with the AI, centers its work there and comes back', async () => {
  const win = await seededWindow()
  await send([begin])

  const result = await send([
    { op: 'createNote', title: 'Card', space: 'study', position: { x: 1500, y: 700 } }
  ])
  const { id } = (result['results'] as { id: string }[])[0]!

  await expect(tab(win, 'Estudos')).toHaveAttribute('aria-selected', 'true')
  await expectCentered(win, CARD(id))

  await send([{ op: 'moveNote', id: 'N2', position: { x: 900, y: 900 } }])
  await expect(tab(win, 'Notas')).toHaveAttribute('aria-selected', 'true')
  await expectCentered(win, CARD('N2'))
})

test('visits a note before deleting it', async () => {
  const win = await seededWindow()
  await send([begin])
  await send([{ op: 'moveNote', id: 'N1', position: { x: 3000, y: 0 } }])
  await send([{ op: 'moveNote', id: 'N2', position: { x: -3000, y: 0 } }])
  await expectCentered(win, CARD('N2'))

  await writeFile(
    aiFile('commands.json'),
    JSON.stringify({ id: 'del', ops: [{ op: 'deleteNote', id: 'N1' }] })
  )

  await expect
    .poll(() => offCenter(win, CARD('N1')), { timeout: 3000, intervals: [50] })
    .toBeLessThan(30)
  await expect(win.locator(CARD('N1'))).toHaveCount(0)
})

test('the count on the sign climbs while a batch runs', async () => {
  const win = await seededWindow()
  await send([begin])

  await writeFile(
    aiFile('commands.json'),
    JSON.stringify({
      id: 'lote',
      ops: [1, 2, 3, 4].map((n) => ({ op: 'createNote', title: `Nota ${n}` }))
    })
  )

  await expect(sign(win)).toContainText('2 ações')
  await expect(sign(win)).toContainText('4 ações')
})

test('with following off, the screen stays where the user left it', async () => {
  const win = await seededWindow()
  await send([begin])
  await win.getByRole('button', { name: 'Seguir a IA' }).click()

  await send([{ op: 'createNote', title: 'Card', space: 'study' }])

  await expect(tab(win, 'Notas')).toHaveAttribute('aria-selected', 'true')
})

test('dragging the canvas takes the camera back from the AI', async () => {
  const win = await seededWindow()
  await send([begin])
  const canvas = (await win.getByTestId('canvas').boundingBox())!

  // Fundo livre: acima da doca.
  await win.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height - 130)
  await win.mouse.down()
  await win.mouse.move(canvas.x + canvas.width / 2 + 60, canvas.y + canvas.height - 170, {
    steps: 5
  })

  const before = await win.locator(CARD('N1')).boundingBox()
  await send([{ op: 'moveNote', id: 'N2', position: { x: 2000, y: 2000 } }])
  await win.waitForTimeout(800)
  const after = await win.locator(CARD('N1')).boundingBox()
  await win.mouse.up()

  expect(after).toEqual(before)
})
