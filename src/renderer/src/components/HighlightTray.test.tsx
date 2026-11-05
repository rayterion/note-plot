// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HighlightTray, type HighlightTrayProps } from './HighlightTray'

afterEach(cleanup)

const NOTES = [
  { id: 'N1', title: 'Pagar conta', highlightDate: '2026-11-01' },
  { id: 'N2', title: '', highlightDate: '2026-11-04' }
]

function setup(over: Partial<HighlightTrayProps> = {}) {
  const props = {
    notes: NOTES,
    onPick: vi.fn(),
    onDismiss: vi.fn(),
    onDismissAll: vi.fn(),
    ...over
  }
  render(<HighlightTray {...props} />)
  return { ...props, user: userEvent.setup() }
}

const expand = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: /em destaque/ }))

describe('HighlightTray', () => {
  it('stays out of the way when nothing is highlighted', () => {
    const { container } = render(
      <HighlightTray notes={[]} onPick={vi.fn()} onDismiss={vi.fn()} onDismissAll={vi.fn()} />
    )
    expect(container.firstChild).toBeNull()
  })

  it('starts closed, showing only how many are highlighted', () => {
    setup()
    expect(screen.getByRole('button', { name: /em destaque/ }).textContent).toContain(
      '2 em destaque'
    )
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('lists each note with its day, including untitled ones', async () => {
    const { user } = setup()
    await expand(user)

    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]!.textContent).toContain('Pagar conta')
    expect(items[0]!.textContent).toContain('01/11/2026')
    expect(items[1]!.textContent).toContain('Sem título')
  })

  it('clicking a note goes to it: it may be anywhere on the infinite canvas', async () => {
    const { user, onPick } = setup()
    await expand(user)

    await user.click(screen.getByRole('button', { name: /Pagar conta/ }))

    expect(onPick).toHaveBeenCalledWith('N1')
  })

  it('dismisses one note', async () => {
    const { user, onDismiss, onDismissAll } = setup()
    await expand(user)

    const [first] = screen.getAllByRole('listitem')
    await user.click(within(first!).getByRole('button', { name: 'Dispensar' }))

    expect(onDismiss).toHaveBeenCalledExactlyOnceWith('N1')
    expect(onDismissAll).not.toHaveBeenCalled()
  })

  it('dismisses all', async () => {
    const { user, onDismissAll } = setup()
    await expand(user)

    await user.click(screen.getByRole('button', { name: 'Dispensar todas' }))

    expect(onDismissAll).toHaveBeenCalledOnce()
  })

  it('collapses again', async () => {
    const { user } = setup()
    await expand(user)
    await expand(user)

    expect(screen.queryByRole('list')).toBeNull()
  })
})
