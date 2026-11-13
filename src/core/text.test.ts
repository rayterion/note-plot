import { describe, expect, it } from 'vitest'
import {
  appFileName,
  bodyFromText,
  isAppFileName,
  normalizeText,
  slugify,
  titleFromFileName,
  titleFromText
} from './text'

describe('normalizeText', () => {
  it('converts CRLF to LF', () => {
    expect(normalizeText('a\r\nb\r\n')).toBe('a\nb\n')
  })

  it('converts lone CR to LF', () => {
    expect(normalizeText('a\rb')).toBe('a\nb')
  })

  it('keeps LF untouched', () => {
    expect(normalizeText('a\nb')).toBe('a\nb')
  })

  it('strips a UTF-8 BOM', () => {
    expect(normalizeText('\uFEFFolá')).toBe('olá')
  })

  it('handles mixed line endings', () => {
    expect(normalizeText('a\r\nb\nc\rd')).toBe('a\nb\nc\nd')
  })
})

describe('titleFromText', () => {
  it('uses the first non-empty line', () => {
    expect(titleFromText('\n\n  Compras  \nleite')).toBe('Compras')
  })

  it('returns empty string for blank text', () => {
    expect(titleFromText('  \n\t\n')).toBe('')
  })

  it('works with CRLF text', () => {
    expect(titleFromText('\r\nIdeias\r\nmais')).toBe('Ideias')
  })
})

describe('slugify', () => {
  it('lowercases and joins words with hyphens', () => {
    expect(slugify('Lista de Compras')).toBe('lista-de-compras')
  })

  it('removes accents', () => {
    expect(slugify('Ação rápida çé')).toBe('acao-rapida-ce')
  })

  it('removes characters invalid on Windows', () => {
    expect(slugify('a<b>c:d"e/f\\g|h?i*j')).toBe('a-b-c-d-e-f-g-h-i-j')
  })

  it('collapses and trims separators', () => {
    expect(slugify('  --olá   mundo!!  ')).toBe('ola-mundo')
  })

  it('limits the length without a trailing hyphen', () => {
    const slug = slugify('palavra '.repeat(20))
    expect(slug.length).toBeLessThanOrEqual(40)
    expect(slug.endsWith('-')).toBe(false)
  })

  it('falls back to "nota" when nothing is left', () => {
    expect(slugify('')).toBe('nota')
    expect(slugify('😀 ???')).toBe('nota')
  })
})

describe('appFileName / isAppFileName', () => {
  const id = '01JX3K7Q8Z4M2N5P6R7S8T9V0W'

  it('builds <id>-<slug>.txt from the title', () => {
    expect(appFileName(id, 'Lista de compras')).toBe(`${id}-lista-de-compras.txt`)
  })

  it('uses the fallback slug for empty text', () => {
    expect(appFileName(id, '')).toBe(`${id}-nota.txt`)
  })

  it('recognizes file names created by the app for that id', () => {
    expect(isAppFileName(id, `${id}-qualquer.txt`)).toBe(true)
  })

  it('rejects external file names and other ids', () => {
    expect(isAppFileName(id, 'compras.txt')).toBe(false)
    expect(isAppFileName(id, '01AAAAAAAAAAAAAAAAAAAAAAAA-x.txt')).toBe(false)
  })
})

describe('bodyFromText', () => {
  it('returns what comes after the title line', () => {
    expect(bodyFromText('\nCompras\nleite\npão')).toBe('leite\npão')
  })

  it('is empty when there is only a title', () => {
    expect(bodyFromText('Só título')).toBe('')
  })

  it('normalizes line endings', () => {
    expect(bodyFromText('T\r\na\r\nb')).toBe('a\nb')
  })
})

describe('titleFromFileName', () => {
  it('turns an external file name into a readable title', () => {
    expect(titleFromFileName('compras-do_mes.txt')).toBe('compras do mes')
  })

  it('drops the app id prefix of app-named files', () => {
    expect(titleFromFileName('01JX3K7Q8Z4M2N5P6R7S8T9V0W-lista-de-compras.txt')).toBe(
      'lista de compras'
    )
  })

  it('keeps accents and case of external names', () => {
    expect(titleFromFileName('Reunião Março.TXT')).toBe('Reunião Março')
  })
})

describe('file name of a note whose title has a formula', () => {
  it('keeps only letters and digits of the LaTeX: never a backslash, a dollar or a brace', () => {
    expect(slugify('Área: $\\frac{a}{b}$')).toBe('area-frac-a-b')
    expect(appFileName('ID1', 'Derivada de $x^2$ e \\(e^{i\\pi}\\)')).toBe(
      'ID1-derivada-de-x-2-e-e-i-pi.txt'
    )
    for (const title of ['$$', '\\(\\)', '$\\$$', '{{c1::$x$}}']) {
      expect(appFileName('ID1', title)).toMatch(/^ID1-[a-z0-9-]+\.txt$/)
    }
  })
})
