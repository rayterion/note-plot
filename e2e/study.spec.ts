import { expect, test, type Page } from '@playwright/test'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { answerAll, launch, pickFolder, seedFolder, tempDir, type Launched } from './helpers'

// A aba Estudos de ponta a ponta, com o FSRS de verdade. O relógio do app é adiantado com
// NOTE_PLOT_CLOCK_OFFSET_DAYS para simular dias sem abrir o app.

let folder: string
let userData: string
const open: Launched[] = []

test.beforeEach(async () => {
  folder = await tempDir('notes')
  userData = await tempDir('cfg')
  await seedFolder(folder, {
    blocks: [{ id: 'BIO', name: 'Biologia', position: { x: 0, y: 0 } }],
    notes: [
      { id: 'NLEMB', text: 'Lembrete\ncomprar pão', position: { x: 0, y: 100 }, categoryId: null },
      {
        id: 'NMIT',
        text: 'Fases da mitose\nprófase, metáfase, anáfase, telófase',
        position: { x: 300, y: 100 },
        categoryId: null
      },
      {
        id: 'NKREBS',
        text: 'Ciclo de Krebs\nmatriz mitocondrial',
        position: { x: 600, y: 100 },
        categoryId: null
      }
    ]
  })
})

test.afterEach(async () => {
  await Promise.all(open.splice(0).map((l) => l.app.close()))
})

async function start(offsetDays = 0, dir = userData): Promise<Page> {
  const l = await launch(dir, {
    NOTE_PLOT_SEMANTIC: 'off',
    NOTE_PLOT_CLOCK_OFFSET_DAYS: String(offsetDays)
  })
  open.push(l)
  await l.app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, folder)
  // Depois da primeira vez, a pasta abre sozinha: espera uma das duas telas aparecer.
  const folderScreen = l.win.getByTestId('folder-screen')
  await expect(folderScreen.or(l.win.getByTestId('canvas'))).toBeVisible()
  if ((await folderScreen.count()) > 0) await pickFolder(l, folder)
  await l.win.getByTestId('canvas').waitFor()
  return l.win
}

const card = (win: Page, id: string) =>
  win.locator(`[data-note-id="${id}"]`).getByTestId('note-card')

async function moveToStudy(win: Page, id: string) {
  await card(win, id).click({ button: 'right' })
  await win.getByRole('menuitem', { name: 'Mover para Estudos' }).click()
}

async function reviewAll(win: Page, answer: 'Errei' | 'Difícil' | 'Bom' | 'Fácil') {
  await win.getByRole('button', { name: /revisar agora/i }).click()
  const session = win.getByTestId('review-session')
  await answerAll(win, new RegExp(`^${answer}`))
  await session.getByRole('button', { name: /voltar/i }).click()
}

test('duas abas: Notas e Estudos, cada uma com suas notas', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')

  await expect(win.getByRole('status')).toContainText('Movida para Estudos')
  await expect(card(win, 'NMIT')).toHaveCount(0)
  await expect(card(win, 'NLEMB')).toHaveCount(1)

  await win.getByRole('tab', { name: /Estudos/ }).click()
  await expect(card(win, 'NMIT')).toHaveCount(1)
  await expect(card(win, 'NLEMB')).toHaveCount(0)
  await expect(card(win, 'NMIT').getByTestId('study-badge')).toHaveText('Nova · revisar hoje')
  await expect(win.getByRole('tab', { name: /Estudos/ })).toContainText('1')
})

test('revisão: frente → resposta → nota; o histórico vira arquivos, um por revisão', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await moveToStudy(win, 'NKREBS')
  await win.getByRole('tab', { name: /Estudos/ }).click()

  await win.getByRole('button', { name: /revisar agora \(2\)/i }).click()
  const session = win.getByTestId('review-session')
  await expect(session.getByRole('heading', { level: 1 })).toHaveText(
    /Fases da mitose|Ciclo de Krebs/
  )
  await expect(session.getByTestId('review-answer')).toHaveCount(0)

  await win.keyboard.press(' ')
  // A resposta aparece como card formatado (o editor só volta pelo botão "Texto").
  await expect(session.getByTestId('review-answer')).toBeVisible()
  await expect(session.getByRole('button', { name: /^Bom/ })).toContainText(/min|d|m/)
  await win.keyboard.press('4')
  await expect(session.getByTestId('review-progress')).toHaveText('1 revisada · faltam 1')

  await win.keyboard.press(' ')
  await win.keyboard.press('4')
  await expect(session.getByText(/tudo revisado por agora/i)).toBeVisible()

  const reviewDirs = await readdir(join(folder, '.noteplot', 'reviews'))
  expect(reviewDirs.sort()).toEqual(['NKREBS', 'NMIT'])
  expect(await readdir(join(folder, '.noteplot', 'reviews', 'NMIT'))).toHaveLength(1)
})

