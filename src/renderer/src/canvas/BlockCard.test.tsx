// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BlockCard } from './BlockCard'

afterEach(cleanup)

function setup() {
  const onRename = vi.fn()
  const onAddNote = vi.fn()
  const onDelete = vi.fn()
  const onArrange = vi.fn()
  render(
    <BlockCard
      name="Casa"
      color="#f6c344"
      onRename={onRename}
      onAddNote={onAddNote}
      onDelete={onDelete}
      onArrange={onArrange}
    />
  )
  return { user: userEvent.setup(), onRename, onAddNote, onDelete, onArrange }
}

describe('BlockCard', () => {
  it('shows the category name', () => {
    setup()
    expect(screen.getByText('Casa')).toBeTruthy()
  })

  it('"Organizar" lines up the notes of the block', async () => {
    const { user, onArrange } = setup()

    await user.click(screen.getByRole('button', { name: 'Organizar' }))

    expect(onArrange).toHaveBeenCalledOnce()
  })

  it('renames on double click + Enter', async () => {
    const { user, onRename } = setup()

    await user.dblClick(screen.getByText('Casa'))
    const input = screen.getByRole('textbox')
    await user.clear(input)
    await user.type(input, 'Lar{Enter}')

    expect(onRename).toHaveBeenCalledWith('Lar')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('renames on blur', async () => {
    const { user, onRename } = setup()

    await user.dblClick(screen.getByText('Casa'))
    await user.type(screen.getByRole('textbox'), '!')
    await user.tab()

    expect(onRename).toHaveBeenCalledWith('Casa!')
  })

  it('Escape cancels the rename', async () => {
    const { user, onRename } = setup()

    await user.dblClick(screen.getByText('Casa'))
    await user.type(screen.getByRole('textbox'), 'xyz{Escape}')

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.getByText('Casa')).toBeTruthy()
  })

  it('deletes the category', async () => {
    const { user, onDelete } = setup()
    await user.click(screen.getByRole('button', { name: 'Excluir categoria' }))
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('adds a note to the block', async () => {
    const { user, onAddNote } = setup()

    await user.click(screen.getByRole('button', { name: /nota/i }))

    expect(onAddNote).toHaveBeenCalledOnce()
  })

  it('in Estudos, a block can start a review of its own cards', async () => {
    const onReview = vi.fn()
    render(
      <BlockCard
        name="Bio"
        color="#000"
        onRename={vi.fn()}
        onAddNote={vi.fn()}
        onDelete={vi.fn()}
        onArrange={vi.fn()}
        onReview={onReview}
      />
    )

    await userEvent.setup().click(screen.getAllByRole('button', { name: /revisar/i })[0]!)

    expect(onReview).toHaveBeenCalledOnce()
  })
})
