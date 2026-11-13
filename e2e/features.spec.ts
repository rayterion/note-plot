import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  boxSelect,
  closePanel,
  fillPanel,
  historyFiles,
  launch,
  openNoteInPanel,
  panelEditor,
  pickFolder,
  readNoteMeta,
  readNoteMetas,
  seedFolder,
  tempDir,
  txtFiles,
  type Launched
} from './helpers'

// Tags, duplicar, listas de tarefas, histórico de versões, ações em lote, frente e verso do card e
// os vários jeitos do "Organizar", de ponta a ponta no app de verdade.

let launched: Launched
let win: Page
let folder: string
let userData: string

const CASA = { id: 'BCASA', name: 'Casa', position: { x: 0, y: 0 } }

test.beforeEach(async () => {
  folder = await tempDir('notes')
  userData = await tempDir('cfg')
  await seedFolder(folder, {
    blocks: [CASA],
    notes: [
      {
        id: 'NLISTA',
        text: 'Mercado\n[ ] leite\n- [x] pão\nobs: passar no caixa rápido',
        position: { x: 0, y: 100 },
        categoryId: CASA.id
      },
      {
        id: 'NPROMPT',
        text: 'Prompt de revisão\nRevise o arquivo {{arquivo}}',
        position: { x: 240, y: 100 },
        categoryId: CASA.id,
        tags: ['ia']
      },
      { id: 'NSOLTA', text: 'Zebra\nlistras', position: { x: 480, y: 100 }, categoryId: CASA.id }
    ]
  })
  launched = await launch(userData)
  await pickFolder(launched, folder)
  win = launched.win
})

test.afterEach(async () => {
  await launched.app.close()
})

const node = (id: string) => win.locator(`[data-note-id="${id}"]`)
const card = (id: string) => node(id).getByTestId('note-card')
const panel = () => win.getByTestId('side-panel')
const toast = () => win.locator('.toast')
const txt = (name: string) => readFile(join(folder, name), 'utf8')
const position = async (id: string) =>
  (await readNoteMeta(folder, id)).position as { x: number; y: number }

async function reopen(): Promise<void> {
  await launched.app.close()
  launched = await launch(userData)
  win = launched.win
  await win.getByTestId('canvas').waitFor()
}

