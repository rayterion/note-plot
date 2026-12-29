import { expect, test, type Page } from '@playwright/test'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  computedStyle,
  launch,
  pickFolder,
  readNoteMetas,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

// Áreas: agrupar a seleção, renomear, arrastar com o que está dentro, ver de longe, recolher.
// SHOTS=<pasta> guarda capturas de cada passo (para olhar a aparência).

let launched: Launched
let win: Page
let folder: string

const shots = process.env['SHOTS']
const shot = async (name: string) => {
  if (shots) await win.screenshot({ path: join(shots, `${name}.png`) })
}

test.beforeEach(async () => {
  folder = await tempDir('areas')
  await seedFolder(folder, {
    blocks: [{ id: 'BBIO', name: 'Células', position: { x: 0, y: -160 } }],
    notes: [
      { id: 'NA', text: 'Mitose\nfases', position: { x: 0, y: 0 }, categoryId: 'BBIO' },
      { id: 'NB', text: 'Meiose\nfases', position: { x: 260, y: 0 }, categoryId: 'BBIO' },
      { id: 'NC', text: 'Ribossomo\nproteínas', position: { x: 0, y: 200 }, categoryId: null },
      {
        id: 'NFORA',
        text: 'Receita de bolo\nfarinha',
        position: { x: 1400, y: 0 },
        categoryId: null
      }
    ]
  })
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, folder)
  win = launched.win
})

test.afterEach(async () => {
  await launched.app.close()
})

const node = (id: string) => win.locator(`[data-note-id="${id}"]`)
const tier = () => win.getByTestId('canvas').getAttribute('data-tier')
const readAreas = async () => {
  const dir = join(folder, '.noteplot', 'areas')
  const names = (await readdir(dir).catch(() => [] as string[])).filter(
    (n) => n.endsWith('.json') && !n.startsWith('.')
  )
  return Promise.all(names.map(async (n) => JSON.parse(await readFile(join(dir, n), 'utf8'))))
}
const positionOf = async (id: string) =>
  (await readNoteMetas(folder)).find((m) => m['id'] === id)!['position'] as { x: number; y: number }

async function groupNotes(...ids: string[]) {
  await node(ids[0]!).click()
  for (const id of ids.slice(1)) await node(id).click({ modifiers: ['Control'] })
  await win.getByRole('button', { name: 'Agrupar em área' }).click()
}

/** Onde o elemento parou: a câmera desliza até a área nova, e medir no caminho erra o clique. */
async function settledBox(target: ReturnType<Page['locator']>) {
  let last = await target.boundingBox()
  await expect
    .poll(async () => {
      await win.waitForTimeout(120)
      const now = await target.boundingBox()
      const still = now !== null && now.x === last?.x && now.y === last.y
      last = now
      return still
    })
    .toBe(true)
  return last!
}

test('agrupar a seleção cria uma área com nome, gravada na pasta, que envolve as notas', async () => {
  await groupNotes('NA', 'NB', 'NC')

  const input = win.getByRole('textbox', { name: 'Nome da área' })
  await expect(input).toBeFocused()
  await input.fill('Biologia')
  await input.press('Enter')

  await expect(win.getByTestId('area-tab')).toContainText('Biologia')
  await expect(win.getByTestId('area-tab')).toContainText('3 notas')
  await expect.poll(async () => (await readAreas()).map((a) => a.name)).toEqual(['Biologia'])
  const [area] = await readAreas()
  for (const id of ['NA', 'NB', 'NC']) {
    const p = await positionOf(id)
    expect(p.x).toBeGreaterThanOrEqual(area.rect.x)
    expect(p.x + 240).toBeLessThanOrEqual(area.rect.x + area.rect.w)
  }
  await shot('1-area-criada')
})

