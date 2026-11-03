import { describe, expect, it } from 'vitest'
import { NOTE_COLORS, NOTE_ICONS, isNoteColor, isNoteIcon } from './style'

describe('note style', () => {
  it('has a fixed palette of 8 colors with Portuguese names', () => {
    expect(NOTE_COLORS).toHaveLength(8)
    expect(NOTE_COLORS).toContain('azul')
  })

  it('has a fixed set of icons, including prompt and template', () => {
    expect(NOTE_ICONS.length).toBeGreaterThanOrEqual(20)
    expect(NOTE_ICONS).toEqual(expect.arrayContaining(['prompt', 'template', 'livro', 'lista']))
  })

  it('validates colors and icons', () => {
    expect(isNoteColor('azul')).toBe(true)
    expect(isNoteColor('#ff0000')).toBe(false)
    expect(isNoteIcon('prompt')).toBe(true)
    expect(isNoteIcon('🤖')).toBe(false)
  })
})
