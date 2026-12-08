import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { e2eDisplayArgs } from '../scripts/e2eDisplayArgs'

export interface Launched {
  app: ElectronApplication
  win: Page
}

export async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), `note-plot-e2e-${prefix}-`))
}

/**
 * Abre o app com uma pasta de config isolada (userData).
 * A busca por significado fica desligada, a não ser que o teste peça (carregar o modelo é lento).
 */
export async function launch(
  userDataDir: string,
  extraEnv: Record<string, string> = { NOTE_PLOT_SEMANTIC: 'off' }
): Promise<Launched> {
  // Hosts como o VS Code definem ELECTRON_RUN_AS_NODE, que faria o Electron rodar como Node puro.
  const env = { ...process.env, ...extraEnv }
  delete env['ELECTRON_RUN_AS_NODE']
  // NOTE_PLOT_E2E_EXECUTABLE roda os mesmos testes contra o app empacotado (ex.: dist/linux-unpacked/note-plot).
  const packaged = process.env['NOTE_PLOT_E2E_EXECUTABLE']
  const app = await electron.launch({
    ...(packaged ? { executablePath: packaged } : {}),
    args: [
      ...e2eDisplayArgs(process.platform, process.env),
      ...(packaged ? [] : ['.']),
      `--user-data-dir=${userDataDir}`
    ],
    env: env as Record<string, string>
  })
  const win = await app.firstWindow()
  return { app, win }
}

/** Substitui o diálogo nativo de pasta, que o Playwright não consegue operar. */
export async function stubFolderDialog(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [picked] })) as never
  }, folder)
}

export async function pickFolder({ app, win }: Launched, folder: string): Promise<void> {
  await stubFolderDialog(app, folder)
  await win.getByRole('button', { name: /escolher/i }).click()
  await win.getByTestId('canvas').waitFor()
}

export async function readNoteMetas(folder: string): Promise<Record<string, unknown>[]> {
  const dir = join(folder, '.noteplot', 'notes')
  // Como o app: ignora os temporários da gravação atômica (.<id>.json.tmp-…), que somem no meio.
  const names = (await readdir(dir).catch(() => [] as string[])).filter(
    (n) => n.endsWith('.json') && !n.startsWith('.')
  )
  return Promise.all(names.map(async (n) => JSON.parse(await readFile(join(dir, n), 'utf8'))))
}

export async function txtFiles(folder: string): Promise<string[]> {
  return (await readdir(folder)).filter((n) => n.endsWith('.txt'))
}

interface SeedNote {
  id: string
  text: string
  position: { x: number; y: number }
  categoryId: string | null
  /** Formato novo (nota em vários blocos); categoryId deve ser o primeiro. */
  categoryIds?: string[]
  /** Dia do destaque (AAAA-MM-DD). */
  highlightDate?: string
  space?: 'notes' | 'study'
  tags?: string[]
}

interface SeedBlock {
  id: string
  name: string
  position: { x: number; y: number }
  space?: 'notes' | 'study'
}

/** Cria a pasta já com notas e blocos em posições conhecidas. */
export async function seedFolder(
  folder: string,
  { notes = [], blocks = [] }: { notes?: SeedNote[]; blocks?: SeedBlock[] }
): Promise<void> {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const meta = join(folder, '.noteplot')
  await mkdir(join(meta, 'notes'), { recursive: true })
  await mkdir(join(meta, 'blocks'), { recursive: true })
  const stamp = '2026-11-03T00:00:00.000Z'
  for (const n of notes) {
    // Formato atual: a primeira linha de `text` vira o título (metadado); o resto, o conteúdo do .txt.
    const [title = '', ...rest] = n.text.split('\n')
    const fileName = `${n.id}-seed.txt`
    await writeFile(join(folder, fileName), rest.join('\n'))
    await writeFile(
      join(meta, 'notes', `${n.id}.json`),
      JSON.stringify({
        id: n.id,
        fileName,
        title,
        position: n.position,
        categoryId: n.categoryId,
        ...(n.categoryIds ? { categoryIds: n.categoryIds } : {}),
        ...(n.highlightDate ? { highlightDate: n.highlightDate } : {}),
        ...(n.space ? { space: n.space } : {}),
        tags: n.tags ?? [],
        createdAt: stamp,
        updatedAt: stamp
      })
    )
  }
  for (const b of blocks) {
    await writeFile(
      join(meta, 'blocks', `${b.id}.json`),
      JSON.stringify({ ...b, color: '#f6c344' })
    )
  }
}

export async function readNoteMeta(folder: string, id: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(folder, '.noteplot', 'notes', `${id}.json`), 'utf8'))
}

/** O pouco do SVGPathElement que os testes usam (o tsconfig dos testes não tem a lib DOM). */
export interface SvgPath {
  getTotalLength(): number
  getPointAtLength(length: number): { x: number; y: number }
  getScreenCTM(): { a: number; b: number; c: number; d: number; e: number; f: number } | null
}