test('arrastar a aba leva a área e o que está dentro; o que está fora fica', async () => {
  await groupNotes('NA', 'NB')
  await win.getByRole('textbox', { name: 'Nome da área' }).press('Enter')
  await expect.poll(async () => (await readAreas()).length).toBe(1)
  const before = { a: await positionOf('NA'), fora: await positionOf('NFORA') }
  const tabBox = await settledBox(win.getByTestId('area-tab'))
  const screenBefore = (await node('NA').boundingBox())!

  await win.mouse.move(tabBox.x + 20, tabBox.y + tabBox.height / 2)
  await win.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await win.mouse.move(tabBox.x + 20 + i * 15, tabBox.y + tabBox.height / 2 + i * 8)
  }
  // Durante o arrasto, a nota de dentro já acompanha na tela.
  const screenDuring = (await node('NA').boundingBox())!
  expect(screenDuring.x).toBeGreaterThan(screenBefore.x + 100)
  await win.mouse.up()

  await expect.poll(async () => (await positionOf('NA')).x).toBeGreaterThan(before.a.x + 50)
  const after = await positionOf('NA')
  expect(after.y).toBeGreaterThan(before.a.y)
  expect(await positionOf('NFORA')).toEqual(before.fora)
  await shot('2-area-arrastada')
})

test('de longe: zoom de mapa mostra o nome grande da área, os nomes dos blocos e a espiada', async () => {
  await groupNotes('NA', 'NB', 'NC')
  const input = win.getByRole('textbox', { name: 'Nome da área' })
  await input.fill('Biologia')
  await input.press('Enter')
  await expect.poll(async () => (await readAreas()).length).toBe(1)

  await expect.poll(tier).toBe('detail')
  const label = win.getByTestId('area-map-label')
  await expect(label).toHaveCount(0)

  // Afasta até o mapa.
  for (let i = 0; i < 12 && (await tier()) !== 'map'; i++) {
    await win.locator('.react-flow__controls-zoomout').click()
  }
  expect(await tier()).toBe('map')
  await expect(label).toBeVisible()
  await expect(label).toContainText('Biologia')
  // O nome grande tem tamanho legível na tela, mesmo com tudo pequeno.
  const box = (await label.boundingBox())!
  expect(box.height).toBeGreaterThan(20)
  // E fica por cima das notas: no meio dele, quem recebe o clique é ele.
  const onTop = await win.evaluate(
    ([x, y]) => {
      type Hit = { closest(selector: string): unknown } | null
      const doc = (
        globalThis as unknown as { document: { elementFromPoint(x: number, y: number): Hit } }
      ).document
      return (
        (doc.elementFromPoint(x!, y!)?.closest('[data-testid="area-map-label"]') ?? null) !== null
      )
    },
    [box.x + box.width / 2, box.y + box.height / 2]
  )
  expect(onTop).toBe(true)
  // No mapa o nome grande faz o papel da aba (que ficaria por cima dele).
  await expect(win.getByTestId('area-tab')).toHaveCount(0)
  await expect(win.locator('.np-far-label', { hasText: 'Células' })).toBeVisible()
  // As notas que estão num bloco ou na área somem: ficam os nomes e a nota solta, que vira cor
  // com a inicial, sem o título.
  for (const id of ['NA', 'NB', 'NC']) await expect(node(id)).toBeHidden()
  await expect(node('NFORA')).toBeVisible()
  await expect(node('NFORA').locator('.far-glyph')).toBeVisible()
  await expect(node('NFORA').locator('.far-title')).toBeHidden()
  await shot('3-mapa')

  // A espiada: o mouse sobre um cartão ilegível mostra o título em letra normal.
  await node('NFORA').hover({ timeout: 5000 })
  await expect(win.getByTestId('note-peek')).toContainText('Receita de bolo')
  await shot('4-espiada')

  // Clicar no nome grande enquadra a área (aproxima).
  await label.click({ timeout: 5000 })
  await expect.poll(tier, { timeout: 5000 }).not.toBe('map')
})

test('recolher esconde as notas de dentro; expandir mostra de novo', async () => {
  await groupNotes('NA', 'NB')
  await win.getByRole('textbox', { name: 'Nome da área' }).press('Enter')
  await expect.poll(async () => (await readAreas()).length).toBe(1)

  await win.getByTestId('area-tab').hover()
  await win.getByRole('button', { name: 'Recolher' }).click()
  await expect(node('NA')).toBeHidden()
  // A câmera foi até a área nova; enquadra tudo para ver a nota de fora.
  await win.locator('.react-flow__controls-fitview').click()
  await expect(node('NFORA')).toBeVisible()
  await expect(win.locator('.area-label')).toBeVisible()
  await expect.poll(async () => (await readAreas())[0].collapsed).toBe(true)
  await shot('5-recolhida')

  await win.locator('.area-label').dblclick()
  await expect(node('NA')).toBeVisible()
})

