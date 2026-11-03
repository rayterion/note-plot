// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FolderMenu } from './FolderMenu'

afterEach(cleanup)

function setup() {
  const onOpen = vi.fn()
  const onChoose = vi.fn()
  const onOpenTrash = vi.fn()
  render(
    <FolderMenu
      current="/notas"
      recent={[
        { folder: '/notas', exists: true },
        { folder: '/outra', exists: true },
        { folder: 'G:/sumiu', exists: false }
      ]}
      onOpen={onOpen}
      onChoose={onChoose}
      onOpenTrash={onOpenTrash}
    />
  )
  return { onOpen, onChoose, onOpenTrash, user: userEvent.setup() }
}

describe('FolderMenu', () => {
  it('shows the current folder', () => {
    setup()
    expect(screen.getByTestId('folder-path').textContent).toBe('/notas')
  })

  it('lists the other recent folders and opens one', async () => {
    const { user, onOpen } = setup()

    await user.click(screen.getByTestId('folder-path'))
    const items = screen.getAllByRole('menuitem')

    expect(items.map((i) => i.textContent)).toEqual([
      '/outra',
      'G:/sumiu(não encontrada)',
      'Escolher outra pasta…Ctrl+O',
      'Lixeira da pasta…'
    ])
    await user.click(items[0]!)
    expect(onOpen).toHaveBeenCalledWith('/outra')
  })

  it('a missing recent folder cannot be opened from the menu', async () => {
    const { user, onOpen } = setup()
    await user.click(screen.getByTestId('folder-path'))

    expect(screen.getAllByRole('menuitem')[1]).toHaveProperty('disabled', true)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('offers the folder picker and closes after choosing', async () => {
    const { user, onChoose } = setup()
    await user.click(screen.getByTestId('folder-path'))

    await user.click(screen.getByRole('menuitem', { name: /escolher outra pasta/i }))

    expect(onChoose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('Escape closes the menu', async () => {
    const { user } = setup()
    await user.click(screen.getByTestId('folder-path'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens the trash of the current folder and closes the menu', async () => {
    const { user, onOpenTrash } = setup()
    await user.click(screen.getByTestId('folder-path'))

    await user.click(screen.getByRole('menuitem', { name: /lixeira/i }))

    expect(onOpenTrash).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
