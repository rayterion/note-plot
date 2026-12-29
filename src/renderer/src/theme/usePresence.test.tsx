// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePresence } from './usePresence'

function Box({ open }: { open: boolean }) {
  const { mounted, leaving } = usePresence(open, 180)
  return mounted ? <div data-testid="box" data-leaving={leaving || undefined} /> : null
}
const motion = (reduce: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce, media: query }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('usePresence', () => {
  it('stays on screen while the exit animation runs, then leaves', () => {
    motion(false)
    const { rerender } = render(<Box open />)
    rerender(<Box open={false} />)
    expect(screen.getByTestId('box').dataset['leaving']).toBe('true')
    act(() => vi.advanceTimersByTime(180))
    expect(screen.queryByTestId('box')).toBeNull()
  })

  it('opening again during the exit cancels it', () => {
    motion(false)
    const { rerender } = render(<Box open />)
    rerender(<Box open={false} />)
    rerender(<Box open />)
    act(() => vi.advanceTimersByTime(500))
    expect(screen.getByTestId('box').dataset['leaving']).toBeUndefined()
  })

  it('leaves at once for people who asked for less motion', () => {
    motion(true)
    const { rerender } = render(<Box open />)
    rerender(<Box open={false} />)
    expect(screen.queryByTestId('box')).toBeNull()
  })
})