test.describe('tags', () => {
  test('adicionar pelo painel grava no metadado, aparece no cartão e a busca acha', async () => {
    await openNoteInPanel(win, 'NSOLTA')
    await panel().getByRole('button', { name: 'Tags da nota' }).click()
    const field = panel().getByLabel('Nova tag')
    await field.fill('#Animais')
    await field.press('Enter')
    await field.fill('urgente')
    await field.press('Enter')
    await expect(panel().getByTestId('tag-chip')).toHaveText(['#Animais', '#urgente'])
    // Com o painel aberto, o cartão pode estar fora da parte visível do canvas (e aí não é desenhado).
    await closePanel(win)

    await expect(card('NSOLTA').getByTestId('note-tags')).toHaveText('#Animais#urgente')
    await expect
      .poll(async () => (await readNoteMeta(folder, 'NSOLTA')).tags)
      .toEqual(['Animais', 'urgente'])
    // O texto da nota não ganha nada: tag é metadado.
    expect(await txt('NSOLTA-seed.txt')).toBe('listras')

    await win.getByRole('searchbox').fill('tag:animais')
    await expect(node('NSOLTA')).toHaveAttribute('data-match', 'text')
    await expect(node('NPROMPT')).not.toHaveAttribute('data-match')
  })

  test('sugere as tags já usadas na pasta e não repete uma que a nota já tem', async () => {
    await openNoteInPanel(win, 'NSOLTA')
    await panel().getByRole('button', { name: 'Tags da nota' }).click()
    const field = panel().getByLabel('Nova tag')
    await field.fill('i')

    await panel().getByTestId('tag-suggestions').getByRole('button', { name: '#ia' }).click()
    await expect(panel().getByTestId('tag-chip')).toHaveText(['#ia'])

    await field.fill('IA')
    await field.press('Enter')
    await expect(panel().getByTestId('tag-chip')).toHaveCount(1)
    expect((await readNoteMeta(folder, 'NSOLTA')).tags).toEqual(['ia'])
  })

  test('clicar numa tag do cartão busca as notas com ela; remover a tag tira do cartão', async () => {
    await card('NPROMPT').getByRole('button', { name: '#ia' }).click()
    await expect(win.getByRole('searchbox')).toHaveValue('tag:ia')
    await expect(node('NPROMPT')).toHaveAttribute('data-match', 'text')
    // Clicar na tag não abre a nota.
    await expect(panel()).toHaveCount(0)
    await win.getByRole('searchbox').fill('')

    await openNoteInPanel(win, 'NPROMPT')
    await panel().getByRole('button', { name: 'Remover a tag ia' }).click()

    await expect.poll(async () => (await readNoteMeta(folder, 'NPROMPT')).tags).toEqual([])
    await closePanel(win)
    await expect(card('NPROMPT')).toBeVisible()
    await expect(card('NPROMPT').getByTestId('note-tags')).toHaveCount(0)
  })

  test('as tags continuam lá depois de fechar e abrir o app, e pelo menu da nota também dá', async () => {
    await card('NLISTA').click({ button: 'right' })
    const menu = win.locator('.context-menu')
    await menu.getByLabel('Nova tag').fill('compras')
    await menu.getByLabel('Nova tag').press('Enter')
    await expect(menu.getByTestId('tag-chip')).toHaveText(['#compras'])
    await win.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)

    await reopen()

    await expect(card('NLISTA').getByTestId('note-tags')).toHaveText('#compras')
  })

  test('uma tag gravada por outra máquina aparece sozinha no cartão', async () => {
    const file = join(folder, '.noteplot', 'notes', 'NSOLTA.json')
    const meta = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
    await writeFile(file, JSON.stringify({ ...meta, tags: ['de-fora'] }))

    await expect(card('NSOLTA').getByTestId('note-tags')).toHaveText('#de-fora', {
      timeout: 15_000
    })
  })
})

test.describe('duplicar', () => {
  test('pelo menu: cria outro .txt igual, ao lado, e abre a cópia com o cursor no título', async () => {
    await card('NPROMPT').click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Duplicar' }).click()

    await expect(toast()).toContainText('Nota duplicada')
    const title = panel().getByRole('textbox', { name: 'Título' })
    await expect(title).toHaveValue('Prompt de revisão (cópia)')
    await expect(title).toBeFocused()
    await expect(panelEditor(win)).toHaveText('Revise o arquivo {{arquivo}}')

    const metas = await readNoteMetas(folder)
    const copy = metas.find((m) => m.title === 'Prompt de revisão (cópia)')!
    expect(copy).toMatchObject({ tags: ['ia'], categoryIds: ['BCASA'] })
    expect(await txt(copy.fileName as string)).toBe('Revise o arquivo {{arquivo}}')
    expect(await txtFiles(folder)).toHaveLength(4)
    // A original não muda.
    expect(await txt('NPROMPT-seed.txt')).toBe('Revise o arquivo {{arquivo}}')
    await closePanel(win)
    await win.getByRole('button', { name: 'Fit View' }).click()
    await expect(win.getByTestId('note-card')).toHaveCount(4)
  })

  test('Ctrl+D duplica a nota selecionada; a cópia nunca cai em cima de outro cartão', async () => {
    await card('NLISTA').click()
    await win.keyboard.press('Control+d')

    await expect(panel().getByRole('textbox', { name: 'Título' })).toHaveValue('Mercado (cópia)')
    const metas = await readNoteMetas(folder)
    expect(metas).toHaveLength(4)
    const spots = metas.map((m) => m.position as { x: number; y: number })
    for (const [i, a] of spots.entries()) {
      for (const b of spots.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= 240 || Math.abs(a.y - b.y) >= 180).toBe(true)
      }
    }
  })

  test('duplicar com edição ainda não salva copia o que está no editor', async () => {
    await openNoteInPanel(win, 'NSOLTA')
    await fillPanel(win, 'listras pretas e brancas')

    await panel().getByRole('button', { name: 'Duplicar nota' }).click()

    await expect(panel().getByRole('textbox', { name: 'Título' })).toHaveValue('Zebra (cópia)')
    await expect(panelEditor(win)).toHaveText('listras pretas e brancas')
    expect(await txt('NSOLTA-seed.txt')).toBe('listras pretas e brancas')
  })

  test('Ctrl+D dentro do texto não duplica nada', async () => {
    await openNoteInPanel(win, 'NSOLTA')
    await panelEditor(win).click()
    await win.keyboard.press('Control+d')

    await expect(toast()).toHaveCount(0)
    await expect(panel().getByRole('textbox', { name: 'Título' })).toHaveValue('Zebra')
    expect(await txtFiles(folder)).toHaveLength(3)
  })
})