/** Ponto do meio de um fio, em coordenadas da janela (onde clicar para selecioná-lo). */
export async function edgeMidpoint(edge: Locator): Promise<{ x: number; y: number }> {
  return edge.locator('path.react-flow__edge-path').evaluate((path) => {
    const p = path as unknown as SvgPath
    const pt = p.getPointAtLength(p.getTotalLength() / 2)
    const m = p.getScreenCTM()!
    return { x: pt.x * m.a + pt.y * m.c + m.e, y: pt.x * m.b + pt.y * m.d + m.f }
  })
}

export async function linkFiles(folder: string): Promise<string[]> {
  return readdir(join(folder, '.noteplot', 'links')).catch(() => [] as string[])
}

/** Editor do painel lateral (CodeMirror). */
export const panelEditor = (win: Page) => win.locator('[data-testid="side-panel"] .cm-content')

/** Substitui o texto do painel (fill é atômico: não sofre com teclas do teclado real). */
export async function fillPanel(win: Page, text: string): Promise<void> {
  const editor = panelEditor(win)
  await editor.waitFor()
  await editor.fill(text)
}

/** Fecha o painel; fechar salva o que estiver pendente. */
export async function closePanel(win: Page): Promise<void> {
  await win.getByTestId('side-panel').getByRole('button', { name: 'Fechar' }).click()
  await win.getByTestId('side-panel').waitFor({ state: 'detached' })
}

/** Abre a nota e garante a visão "Texto" (o editor): nota com formatação abre na visão formatada. */
export async function openNoteInPanel(win: Page, noteId: string): Promise<void> {
  await win.locator(`[data-note-id="${noteId}"]`).getByTestId('note-card').dblclick()
  const visual = win.getByTestId('panel-visual')
  await panelEditor(win).or(visual).waitFor()
  if ((await visual.count()) > 0) {
    await win.getByTestId('side-panel').getByRole('button', { name: 'Texto' }).click()
  }
  await panelEditor(win).waitFor()
}

/** Muda o título no campo do painel (o título fica no metadado). */
export async function setPanelTitle(win: Page, title: string): Promise<void> {
  const field = win.getByTestId('side-panel').getByRole('textbox', { name: 'Título' })
  await field.fill(title)
  await field.press('Enter')
}

/** Estilo calculado de um elemento na janela (o tsconfig dos testes não tem os tipos do DOM). */
export async function computedStyle(locator: Locator, property: string): Promise<string> {
  return locator.evaluate((el, prop) => {
    const g = globalThis as unknown as {
      getComputedStyle(e: unknown): { getPropertyValue(p: string): string }
    }
    return g.getComputedStyle(el).getPropertyValue(prop)
  }, property)
}

/** Shift+arrastar no fundo do canvas, de um canto a outro dos cartões: seleciona todos eles. */
export async function boxSelect(win: Page, ids: string[]): Promise<void> {
  const boxes = await Promise.all(
    ids.map((id) => win.locator(`[data-note-id="${id}"]`).boundingBox())
  )
  const left = Math.min(...boxes.map((b) => b!.x)) - 30
  const top = Math.min(...boxes.map((b) => b!.y)) - 30
  const right = Math.max(...boxes.map((b) => b!.x + b!.width)) + 30
  const bottom = Math.max(...boxes.map((b) => b!.y + b!.height)) + 30
  await win.keyboard.down('Shift')
  await win.mouse.move(left, top)
  await win.mouse.down()
  await win.mouse.move((left + right) / 2, (top + bottom) / 2, { steps: 5 })
  await win.mouse.move(right, bottom, { steps: 5 })
  await win.mouse.up()
  await win.keyboard.up('Shift')
}

/** Versões guardadas de uma nota (.noteplot/history/<id>/), da mais antiga para a mais nova. */
export async function historyFiles(folder: string, noteId: string): Promise<string[]> {
  const names = await readdir(join(folder, '.noteplot', 'history', noteId)).catch(
    () => [] as string[]
  )
  return names.filter((n) => n.endsWith('.txt')).sort()
}

/**
 * Responde todos os cards da sessão aberta. Espera cada card chegar ("Mostrar resposta" ou o fim)
 * antes de apertar Espaço: apertar antes perde a revelação e o teste fica esperando para sempre.
 */
export async function answerAll(win: Page, answer: RegExp): Promise<number> {
  const session = win.getByTestId('review-session')
  const done = session.getByText(/tudo revisado por agora/i)
  const reveal = session.getByRole('button', { name: /mostrar resposta/i })
  let answered = 0
  for (;;) {
    await expect(reveal.or(done)).toBeVisible()
    if (await done.isVisible()) return answered
    await win.keyboard.press(' ')
    await session.getByRole('button', { name: answer }).click()
    answered++
  }
}
