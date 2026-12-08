// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SelectionBar } from './SelectionBar'

afterEach(cleanup)

const blocks = [
  { id: 'B1', name: 'Casa', color: '#f00' },
  { id: 'B2', name: 'Trabalho', color: '#0f0' }
]

function setup(over: Partial<React.ComponentProps<typeof SelectionBar>> = {}) {
  const props = {
    count: 3,
    space: 'notes' as const,
    blocks,
    onColor: vi.fn(),
    onCategory: vi.fn(),
    onTag: vi.fn(),
    onMove: vi.fn(),
    onDelete: vi.fn(),
    onGroup: vi.fn(),
    ...over
  }
  render(<SelectionBar {...props} />)
  return { ...props, user: userEvent.setup() }
}

describe('SelectionBar', () => {
  it('says how many notes are selected', () => {
    setup()
    expect(screen.getByTestId('selection-count').textContent).toBe('3 notas selecionadas')
  })

  it('paints the selection with the color picked, and closes the palette', async () => {
    const { user, onColor } = setup()
    await user.click(screen.getByRole('button', { name: 'Cor' }))
    await user.click(screen.getByRole('menuitem', { name: 'azul' }))

    expect(onColor).toHaveBeenCalledExactlyOnceWith('azul')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('"Sem cor" removes the color', async () => {
    const { user, onColor } = setup()
    await user.click(screen.getByRole('button', { name: 'Cor' }))
    await user.click(screen.getByRole('menuitem', { name: 'Sem cor' }))
    expect(onColor).toHaveBeenCalledExactlyOnceWith(null)
  })

  it('puts the selection in the block picked', async () => {
    const { user, onCategory } = setup()
    await user.click(screen.getByRole('button', { name: 'Categoria' }))
    await user.click(screen.getByRole('menuitem', { name: 'Trabalho' }))
    expect(onCategory).toHaveBeenCalledExactlyOnceWith('B2')
  })

  it('a tab without blocks says so instead of an empty list', async () => {
    const { user } = setup({ blocks: [] })
    await user.click(screen.getByRole('button', { name: 'Categoria' }))
    expect(within(screen.getByRole('menu')).getByText('Nenhum bloco nesta aba')).toBeTruthy()
  })

  it('only one of the pickers is open at a time, and clicking again closes it', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Cor' }))
    await user.click(screen.getByRole('button', { name: 'Categoria' }))
    expect(screen.getAllByRole('menu')).toHaveLength(1)
    expect(screen.getByRole('menu').getAttribute('aria-label')).toBe('Categoria')

    await user.click(screen.getByRole('button', { name: 'Categoria' }))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('adds a typed tag with Enter; an empty one adds nothing', async () => {
    const { user, onTag } = setup()
    await user.click(screen.getByRole('button', { name: 'Tag' }))
    await user.keyboard('{Enter}')
    expect(onTag).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Tag para a seleção'), 'urgente{Enter}')
    expect(onTag).toHaveBeenCalledExactlyOnceWith('urgente')
    expect(screen.queryByLabelText('Tag para a seleção')).toBeNull()
  })

  it('Esc in the tag field closes only the field', async () => {
    const onKey = vi.fn()
    const { user } = setup()
    window.addEventListener('keydown', onKey)
    await user.click(screen.getByRole('button', { name: 'Tag' }))
    await user.keyboard('{Escape}')
    window.removeEventListener('keydown', onKey)

    expect(screen.queryByLabelText('Tag para a seleção')).toBeNull()
    expect(onKey).not.toHaveBeenCalled()
  })

  it('offers the other tab as destination', async () => {
    const { user, onMove } = setup()
    await user.click(screen.getByRole('button', { name: 'Mover para Estudos' }))
    expect(onMove).toHaveBeenCalledExactlyOnceWith('study')
    cleanup()

    const study = setup({ space: 'study' })
    await study.user.click(screen.getByRole('button', { name: 'Mover para Notas' }))
    expect(study.onMove).toHaveBeenCalledExactlyOnceWith('notes')
  })

  it('deletes the selection and says it goes to the trash', async () => {
    const { user, onDelete } = setup()
    const button = screen.getByRole('button', { name: 'Excluir' })
    expect(button.getAttribute('title')).toMatch(/lixeira/)
    await user.click(button)
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('hosts the review button of the study tab', () => {
    setup({ children: <button type="button">Revisar seleção (1 de 3)</button> })
    expect(screen.getByRole('button', { name: 'Revisar seleção (1 de 3)' })).toBeTruthy()
  })

  it('"Agrupar em área" wraps the selection in a new area', async () => {
    const { user, onGroup } = setup()
    await user.click(screen.getByRole('button', { name: 'Agrupar em área' }))
    expect(onGroup).toHaveBeenCalledOnce()
  })
})
