import { describe, expect, it } from 'vitest'
import { NOTE_COLORS, NOTE_ICONS } from '../../core/style'
import { NOTE_COLOR_CSS, ICON_COMPONENTS, ICON_LABELS } from './style'

describe('renderer style maps', () => {
  it('every color points to a theme variable', () => {
    for (const c of NOTE_COLORS) expect(NOTE_COLOR_CSS[c]).toBe(`var(--c-${c})`)
  })

  it('every icon has a component and a Portuguese label', () => {
    for (const i of NOTE_ICONS) {
      expect(ICON_COMPONENTS[i]).toBeTruthy()
      expect(ICON_LABELS[i]).toBeTruthy()
    }
  })
})
