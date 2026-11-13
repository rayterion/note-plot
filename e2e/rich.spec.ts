// Visão formatada: títulos, listas, tabelas, quadros e fórmulas LaTeX no painel, no cartão e na
// revisão, sempre com o texto cru a um clique. Inclui o caminho da IA, gravando commands.json de fora.

import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  closePanel,
  computedStyle,
  launch,
  panelEditor,
  pickFolder,
  seedFolder,
  tempDir,
  type Launched
} from './helpers'

let launched: Launched
let win: Page
let folder: string

const RICH = [
  '# Receita de pão',
  '',
  'Rende **dois** pães. Custa R$ 12.',
  '',
  '- [ ] farinha',
  '- [x] fermento',
  '',
  '| item | gramas |',
  '|:--|--:|',
  '| farinha | 500 |',
  '',
  '> [!TIP] Dica',
  '> Água morna.',
  '',
  'Hidratação: $h = \\frac{a}{f}$',
  '',
  '$$',
  '\\int_0^1 x\\,dx = \\frac{1}{2}',
  '$$',
  '',
  'Veja [o site](https://exemplo.com/pao).'
].join('\n')

test.beforeEach(async () => {
  folder = await tempDir('rich')
  await seedFolder(folder, {
    notes: [
      { id: 'NRICH', text: `Pão\n${RICH}`, position: { x: 0, y: 0 }, categoryId: null },
      {
        id: 'NPLAIN',
        text: 'Lembrete\ncomprar pão amanhã',
        position: { x: 300, y: 0 },
        categoryId: null
      },
      {
        id: 'NCARD',
        text: 'Área do triângulo\nQual a área? Base $b$, altura $h$.\n---\n$$\nA = \\frac{b \\cdot h}{2}\n$$\n\n**Metade** do retângulo.',
        position: { x: 600, y: 0 },
        categoryId: null,
        space: 'study'
      },
      {
        id: 'NCLOZE',
        text: 'Derivada\nA derivada de $x^n$ é {{c1::$n x^{n-1}$::regra}}.',
        position: { x: 600, y: 300 },
        categoryId: null,
        space: 'study'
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

const card = (id: string) => win.locator(`[data-note-id="${id}"]`).getByTestId('note-card')
const panel = () => win.getByTestId('side-panel')
const visual = () => win.getByTestId('panel-visual')
const txt = (name: string) => readFile(join(folder, name), 'utf8')

async function openRaw(id: string): Promise<void> {
  await card(id).dblclick()
  await panel().waitFor()
}

test.describe('painel: Visual e Texto', () => {
  test('nota com formatação abre formatada: título, tabela, quadro, tarefas e fórmulas', async () => {
    await openRaw('NRICH')

    await expect(visual().getByRole('heading', { level: 1 })).toHaveText('Receita de pão')
    await expect(visual().locator('strong')).toHaveText('dois')
    await expect(visual().locator('table th')).toHaveText(['item', 'gramas'])
    await expect(visual().locator('.rich-callout[data-kind="tip"]')).toContainText('Água morna.')
    await expect(visual().getByRole('checkbox')).toHaveCount(2)
    await expect(visual().getByTestId('math')).toHaveCount(2)
    await expect(visual().locator('.katex-display')).toHaveCount(1)
    // O dinheiro continua texto, e a marcação não aparece crua.
    await expect(visual()).toContainText('Custa R$ 12.')
    await expect(visual()).not.toContainText('**')
    // (O KaTeX guarda o código da fórmula numa anotação invisível, para leitores de tela; o que não
    // pode aparecer é a fórmula crua, com os cifrões.)
    await expect(visual()).not.toContainText('$h =')
    await expect(visual()).not.toContainText('$$')
    await expect(panelEditor(win)).toHaveCount(0)
  })

  test('as fórmulas usam as fontes do KaTeX embutidas no app (sem rede)', async () => {
    await openRaw('NRICH')
    const formula = visual().locator('.katex').first()
    await expect(formula).toBeVisible()

    expect(await computedStyle(formula, 'font-family')).toContain('KaTeX_Main')
    const loaded = await win.evaluate(async () => {
      const fonts = (globalThis as unknown as { document: { fonts: FontsLike } }).document.fonts
      await fonts.ready
      return [...fonts].filter((f) => f.family.includes('KaTeX') && f.status === 'loaded').length
    })
    expect(loaded).toBeGreaterThan(0)
  })

  test('"Texto" mostra o arquivo cru para editar; "Visual" volta com a mudança; Ctrl+E alterna', async () => {
    await openRaw('NRICH')

    await panel().getByRole('button', { name: 'Texto' }).click()
    await expect(panelEditor(win)).toContainText('# Receita de pão')
    await expect(panelEditor(win)).toContainText('\\frac{a}{f}')
    await expect(visual()).toHaveCount(0)

    await panelEditor(win).fill('## Novo título\n\ncom $e^{i\\pi} + 1 = 0$')
    await panel().getByRole('button', { name: 'Visual' }).click()

    await expect(visual().getByRole('heading', { level: 2 })).toHaveText('Novo título')
    await expect(visual().getByTestId('math')).toHaveCount(1)
    await expect.poll(() => txt('NRICH-seed.txt')).toBe('## Novo título\n\ncom $e^{i\\pi} + 1 = 0$')

    await win.keyboard.press('Control+e')
    await expect(panelEditor(win)).toBeVisible()
    await win.keyboard.press('Control+e')
    await expect(visual()).toBeVisible()
  })

  test('nota em texto puro abre direto no editor, como sempre', async () => {
    await openRaw('NPLAIN')

    await expect(panelEditor(win)).toHaveText('comprar pão amanhã')
    await expect(visual()).toHaveCount(0)
    await expect(panel().getByRole('button', { name: 'Texto' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  test('marcar uma tarefa na visão formatada muda o .txt e a própria visão', async () => {
    await openRaw('NRICH')

    await visual().getByRole('checkbox', { name: 'farinha' }).click()

    await expect(visual().getByRole('checkbox', { name: 'farinha' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await expect.poll(() => txt('NRICH-seed.txt')).toContain('- [x] farinha')
    // Só aquela marca mudou.
    expect(await txt('NRICH-seed.txt')).toBe(RICH.replace('- [ ] farinha', '- [x] farinha'))
    await expect(visual()).toBeVisible()
  })

  test('fórmula quebrada mostra o código marcado, com o motivo, e o resto da nota aparece', async () => {
    await openRaw('NPLAIN')
    await panelEditor(win).fill('# Título\n\nruim $\\frac{1}{$ e boa $x^2$\n\n- item')
    await panel().getByRole('button', { name: 'Visual' }).click()

    const error = visual().getByTestId('math-error')
    await expect(error).toHaveText('$\\frac{1}{$')
    await expect(error).toHaveAttribute('title', /Fórmula inválida/)
    await expect(visual().getByTestId('math')).toHaveCount(1)
    await expect(visual().getByRole('heading')).toHaveText('Título')
    await expect(visual().locator('li')).toHaveText('item')
  })

  test('texto da nota nunca vira HTML: uma tag escrita aparece como texto', async () => {
    await openRaw('NPLAIN')
    await panelEditor(win).fill(
      '# Teste\n\n<img src=x onerror="document.title=\'hackeado\'"> <b>não</b>'
    )
    await panel().getByRole('button', { name: 'Visual' }).click()

    await expect(visual()).toContainText('<img src=x')
    await expect(visual().locator('img, b')).toHaveCount(0)
    expect(await win.title()).not.toBe('hackeado')
  })

  test('um link abre no navegador do sistema, e a janela do app não sai do lugar', async () => {
    await launched.app.evaluate(({ shell }) => {
      const opened: string[] = []
      ;(globalThis as unknown as { opened: string[] }).opened = opened
      shell.openExternal = (async (url: string) => {
        opened.push(url)
      }) as never
    })
    await openRaw('NRICH')
    const before = win.url()

    await visual().getByRole('link', { name: 'o site' }).click()

    await expect
      .poll(() =>
        launched.app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened)
      )
      .toEqual(['https://exemplo.com/pao'])
    expect(win.url()).toBe(before)
    await expect(visual()).toBeVisible()
  })
})

test.describe('cartão no canvas', () => {
  test('a nota curta aparece formatada no cartão, com as caixinhas funcionando', async () => {
    await openRaw('NPLAIN')
    await panelEditor(win).fill('## Hoje\n- [ ] **pão**\n- [x] leite e $x^2$')
    await closePanel(win)

    const body = card('NPLAIN').getByTestId('note-body')
    await expect(body.locator('h2')).toHaveText('Hoje')
    await expect(body.locator('strong')).toHaveText('pão')
    await expect(body.locator('.katex')).toHaveCount(1)
    await expect(body).not.toContainText('**')

    await body.getByRole('checkbox', { name: 'pão' }).click()
    await expect
      .poll(() => txt('NPLAIN-seed.txt'))
      .toBe('## Hoje\n- [x] **pão**\n- [x] leite e $x^2$')
  })

  test('card de estudo mostra só a pergunta, com as lacunas escondidas', async () => {
    await win.getByRole('tab', { name: /Estudos/ }).click()

    const question = card('NCARD').getByTestId('note-body')
    await expect(question).toContainText('Qual a área?')
    await expect(question.locator('.katex')).toHaveCount(2)
    await expect(question).not.toContainText('Metade')

    const cloze = card('NCLOZE').getByTestId('note-body')
    await expect(cloze.getByTestId('blank')).toHaveText('regra')
    await expect(cloze).not.toContainText('n-1')
  })
})

test.describe('revisão', () => {
  async function review(): Promise<void> {
    await win.getByRole('tab', { name: /Estudos/ }).click()
    await win.getByRole('button', { name: /revisar agora/i }).click()
    await win.getByTestId('review-session').waitFor()
  }
  const session = () => win.getByTestId('review-session')

  /** Avança até o card com este título (a fila tem os dois cards novos). */
  async function goTo(title: string): Promise<void> {
    const heading = session().getByRole('heading', { level: 1 })
    for (let i = 0; i < 3; i++) {
      const current = (await heading.textContent()) ?? ''
      if (current.includes(title)) return
      await win.keyboard.press(' ')
      await session().getByRole('button', { name: /^Bom/ }).click()
      // Espera o próximo card chegar antes de olhar o título de novo.
      await expect(heading).not.toHaveText(current)
    }
    throw new Error(`card não apareceu: ${title}`)
  }

  test('a resposta aparece como card: fórmula centralizada e negrito, sem números de linha', async () => {
    await review()
    await goTo('Área do triângulo')

    await expect(session().getByTestId('review-question').locator('.katex')).toHaveCount(2)
    await expect(session().getByTestId('review-answer')).toHaveCount(0)

    await win.keyboard.press(' ')

    const answer = session().getByTestId('review-answer')
    await expect(answer.locator('.katex-display')).toHaveCount(1)
    await expect(answer.locator('strong')).toHaveText('Metade')
    await expect(session().locator('.cm-editor')).toHaveCount(0)
  })

  test('"Texto" na revisão mostra o arquivo cru; "Visual" volta ao card', async () => {
    await review()
    await goTo('Área do triângulo')
    await win.keyboard.press(' ')

    await session().getByRole('button', { name: 'Texto' }).click()

    await expect(session().locator('.cm-content')).toContainText('A = \\frac{b \\cdot h}{2}')
    await expect(session().getByTestId('review-answer')).toHaveCount(0)

    await session().getByRole('button', { name: 'Visual' }).click()
    await expect(session().getByTestId('review-answer').locator('.katex-display')).toHaveCount(1)
  })

  test('lacuna com fórmula: escondida na frente, desenhada e realçada ao revelar', async () => {
    await review()
    await goTo('Derivada')
    const question = session().getByTestId('review-question')

    await expect(question.getByTestId('blank')).toHaveText('regra')
    await expect(question.locator('.katex')).toHaveCount(1)

    await win.keyboard.press(' ')

    await expect(question.getByTestId('answer').locator('.katex')).toHaveCount(1)
    await expect(question.locator('.katex')).toHaveCount(2)
    await expect(session().getByRole('button', { name: /^Bom/ })).toBeVisible()
  })
})

test.describe('IA escrevendo cards com fórmulas', () => {
  let batch = 0
  const aiFile = (name: string) => join(folder, '.noteplot', 'ai', name)

  /** Grava o arquivo de comandos como texto, do jeito que uma IA gravaria (os escapes valem). */
  async function sendRaw(
    ops: string
  ): Promise<{ ok: boolean; results: Record<string, unknown>[] }> {
    const id = `r${++batch}`
    await mkdir(join(folder, '.noteplot', 'ai'), { recursive: true })
    await writeFile(aiFile('commands.json'), `{"id":"${id}","ops":${ops}}`)
    const read = async () => {
      try {
        return JSON.parse(await readFile(aiFile('result.json'), 'utf8')) as { id: string }
      } catch {
        return null
      }
    }
    await expect.poll(async () => (await read())?.id, { timeout: 15_000 }).toBe(id)
    return (await read()) as never
  }

  test('o card do exemplo do manual é criado e aparece formatado na revisão', async () => {
    const guide = await readFile(aiFile('README.md'), 'utf8')
    const example = [...guide.matchAll(/```json\n([\s\S]*?)```/g)]
      .map((m) => m[1]!.trim())
      .find((json) => json.includes('"createNote"') && json.includes('frac'))!

    await sendRaw('[{"op":"begin","agent":"Claude","task":"Cards de geometria"}]')
    const created = await sendRaw(`[${example}]`)
    await sendRaw('[{"op":"end","summary":"Um card criado"}]')

    expect(created.ok).toBe(true)
    expect(created.results[0]).not.toHaveProperty('warnings')

    await win.getByRole('tab', { name: /Estudos/ }).click()
    const body = win.getByTestId('note-card').filter({ hasText: 'Area of a triangle' })
    await expect(body.getByTestId('note-body')).toContainText('What is the area of a triangle')
    await expect(body.getByTestId('note-body')).not.toContainText('Half of the rectangle')
  })

  test('barra não duplicada no JSON: a nota é gravada e a resposta traz o aviso para a IA corrigir', async () => {
    await sendRaw('[{"op":"begin","agent":"Claude","task":"Cards"}]')

    const bad = await sendRaw(
      '[{"op":"createNote","ref":"n","title":"Ângulo","text":"$\\theta = \\frac{a}{b}$"}]'
    )
    const warnings = bad.results[0]!['warnings'] as string[]
    expect(warnings.join(' ')).toMatch(/TAB character before "heta"/)
    expect(warnings.join(' ')).toMatch(/doubled/)

    const fixed = await sendRaw('[{"op":"setText","id":"n","text":"$\\\\theta = \\\\frac{a}{b}$"}]')
    expect(fixed.results[0]).not.toHaveProperty('warnings')
    await sendRaw('[{"op":"end","summary":"Corrigido"}]')

    await expect(card(String(bad.results[0]!['id'])).locator('.katex')).toHaveCount(1)
  })
})

interface FontsLike extends Iterable<{ family: string; status: string }> {
  ready: Promise<unknown>
}