test.describe('listas de tarefas', () => {
  const boxes = (id: string) => card(id).getByRole('checkbox')

  test('linhas [ ] e [x] viram caixinhas; clicar marca no .txt, só aquele caractere', async () => {
    await expect(boxes('NLISTA')).toHaveCount(2)
    await expect(boxes('NLISTA').nth(0)).toHaveAttribute('aria-checked', 'false')
    await expect(boxes('NLISTA').nth(1)).toHaveAttribute('aria-checked', 'true')

    await boxes('NLISTA').nth(0).click()

    await expect(boxes('NLISTA').nth(0)).toHaveAttribute('aria-checked', 'true')
    await expect
      .poll(() => txt('NLISTA-seed.txt'))
      .toBe('[x] leite\n- [x] pão\nobs: passar no caixa rápido')
    // Marcar não abre a nota nem a arrasta.
    await expect(panel()).toHaveCount(0)
    expect(await position('NLISTA')).toEqual({ x: 0, y: 100 })

    await boxes('NLISTA').nth(1).click()
    await expect
      .poll(() => txt('NLISTA-seed.txt'))
      .toBe('[x] leite\n- [ ] pão\nobs: passar no caixa rápido')
  })

  test('com a nota aberta no painel, o editor mostra a caixinha marcada', async () => {
    await openNoteInPanel(win, 'NLISTA')

    await boxes('NLISTA').nth(0).click()

    await expect(panelEditor(win)).toContainText('[x] leite')
    await expect(panel().getByTestId('panel-status')).toHaveText('Salvo')
  })

  test('duplo clique no texto de uma tarefa abre a nota, sem marcar nada', async () => {
    await card('NLISTA').getByText('leite').dblclick()

    // Nota com tarefas abre na visão formatada, com a tarefa ainda desmarcada.
    await expect(
      panel().getByTestId('panel-visual').getByRole('checkbox', { name: 'leite' })
    ).toHaveAttribute('aria-checked', 'false')
    expect(await txt('NLISTA-seed.txt')).toBe('[ ] leite\n- [x] pão\nobs: passar no caixa rápido')
  })

  test('com texto digitado e ainda não salvo, salva antes e marca por cima, sem perder nada', async () => {
    await openNoteInPanel(win, 'NLISTA')
    await fillPanel(win, '[ ] leite\n[ ] ovos')

    await boxes('NLISTA').nth(1).click()

    await expect.poll(() => txt('NLISTA-seed.txt')).toBe('[ ] leite\n[x] ovos')
    await expect(panelEditor(win)).toContainText('[x] ovos')
    await expect(win.locator('.error-banner')).toHaveCount(0)
  })

  test('editar no painel muda as caixinhas do cartão; a busca acha as tarefas abertas', async () => {
    await openNoteInPanel(win, 'NSOLTA')
    await fillPanel(win, '[ ] alimentar\n[ ] escovar')
    await closePanel(win)
    await expect(boxes('NSOLTA')).toHaveCount(2)

    await win.getByRole('searchbox').fill('tarefas:abertas')
    await expect(node('NSOLTA')).toHaveAttribute('data-match', 'text')
    await expect(node('NLISTA')).toHaveAttribute('data-match', 'text')
    await expect(node('NPROMPT')).not.toHaveAttribute('data-match')

    await boxes('NSOLTA').nth(0).click()
    await boxes('NSOLTA').nth(1).click()
    await win.getByRole('searchbox').fill('tarefas:feitas')
    await expect(node('NSOLTA')).toHaveAttribute('data-match', 'text')
    await expect(node('NLISTA')).not.toHaveAttribute('data-match')
  })

  test('nota longa mostra só o progresso no rodapé', async () => {
    const long = Array.from({ length: 40 }, (_, i) => `[${i < 3 ? 'x' : ' '}] tarefa número ${i}`)
    await openNoteInPanel(win, 'NSOLTA')
    await fillPanel(win, long.join('\n'))
    await closePanel(win)

    await expect(card('NSOLTA').getByTestId('note-size')).toContainText('3/40 tarefas')
    await expect(boxes('NSOLTA')).toHaveCount(0)
  })

  test('um arquivo marcado por fora (outro editor) atualiza a caixinha', async () => {
    await writeFile(join(folder, 'NLISTA-seed.txt'), '[x] leite\n- [x] pão')

    await expect(boxes('NLISTA').nth(0)).toHaveAttribute('aria-checked', 'true', {
      timeout: 15_000
    })
  })
})

