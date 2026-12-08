// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ViewMenu, type ViewMenuProps } from './ViewMenu'

afterEach(cleanup)

function setup(over: Partial<ViewMenuProps> = {}) {
  const props: ViewMenuProps = {
    inheritColors: false,
    onInheritColors: vi.fn(),
    showMinimap: false,
    onShowMinimap: vi.fn(),
    areas: [
      { id: 'A2', name: 'Química', color: '#e598bb' },
      { id: 'A1', name: 'Biologia', color: '#7fb4ec' }
    ],
    onGoToArea: vi.fn(),
    ...over
  }
  render(<ViewMenu {...props} />)
  return { ...props, user: userEvent.setup() }
}

const open = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Visão' }))

describe('ViewMenu', () => {
  it('starts closed', () => {
    setup()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('button', { name: 'Visão' }).getAttribute('aria-expanded')).toBe(
      'false'
    )
  })

  it('toggles "notes without a color use the block color"', async () => {
    const { user, onInheritColors } = setup()
    await open(user)
    await user.click(screen.getByRole('menuitemcheckbox', { name: /cor do bloco/ }))
    expect(onInheritColors).toHaveBeenCalledWith(true)
  })

  it('shows the current state of each option', async () => {
    const { user } = setup({ inheritColors: true, showMinimap: false })
    await open(user)
    expect(
      screen.getByRole('menuitemcheckbox', { name: /cor do bloco/ }).getAttribute('aria-checked')
    ).toBe('true')
    expect(
      screen.getByRole('menuitemcheckbox', { name: /Minimapa/ }).getAttribute('aria-checked')
    ).toBe('false')
  })

  it('toggles the minimap off when it is on', async () => {
    const { user, onShowMinimap } = setup({ showMinimap: true })
    await open(user)
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Minimapa/ }))
    expect(onShowMinimap).toHaveBeenCalledWith(false)
  })

  it('lists the areas A–Z to go to, and closes after picking one', async () => {
    const { user, onGoToArea } = setup()
    await open(user)
    const items = screen.getAllByRole('menuitem').map((i) => i.textContent)
    expect(items).toEqual(['Biologia', 'Química'])
    await user.click(screen.getByRole('menuitem', { name: 'Química' }))
    expect(onGoToArea).toHaveBeenCalledWith('A2')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('without areas, says how to make one', async () => {
    const { user } = setup({ areas: [] })
    await open(user)
    expect(screen.queryAllByRole('menuitem')).toEqual([])
    expect(screen.getByText(/Nova área/)).toBeTruthy()
  })

  it('Escape closes it', async () => {
    const { user } = setup()
    await open(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
