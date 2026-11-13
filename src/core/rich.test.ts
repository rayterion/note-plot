import { describe, expect, it } from 'vitest'
import {
  hasRichMarkup,
  inlineText,
  mathFormulas,
  parseInline,
  parseRich,
  type Block,
  type Inline,
  type ListBlock
} from './rich'

const text = (v: string): Inline => ({ t: 'text', v })
const math = (v: string, display = false): Inline => ({ t: 'math', v, display })
const p = (...c: Inline[]): Block => ({ t: 'paragraph', c })
const list = (blocks: Block[]): ListBlock => blocks[0] as ListBlock

describe('plain text stays as it is', () => {
  it('a note written without any markup is one paragraph per block, line breaks kept', () => {
    expect(parseRich('leite\npão\n\nobs: caixa rápido')).toEqual([
      p(text('leite'), { t: 'br' }, text('pão')),
      p(text('obs: caixa rápido'))
    ])
  })

  it('empty text has no blocks', () => {
    expect(parseRich('')).toEqual([])
    expect(parseRich('\n\n  \n')).toEqual([])
  })

  it('hashtags are not headings', () => {
    expect(parseRich('#urgente #casa')).toEqual([p(text('#urgente #casa'))])
    expect(parseRich('#')).toEqual([p(text('#'))])
  })

  it('money is not a formula', () => {
    for (const s of ['R$ 50 e R$ 30', 'R$50 e R$30', 'custa US$5 ou $ 10', '$5 e $10', 'só um $']) {
      expect(parseInline(s)).toEqual([text(s)])
    }
  })

  it('underscores and asterisks in ordinary text are not emphasis', () => {
    for (const s of [
      'snake_case_name e outro_nome',
      '2 * 3 * 4',
      'a * b',
      '_ solto _',
      '**',
      '* *'
    ]) {
      expect(parseInline(s)).toEqual([text(s)])
    }
  })

  it('template variables and unfinished markup are text', () => {
    for (const s of ['Olá {{nome}}', '**sem fim', '`sem fim', '[link](sem-esquema)', '==']) {
      expect(parseInline(s)).toEqual([text(s)])
    }
  })

  it('says whether the visual view would differ from the raw text', () => {
    expect(hasRichMarkup('só texto\nem duas linhas')).toBe(false)
    expect(hasRichMarkup('R$ 50, snake_case, #tag')).toBe(false)
    expect(hasRichMarkup('# Título')).toBe(true)
    expect(hasRichMarkup('um **negrito**')).toBe(true)
    expect(hasRichMarkup('$x^2$')).toBe(true)
    expect(hasRichMarkup('- item')).toBe(true)
  })
})

describe('inline formatting', () => {
  it('bold, italic, strike, highlight and code', () => {
    expect(parseInline('**a** *b* _c_ ~~d~~ ==e== `f` __g__')).toEqual([
      { t: 'bold', c: [text('a')] },
      text(' '),
      { t: 'italic', c: [text('b')] },
      text(' '),
      { t: 'italic', c: [text('c')] },
      text(' '),
      { t: 'strike', c: [text('d')] },
      text(' '),
      { t: 'mark', c: [text('e')] },
      text(' '),
      { t: 'code', v: 'f' },
      text(' '),
      { t: 'bold', c: [text('g')] }
    ])
  })

  it('nests: bold with italic and a formula inside', () => {
    expect(parseInline('**a *b* $x$**')).toEqual([
      { t: 'bold', c: [text('a '), { t: 'italic', c: [text('b')] }, text(' '), math('x')] }
    ])
  })

  it('code keeps markup characters literally, and can hold a backtick', () => {
    expect(parseInline('`**a** $x$`')).toEqual([{ t: 'code', v: '**a** $x$' }])
    expect(parseInline('`` a ` b ``')).toEqual([{ t: 'code', v: 'a ` b' }])
  })

  it('a backslash makes a markup character literal, and stays before letters (LaTeX)', () => {
    expect(parseInline('\\*não\\* \\$5 \\# \\_x\\_')).toEqual([text('*não* $5 # _x_')])
    expect(parseInline('use \\frac no texto')).toEqual([text('use \\frac no texto')])
  })

  it('links with a safe scheme, and bare addresses', () => {
    expect(parseInline('veja [o site](https://exemplo.com/a?b=1) e https://x.org/y.')).toEqual([
      text('veja '),
      { t: 'link', href: 'https://exemplo.com/a?b=1', c: [text('o site')] },
      text(' e '),
      { t: 'link', href: 'https://x.org/y', c: [text('https://x.org/y')] },
      text('.')
    ])
  })

  it('refuses links that could run something', () => {
    for (const s of [
      '[x](javascript:alert(1))',
      '[x](file:///etc/passwd)',
      '[x](data:text/html,a)'
    ]) {
      expect(parseInline(s).some((n) => n.t === 'link')).toBe(false)
    }
  })

  it('emphasis around a word with accents, and inside a sentence', () => {
    expect(parseInline('é **ação** já')).toEqual([
      text('é '),
      { t: 'bold', c: [text('ação')] },
      text(' já')
    ])
  })
})

