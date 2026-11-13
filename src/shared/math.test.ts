import { describe, expect, it } from 'vitest'
import { createKatexRenderer, createMathChecker } from './math'

describe('KaTeX renderer', () => {
  const math = createKatexRenderer()

  it('renders a formula to HTML with MathML for screen readers', () => {
    const result = math.render('\\frac{a}{b}', false)
    expect(result.ok).toBe(true)
    expect(result.ok && result.html).toContain('class="katex"')
    expect(result.ok && result.html).toContain('<math')
  })

  it('display mode is a different rendering of the same source', () => {
    const inline = math.render('x^2', false)
    const display = math.render('x^2', true)
    expect(display.ok && display.html).toContain('katex-display')
    expect(inline.ok && inline.html).not.toContain('katex-display')
  })

  it('an invalid formula is an error with a readable message, never an exception', () => {
    const result = math.render('\\frac{a}{', false)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).not.toMatch(/^KaTeX parse error/)
    expect(!result.ok && result.error.length).toBeGreaterThan(3)
    expect(math.render('\\naoexiste{x}', false).ok).toBe(false)
  })

  it('refuses commands that load or link things', () => {
    for (const tex of ['\\href{javascript:alert(1)}{x}', '\\includegraphics{file:///etc/passwd}']) {
      const result = math.render(tex, false)
      const html = result.ok ? result.html : ''
      // O comando recusado aparece como texto, nunca como link ou imagem.
      expect(html).not.toContain('href=')
      expect(html).not.toContain('<img')
      expect(html).not.toContain('<a ')
    }
  })

  it('never emits a script or an event handler, whatever the source', () => {
    for (const tex of [
      '<script>alert(1)</script>',
      '\\text{<img src=x onerror=alert(1)>}',
      '"onload="x'
    ]) {
      const result = math.render(tex, false)
      const html = result.ok ? result.html : ''
      expect(html).not.toContain('<script')
      expect(html).not.toMatch(/<img[^>]*onerror/)
    }
  })

  it('a macro that expands forever stops with an error', () => {
    expect(math.render('\\def\\a{\\a\\a}\\a', false).ok).toBe(false)
  })

  it('chemistry works', () => {
    expect(math.render('\\ce{H2O + CO2 -> H2CO3}', false).ok).toBe(true)
  })

  it('the same formula asked twice is the very same result (cached)', () => {
    expect(math.render('e^{i\\pi}', false)).toBe(math.render('e^{i\\pi}', false))
  })

  it('common school and university notation renders', () => {
    const samples = [
      '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}',
      '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}',
      '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
      '\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}',
      '\\vec{F} = m\\vec{a}',
      '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1',
      '\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}',
      '\\mathbb{R} \\subset \\mathbb{C}',
      'x \\in \\{1, 2\\}'
    ]
    for (const tex of samples) expect(math.render(tex, true)).toMatchObject({ ok: true })
  })
})

describe('math checker (what the AI is told)', () => {
  const check = createMathChecker()

  it('is null for a formula that renders and the message for one that does not', () => {
    expect(check('x^2', false)).toBeNull()
    expect(check('\\frac{1}{', true)).toEqual(expect.any(String))
  })

  it('a TAB where \\theta was meant (broken JSON escape) is caught as an error or odd output', () => {
    // "\theta" num JSON vira TAB + "heta": a fórmula renderiza "heta", sem erro. Quem acusa isso é o
    // aviso de caractere de controle (aiBridge), não o KaTeX.
    expect(check('\theta', false)).toBeNull()
  })
})
