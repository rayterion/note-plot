import { describe, expect, it, vi } from 'vitest'
import { paletteActions, type PaletteContext } from './paletteActions'

function context(over: Partial<PaletteContext> = {}): PaletteContext {
  return {
    tab: 'notes',
    theme: 'system',
    showMinimap: false,
    reviewing: false,
    pending: 0,
    canvas: vi.fn(),
    arrangeAll: vi.fn(),
    copyAiPrompt: vi.fn(),
    setTab: vi.fn(),
    startReview: vi.fn(),
    setTheme: vi.fn(),
    setShowMinimap: vi.fn(),
    chooseFolder: vi.fn(),
    openTrash: vi.fn(),
    showHelp: vi.fn(),
    ...over
  }
}
const ids = (over?: Partial<PaletteContext>) => paletteActions(context(over)).map((a) => a.id)

describe('paletteActions', () => {
  it('ids are unique', () => {
    const all = ids({ tab: 'study', pending: 3 })
    expect(new Set(all).size).toBe(all.length)
  })

  it('offers only the themes that would change something', () => {
    expect(ids({ theme: 'dark' })).not.toContain('theme-dark')
    expect(ids({ theme: 'dark' })).toEqual(expect.arrayContaining(['theme-light', 'theme-system']))
  })

  it('offers the review only in Estudos and with cards waiting', () => {
    expect(ids({ tab: 'study', pending: 2 })).toContain('review')
    expect(ids({ tab: 'study', pending: 0 })).not.toContain('review')
    expect(ids({ tab: 'notes', pending: 2 })).not.toContain('review')
  })

  it('creates nothing on a canvas hidden behind the review', () => {
    const during = ids({ tab: 'study', reviewing: true, pending: 2 })
    for (const id of ['note', 'block', 'area', 'arrange', 'fit', 'review'])
      expect(during).not.toContain(id)
    expect(during).toContain('theme-dark')
  })

  it('turns the minimap on and off, even with the dock away', () => {
    const on = context({ showMinimap: true })
    const action = paletteActions(on).find((a) => a.id === 'minimap')!
    expect(action.label).toBe('Ocultar o minimapa')
    action.run()
    expect(on.setShowMinimap).toHaveBeenCalledWith(false)
    expect(ids({ reviewing: true })).not.toContain('minimap')
  })

  it('goes to the other tab, and creates through the canvas', () => {
    const ctx = context({ tab: 'study' })
    const run = (id: string) =>
      paletteActions(ctx)
        .find((a) => a.id === id)!
        .run()
    run('tab')
    run('note')
    expect(ctx.setTab).toHaveBeenCalledWith('notes')
    expect(ctx.canvas).toHaveBeenCalledWith('newNote')
  })
})