test('desfazer (Ctrl+Z) devolve o card e apaga só aquela revisão', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await win.getByRole('button', { name: /revisar agora/i }).click()
  await win.getByRole('button', { name: /mostrar resposta/i }).waitFor()
  await win.keyboard.press(' ')
  await win.keyboard.press('4')
  await expect(win.getByText(/tudo revisado por agora/i)).toBeVisible()

  await win.keyboard.press('Control+z')

  await expect(
    win.getByTestId('review-session').getByRole('heading', { name: 'Fases da mitose' })
  ).toBeVisible()
  await expect.poll(() => readdir(join(folder, '.noteplot', 'reviews', 'NMIT'))).toEqual([])
})

test('15 dias sem abrir: abre direto em Estudos, avisa e mostra tudo o que acumulou', async () => {
  let win = await start()
  await moveToStudy(win, 'NMIT')
  await moveToStudy(win, 'NKREBS')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await reviewAll(win, 'Fácil')
  await expect(win.getByRole('button', { name: /revisar agora/i })).toBeDisabled()
  await open.pop()!.app.close()

  win = await start(15)

  await expect(win.getByRole('tab', { name: /Estudos/ })).toHaveAttribute('aria-selected', 'true')
  await expect(win.locator('.study-banner')).toContainText('Você ficou 15 dias sem revisar')
  await expect(win.getByTestId('study-overdue')).toContainText('2')
  await expect(card(win, 'NMIT').getByTestId('study-badge')).toHaveText(/Atrasada/)
  await expect(win.getByTestId('review-session')).toHaveCount(0) // não começa sozinha
  await win.getByRole('button', { name: /revisar agora \(2\)/i }).click()
  await expect(win.getByTestId('review-progress')).toContainText('faltam 2')
})

test('sem atraso, abre na aba Notas', async () => {
  let win = await start()
  await moveToStudy(win, 'NMIT')
  await open.pop()!.app.close()

  win = await start(0)

  await expect(win.getByRole('tab', { name: 'Notas' })).toHaveAttribute('aria-selected', 'true')
})

test('revisar só um bloco (baralho) da aba Estudos', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await moveToStudy(win, 'NKREBS')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await win.getByRole('button', { name: 'Novo bloco' }).click()
  await win.getByRole('button', { name: '+ nota' }).click()
  await win.getByTestId('side-panel').getByRole('textbox', { name: 'Título' }).fill('Mitocôndria')
  await win.getByTestId('side-panel').getByRole('textbox', { name: 'Título' }).press('Enter')
  await win.getByTestId('side-panel').getByRole('button', { name: 'Fechar' }).click()

  await win.locator('.block-card').getByRole('button', { name: 'Revisar' }).click()

  await expect(win.getByTestId('review-progress')).toContainText('faltam 1')
  await expect(win.getByTestId('review-session').getByRole('heading', { level: 1 })).toHaveText(
    'Mitocôndria'
  )
})

