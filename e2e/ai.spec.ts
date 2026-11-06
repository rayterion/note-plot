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