test.describe('histórico de versões', () => {
  async function edit(id: string, text: string): Promise<void> {
    await openNoteInPanel(win, id)
    await fillPanel(win, text)
    await closePanel(win)
  }

  test('editar guarda o texto de antes; restaurar traz de volta e dá para desfazer', async () => {
    await edit('NSOLTA', 'texto novo, sem as listras')
    const [file] = await historyFiles(folder, 'NSOLTA')
    expect(await readFile(join(folder, '.noteplot', 'history', 'NSOLTA', file!), 'utf8')).toBe(
      'listras'
    )
    // A versão antiga não vira nota na pasta.
    expect(await txtFiles(folder)).toHaveLength(3)

    await card('NSOLTA').click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Histórico de versões…' }).click()
    const dialog = win.getByRole('dialog', { name: 'Histórico de versões' })
    await expect(dialog.getByRole('heading')).toHaveText('Histórico de versões · Zebra')
    await expect(dialog.getByRole('listitem')).toHaveCount(1)
    await expect(dialog.getByTestId('history-text')).toHaveText('listras')

    await dialog.getByRole('button', { name: 'Restaurar esta versão' }).click()

    await expect(dialog).toHaveCount(0)
    await expect(toast()).toContainText('Versão restaurada')
    await expect.poll(() => txt('NSOLTA-seed.txt')).toBe('listras')
    await expect(card('NSOLTA').getByTestId('note-body')).toHaveText('listras')

    await toast().getByRole('button', { name: 'Desfazer' }).click()

    await expect.poll(() => txt('NSOLTA-seed.txt')).toBe('texto novo, sem as listras')
    await expect(card('NSOLTA').getByTestId('note-body')).toHaveText('texto novo, sem as listras')
  })

  test('uma nota nunca editada tem o histórico vazio, com a explicação', async () => {
    await openNoteInPanel(win, 'NPROMPT')
    await panel().getByRole('button', { name: 'Histórico de versões' }).click()

    const dialog = win.getByRole('dialog', { name: 'Histórico de versões' })
    await expect(dialog).toContainText('Ainda não há versões antigas')
    await expect(dialog.getByRole('button', { name: 'Restaurar esta versão' })).toHaveCount(0)

    await win.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    // O Esc fechou só o histórico: o painel continua aberto.
    await expect(panel()).toBeVisible()
  })

  test('restaurar com a nota aberta troca o texto do editor, sem conflito', async () => {
    await edit('NSOLTA', 'segunda versão')
    await openNoteInPanel(win, 'NSOLTA')
    await panel().getByRole('button', { name: 'Histórico de versões' }).click()

    await win.getByRole('button', { name: 'Restaurar esta versão' }).click()

    await expect(panelEditor(win)).toHaveText('listras')
    await expect(panel().getByTestId('panel-status')).toHaveText('Salvo')
    await expect(panel().locator('.panel-conflict')).toHaveCount(0)
  })

  test('digitar sem parar (várias gravações automáticas) guarda uma versão só', async () => {
    await openNoteInPanel(win, 'NSOLTA')
    for (const text of ['um', 'um dois', 'um dois três']) {
      await fillPanel(win, text)
      await expect(panel().getByTestId('panel-status')).toHaveText('Salvo', { timeout: 5000 })
    }

    expect(await historyFiles(folder, 'NSOLTA')).toHaveLength(1)
  })

  test('o histórico sobrevive a fechar o app, e marcar uma tarefa também entra nele', async () => {
    await card('NLISTA').getByRole('checkbox').nth(0).click()
    await expect.poll(() => historyFiles(folder, 'NLISTA')).toHaveLength(1)

    await reopen()
    await card('NLISTA').click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Histórico de versões…' }).click()

    await expect(win.getByTestId('history-text')).toHaveText(
      '[ ] leite\n- [x] pão\nobs: passar no caixa rápido'
    )
  })

  test('esvaziar a lixeira apaga também as versões da nota excluída', async () => {
    await edit('NSOLTA', 'outra coisa')
    expect(await historyFiles(folder, 'NSOLTA')).toHaveLength(1)
    await card('NSOLTA').click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Excluir nota' }).click()
    await expect(card('NSOLTA')).toHaveCount(0)
    // Na lixeira o histórico continua: restaurar a nota traz as versões junto.
    expect(await historyFiles(folder, 'NSOLTA')).toHaveLength(1)

    await win.getByTestId('folder-path').click()
    await win.getByRole('menuitem', { name: /Lixeira da pasta/ }).click()
    await win.getByRole('button', { name: 'Esvaziar lixeira' }).click()
    await win.getByRole('button', { name: 'Apagar de vez' }).click()

    await expect.poll(() => historyFiles(folder, 'NSOLTA')).toEqual([])
  })
})