test('escolher as seções da revisão: no painel, no meio da sessão e na tela de fim', async () => {
  await seedFolder(folder, {
    blocks: [
      { id: 'QUI', name: 'Química', position: { x: 0, y: 600 }, space: 'study' },
      { id: 'HIS', name: 'História', position: { x: 1200, y: 600 }, space: 'study' }
    ],
    notes: [
      {
        id: 'NQ',
        text: 'Ligação iônica\nmetal + ametal',
        position: { x: 0, y: 700 },
        categoryId: 'QUI',
        space: 'study'
      },
      {
        id: 'NH1',
        text: 'Revolução Francesa\n1789',
        position: { x: 1200, y: 700 },
        categoryId: 'HIS',
        space: 'study'
      },
      {
        id: 'NH2',
        text: 'Queda de Constantinopla\n1453',
        position: { x: 1500, y: 700 },
        categoryId: 'HIS',
        space: 'study'
      },
      {
        id: 'NS',
        text: 'Avulsa\nsem bloco',
        position: { x: 2400, y: 700 },
        categoryId: null,
        space: 'study'
      }
    ]
  })
  let win = await start()
  await win.getByRole('tab', { name: /Estudos/ }).click()
  const dashboard = win.getByRole('region', { name: 'Painel de estudos' })
  const chip = (scope: ReturnType<Page['locator']>, name: RegExp) =>
    scope.getByRole('group', { name: 'Seções para revisar' }).getByRole('button', { name })

  // Painel: cada seção com o que tem; escolher História promete só os 2 cards dela.
  await expect(chip(dashboard, /^Todas$/)).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(dashboard, /Química/)).toContainText('1')
  await expect(chip(dashboard, /Sem bloco/)).toContainText('1')
  await chip(dashboard, /História/).click()
  await dashboard.getByRole('button', { name: 'Revisar agora (2)' }).click()

  const session = win.getByTestId('review-session')
  const front = session.getByRole('heading', { level: 1 })
  await expect(win.getByTestId('review-progress')).toContainText('faltam 2')
  await expect(front).toHaveText(/Revolução Francesa|Queda de Constantinopla/)
  const historyCard = await front.textContent()

  // No meio da sessão: somar Química mantém o card da tela; tirar História troca na hora.
  await chip(session, /Química/).click()
  await expect(win.getByTestId('review-progress')).toContainText('faltam 3')
  await expect(front).toHaveText(historyCard!)
  await chip(session, /História/).click()
  await expect(front).toHaveText('Ligação iônica')
  await expect(win.getByTestId('review-progress')).toContainText('faltam 1')

  // Espaço ainda mostra a resposta (o chip não ficou com o foco).
  await win.keyboard.press('Space')
  await session.getByRole('button', { name: /^Bom/ }).click()
  await expect(session.getByText(/nada mais nestas seções/i)).toBeVisible()

  // Na tela de fim, escolher outra seção continua a revisão.
  await chip(session, /Sem bloco/).click()
  await expect(front).toHaveText('Avulsa')

  // A escolha fica guardada para a pasta, nesta máquina.
  await win.keyboard.press('Escape')
  await Promise.all(open.splice(0).map((l) => l.app.close()))
  win = await start()
  await win.getByRole('tab', { name: /Estudos/ }).click()
  const again = win.getByRole('region', { name: 'Painel de estudos' })
  await expect(chip(again, /Química/)).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(again, /Sem bloco/)).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(again, /História/)).toHaveAttribute('aria-pressed', 'false')
  await expect(again.getByRole('button', { name: 'Revisar agora (1)' })).toBeVisible()
})

test('a busca fica na aba aberta; espaço:todos busca nas duas', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')

  await win.getByRole('searchbox').fill('mitose')
  await expect(win.getByText('Nada encontrado')).toBeVisible()
  await win.getByRole('searchbox').fill('mitose espaço:todos')
  await expect(win.getByRole('option')).toHaveCount(1)

  await win.getByRole('searchbox').fill('estado:novo')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await expect(win.getByRole('option')).toHaveCount(1)
})

test('duas instâncias na mesma pasta: a revisão feita numa aparece na outra', async () => {
  const pc1 = await start()
  await moveToStudy(pc1, 'NMIT')
  const pc2 = await start(0, await tempDir('cfg2'))
  await pc2.getByRole('tab', { name: /Estudos/ }).click()
  await expect(card(pc2, 'NMIT').getByTestId('study-badge')).toHaveText('Nova · revisar hoje', {
    timeout: 5000
  })

  await pc1.getByRole('tab', { name: /Estudos/ }).click()
  await reviewAll(pc1, 'Fácil')

  await expect(card(pc2, 'NMIT').getByTestId('study-badge')).toHaveText(/Próxima/, {
    timeout: 15000
  })
})

