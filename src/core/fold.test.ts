import { describe, expect, it } from 'vitest'
import { findTerm, fold, foldWithMap } from './fold'

describe('fold', () => {
  it('lowercases and removes accents', () => {
    expect(fold('Ação Rápida ÇÉ')).toBe('acao rapida ce')
  })
})

describe('foldWithMap', () => {
  it('maps each folded character back to the original index', () => {
    const { folded, map } = foldWithMap('Olá mundo')
    expect(folded).toBe('ola mundo')
    expect(map[2]).toBe(2)
    expect(map[4]).toBe(4)
  })

  it('keeps indices right after decomposed characters', () => {
    const original = 'égua'
    const { folded, map } = foldWithMap(original)
    expect(folded).toBe('egua')
    expect(original[map[1]!]).toBe('g')
  })
})

describe('findTerm', () => {
  it('finds whole-word occurrences, accent-insensitive, in original indices', () => {
    expect(findTerm('Trocar a Lâmpada; lâmpada!', 'lampada')).toEqual([
      [9, 16],
      [18, 25]
    ])
  })

  it('finds a word prefix', () => {
    expect(findTerm('lampadas novas', 'lampada')).toEqual([[0, 7]])
  })

  it('ignores matches inside another word', () => {
    expect(findTerm('superlampada', 'lampada')).toEqual([])
  })

  it('returns nothing for an empty term', () => {
    expect(findTerm('abc', '')).toEqual([])
  })
})

describe('foldWithMap — speed on large texts', () => {
  it('folds 100 KB of mixed text quickly and keeps the mapping exact', () => {
    const text = 'Ação rápida com acentuação e código. '.repeat(2800)
    const t0 = performance.now()
    const { folded, map } = foldWithMap(text)
    const ms = performance.now() - t0

    expect(folded.startsWith('acao rapida com acentuacao e codigo.')).toBe(true)
    expect(text[map[folded.indexOf('codigo')]!]).toBe('c')
    expect(ms).toBeLessThan(60)
  })
})
