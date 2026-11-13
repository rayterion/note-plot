import { describe, expect, it } from 'vitest'
import {
  cardFaces,
  cardSources,
  fillClozes,
  findClozes,
  hideClozes,
  splitAtSeparator
} from './card'
import { findTemplateVars } from './template'

describe('splitAtSeparator', () => {
  it('splits question and answer at a line with only ---', () => {
    expect(splitAtSeparator('Qual a capital?\n---\nParis')).toEqual({
      before: 'Qual a capital?',
      after: 'Paris'
    })
  })

  it('accepts longer rules, spaces around them and blank lines next to them', () => {
    expect(splitAtSeparator('P1\nP2\n\n  -----  \n\nR1\nR2')).toEqual({
      before: 'P1\nP2',
      after: 'R1\nR2'
    })
  })

  it('uses only the first separator: the answer may contain more rules', () => {
    expect(splitAtSeparator('P\n---\nR\n---\nmais')).toEqual({ before: 'P', after: 'R\n---\nmais' })
  })

  it('is null without a separator line', () => {
    expect(splitAtSeparator('sem separador')).toBeNull()
    expect(splitAtSeparator('a --- b')).toBeNull()
    expect(splitAtSeparator('--\ncurto')).toBeNull()
    expect(splitAtSeparator('- - -\nlista')).toBeNull()
  })

  it('is null when nothing comes before the separator (it is decoration, not a question)', () => {
    expect(splitAtSeparator('---\nresposta')).toBeNull()
    expect(splitAtSeparator('\n\n---\nresposta')).toBeNull()
  })

  it('an empty answer is allowed', () => {
    expect(splitAtSeparator('P\n---')).toEqual({ before: 'P', after: '' })
  })
})

describe('clozes', () => {
  it('hides each blank and counts them', () => {
    expect(hideClozes('A {{c1::mitocôndria}} produz {{c2::ATP}}.')).toEqual({
      text: 'A [...] produz [...].',
      blanks: 2
    })
  })

  it('shows the hint instead of the dots when there is one', () => {
    expect(hideClozes('Capital: {{c1::Paris::cidade}}')).toEqual({
      text: 'Capital: [cidade]',
      blanks: 1
    })
  })

  it('an empty hint counts as no hint', () => {
    expect(hideClozes('{{c1::x::}}').text).toBe('[...]')
  })

  it('fills the blanks with the answers, dropping the hints', () => {
    expect(fillClozes('A {{c1::mitocôndria}} e {{c2::Paris::cidade}}')).toBe(
      'A mitocôndria e Paris'
    )
  })

  it('an answer may span lines and contain single braces', () => {
    expect(fillClozes('{{c1::linha 1\nlinha 2 {x}}}')).toBe('linha 1\nlinha 2 {x}')
  })

  it('leaves template variables and malformed blanks alone', () => {
    const text = 'Olá {{nome}}, {{c1::}} {{c::x}} {{cx::y}} {{ c1::z }}'
    expect(hideClozes(text)).toEqual({ text, blanks: 0 })
    expect(fillClozes(text)).toBe(text)
  })

  it('a blank is never mistaken for a template variable', () => {
    expect(findTemplateVars('{{c1::Paris}} {{c2::Paris::dica}}')).toEqual([])
  })
})

describe('cardFaces', () => {
  it('a plain note keeps the old rule: title in front, whole content behind', () => {
    expect(cardFaces('explicação inteira')).toEqual({
      front: null,
      frontRevealed: null,
      back: 'explicação inteira',
      blanks: 0
    })
  })

  it('with a separator: question in front, answer behind', () => {
    expect(cardFaces('Qual a capital da França?\n---\nParis')).toEqual({
      front: 'Qual a capital da França?',
      frontRevealed: null,
      back: 'Paris',
      blanks: 0
    })
  })

  it('with blanks only: the text with holes, then the same text filled in', () => {
    expect(cardFaces('A capital da França é {{c1::Paris}}.\n')).toEqual({
      front: 'A capital da França é [...].',
      frontRevealed: 'A capital da França é Paris.',
      back: '',
      blanks: 1
    })
  })

  it('blanks before the separator are revealed with the answer; behind it they are already filled', () => {
    expect(cardFaces('{{c1::Paris}} é a capital de…\n---\nA {{c1::França}}')).toEqual({
      front: '[...] é a capital de…',
      frontRevealed: 'Paris é a capital de…',
      back: 'A França',
      blanks: 1
    })
  })

  it('empty content', () => {
    expect(cardFaces('')).toEqual({ front: null, frontRevealed: null, back: '', blanks: 0 })
  })
})

describe('blanks with LaTeX inside', () => {
  it('braces of a formula do not end the blank early', () => {
    const text = 'A área é {{c1::$\\frac{b \\cdot h}{2}$}}.'
    expect(hideClozes(text)).toEqual({ text: 'A área é [...].', blanks: 1 })
    expect(fillClozes(text)).toBe('A área é $\\frac{b \\cdot h}{2}$.')
  })

  it('a formula ending in a brace, right before the closing braces', () => {
    expect(fillClozes('{{c1::\\sqrt{x}}}')).toBe('\\sqrt{x}')
    expect(fillClozes('{{c1::$x^{2}$::potência}} e {{c2::$e^{i\\pi}$}}')).toBe(
      '$x^{2}$ e $e^{i\\pi}$'
    )
  })

  it('the hint separator inside braces belongs to the answer', () => {
    expect(findClozes('{{c1::\\text{a::b}::dica}}')).toEqual([
      { start: 0, end: 25, answer: '\\text{a::b}', hint: 'dica' }
    ])
  })

  it('escaped braces are text, not grouping', () => {
    expect(fillClozes('{{c1::\\{1, 2\\}}}')).toBe('\\{1, 2\\}')
  })

  it('a blank that never closes is left as written, and later ones still work', () => {
    expect(hideClozes('{{c1::aberta e {{c2::ok}}')).toEqual({
      text: '{{c1::aberta e [...]',
      blanks: 1
    })
    expect(hideClozes('{{c1::sem fim')).toEqual({ text: '{{c1::sem fim', blanks: 0 })
  })

  it('reports where each blank is', () => {
    const text = 'a {{c1::b}} c {{c2::d::e}}'
    const found = findClozes(text)
    expect(found.map((c) => text.slice(c.start, c.end))).toEqual(['{{c1::b}}', '{{c2::d::e}}'])
    expect(found.map((c) => c.hint)).toEqual([null, 'e'])
  })
})

describe('cardSources (raw text of each side, to be drawn with formatting)', () => {
  it('a plain note: no front, the whole text behind', () => {
    expect(cardSources('# Título\ntexto')).toEqual({
      front: null,
      back: '# Título\ntexto',
      blanks: 0
    })
  })

  it('with a separator, each side keeps its own markup, blanks included', () => {
    expect(cardSources('**P** {{c1::x}}\n---\n- R')).toEqual({
      front: '**P** {{c1::x}}',
      back: '- R',
      blanks: 1
    })
  })

  it('only blanks: the whole text is the front and there is no back', () => {
    expect(cardSources('A {{c1::$x^{2}$}}\n')).toEqual({
      front: 'A {{c1::$x^{2}$}}',
      back: '',
      blanks: 1
    })
  })
})