describe('formulas', () => {
  it('inline with $…$ and \\(…\\); display with $$…$$ and \\[…\\]', () => {
    expect(parseInline('a $x^2$ b \\(y_1\\) c $$z$$ d \\[w\\]')).toEqual([
      text('a '),
      math('x^2'),
      text(' b '),
      math('y_1'),
      text(' c '),
      math('z', true),
      text(' d '),
      math('w', true)
    ])
  })

  it('keeps the LaTeX source untouched: underscores, stars and braces are not markup', () => {
    expect(parseInline('$a_1 * b_2 * c^{**}$')).toEqual([math('a_1 * b_2 * c^{**}')])
    expect(parseInline('$\\frac{a}{b}$ e $\\text{R\\$ 5}$')).toEqual([
      math('\\frac{a}{b}'),
      text(' e '),
      math('\\text{R\\$ 5}')
    ])
  })

  it('a formula next to punctuation and in parentheses', () => {
    expect(parseInline('($x$), $y$.')).toEqual([
      text('('),
      math('x'),
      text('), '),
      math('y'),
      text('.')
    ])
  })

  it('a block formula on its own lines, with $$ or \\[', () => {
    expect(parseRich('antes\n$$\n\\int_0^1 x\\,dx\n= \\frac12\n$$\ndepois')).toEqual([
      p(text('antes')),
      { t: 'math', v: '\\int_0^1 x\\,dx\n= \\frac12' },
      p(text('depois'))
    ])
    expect(parseRich('\\[\na^2+b^2=c^2\n\\]')).toEqual([{ t: 'math', v: 'a^2+b^2=c^2' }])
    expect(parseRich('$$E=mc^2$$')).toEqual([{ t: 'math', v: 'E=mc^2' }])
  })

  it('a block formula that never closes is shown as text, not swallowed', () => {
    expect(parseRich('$$\nsem fim\noutra linha')).toEqual([
      p(text('$$'), { t: 'br' }, text('sem fim'), { t: 'br' }, text('outra linha'))
    ])
  })

  it('lists every formula of a text, blanks included', () => {
    const source = '# $a$\n- $b$ e {{c1::$c^{2}$}}\n> $d$\n\n$$\ne\n$$\n| $f$ |\n|---|\n| $g$ |'
    expect(mathFormulas(source).map((f) => f.tex)).toEqual(['a', 'b', 'c^{2}', 'd', 'e', 'f', 'g'])
    expect(
      mathFormulas(source)
        .filter((f) => f.display)
        .map((f) => f.tex)
    ).toEqual(['e'])
    expect(mathFormulas('R$ 5 e `$x$`')).toEqual([])
  })
})

describe('blanks of flashcards', () => {
  it('hidden: dots or the hint; shown: the answer, with its own formatting', () => {
    const source = 'A {{c1::**mitocôndria**}} faz {{c2::$ATP$::energia}}.'
    expect(parseInline(source, { cloze: 'hide' })).toEqual([
      text('A '),
      { t: 'blank', hint: null },
      text(' faz '),
      { t: 'blank', hint: 'energia' },
      text('.')
    ])
    expect(parseInline(source, { cloze: 'show' })).toEqual([
      text('A '),
      { t: 'answer', c: [{ t: 'bold', c: [text('mitocôndria')] }] },
      text(' faz '),
      { t: 'answer', c: [math('ATP')] },
      text('.')
    ])
  })

  it('a formula with braces inside a blank survives whole', () => {
    expect(parseInline('{{c1::$\\frac{a}{b}$}}', { cloze: 'show' })).toEqual([
      { t: 'answer', c: [math('\\frac{a}{b}')] }
    ])
  })

  it('a hidden blank never leaks the answer into the tree', () => {
    const tree = JSON.stringify(parseRich('# {{c1::segredo}}\n- {{c2::oculto}}', { cloze: 'hide' }))
    expect(tree).not.toContain('segredo')
    expect(tree).not.toContain('oculto')
  })
})