test.describe('ações em lote na seleção', () => {
  const bar = () => win.getByTestId('selection-bar')

  test('uma nota só não mostra a barra; duas ou mais mostram a contagem', async () => {
    await card('NLISTA').click()
    await expect(bar()).toHaveCount(0)

    await boxSelect(win, ['NLISTA', 'NPROMPT', 'NSOLTA'])

    await expect(bar().getByTestId('selection-count')).toHaveText('3 notas selecionadas')
    // Na aba Notas não há "Revisar seleção".
    await expect(win.getByTestId('selection-review')).toHaveCount(0)
  })

  test('cor e tag de uma vez em todas as selecionadas, gravadas em cada metadado', async () => {
    await boxSelect(win, ['NLISTA', 'NPROMPT'])

    await bar().getByRole('button', { name: 'Cor' }).click()
    await bar().getByRole('menuitem', { name: 'verde' }).click()
    await expect(toast()).toContainText('Cor mudada em 2 notas')

    await bar().getByRole('button', { name: 'Tag' }).click()
    await bar().getByLabel('Tag para a seleção').fill('semana')
    await bar().getByLabel('Tag para a seleção').press('Enter')
    await expect(toast()).toContainText('Tag semana em 2 notas')

    for (const id of ['NLISTA', 'NPROMPT']) {
      await expect(card(id)).toHaveAttribute('data-color', 'verde')
      expect((await readNoteMeta(folder, id)).color).toBe('verde')
    }
    // A tag entra sem tirar as que a nota já tinha.
    expect((await readNoteMeta(folder, 'NPROMPT')).tags).toEqual(['ia', 'semana'])
    expect((await readNoteMeta(folder, 'NLISTA')).tags).toEqual(['semana'])
    // Quem ficou fora da seleção não muda.
    expect((await readNoteMeta(folder, 'NSOLTA')).color ?? null).toBeNull()
    await expect(card('NSOLTA')).not.toHaveAttribute('data-color')
  })

  test('excluir a seleção leva tudo para a lixeira com um aviso só; "Desfazer" traz todas', async () => {
    await boxSelect(win, ['NPROMPT', 'NSOLTA'])

    await bar().getByRole('button', { name: 'Excluir' }).click()

    await expect(toast()).toContainText('2 notas excluídas')
    await expect(win.getByTestId('note-card')).toHaveCount(1)
    await expect(bar()).toHaveCount(0)
    expect(await txtFiles(folder)).toEqual(['NLISTA-seed.txt'])

    await toast().getByRole('button', { name: 'Desfazer' }).click()

    await expect(win.getByTestId('note-card')).toHaveCount(3)
    expect((await txtFiles(folder)).sort()).toEqual([
      'NLISTA-seed.txt',
      'NPROMPT-seed.txt',
      'NSOLTA-seed.txt'
    ])
    expect(await txt('NPROMPT-seed.txt')).toBe('Revise o arquivo {{arquivo}}')
    expect((await readNoteMeta(folder, 'NPROMPT')).tags).toEqual(['ia'])
  })

  test('mover a seleção para Estudos tira as notas desta aba e cria os cards', async () => {
    await boxSelect(win, ['NPROMPT', 'NSOLTA'])

    await bar().getByRole('button', { name: 'Mover para Estudos' }).click()

    await expect(toast()).toContainText('2 notas em Estudos')
    await expect(win.getByTestId('note-card')).toHaveCount(1)
    await expect(bar()).toHaveCount(0)
    for (const id of ['NPROMPT', 'NSOLTA']) {
      expect((await readNoteMeta(folder, id)).space).toBe('study')
    }

    await win.getByRole('tab', { name: /Estudos/ }).click()
    await expect(win.getByTestId('note-card')).toHaveCount(2)
    await expect(win.getByTestId('study-badge')).toHaveCount(2)
  })

  test('pôr a seleção numa categoria liga cada nota ao bloco', async () => {
    await seedExtraBlock()
    await boxSelect(win, ['NLISTA', 'NPROMPT'])

    await bar().getByRole('button', { name: 'Categoria' }).click()
    await bar().getByRole('menuitem', { name: 'Trabalho' }).click()

    await expect(toast()).toContainText('2 notas em Trabalho')
    for (const id of ['NLISTA', 'NPROMPT']) {
      expect((await readNoteMeta(folder, id)).categoryIds).toEqual(['BCASA', 'BTRAB'])
    }
  })

  test('Delete com várias notas selecionadas continua sem apagar nenhuma', async () => {
    await boxSelect(win, ['NLISTA', 'NPROMPT', 'NSOLTA'])
    await win.keyboard.press('Delete')

    await expect(win.getByTestId('note-card')).toHaveCount(3)
    expect(await txtFiles(folder)).toHaveLength(3)
  })

  /** Um segundo bloco, criado pelo próprio app, e renomeado. */
  async function seedExtraBlock(): Promise<void> {
    await writeFile(
      join(folder, '.noteplot', 'blocks', 'BTRAB.json'),
      JSON.stringify({
        id: 'BTRAB',
        name: 'Trabalho',
        position: { x: 720, y: 0 },
        color: '#7bc47f'
      })
    )
    await expect(win.locator('[data-block-id="BTRAB"]')).toHaveCount(1, { timeout: 15_000 })
  }
})

