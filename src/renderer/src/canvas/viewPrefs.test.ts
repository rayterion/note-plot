// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadViewPrefs, saveViewPrefs } from './viewPrefs'

beforeEach(() => localStorage.clear())

describe('view preferences (per machine)', () => {
  it('both come off by default', () => {
    expect(loadViewPrefs()).toEqual({ inheritColors: false, showMinimap: false })
  })

  it('survive a reload, each on its own', () => {
    saveViewPrefs({ inheritColors: true, showMinimap: false })
    expect(loadViewPrefs()).toEqual({ inheritColors: true, showMinimap: false })
    saveViewPrefs({ inheritColors: false, showMinimap: true })
    expect(loadViewPrefs()).toEqual({ inheritColors: false, showMinimap: true })
  })

  it('a broken value counts as off', () => {
    localStorage.setItem('note-plot:view', '{nem json')
    expect(loadViewPrefs()).toEqual({ inheritColors: false, showMinimap: false })
    localStorage.setItem('note-plot:view', JSON.stringify({ inheritColors: 'sim', showMinimap: 1 }))
    expect(loadViewPrefs()).toEqual({ inheritColors: false, showMinimap: false })
  })

  it('without storage it still works for this session', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const put = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(loadViewPrefs()).toEqual({ inheritColors: false, showMinimap: false })
    expect(() => saveViewPrefs({ inheritColors: true, showMinimap: true })).not.toThrow()
    get.mockRestore()
    put.mockRestore()
  })
})
