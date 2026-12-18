/// <reference lib="dom" />
// O app do celular de verdade: o build (dist-mobile) no Chrome com tela e toque de iPhone, falando com
// o servidor de sincronização de verdade (handler + HTTP). Cobre o que os testes de unidade não veem:
// bundle, KaTeX, IndexedDB, service worker e o uso sem internet.
//
// Precisa de `npm run build:mobile` antes (o `npm run test:e2e` já faz) e do Google Chrome instalado.

import {
  chromium,
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext
} from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { NoteView } from '../src/core/board'
import { contentHash } from '../src/core/hash'
import { buildSnapshot } from '../src/core/phoneSnapshot'
import { DEFAULT_STUDY_SETTINGS } from '../src/core/study'
import { uploadDeck } from '../src/core/sync'
import { HttpSyncRemote } from '../src/shared/httpSyncRemote'
import { startLocalServer, type LocalServer } from '../server/localServer'

const TOKEN = 'token-e2e-celular'
const PASSPHRASE = 'frase e2e'
/** Prints para olhar com os próprios olhos; ficam fora do projeto. */
const SHOTS = process.env['NOTE_PLOT_MOBILE_SHOTS']

function card(id: string, text: string, categoryIds: string[]): NoteView {
  return {
    id,
    fileName: `${id}.txt`,
    title: `Card ${id}`,
    text,
    hash: contentHash(text),
    words: 5,
    checks: null,
    position: { x: 0, y: 0 },
    categoryIds,
    tags: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    color: null,
    icon: null,
    highlightDate: null,
    space: 'study'
  }
}

const CARDS = [
  card('A', 'Qual é a organela da respiração?\n---\nA **mitocôndria**', ['B1']),
  card('B', 'A fórmula da energia é {{c1::$E = mc^2$}}.', ['B1']),
  card('C', 'Quando caiu Roma?\n---\nEm 476', ['B2'])
]

let server: LocalServer
let browser: Browser
let context: BrowserContext

async function seedDeck(): Promise<HttpSyncRemote> {
  const remote = new HttpSyncRemote({
    baseUrl: server.url,
    token: TOKEN,
    fetch: (url, init) => fetch(url, init)
  })
  const snapshot = buildSnapshot({
    notes: CARDS,
    blocks: [
      { id: 'B1', name: 'Biologia', position: { x: 0, y: 0 }, color: 'blue' },
      { id: 'B2', name: 'História', position: { x: 0, y: 0 }, color: 'red' }
    ],
    cards: CARDS.map((c) => ({
      id: c.id,
      addedAt: '2026-11-03T08:00:00.000Z',
      suspended: false,
      buriedUntil: null
    })),
    settings: DEFAULT_STUDY_SETTINGS,
    now: new Date()
  })
  await uploadDeck(remote, snapshot, PASSPHRASE, null)
  return remote
}

test.beforeAll(async () => {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  if (SHOTS) await mkdir(SHOTS, { recursive: true })
})

test.afterAll(async () => {
  await browser?.close()
})

test.beforeEach(async () => {
  // Servidor novo a cada teste: as revisões de um teste não podem aparecer no seguinte.
  server = await startLocalServer({ staticDir: 'dist-mobile', token: TOKEN })
  const { defaultBrowserType: _ignored, ...phone } = devices['iPhone 14']
  void _ignored
  context = await browser.newContext({ ...phone, serviceWorkers: 'allow' })
})

test.afterEach(async () => {
  await context.close()
  await server.close()
})

async function shot(page: import('@playwright/test').Page, name: string) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

async function connect(page: import('@playwright/test').Page) {
  await page.goto(server.url)
  await page.getByLabel('Token').fill(TOKEN)
  await page.getByLabel('Frase-senha').fill(PASSPHRASE)
  await shot(page, '1-conectar')
  await page.getByRole('button', { name: 'Conectar' }).click()
  await expect(page.getByRole('button', { name: /estudar tudo/i })).toBeVisible()
}

test('the app is installable: manifest, icons and a registered service worker', async () => {
  const page = await context.newPage()
  await page.goto(server.url)

  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await (await page.request.get(new URL(manifestHref!, server.url).href)).json()
  expect(manifest).toMatchObject({ display: 'standalone', start_url: './' })
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await page.request.get(new URL(icon.src, server.url).href)).ok()).toBe(true)
  }
  expect(await page.locator('link[rel="apple-touch-icon"]').count()).toBe(1)
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state)
    )
    .toBe('activated')
})

