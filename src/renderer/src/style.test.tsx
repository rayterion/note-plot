import { describe, expect, it } from 'vitest'
import { NOTE_COLORS, NOTE_ICONS } from '../../core/style'
import { COLOR_HEX, ICON_COMPONENTS, ICON_LABELS } from './style'

describe('renderer style maps', () => {
  it('every color has a hex value', () => {
    for (const c of NOTE_COLORS) expect(COLOR_HEX[c]).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('every icon has a component and a Portuguese label', () => {
    for (const i of NOTE_ICONS) {
      expect(ICON_COMPONENTS[i]).toBeTruthy()
      expect(ICON_LABELS[i]).toBeTruthy()
    }
  })
})
