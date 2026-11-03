import { describe, expect, it } from 'vitest'
import { MIN_SIDE, clampPanelWidth, toggleHalf } from './layout'

describe('clampPanelWidth', () => {
  it('keeps a width that leaves room for both sides', () => {
    expect(clampPanelWidth(500, 1400)).toBe(500)
  })

  it(`never makes the panel narrower than ${MIN_SIDE} px`, () => {
    expect(clampPanelWidth(100, 1400)).toBe(MIN_SIDE)
  })

  it(`never leaves the canvas narrower than ${MIN_SIDE} px`, () => {
    expect(clampPanelWidth(1300, 1400)).toBe(1400 - MIN_SIDE)
  })

  it('splits in half when the window is too small for both minimums', () => {
    expect(clampPanelWidth(500, 500)).toBe(250)
  })
})

describe('toggleHalf (double click on the divider)', () => {
  it('goes to half the window, and back to the previous width', () => {
    expect(toggleHalf(400, 1400, 400)).toEqual({ width: 700, previous: 400 })
    expect(toggleHalf(700, 1400, 400)).toEqual({ width: 400, previous: 400 })
  })
})