test('uma área gravada por fora aparece, e soltar uma nota perto da borda a faz crescer', async () => {
  await mkdir(join(folder, '.noteplot', 'areas'), { recursive: true })
  await writeFile(
    join(folder, '.noteplot', 'areas', 'AFORA.json'),
    JSON.stringify({
      id: 'AFORA',
      name: 'Cozinha',
      rect: { x: 1300, y: -100, w: 500, h: 400 },
      color: '#e2bd62'
    })
  )
  await expect(win.getByTestId('area-tab')).toContainText('Cozinha')

  // Leva a nota de fora para perto da borda direita da área (o centro fica dentro).
  const box = (await node('NFORA').boundingBox())!
  await win.mouse.move(box.x + box.width / 2, box.y + 15)
  await win.mouse.down()
  for (let i = 1; i <= 8; i++) await win.mouse.move(box.x + box.width / 2 + i * 12, box.y + 15)
  await win.mouse.up()

  await expect
    .poll(async () => {
      const [a] = await readAreas()
      const p = await positionOf('NFORA')
      return a.rect.x + a.rect.w >= p.x + 240
    })
    .toBe(true)
})

test('Visão: nota sem cor usa a cor do bloco (de longe), minimapa e ir para área', async () => {
  await groupNotes('NA', 'NB')
  const input = win.getByRole('textbox', { name: 'Nome da área' })
  await input.fill('Biologia')
  await input.press('Enter')
  for (let i = 0; i < 6 && (await tier()) === 'detail'; i++) {
    await win.locator('.react-flow__controls-zoomout').click()
  }
  const farCard = node('NA').getByTestId('note-card')
  const plain = await computedStyle(farCard, 'background-color')

  // Agrupar deixa as notas selecionadas, e a barra da seleção no lugar da doca.
  await win.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await win.getByRole('button', { name: 'Visão' }).click()
  await win.getByRole('menuitemcheckbox', { name: /cor do bloco/ }).click()
  // NA está no bloco Células e não tem cor própria: ganha um tom dele.
  await expect.poll(() => computedStyle(farCard, 'background-color')).not.toBe(plain)
  // A de fora, sem bloco, continua no papel.
  expect(await computedStyle(node('NFORA').getByTestId('note-card'), 'background-color')).toBe(
    plain
  )

  await win.getByRole('menuitemcheckbox', { name: /Minimapa/ }).click()
  await expect(win.locator('.react-flow__minimap')).toBeVisible()
  await shot('6-visao')

  await win.getByRole('menuitem', { name: 'Biologia' }).click()
  await expect.poll(tier, { timeout: 5000 }).toBe('detail')
  await expect(win.getByTestId('area-tab')).toBeInViewport()

  // As preferências ficam nesta máquina: o menu reabre como foi deixado.
  await win.getByRole('button', { name: 'Visão' }).click()
  await expect(win.getByRole('menuitemcheckbox', { name: /Minimapa/ })).toHaveAttribute(
    'aria-checked',
    'true'
  )
})

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('de longe, nomes de blocos vizinhos sobem em degraus em vez de se cobrirem', async () => {
  await launched.app.close()
  folder = await tempDir('stack')
  await seedFolder(folder, {
    blocks: [
      { id: 'B1', name: 'Células', position: { x: 0, y: 0 } },
      { id: 'B2', name: 'Genética Básica', position: { x: 260, y: 0 } },
      { id: 'B3', name: 'Ecologia', position: { x: 520, y: 0 } },
      { id: 'B4', name: 'Evolução das Espécies', position: { x: 0, y: 140 } },
      { id: 'B5', name: 'Bioquímica', position: { x: 260, y: 140 } }
    ],
    notes: [{ id: 'N1', text: 'Mitose\nfases', position: { x: 3000, y: 3000 }, categoryId: null }]
  })
  launched = await launch(await tempDir('cfg'))
  await pickFolder(launched, folder)
  win = launched.win

  for (let i = 0; i < 14 && (await tier()) !== 'map'; i++) {
    await win.locator('.react-flow__controls-zoomout').click()
  }
  for (let i = 0; i < 4; i++) await win.locator('.react-flow__controls-zoomout').click()

  const labels = win.getByTestId('block-far-label')
  await expect(labels).toHaveCount(5)
  // Espera os degraus assentarem (calculados depois do zoom).
  await expect
    .poll(async () => {
      const boxes = (await Promise.all((await labels.all()).map((l) => l.boundingBox()))) as Box[]
      let ok = boxes.every(Boolean)
      for (let i = 0; i < boxes.length && ok; i++) {
        for (let j = i + 1; j < boxes.length; j++) if (overlap(boxes[i]!, boxes[j]!)) ok = false
      }
      return ok
    })
    .toBe(true)
  // Todos à vista: nenhum foi escondido para abrir espaço.
  for (const l of await labels.all()) await expect(l).toBeVisible()
  await shot('7-rotulos-empilhados')
})

