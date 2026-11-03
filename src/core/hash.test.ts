import { describe, expect, it } from 'vitest'
import { contentHash } from './hash'

describe('contentHash', () => {
  it('is stable for the same text', () => {
    expect(contentHash('Trocar lâmpada')).toBe(contentHash('Trocar lâmpada'))
  })

  it('changes when the text changes', () => {
    expect(contentHash('Trocar lâmpada')).not.toBe(contentHash('Trocar lâmpadas'))
  })

  it('is a short hex string', () => {
    expect(contentHash('')).toMatch(/^[0-9a-f]{1,14}$/)
  })
})
