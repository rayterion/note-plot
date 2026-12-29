// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThemeMenu, type ThemeMenuProps } from './ThemeMenu'

afterEach(cleanup)

async function setup(over: Partial<ThemeMenuProps> = {}) {
  const props = {
    theme: 'system' as const,
    comfort: 'medium' as const,
    onTheme: vi.fn(),
    onComfort: vi.fn(),
    ...over
  }
  render(<ThemeMenu {...props} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Tema' }))
  return { ...props, user }
}

describe('ThemeMenu', () => {
  it('offers the three themes and marks the current one', async () => {
    const { user, onTheme } = await setup({ theme: 'light' })
    const names = ['Sistema', 'Claro', 'Noite']
    expect(
      names.map((name) => screen.getByRole('menuitemradio', { name }).getAttribute('aria-checked'))
    ).toEqual(['false', 'true', 'false'])
    await user.click(screen.getByRole('menuitemradio', { name: 'Noite' }))
    expect(onTheme).toHaveBeenCalledWith('dark')
  })

  it('sets the comfort level without closing, to compare them side by side', async () => {
    const { user, onComfort } = await setup()
    await user.click(screen.getByRole('menuitemradio', { name: 'Suave' }))
    expect(onComfort).toHaveBeenCalledWith('soft')
    expect(screen.getByRole('menu')).toBeTruthy()
  })

  it('closes with Esc and with a click outside', async () => {
    const { user } = await setup()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Tema' }))
    await user.click(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