test('nada volta no mesmo dia: cada botão mostra dias, e até "Errei" fica para amanhã', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await win.getByRole('button', { name: /revisar agora/i }).click()
  await win.getByRole('button', { name: /mostrar resposta/i }).waitFor()
  await win.keyboard.press(' ')

  const session = win.getByTestId('review-session')
  await expect(session.getByRole('button', { name: /^Errei/ })).toContainText('1 d')
  for (const label of ['Errei', 'Difícil', 'Bom', 'Fácil']) {
    await expect(session.getByRole('button', { name: new RegExp(`^${label}`) })).not.toContainText(
      'min'
    )
  }

  await win.keyboard.press('1')

  // Errei num card novo: volta amanhã, não nesta sessão.
  await expect(session.getByText(/tudo revisado por agora/i)).toBeVisible()
  await session.getByRole('button', { name: /voltar/i }).click()
  await expect(card(win, 'NMIT').getByTestId('study-badge')).toHaveText(/Próxima/)
})

test('configurações de estudo pela tela: o limite de novos vale na fila e fica na pasta', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await moveToStudy(win, 'NKREBS')
  await win.getByRole('tab', { name: /Estudos/ }).click()

  await win.getByRole('button', { name: /configurações de estudo/i }).click()
  const dialog = win.getByRole('dialog', { name: 'Configurações de estudo' })
  await dialog.getByLabel(/retenção/i).fill('50')
  await expect(dialog.getByRole('alert')).toContainText('70% e 99%')
  await expect(dialog.getByRole('button', { name: 'Salvar' })).toBeDisabled()
  await dialog.getByLabel(/retenção/i).fill('85')
  await dialog.getByLabel(/virada do dia/i).selectOption('5')
  await dialog.getByLabel(/limitar cards novos/i).check()
  await dialog.getByLabel(/novos por dia/i).fill('1')
  await dialog.getByRole('button', { name: 'Salvar' }).click()

  await expect(dialog).toHaveCount(0)
  await expect(win.locator('.toast')).toContainText('Configurações de estudo salvas')
  const saved = JSON.parse(
    await readFile(join(folder, '.noteplot', 'settings', 'study.json'), 'utf8')
  )
  expect(saved).toEqual({ retention: 0.85, dayStartHour: 5, newPerDay: 1, reviewsPerDay: null })

  // Com limite de 1 novo por dia, a sessão mostra um card só.
  await win.getByRole('button', { name: /revisar agora/i }).click()
  const session = win.getByTestId('review-session')
  await win.getByRole('button', { name: /mostrar resposta/i }).waitFor()
  await win.keyboard.press(' ')
  await session.getByRole('button', { name: /^Bom/ }).click()
  await expect(session.getByText(/tudo revisado por agora/i)).toBeVisible()
  await session.getByRole('button', { name: 'Voltar ao canvas' }).click()

  // Reabrir a tela mostra o que ficou gravado.
  await win.getByRole('button', { name: /configurações de estudo/i }).click()
  await expect(dialog.getByLabel(/retenção/i)).toHaveValue('85')
  await expect(dialog.getByLabel(/novos por dia/i)).toHaveValue('1')
})

test('o selo diz quando é a próxima revisão: hoje para card novo, em dias para agendado', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  const badge = card(win, 'NMIT').getByTestId('study-badge')
  await expect(badge).toHaveText('Nova · revisar hoje')

  await reviewAll(win, 'Bom')

  // Primeiro "Bom" = 3 dias (decisão 49); a data exata fica na dica.
  await expect(badge).toHaveText('Próxima · em 3 d')
  await expect(badge).toHaveAttribute('title', /^Próxima revisão: \d{2}\/\d{2}\/\d{4}$/)
})