describe('blocks', () => {
  it('headings of six levels, with inline formatting, closing #s dropped', () => {
    expect(parseRich('# Um\n## Dois **b** ##\n###### Seis')).toEqual([
      { t: 'heading', level: 1, c: [text('Um')] },
      { t: 'heading', level: 2, c: [text('Dois '), { t: 'bold', c: [text('b')] }] },
      { t: 'heading', level: 6, c: [text('Seis')] }
    ])
    expect(parseRich('####### sete')).toEqual([p(text('####### sete'))])
  })

  it('a heading right after a paragraph, with no blank line between', () => {
    expect(parseRich('texto\n# Título\nmais')).toEqual([
      p(text('texto')),
      { t: 'heading', level: 1, c: [text('Título')] },
      p(text('mais'))
    ])
  })

  it('rules', () => {
    for (const s of ['---', '***', '___', '- - -', '  -----  ']) {
      expect(parseRich(s)).toEqual([{ t: 'rule' }])
    }
  })

  it('bullet and numbered lists', () => {
    expect(parseRich('- a\n- b\n\n3. c\n4. d')).toEqual([
      {
        t: 'list',
        ordered: false,
        start: 1,
        items: [
          { c: [text('a')], task: null, children: [] },
          { c: [text('b')], task: null, children: [] }
        ]
      },
      {
        t: 'list',
        ordered: true,
        start: 3,
        items: [
          { c: [text('c')], task: null, children: [] },
          { c: [text('d')], task: null, children: [] }
        ]
      }
    ])
  })

  it('nested lists by indentation, and back out again', () => {
    const blocks = parseRich('- a\n  - a1\n    1. a1x\n  - a2\n- b')
    expect(blocks).toHaveLength(1)
    const root = list(blocks)
    expect(root.items.map((i) => inlineText(i.c))).toEqual(['a', 'b'])
    const inner = root.items[0]!.children[0]!
    expect(inner.items.map((i) => inlineText(i.c))).toEqual(['a1', 'a2'])
    expect(inner.items[0]!.children[0]).toMatchObject({ ordered: true, start: 1 })
  })

  it('a bullet list followed by a numbered one at the same level are two lists', () => {
    expect(parseRich('- a\n1. b').map((b) => (b as ListBlock).ordered)).toEqual([false, true])
  })

  it('an indented line after an item continues that item', () => {
    expect(list(parseRich('- primeira\n  continua')).items[0]!.c).toEqual([
      text('primeira'),
      { t: 'br' },
      text('continua')
    ])
  })

  it('quotes, and quotes inside quotes keep their blocks', () => {
    expect(parseRich('> citado\n> - item')).toEqual([
      {
        t: 'quote',
        kind: null,
        title: [],
        blocks: [
          p(text('citado')),
          {
            t: 'list',
            ordered: false,
            start: 1,
            items: [{ c: [text('item')], task: null, children: [] }]
          }
        ]
      }
    ])
  })

  it('callouts: a quote that starts with [!TIPO], in English or Portuguese', () => {
    const kinds = (s: string) => parseRich(s).map((b) => (b.t === 'quote' ? b.kind : 'x'))
    expect(kinds('> [!NOTE]\n> a')).toEqual(['note'])
    expect(kinds('> [!dica] Lembre\n> a')).toEqual(['tip'])
    expect(kinds('> [!ATENÇÃO]\n> a')).toEqual(['warning'])
    expect(kinds('> [!IMPORTANT]\n> a')).toEqual(['important'])
    expect(kinds('> [!exemplo]\n> a')).toEqual(['example'])
    expect(kinds('> [!cuidado]\n> a')).toEqual(['caution'])
    expect(parseRich('> [!TIP] Um **título**\n> corpo')[0]).toMatchObject({
      title: [text('Um '), { t: 'bold', c: [text('título')] }],
      blocks: [p(text('corpo'))]
    })
  })

  it('an unknown callout type is an ordinary quote showing what was written', () => {
    expect(parseRich('> [!toString] a')[0]).toMatchObject({
      kind: null,
      blocks: [p(text('[!toString] a'))]
    })
  })

  it('code blocks keep everything inside literally, with the language', () => {
    expect(parseRich('```python\n# não é título\n**x** $y$\n```\ndepois')).toEqual([
      { t: 'code', lang: 'python', v: '# não é título\n**x** $y$' },
      p(text('depois'))
    ])
    expect(parseRich('~~~\n```\n~~~')).toEqual([{ t: 'code', lang: '', v: '```' }])
  })

  it('a code block that never closes runs to the end', () => {
    expect(parseRich('```\na\nb')).toEqual([{ t: 'code', lang: '', v: 'a\nb' }])
  })

  it('tables with alignment, formatting in cells and an escaped bar', () => {
    expect(parseRich('| Nome | Valor |\n|:--|--:|\n| **a** | $x$ |\n| b \\| c |')).toEqual([
      {
        t: 'table',
        align: ['left', 'right'],
        head: [[text('Nome')], [text('Valor')]],
        rows: [
          [[{ t: 'bold', c: [text('a')] }], [math('x')]],
          [[text('b | c')], []]
        ]
      }
    ])
  })

  it('a table without outer bars, centered, and the text after it', () => {
    const [table, after] = parseRich('a | b\n:-:|---\n1 | 2\n\nfim')
    expect(table).toMatchObject({
      t: 'table',
      align: ['center', null],
      rows: [[[text('1')], [text('2')]]]
    })
    expect(after).toEqual(p(text('fim')))
  })

  it('a line with a bar but no rule under it is just text', () => {
    expect(parseRich('a | b\nc | d')).toEqual([p(text('a | b'), { t: 'br' }, text('c | d'))])
    expect(parseRich('título\n---')).toEqual([p(text('título')), { t: 'rule' }])
  })
})

