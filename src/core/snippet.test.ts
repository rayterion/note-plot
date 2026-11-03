import { describe, expect, it } from 'vitest'
import { highlightRanges, makeSnippet } from './snippet'

describe('highlightRanges', () => {
  it('merges ranges of several terms in order', () => {
    expect(highlightRanges('conta de luz e conta de água', ['conta', 'agua'])).toEqual([
      [0, 5],
      [15, 20],
      [24, 28]
    ])
  })
})

describe('makeSnippet', () => {
  it('returns the start of the body when there are no terms', () => {
    expect(makeSnippet('Título\nprimeira linha\nsegunda', [])).toEqual({
      text: 'primeira linha segunda',
      highlights: []
    })
  })

  it('centers on the first match and highlights it', () => {
    const body = 'palavra '.repeat(40) + 'lâmpada queimada ' + 'fim '.repeat(40)
    const s = makeSnippet('T\n' + body, ['lampada'], 80)

    expect(s.text.length).toBeLessThanOrEqual(82)
    const [start, end] = s.highlights[0]!
    expect(s.text.slice(start, end)).toBe('lâmpada')
    expect(s.text.startsWith('…')).toBe(true)
    expect(s.text.endsWith('…')).toBe(true)
  })

  it('collapses line breaks into spaces', () => {
    expect(makeSnippet('T\na\n\nb', []).text).toBe('a b')
  })

  it('falls back to the start when the term is only in the title', () => {
    const s = makeSnippet('Lâmpada\ncomprar no sábado', ['lampada'])
    expect(s).toEqual({ text: 'comprar no sábado', highlights: [] })
  })
})
