/// <reference lib="dom" />
// O sistema inteiro, pelas telas de verdade: o app do computador (Electron) ligado ao servidor de
// sincronização pelas configurações de estudo, e o app do celular (build do PWA no Chrome com tela de
// iPhone). Estuda-se num lado e o outro vê. Precisa de `npm run build` e `npm run build:mobile`.

import { chromium, devices, expect, test, type Browser, type Page } from '@playwright/test'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MemorySyncStore } from '../server/memoryStore'
import { startLocalServer, type LocalServer } from '../server/localServer'
import { launch, pickFolder, seedFolder, tempDir, type Launched } from './helpers'

const TOKEN = 'token-e2e-duas-pontas'
const PASSPHRASE = 'frase das duas pontas'

let folder: string
let userData: string
let server: LocalServer
let store: MemorySyncStore
let browser: Browser
let desktop: Launched | null = null

test.beforeAll(async () => {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
})

test.afterAll(async () => {
  await browser.close()
})

test.beforeEach(async () => {
  folder = await tempDir('notes')
  userData = await tempDir('cfg')
  await seedFolder(folder, {
    blocks: [{ id: 'BIO', name: 'Biologia', position: { x: 0, y: 0 }, space: 'study' }],
    notes: [
      {
        id: 'NMIT',
        text: 'Fases da mitose\nQuantas fases tem a mitose?\n---\nQuatro: prófase, metáfase, anáfase e telófase',
        position: { x: 0, y: 100 },
        categoryId: 'BIO',
        categoryIds: ['BIO'],
        space: 'study'
      },
      {
        id: 'NKREBS',
        text: 'Ciclo de Krebs\nOnde ocorre o ciclo de Krebs?\n---\nNa matriz mitocondrial',
        position: { x: 300, y: 100 },
        categoryId: 'BIO',
        categoryIds: ['BIO'],
        space: 'study'
      }
    ]
  })
  store = new MemorySyncStore()
  server = await startLocalServer({ staticDir: 'dist-mobile', token: TOKEN, store })
})

test.afterEach(async () => {
  await desktop?.app.close()
  desktop = null
  await server.close()
})

async function openDesktop(): Promise<Page> {
  desktop = await launch(userData)
  await pickFolder(desktop, folder)
  await desktop.win.getByRole('tab', { name: /Estudos/ }).click()
  return desktop.win
}

async function openPhone(): Promise<Page> {
  const { defaultBrowserType: _ignored, ...phone } = devices['iPhone 14']
  void _ignored
  const context = await browser.newContext({ ...phone })
  return context.newPage()
}

async function reviewsOnDisk(id: string): Promise<{ installId: string; rating: number }[]> {
  const dir = join(folder, '.noteplot', 'reviews', id)
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.json'))
  return Promise.all(names.map(async (n) => JSON.parse(await readFile(join(dir, n), 'utf8'))))
}

