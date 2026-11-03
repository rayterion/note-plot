import { describe, expect, it } from 'vitest'
import { SNIPPET_SCAN_CHARS, highlightRanges, makeSnippet } from './snippet'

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

describe('makeSnippet — large notes', () => {
  it('a term found only very deep in a huge note falls back to the start (bounded work)', () => {
    const text = 'Título\n' + 'palavra '.repeat(SNIPPET_SCAN_CHARS / 8 + 1000) + 'agulha'
    const s = makeSnippet(text, ['agulha'])
    expect(s.text.startsWith('palavra')).toBe(true)
    expect(s.highlights).toEqual([])
  })

  it('stays fast on 50 large notes with several terms', () => {
    const body = 'Ação rápida com acentuação, código e lâmpada. '.repeat(800)
    const t0 = performance.now()
    for (let i = 0; i < 50; i++) makeSnippet('Título\n' + body, ['codigo', 'lampada', 'acao'])
    // Orçamento folgado (a suíte roda em paralelo); a versão antiga levava ~700 ms.
    expect(performance.now() - t0).toBeLessThan(400)
  })
})