test.describe('"Organizar" em vários jeitos', () => {
  const organize = () =>
    win.locator('[data-block-id="BCASA"]').getByRole('button', { name: 'Organizar' })

  test('cada clique no mesmo botão organiza de um jeito diferente, e o aviso diz qual', async () => {
    await organize().click()
    await expect(toast()).toContainText('organizada')
    const seen = [await toast().getByRole('status').textContent()]
    const layouts = [JSON.stringify(await allPositions())]

    for (let i = 0; i < 4; i++) {
      const before = seen.at(-1)
      await organize().click()
      await expect(toast().getByRole('status')).not.toHaveText(before!)
      seen.push(await toast().getByRole('status').textContent())
      layouts.push(JSON.stringify(await allPositions()))
    }

    // Vários jeitos de verdade: avisos diferentes e arranjos diferentes.
    expect(new Set(seen).size).toBeGreaterThanOrEqual(3)
    expect(new Set(layouts).size).toBeGreaterThanOrEqual(3)
    // As notas já nascem em grade: o primeiro clique pula a grade e já organiza em coluna.
    expect(seen[0]).toBe('2 notas organizadas em coluna')
    for (const [i, layout] of layouts.entries()) {
      if (i > 0) expect(layout).not.toBe(layouts[i - 1])
    }
  })

  test('em coluna, as notas do bloco ficam uma embaixo da outra, sem se sobrepor', async () => {
    await organize().click()
    await expect(toast()).toContainText('em coluna')

    const spots = await allPositions()
    expect(new Set(spots.map((p) => p.x))).toEqual(new Set([0]))
    expect(spots.map((p) => p.y).sort((a, b) => a - b)).toEqual([100, 280, 460])
  })

  test('"Desfazer" volta ao arranjo de antes daquele clique', async () => {
    const before = await allPositions()
    await organize().click()
    await expect(toast()).toContainText('organizada')

    await toast().getByRole('button', { name: 'Desfazer' }).click()

    await expect.poll(allPositions).toEqual(before)
  })

  test('"Organizar tudo" também passa pelos jeitos', async () => {
    const all = win.getByRole('button', { name: 'Organizar tudo' })
    await all.click()
    await expect(toast()).toBeVisible()
    const first = await toast().getByRole('status').textContent()
    await all.click()
    await expect(toast().getByRole('status')).not.toHaveText(first!)
  })

  async function allPositions(): Promise<{ x: number; y: number }[]> {
    return Promise.all(['NLISTA', 'NPROMPT', 'NSOLTA'].map(position))
  }
})

