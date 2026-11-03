import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFS, FONT_MAX, FONT_MIN, parsePrefs, stepFontSize } from './editorPrefs'

describe('parsePrefs', () => {
  it('nothing saved yet: defaults (wrap on, proportional font, 14 px)', () => {
    expect(parsePrefs(null)).toEqual({ wrap: true, mono: false, fontSize: 14 })
    expect(DEFAULT_PREFS.fontSize).toBe(14)
  })

  it('keeps what an older version saved and fills in the font size', () => {
    expect(parsePrefs('{"wrap":false,"mono":true}')).toEqual({
      wrap: false,
      mono: true,
      fontSize: 14
    })
  })

  it('reads a saved font size', () => {
    expect(parsePrefs('{"fontSize":18}').fontSize).toBe(18)
  })

  it('broken or hostile values fall back to the defaults, field by field', () => {
    expect(parsePrefs('{ não é json')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('[1,2]')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('"texto"')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('{"wrap":"sim","mono":1,"fontSize":"grande"}')).toEqual(DEFAULT_PREFS)
  })

  it('a font size outside the range is clamped; fractions are rounded', () => {
    expect(parsePrefs('{"fontSize":2}').fontSize).toBe(FONT_MIN)
    expect(parsePrefs('{"fontSize":400}').fontSize).toBe(FONT_MAX)
    expect(parsePrefs('{"fontSize":15.6}').fontSize).toBe(16)
  })
})

describe('stepFontSize', () => {
  it('goes up and down one pixel at a time', () => {
    expect(stepFontSize(14, 1)).toBe(15)
    expect(stepFontSize(14, -1)).toBe(13)
  })

  it('stops at the limits', () => {
    expect(stepFontSize(FONT_MAX, 1)).toBe(FONT_MAX)
    expect(stepFontSize(FONT_MIN, -1)).toBe(FONT_MIN)
  })

  it('0 resets to the default', () => {
    expect(stepFontSize(22, 0)).toBe(14)
  })
})
