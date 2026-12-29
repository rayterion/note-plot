import { describe, expect, it } from 'vitest'
import { THEMES, WINDOW_BACKGROUND, isTheme, nextTheme, themeOf } from './theme'

describe('theme preference', () => {
  it('accepts only the three known values', () => {
    for (const t of ['system', 'light', 'dark']) expect(isTheme(t)).toBe(true)
    for (const t of ['noite', '', null, undefined, 1, {}]) expect(isTheme(t)).toBe(false)
  })

  it('follows the system when nothing (or something broken) was saved', () => {
    expect(themeOf(undefined)).toBe('system')
    expect(themeOf('roxo')).toBe('system')
    expect(themeOf('dark')).toBe('dark')
  })

  it('cycles through every theme and comes back', () => {
    const seen = THEMES.map((_, i) => THEMES.slice(0, i).reduce((t) => nextTheme(t), THEMES[0]!))
    expect(new Set(seen).size).toBe(THEMES.length)
    expect(nextTheme(THEMES.at(-1)!)).toBe(THEMES[0])
  })

  it('the window opens in a color that is neither pure black nor pure white', () => {
    expect(Object.values(WINDOW_BACKGROUND)).not.toContain('#000000')
    expect(Object.values(WINDOW_BACKGROUND)).not.toContain('#ffffff')
  })
})