describe('tasks keep the number the card uses to tick them', () => {
  it('with and without a dash, in the order they appear in the text', () => {
    const blocks = parseRich('Compras\n[ ] leite\n- [x] pão\n\ntexto\n* [ ] café')
    const tasks = blocks.flatMap((b) => (b.t === 'list' ? b.items.map((i) => i.task) : []))
    expect(tasks).toEqual([
      { checked: false, index: 0 },
      { checked: true, index: 1 },
      { checked: false, index: 2 }
    ])
  })

  it('nested tasks are numbered by line too', () => {
    const root = list(parseRich('- [ ] a\n  - [x] a1\n- [ ] b'))
    expect(root.items[0]!.task).toEqual({ checked: false, index: 0 })
    expect(root.items[0]!.children[0]!.items[0]!.task).toEqual({ checked: true, index: 1 })
    expect(root.items[1]!.task).toEqual({ checked: false, index: 2 })
  })

  it('a task inside a quote or a numbered list is drawn but cannot be ticked from here', () => {
    const quote = parseRich('> - [ ] citada')[0]
    expect(quote?.t === 'quote' && (quote.blocks[0] as ListBlock).items[0]!.task).toEqual({
      checked: false,
      index: null
    })
    expect(list(parseRich('1. [x] numerada')).items[0]!.task).toEqual({
      checked: true,
      index: null
    })
  })

  it('a task with no label, and brackets that are not a task', () => {
    expect(list(parseRich('[ ]')).items[0]).toEqual({
      c: [],
      task: { checked: false, index: 0 },
      children: []
    })
    expect(parseRich('[link] texto')).toEqual([p(text('[link] texto'))])
    expect(list(parseRich('- [link] texto')).items[0]!.task).toBeNull()
  })

  it('the label of a task takes formatting', () => {
    expect(list(parseRich('- [ ] estudar **$e^x$**')).items[0]!.c).toEqual([
      text('estudar '),
      { t: 'bold', c: [math('e^x')] }
    ])
  })
})

describe('robustness', () => {
  it('never throws on odd input and always returns blocks', () => {
    const odd = [
      '$',
      '$$',
      '$$$',
      '\\',
      '\\(',
      '{{c1::',
      '{{c1::}}',
      '|',
      '|-|',
      '>',
      '> ',
      '-',
      '- ',
      '```',
      '# ',
      '[ ',
      '**a*b**c*',
      '_a*b_c*',
      '\u0000\t\u000c',
      '$a$$b$',
      '$$a$$$b$'
    ]
    for (const s of odd) expect(Array.isArray(parseRich(s))).toBe(true)
  })

  it('a long plain file is parsed quickly', () => {
    const big = Array.from(
      { length: 5000 },
      (_, i) => `linha ${i} com *algum* texto e R$ ${i}`
    ).join('\n')
    const started = performance.now()
    const blocks = parseRich(big)
    expect(blocks).toHaveLength(1)
    expect(performance.now() - started).toBeLessThan(1500)
  })

  it('many unclosed markers on one line do not blow up the time', () => {
    const line = '*a '.repeat(2000) + '$x '.repeat(2000) + '`y '.repeat(999)
    const started = performance.now()
    parseInline(line)
    expect(performance.now() - started).toBeLessThan(1500)
  })

  it('inlineText flattens formatting, formulas and blanks', () => {
    expect(inlineText(parseInline('**a** $x$ `c` {{c1::r::dica}}', { cloze: 'hide' }))).toBe(
      'a x c [dica]'
    )
    expect(inlineText(parseInline('{{c1::r}}', { cloze: 'show' }))).toBe('r')
  })
})