test('computer and phone study the same deck and see each other’s answers', async () => {
  test.setTimeout(120_000)
  const win = await openDesktop()

  // 1. Computador: liga a sincronização pelas configurações de estudo.
  await win.getByRole('button', { name: /configurações de estudo/i }).click()
  const dialog = win.getByRole('dialog', { name: 'Configurações de estudo' })
  await dialog.getByLabel('Endereço do servidor').fill(server.url)
  await dialog.getByLabel('Token').fill(TOKEN)
  await dialog.getByLabel('Frase-senha').fill(PASSPHRASE)
  await dialog.getByRole('button', { name: 'Ligar' }).click()
  await expect(dialog.getByText(/última sincronização/i)).toBeVisible({ timeout: 20_000 })
  await expect(dialog.getByRole('alert')).toHaveCount(0)

  // O servidor guarda o baralho, e só cifrado.
  expect(store.snapshot?.sealed.startsWith('np1$')).toBe(true)
  expect(store.snapshot?.sealed).not.toContain('mitose')
  expect(store.snapshot?.sealed).not.toContain('Krebs')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  // 2. Celular: conecta e vê os dois cards num baralho.
  const phone = await openPhone()
  await phone.goto(server.url)
  await phone.getByLabel('Token').fill(TOKEN)
  await phone.getByLabel('Frase-senha').fill(PASSPHRASE)
  await phone.getByRole('button', { name: 'Conectar' }).click()
  await expect(phone.getByRole('button', { name: /biologia/i })).toContainText('2')

  // 3. Celular: estuda o primeiro card da fila (a ordem dentro do baralho não é contrato).
  await phone.getByRole('button', { name: /biologia/i }).click()
  const heading = phone.getByTestId('review-card').getByRole('heading', { level: 1 })
  const title = (await heading.textContent()) ?? ''
  const studied = title.includes('mitose')
    ? { id: 'NMIT', answer: /prófase, metáfase/, other: 'Ciclo de Krebs' }
    : { id: 'NKREBS', answer: /matriz mitocondrial/, other: 'Fases da mitose' }
  await phone.getByRole('button', { name: /mostrar resposta/i }).click()
  await expect(phone.getByText(studied.answer)).toBeVisible()
  await phone.getByRole('button', { name: /^bom/i }).click()
  await expect(phone.getByRole('heading', { name: studied.other })).toBeVisible()
  await phone.getByRole('button', { name: 'Fechar revisão' }).click()
  await expect(phone.getByRole('button', { name: /estudar tudo \(1\)/i })).toBeVisible()
  await expect.poll(async () => (await store.reviewsAfter(0, 10)).reviews.length).toBe(1)

  // 4. Computador: traz a resposta do celular; o card sai da fila e vira arquivo de revisão.
  await win.getByRole('button', { name: /configurações de estudo/i }).click()
  await win.getByRole('button', { name: /sincronizar agora/i }).click()
  await expect(win.getByText(/1 revisões novas do celular/i)).toBeVisible({ timeout: 20_000 })
  await win.getByRole('button', { name: 'Cancelar' }).click()
  await expect(
    win.locator(`[data-note-id="${studied.id}"]`).getByTestId('study-badge')
  ).not.toHaveText('Nova · revisar hoje')
  await expect(win.getByRole('button', { name: /revisar agora \(1\)/i })).toBeVisible()
  const [fromPhone] = await reviewsOnDisk(studied.id)
  expect(fromPhone?.installId).toMatch(/^iphone-/)
  expect(fromPhone?.rating).toBe(3)

  // 5. Computador: estuda o outro card e sincroniza.
  await win.getByRole('button', { name: /revisar agora/i }).click()
  await win.getByRole('button', { name: /mostrar resposta/i }).waitFor()
  await win.keyboard.press(' ')
  await win.keyboard.press('4')
  await expect(win.getByText(/tudo revisado por agora/i)).toBeVisible()
  await win
    .getByTestId('review-session')
    .getByRole('button', { name: /voltar/i })
    .click()
  await win.getByRole('button', { name: /configurações de estudo/i }).click()
  await win.getByRole('button', { name: /sincronizar agora/i }).click()
  await expect(win.getByText(/última sincronização/i)).toBeVisible()
  await expect.poll(async () => (await store.reviewsAfter(0, 10)).reviews.length).toBe(2)

  // 6. Celular: sincroniza e não sobra nada para estudar.
  await phone.getByRole('button', { name: 'Sincronizar' }).click()
  await expect(phone.getByText(/tudo em dia/i)).toBeVisible()
})

test('after studying on the phone, undo on the computer is refused for a sent answer, with a reason', async () => {
  test.setTimeout(120_000)
  const win = await openDesktop()
  await win.getByRole('button', { name: /configurações de estudo/i }).click()
  const dialog = win.getByRole('dialog', { name: 'Configurações de estudo' })
  await dialog.getByLabel('Endereço do servidor').fill(server.url)
  await dialog.getByLabel('Token').fill(TOKEN)
  await dialog.getByLabel('Frase-senha').fill(PASSPHRASE)
  await dialog.getByRole('button', { name: 'Ligar' }).click()
  await expect(dialog.getByText(/última sincronização/i)).toBeVisible({ timeout: 20_000 })
  await dialog.getByRole('button', { name: /sincronizar agora/i }).click()
  await expect(dialog.getByText(/última sincronização/i)).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  await win.getByRole('button', { name: /revisar agora/i }).click()
  await win.getByRole('button', { name: /mostrar resposta/i }).waitFor()
  await win.keyboard.press(' ')
  await win.keyboard.press('4')
  await expect(win.getByRole('heading', { level: 1 }).first()).toBeVisible()
  // Espera a resposta chegar ao servidor (envio automático, alguns segundos depois da mudança).
  await expect
    .poll(async () => (await store.reviewsAfter(0, 10)).reviews.length, {
      timeout: 20_000
    })
    .toBe(1)

  await win.keyboard.press('Control+z')

  await expect(
    win.locator('.toast, [role="alert"]').filter({ hasText: /já foi enviada/i })
  ).toBeVisible()
  // A recusa não apaga nada: a revisão continua no disco, igual ao que o servidor tem.
  const onDisk = [...(await reviewsOnDisk('NMIT')), ...(await reviewsOnDisk('NKREBS'))]
  expect(onDisk).toHaveLength(1)
})