test('connect, study a deck with a formula, and the answers reach the server', async () => {
  const remote = await seedDeck()
  const page = await context.newPage()
  await connect(page)
  await shot(page, '2-baralhos')

  await expect(page.getByRole('button', { name: /biologia/i })).toContainText('2')
  await page.getByRole('button', { name: /estudar tudo \(3\)/i }).click()

  // Card A: pergunta, resposta formatada.
  await expect(page.getByRole('heading', { name: 'Card A' })).toBeVisible()
  await shot(page, '3-pergunta')
  await page.getByRole('button', { name: /mostrar resposta/i }).click()
  await expect(page.locator('strong', { hasText: 'mitocôndria' })).toBeVisible()
  await shot(page, '4-resposta')
  await page.getByRole('button', { name: /^bom/i }).click()

  // Card B: lacuna com fórmula do KaTeX, escondida e depois revelada.
  await expect(page.getByRole('heading', { name: 'Card B' })).toBeVisible()
  await expect(page.getByTestId('blank')).toBeVisible()
  await expect(page.locator('.katex')).toHaveCount(0)
  await page.getByTestId('review-card').click()
  await expect(page.getByTestId('answer').locator('.katex')).toBeVisible()
  await shot(page, '5-formula')
  await page.getByRole('button', { name: /^fácil/i }).click()

  await expect(page.getByRole('heading', { name: 'Card C' })).toBeVisible()
  await page.getByRole('button', { name: /mostrar resposta/i }).click()
  await page.getByRole('button', { name: /^errei/i }).click()
  await expect(page.getByText(/tudo revisado/i)).toBeVisible()
  await shot(page, '6-fim')

  await page.getByRole('button', { name: 'Voltar' }).click()
  // Voltar sincroniza sozinho: as três respostas chegam ao servidor.
  await expect
    .poll(async () => (await remote.pullReviews(0)).reviews.map((r) => r.noteId).sort())
    .toEqual(['A', 'B', 'C'])
  await expect(page.getByText(/para enviar/i)).toHaveCount(0)
})

test('works with no internet: opens from the cache, saves answers, sends them when back online', async () => {
  const remote = await seedDeck()
  const page = await context.newPage()
  await connect(page)
  // O service worker precisa estar ativo e com o pacote guardado antes de cortar a internet.
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect
    .poll(() => page.evaluate(async () => (await caches.keys()).length))
    .toBeGreaterThan(0)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('button', { name: /estudar tudo \(3\)/i })).toBeVisible()
  await shot(page, '7-offline')

  await page.getByRole('button', { name: /história/i }).click()
  await page.getByRole('button', { name: /mostrar resposta/i }).click()
  await page.getByRole('button', { name: /^bom/i }).click()
  await page.getByRole('button', { name: 'Voltar' }).click()
  await expect(page.getByText(/1 resposta para enviar/i)).toBeVisible()
  expect((await remote.pullReviews(0)).reviews).toHaveLength(0)

  await context.setOffline(false)
  await page.getByRole('button', { name: 'Sincronizar' }).click()
  await expect(page.getByText(/para enviar/i)).toHaveCount(0)
  expect((await remote.pullReviews(0)).reviews.map((r) => r.noteId)).toEqual(['C'])
})

test('closing and reopening the app keeps the connection and the progress', async () => {
  await seedDeck()
  const page = await context.newPage()
  await connect(page)
  await page.getByRole('button', { name: /história/i }).click()
  await page.getByRole('button', { name: /mostrar resposta/i }).click()
  await page.getByRole('button', { name: /^bom/i }).click()
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.close()

  const again = await context.newPage()
  await again.goto(server.url)

  await expect(again.getByRole('button', { name: /estudar tudo \(2\)/i })).toBeVisible()
  expect(await again.getByLabel('Token').count()).toBe(0)
})

test('a wrong passphrase is explained and nothing is saved', async () => {
  await seedDeck()
  const page = await context.newPage()
  await page.goto(server.url)
  await page.getByLabel('Token').fill(TOKEN)
  await page.getByLabel('Frase-senha').fill('errada')

  await page.getByRole('button', { name: 'Conectar' }).click()

  await expect(page.getByRole('alert')).toContainText(/frase-senha não abre/i)
  await shot(page, '8-erro')
  await page.reload()
  await expect(page.getByLabel('Token')).toBeVisible()
})

test('the layout fits an iPhone: no sideways scroll, big touch targets', async () => {
  await seedDeck()
  const page = await context.newPage()
  await connect(page)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
  expect(overflow).toBeLessThanOrEqual(0)
  for (const name of [/estudar tudo/i, /biologia/i, /sincronizar/i]) {
    const box = await page.getByRole('button', { name }).first().boundingBox()
    expect(box!.height, String(name)).toBeGreaterThanOrEqual(44)
  }
})
