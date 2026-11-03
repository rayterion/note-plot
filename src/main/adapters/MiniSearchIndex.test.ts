import { beforeEach, describe, expect, it } from 'vitest'
import { MiniSearchIndex } from './MiniSearchIndex'

let index: MiniSearchIndex

beforeEach(() => {
  index = new MiniSearchIndex()
  index.upsert({ id: 'N1', title: 'Trocar lâmpada', body: 'Trocar lâmpada\nda cozinha' })
  index.upsert({
    id: 'N2',
    title: 'Conta de luz',
    body: 'Conta de luz\nfalar da lâmpada do quintal'
  })
  index.upsert({ id: 'N3', title: 'Relatório', body: 'Relatório\nentregar sexta' })
})

const ids = (q: string) => index.search(q).map((h) => h.id)

describe('MiniSearchIndex', () => {
  it('ignores accents and case', () => {
    expect(ids('LAMPADA').sort()).toEqual(['N1', 'N2'])
    expect(ids('relatorio')).toEqual(['N3'])
  })

  it('ranks title matches above body matches', () => {
    expect(ids('lampada')).toEqual(['N1', 'N2'])
  })

  it('matches word prefixes as the user types', () => {
    expect(ids('coz')).toEqual(['N1'])
  })

  it('tolerates typos (fuzzy)', () => {
    expect(ids('lampda')).toContain('N1')
    expect(ids('relatoro')).toEqual(['N3'])
  })

  it('requires every word to match', () => {
    expect(ids('lampada cozinha')).toEqual(['N1'])
  })

  it('returns the matched document terms for highlighting', () => {
    const [hit] = index.search('coz')
    expect(hit!.terms).toEqual(['cozinha'])
  })

  it('replaces a document on upsert', () => {
    index.upsert({ id: 'N3', title: 'Outro', body: 'Outro\nassunto' })
    expect(ids('relatorio')).toEqual([])
    expect(ids('assunto')).toEqual(['N3'])
  })

  it('removes a document', () => {
    index.remove('N1')
    expect(ids('cozinha')).toEqual([])
  })

  it('removing an unknown id is harmless', () => {
    expect(() => index.remove('nope')).not.toThrow()
  })

  it('returns nothing for punctuation-only input', () => {
    expect(index.search('!!! ...')).toEqual([])
  })
})
