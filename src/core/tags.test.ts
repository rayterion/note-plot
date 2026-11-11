import { describe, expect, it } from 'vitest'
import {
  MAX_TAGS,
  MAX_TAG_LENGTH,
  cleanTag,
  normalizeTags,
  parseTagInput,
  suggestTags,
  tagsInUse
} from './tags'

describe('cleanTag', () => {
  it('drops the leading #, trims and turns inner spaces into hyphens', () => {
    expect(cleanTag('  #urgente ')).toBe('urgente')
    expect(cleanTag('##minha   casa')).toBe('minha-casa')
  })

  it('removes separators, so a tag never contains a comma', () => {
    expect(cleanTag('a,b;c')).toBe('a-b-c')
    expect(cleanTag(',')).toBe('')
  })

  it('cuts very long tags without leaving a trailing hyphen', () => {
    const long = `${'a'.repeat(MAX_TAG_LENGTH - 1)} bcd`
    const cleaned = cleanTag(long)
    expect(cleaned).toHaveLength(MAX_TAG_LENGTH - 1)
    expect(cleaned.endsWith('-')).toBe(false)
  })

  it('keeps accents and case as typed', () => {
    expect(cleanTag('Revisão')).toBe('Revisão')
  })

  it('only a # is no tag at all', () => {
    expect(cleanTag('#')).toBe('')
    expect(cleanTag('   ')).toBe('')
  })
})

describe('normalizeTags', () => {
  it('drops empty ones and duplicates that differ only by accent or case', () => {
    expect(normalizeTags(['Revisão', '', 'revisao', '#REVISÃO', 'casa'])).toEqual([
      'Revisão',
      'casa'
    ])
  })

  it('keeps the order in which the tags were given', () => {
    expect(normalizeTags(['b', 'a', 'c'])).toEqual(['b', 'a', 'c'])
  })

  it('stops at the limit', () => {
    const many = Array.from({ length: MAX_TAGS + 10 }, (_, i) => `t${i}`)
    expect(normalizeTags(many)).toHaveLength(MAX_TAGS)
  })

  it('composed and decomposed accents are the same tag', () => {
    expect(normalizeTags(['café', 'café'])).toEqual(['café'])
  })
})

describe('parseTagInput', () => {
  it('splits on commas, semicolons and spaces', () => {
    expect(parseTagInput('urgente, casa;  #trabalho  ideia')).toEqual([
      'urgente',
      'casa',
      'trabalho',
      'ideia'
    ])
  })

  it('nothing typed gives nothing', () => {
    expect(parseTagInput('  , ; ')).toEqual([])
  })
})

describe('tagsInUse', () => {
  it('lists each tag once, the most used first', () => {
    const notes = [{ tags: ['casa', 'urgente'] }, { tags: ['Urgente'] }, { tags: ['alfa'] }]
    expect(tagsInUse(notes)).toEqual(['urgente', 'alfa', 'casa'])
  })

  it('no notes, no tags', () => {
    expect(tagsInUse([])).toEqual([])
  })
})

describe('suggestTags', () => {
  const inUse = ['urgente', 'casa', 'carro', 'Útil']

  it('offers tags the note does not have yet, by prefix, ignoring accent and case', () => {
    expect(suggestTags(inUse, ['casa'], 'ca')).toEqual(['carro'])
    expect(suggestTags(inUse, [], 'u')).toEqual(['urgente', 'Útil'])
    expect(suggestTags(inUse, [], '#UR')).toEqual(['urgente'])
  })

  it('with nothing typed, offers everything the note lacks, up to the limit', () => {
    expect(suggestTags(inUse, ['URGENTE'], '', 2)).toEqual(['casa', 'carro'])
  })
})
