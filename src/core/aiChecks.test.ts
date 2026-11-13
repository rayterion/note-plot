import { describe, expect, it } from 'vitest'
import { controlCharWarnings, mathWarnings, textWarnings } from './aiChecks'

// O que o JSON faz com uma barra de LaTeX não duplicada.
const fromJson = (json: string) => JSON.parse(json) as string

describe('controlCharWarnings', () => {
  it('catches each JSON escape that eats the start of a LaTeX command', () => {
    const cases: [string, string, string][] = [
      ['"$\\theta$"', 'TAB', 'heta'],
      ['"$\\frac{a}{b}$"', 'form feed', 'rac'],
      ['"$\\beta$"', 'backspace', 'eta'],
      ['"$\\rho$"', 'carriage return', 'ho'],
      ['"\\\\( \\theta \\\\)"', 'TAB', 'heta'],
      ['"$a \\neq b$"', 'line break', 'eq']
    ]
    for (const [json, name, rest] of cases) {
      const [warning, ...more] = controlCharWarnings('text', fromJson(json))
      expect(more).toEqual([])
      expect(warning).toContain(name)
      expect(warning).toContain(`"${rest}"`)
      expect(warning).toMatch(/doubled/)
    }
  })

  it('names where the problem is and shows how to write it', () => {
    expect(controlCharWarnings('title', fromJson('"$\\theta$"'))[0]).toBe(
      'title: found a TAB character before "heta". In JSON a LaTeX backslash must be doubled: ' +
        'write "\\\\theta" to get \\theta. Send the text again.'
    )
  })

  it('properly escaped LaTeX has nothing to warn about', () => {
    const text = fromJson('"$\\\\theta + \\\\frac{a}{b} \\\\neq \\\\beta \\\\rho$"')
    expect(text).toBe('$\\theta + \\frac{a}{b} \\neq \\beta \\rho$')
    expect(controlCharWarnings('text', text)).toEqual([])
  })

  it('ordinary tabs, line breaks and Windows line endings are not flagged', () => {
    expect(controlCharWarnings('text', 'col1\t\tcol2\n\t- item\r\nfim\n')).toEqual([])
    expect(controlCharWarnings('text', 'uma linha\neq não é fórmula\nu também não')).toEqual([])
    expect(controlCharWarnings('text', '$a$ fechada\neq fora de fórmula')).toEqual([])
  })

  it('money never opens a formula for this check', () => {
    expect(controlCharWarnings('text', 'pão R$ 5\ncol1\tcol2 e US$10\tfim')).toEqual([])
    expect(controlCharWarnings('text', 'R$ 5 e $x\theta$')).toHaveLength(1)
  })

  it('a tab before a letter counts only inside a formula; backspace and form feed always do', () => {
    expect(controlCharWarnings('text', 'a\ttexto')).toEqual([])
    expect(controlCharWarnings('text', '$a\ttexto$')).toHaveLength(1)
    expect(controlCharWarnings('text', 'fora de fórmula: \frac')).toHaveLength(1)
  })

  it('stops after a few warnings instead of listing hundreds', () => {
    expect(controlCharWarnings('text', '\f'.repeat(50)).length).toBeLessThanOrEqual(6)
  })
})

describe('mathWarnings', () => {
  const check = (tex: string) => (tex.includes('BAD') ? 'Unexpected thing' : null)

  it('one line per formula that does not render, with the reason', () => {
    expect(mathWarnings('text', 'ok $x$, ruim $BAD_1$ e\n$$\nBAD_2\n$$', check)).toEqual([
      'text: the formula "BAD_1" does not render (Unexpected thing). Fix it and send again.',
      'text: the formula "BAD_2" does not render (Unexpected thing). Fix it and send again.'
    ])
  })

  it('checks formulas inside blanks, tables and callouts, each one once', () => {
    const text = '{{c1::$BAD$}} e $BAD$\n\n> [!TIP]\n> $BAD2$\n\n| $BAD3$ |\n|---|\n| x |'
    expect(mathWarnings('text', text, check)).toHaveLength(3)
  })

  it('a text without formulas, or with money, asks nothing of the checker', () => {
    let calls = 0
    const counting = () => {
      calls++
      return null
    }
    expect(mathWarnings('text', 'R$ 50, `$x$` e\n```\n$y$\n```', counting)).toEqual([])
    expect(calls).toBe(0)
  })

  it('shortens a very long formula in the message', () => {
    const [warning] = mathWarnings('text', `$BAD${'x'.repeat(200)}$`, check)
    expect(warning!.length).toBeLessThan(160)
    expect(warning).toContain('…')
  })
})

describe('textWarnings', () => {
  it('joins both kinds, and works without a checker', () => {
    const text = fromJson('"$\\theta$ e $BAD$"')
    expect(textWarnings('text', text, (tex) => (tex === 'BAD' ? 'x' : null))).toHaveLength(2)
    expect(textWarnings('text', text)).toHaveLength(1)
    expect(textWarnings('text', 'tudo certo $x$', () => null)).toEqual([])
  })
})