test('no zoom de mapa o nome grande arrasta a área, mesmo com fios por perto; um toque aproxima', async () => {
  await groupNotes('NA', 'NB')
  await win.getByRole('textbox', { name: 'Nome da área' }).press('Enter')
  await expect.poll(async () => (await readAreas()).length).toBe(1)
  for (let i = 0; i < 14 && (await tier()) !== 'map'; i++) {
    await win.locator('.react-flow__controls-zoomout').click()
  }
  const before = await positionOf('NA')
  const label = win.getByTestId('area-map-label')
  const box = (await label.boundingBox())!

  await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await win.mouse.down()
  for (let i = 1; i <= 6; i++) {
    await win.mouse.move(box.x + box.width / 2 + i * 10, box.y + box.height / 2)
  }
  await win.mouse.up()

  // 60 px na tela, num zoom abaixo de 0,2: mais de 300 no canvas. E arrastar não aproximou.
  await expect.poll(async () => (await positionOf('NA')).x).toBeGreaterThan(before.x + 250)
  expect(await tier()).toBe('map')

  await label.click()
  await expect.poll(tier, { timeout: 5000 }).not.toBe('map')
})

test('"Nova área" no meio das notas nasce numa vaga vazia, sem pegar nenhuma, e a câmera vai até ela', async () => {
  // O centro da tela está em cima das notas semeadas.
  await win.getByRole('button', { name: 'Nova área' }).click()
  await expect.poll(async () => (await readAreas()).length).toBe(1)
  await win.getByRole('textbox', { name: 'Nome da área' }).press('Enter')

  const [area] = await readAreas()
  const metas = await readNoteMetas(folder)
  for (const m of metas) {
    const p = m['position'] as { x: number; y: number }
    const clear =
      p.x + 240 <= area.rect.x ||
      area.rect.x + area.rect.w <= p.x ||
      p.y + 180 <= area.rect.y ||
      area.rect.y + area.rect.h <= p.y
    expect(clear, String(m['id'])).toBe(true)
  }
  await expect(win.getByTestId('area-tab')).toContainText('0 notas')
  // A câmera foi até ela: a área inteira está à vista.
  await expect(win.locator(`[data-area-id="${area.id}"]`)).toBeInViewport({ ratio: 0.9 })
  await shot('8-nova-area')
})

test('no mapa, uma nota de bloco achada na busca continua à vista', async () => {
  for (let i = 0; i < 14 && (await tier()) !== 'map'; i++) {
    await win.locator('.react-flow__controls-zoomout').click()
  }
  await expect(node('NA')).toBeHidden()

  await win.getByRole('searchbox').fill('Mitose')

  await expect(node('NA')).toBeVisible()
  await expect(node('NB')).toBeHidden()
  // Ao aproximar, todas voltam.
  for (let i = 0; i < 14 && (await tier()) === 'map'; i++) {
    await win.locator('.react-flow__controls-zoomin').click()
  }
  await win.getByRole('searchbox').fill('')
  await expect(node('NB')).toBeVisible()
})