test.describe('frente e verso dentro da nota (aba Estudos)', () => {
  async function studyCard(id: string, text: string): Promise<void> {
    await openNoteInPanel(win, id)
    await fillPanel(win, text)
    await closePanel(win)
    await card(id).click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Mover para Estudos' }).click()
    await expect(card(id)).toHaveCount(0)
  }

  async function startReview(): Promise<void> {
    await win.getByRole('tab', { name: /Estudos/ }).click()
    await win.getByRole('button', { name: /revisar agora/i }).click()
    await win.getByTestId('review-session').waitFor()
  }

  test('o que vem antes de --- é a pergunta; a resposta só aparece ao revelar', async () => {
    await studyCard('NSOLTA', 'Qual animal tem listras?\n---\nA zebra')
    await startReview()
    const session = win.getByTestId('review-session')

    await expect(session.getByTestId('review-question')).toHaveText('Qual animal tem listras?')
    await expect(session).not.toContainText('A zebra')

    await win.keyboard.press(' ')

    await expect(session.locator('.review-back')).toContainText('A zebra')
    await expect(session.locator('.review-back')).not.toContainText('Qual animal')
    await expect(session.getByTestId('review-question')).toHaveText('Qual animal tem listras?')
    await session.getByRole('button', { name: /^Bom/ }).click()
    await expect(session.getByText(/tudo revisado por agora/i)).toBeVisible()
  })

  test('lacunas ficam escondidas na frente e preenchidas depois de revelar', async () => {
    await studyCard('NSOLTA', 'A {{c1::zebra}} tem {{c2::listras::padrão}}.')
    await startReview()
    const question = win.getByTestId('review-session').getByTestId('review-question')

    // Lacuna escondida: uma etiqueta com reticências, ou com a dica.
    await expect(question).toHaveText('A … tem padrão.')
    await expect(question.getByTestId('blank')).toHaveText(['…', 'padrão'])

    await win.keyboard.press(' ')

    await expect(question).toHaveText('A zebra tem listras.')
    await expect(
      win.getByTestId('review-session').getByRole('button', { name: /^Bom/ })
    ).toBeVisible()
  })

  test('um card comum continua como antes: título na frente, conteúdo inteiro atrás', async () => {
    await studyCard('NSOLTA', 'listras pretas e brancas')
    await startReview()
    const session = win.getByTestId('review-session')

    await expect(session.getByRole('heading', { name: 'Zebra' })).toBeVisible()
    await expect(session.getByTestId('review-question')).toHaveCount(0)

    await win.keyboard.press(' ')
    await expect(session.locator('.review-back')).toContainText('listras pretas e brancas')
  })
})
