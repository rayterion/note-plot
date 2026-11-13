// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MathRenderer } from '../../../shared/math'
import { RichInline, RichText, hasInlineMath } from './RichText'

afterEach(cleanup)

const root = () => screen.getByTestId('rich')
const show = (source: string, props: Partial<React.ComponentProps<typeof RichText>> = {}) =>
  render(<RichText source={source} testId="rich" {...props} />)

describe('RichText', () => {
  it('plain text looks the same: paragraphs and line breaks, no stray markup', () => {
    show('leite\npão\n\nobs: R$ 5 e snake_case #tag')
    const paragraphs = [...root().querySelectorAll('p')]
    expect(paragraphs.map((p) => p.textContent)).toEqual([
      'leitepão',
      'obs: R$ 5 e snake_case #tag'
    ])
    expect(paragraphs[0]!.querySelectorAll('br')).toHaveLength(1)
    expect(root().querySelector('em, strong, h1, [data-testid="math"]')).toBeNull()
  })

  it('draws headings, emphasis, code, highlight and rules', () => {
    show('# Título\n## Sub\ntexto **forte** *leve* ~~fora~~ ==marca== `cod`\n\n---')
    expect(root().querySelector('h1')?.textContent).toBe('Título')
    expect(root().querySelector('h2')?.textContent).toBe('Sub')
    expect(root().querySelector('strong')?.textContent).toBe('forte')
    expect(root().querySelector('em')?.textContent).toBe('leve')
    expect(root().querySelector('s')?.textContent).toBe('fora')
    expect(root().querySelector('mark')?.textContent).toBe('marca')
    expect(root().querySelector('code')?.textContent).toBe('cod')
    expect(root().querySelector('hr')).not.toBeNull()
  })

  it('draws nested lists and a numbered list starting where the text says', () => {
    show('- a\n  - a1\n- b\n\n5. cinco\n6. seis')
    expect(root().querySelectorAll('ul > li > ul > li')).toHaveLength(1)
    expect(root().querySelector('ol')?.getAttribute('start')).toBe('5')
  })

  it('draws a table with its alignment', () => {
    show('| Nome | Valor |\n|:--|--:|\n| a | 1 |\n| b | 2 |')
    expect([...root().querySelectorAll('th')].map((th) => th.textContent)).toEqual([
      'Nome',
      'Valor'
    ])
    expect(root().querySelectorAll('tbody tr')).toHaveLength(2)
    expect((root().querySelectorAll('td')[1] as HTMLElement).style.textAlign).toBe('right')
  })

  it('draws callouts with a default label, or the title given', () => {
    show('> [!TIP]\n> use isto\n\n> [!warning] Cuidado com o sinal\n> corpo\n\n> citação comum')
    const callouts = [...root().querySelectorAll('.rich-callout')]
    expect(callouts.map((c) => c.getAttribute('data-kind'))).toEqual(['tip', 'warning'])
    expect(callouts[0]!.querySelector('.rich-callout-title')?.textContent).toBe('Dica')
    expect(callouts[1]!.querySelector('.rich-callout-title')?.textContent).toBe(
      'Cuidado com o sinal'
    )
    expect(root().querySelector('blockquote')?.textContent).toBe('citação comum')
  })

  it('a code block shows its content literally and names the language', () => {
    show('```python\nprint("**oi**")  # $x$\n```')
    const pre = root().querySelector('pre')!
    expect(pre.textContent).toBe('print("**oi**")  # $x$')
    expect(pre.getAttribute('data-lang')).toBe('python')
    expect(pre.querySelector('strong, [data-testid="math"]')).toBeNull()
  })

  it('renders inline and block formulas with KaTeX, keeping the source for inspection', () => {
    show('Seja $x^2$ então\n\n$$\n\\int_0^1 x\\,dx\n$$')
    const formulas = screen.getAllByTestId('math')
    expect(formulas.map((f) => f.getAttribute('data-tex'))).toEqual(['x^2', '\\int_0^1 x\\,dx'])
    expect(formulas[0]!.tagName).toBe('SPAN')
    expect(formulas[1]!.tagName).toBe('DIV')
    expect(formulas[1]!.querySelector('.katex-display')).not.toBeNull()
  })

  it('an invalid formula shows its source with the reason, and nothing else breaks', () => {
    show('ok $x$ e ruim $\\frac{1}{$ fim')
    expect(screen.getAllByTestId('math')).toHaveLength(1)
    const error = screen.getByTestId('math-error')
    expect(error.textContent).toBe('$\\frac{1}{$')
    expect(error.getAttribute('title')).toMatch(/Fórmula inválida/)
    expect(root().textContent).toContain('fim')
  })

  it('uses the renderer it is given (the KaTeX dependency stays behind an interface)', () => {
    const math: MathRenderer = {
      render: vi.fn((tex: string) => ({ ok: true as const, html: `<i>${tex.length}</i>` }))
    }
    show('$abc$', { math })
    expect(math.render).toHaveBeenCalledWith('abc', false)
    expect(screen.getByTestId('math').innerHTML).toBe('<i>3</i>')
  })

  it('text from the note is never treated as HTML', () => {
    show('<img src=x onerror="alert(1)"> **<script>alert(2)</script>** `<b>` $\\text{<u>}$')
    expect(root().querySelector('img, script, b, u')).toBeNull()
    expect(root().textContent).toContain('<img src=x onerror="alert(1)">')
  })

  it('blanks: hidden shows dots or the hint, shown highlights the answer', () => {
    const source = 'A {{c1::zebra}} tem {{c2::listras::padrão}}'
    show(source, { cloze: 'hide' })
    expect(screen.getAllByTestId('blank').map((b) => b.textContent)).toEqual(['…', 'padrão'])
    expect(root().textContent).not.toContain('zebra')
    cleanup()

    show(source, { cloze: 'show' })
    expect(screen.getAllByTestId('answer').map((a) => a.textContent)).toEqual(['zebra', 'listras'])
  })

  it('tasks: a click sends the number of the task; without a handler they are read-only', async () => {
    const onToggleTask = vi.fn()
    show('Lista\n- [ ] um\n- [x] dois', { onToggleTask })
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true'])

    await userEvent.setup().click(boxes[1]!)
    expect(onToggleTask).toHaveBeenCalledExactlyOnceWith(1)
    cleanup()

    show('- [ ] um')
    expect((screen.getByRole('checkbox') as HTMLButtonElement).disabled).toBe(true)
  })

  it('a task inside a quote is drawn disabled even with a handler (it has no number in the file)', () => {
    show('> - [ ] citada\n\n- [ ] normal', { onToggleTask: vi.fn() })
    const boxes = screen.getAllByRole('checkbox') as HTMLButtonElement[]
    expect(boxes.map((b) => b.disabled)).toEqual([true, false])
  })

  it('a link opens outside the app and never navigates the window', async () => {
    const onLink = vi.fn()
    show('veja [o site](https://exemplo.com)', { onLink })
    const link = screen.getByRole('link', { name: 'o site' })

    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(onLink).toHaveBeenCalledExactlyOnceWith('https://exemplo.com')
  })

  it('an unsafe link is plain text, with nothing to click', () => {
    show('[x](javascript:alert(1))')
    expect(screen.queryByRole('link')).toBeNull()
    expect(root().textContent).toBe('[x](javascript:alert(1))')
  })

  it('an empty note draws nothing', () => {
    show('')
    expect(root().childElementCount).toBe(0)
  })
})

describe('RichInline (titles)', () => {
  it('draws a formula and emphasis on one line, with no block elements', () => {
    render(
      <h1 data-testid="title">
        <RichInline source="Derivada de $x^2$ é **2x**" />
      </h1>
    )
    const title = screen.getByTestId('title')
    expect(title.querySelector('.katex')).not.toBeNull()
    expect(title.querySelector('strong')?.textContent).toBe('2x')
    expect(title.querySelector('p, div.rich')).toBeNull()
  })

  it('a # in a title is just a character', () => {
    render(
      <span data-testid="title">
        <RichInline source="# não é cabeçalho" />
      </span>
    )
    expect(screen.getByTestId('title').textContent).toBe('# não é cabeçalho')
  })

  it('knows when a title is worth parsing', () => {
    expect(hasInlineMath('Lista de compras')).toBe(false)
    expect(hasInlineMath('Área: $\\pi r^2$')).toBe(true)
    expect(hasInlineMath('Limite \\(x \\to 0\\)')).toBe(true)
  })
})