test('com o app aberto, o selo e a tinta acompanham o tempo sem nada mudar na pasta', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await reviewAll(win, 'Bom')
  const node = win.locator('[data-note-id="NMIT"]')
  const badge = card(win, 'NMIT').getByTestId('study-badge')
  await expect(badge).toHaveText('Próxima · em 3 d')

  // Adianta o relógio do processo principal e devolve o foco à janela (como ao voltar do sono).
  const passDays = async (days: number) => {
    const app = open.at(-1)!.app
    await app.evaluate((_electron, ms) => {
      // O relógio original fica guardado uma vez só: cada chamada soma ao deslocamento.
      const g = globalThis as unknown as { __realNow?: () => number; __offset?: number }
      g.__realNow ??= Date.now.bind(Date)
      g.__offset = (g.__offset ?? 0) + ms
      Date.now = () => g.__realNow!() + (g.__offset ?? 0)
    }, days * 86_400_000)
    await win.evaluate(() =>
      (globalThis as unknown as { dispatchEvent(e: Event): void }).dispatchEvent(new Event('focus'))
    )
  }

  await passDays(1)
  await expect(badge).toHaveText('Próxima · em 2 d')

  await passDays(4)
  await expect(badge).toHaveText('Atrasada · 2 d')
  await expect(node).toHaveAttribute('data-ink')
})

test('estado:aprendendo acha o card que você errou, até acertar', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await win.getByRole('tab', { name: /Estudos/ }).click()
  await reviewAll(win, 'Errei')
  await win.getByRole('searchbox').fill('estado:aprendendo')
  await expect(win.locator('[data-note-id="NMIT"]')).toHaveAttribute('data-match', 'text')
  await win.getByRole('searchbox').fill('estado:revisao')
  await expect(win.locator('[data-note-id="NMIT"]')).not.toHaveAttribute('data-match')
})

test('card novo diz "revisar hoje", e o painel conta ele em "para hoje" e na barra de hoje', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await moveToStudy(win, 'NKREBS')
  await win.getByRole('tab', { name: /Estudos/ }).click()

  await expect(card(win, 'NMIT').getByTestId('study-badge')).toHaveText('Nova · revisar hoje')
  await expect(win.getByTestId('study-today')).toContainText('2')
  await expect(win.getByTestId('study-new')).toContainText('2')
  await expect(win.getByRole('button', { name: 'Revisar agora (2)' })).toBeVisible()
  await expect(win.locator('.tab-count')).toHaveText('2')
  const today = win.getByTestId('forecast-day').first()
  await expect(today).toHaveAttribute('title', /: 2 cards$/)
})

test('cronômetro da revisão: configurável no painel, fica vermelho nos 10 s finais e no fim sugere ver a resposta', async () => {
  const win = await start()
  await moveToStudy(win, 'NMIT')
  await win.getByRole('tab', { name: /Estudos/ }).click()

  // 11 s: começa normal e fica vermelho logo em seguida, sem deixar o teste lento.
  const seconds = win.getByRole('textbox', { name: /segundos por card/i })
  await seconds.fill('11')
  await win.getByRole('button', { name: /revisar agora/i }).click()

  const session = win.getByTestId('review-session')
  const timer = session.getByTestId('review-timer')
  await expect(timer).toHaveText(/0:1[01]/)
  await expect(timer).toHaveAttribute('data-phase', 'warning', { timeout: 3000 })
  await expect(timer).toHaveCSS('color', 'rgb(196, 43, 53)')
  await expect(session.getByRole('alert')).toContainText(/tempo esgotado/i, { timeout: 15_000 })
  await expect(timer).toHaveAttribute('data-phase', 'expired')

  // A recomendação leva à resposta; o cronômetro sai de cena.
  await session.getByRole('button', { name: /ver a resposta/i }).click()
  await expect(session.getByRole('button', { name: /^Bom/ })).toBeVisible()
  await expect(timer).toHaveCount(0)
  await session.getByRole('button', { name: /encerrar revisão/i }).click()

  // Preferência desta máquina: volta igual depois de reabrir o app.
  await Promise.all(open.splice(0).map((l) => l.app.close()))
  const again = await start()
  await again.getByRole('tab', { name: /Estudos/ }).click()
  await expect(again.getByRole('textbox', { name: /segundos por card/i })).toHaveValue('11')
  await again.getByRole('checkbox', { name: /cronômetro por card/i }).uncheck()
  await again.getByRole('button', { name: /revisar agora/i }).click()
  await expect(again.getByTestId('review-session')).toBeVisible()
  await expect(again.getByTestId('review-timer')).toHaveCount(0)
})
