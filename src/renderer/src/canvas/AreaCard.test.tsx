// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AREA_COLORS } from '../../../core/areas'
import { AreaCard, type AreaCardProps } from './AreaCard'
import { AREA_DRAG_HANDLE } from './flow'

afterEach(cleanup)

function setup(over: Partial<AreaCardProps> = {}) {
  const props: AreaCardProps = {
    name: 'Biologia',
    color: '#7fb4ec',
    collapsed: false,
    noteCount: 3,
    dueCount: 0,
    reviewable: false,
    renaming: false,
    onRename: vi.fn(),
    onRenameCancel: vi.fn(),
    onRecolor: vi.fn(),
    onToggleCollapse: vi.fn(),
    onArrange: vi.fn(),
    onDelete: vi.fn(),
    onReview: vi.fn(),
    onFocus: vi.fn(),
    ...over
  }
  const view = render(<AreaCard {...props} />)
  return { ...props, view, user: userEvent.setup() }
}

const tab = () => screen.getByTestId('area-tab')

describe('AreaCard', () => {
  it('shows the name and how many notes are inside, in the tab', () => {
    setup()
    expect(within(tab()).getByText('Biologia')).toBeTruthy()
    expect(within(tab()).getByText('3 notas')).toBeTruthy()
  })

  it('one note uses the singular', () => {
    setup({ noteCount: 1 })
    expect(within(tab()).getByText('1 nota')).toBeTruthy()
  })

  it('the tab is the drag handle; the buttons in it are not', () => {
    setup()
    expect(tab().classList.contains(AREA_DRAG_HANDLE)).toBe(true)
    for (const button of within(tab()).getAllByRole('button')) {
      expect(button.classList.contains('nodrag')).toBe(true)
    }
  })

  it('the color fills the area through a CSS variable', () => {
    const { view } = setup({ color: '#e598bb' })
    const card = view.container.querySelector('.area-card') as HTMLElement
    expect(card.style.getPropertyValue('--area-color')).toBe('#e598bb')
  })

  it('double click on the name renames; Enter saves', async () => {
    const { user, onRename } = setup()
    await user.dblClick(within(tab()).getByText('Biologia'))
    const input = screen.getByRole('textbox', { name: 'Nome da área' })
    await user.clear(input)
    await user.type(input, 'Química{Enter}')
    expect(onRename).toHaveBeenCalledWith('Química')
  })

  it('Escape cancels the rename without saving', async () => {
    const { user, onRename, onRenameCancel } = setup()
    await user.dblClick(within(tab()).getByText('Biologia'))
    await user.type(screen.getByRole('textbox', { name: 'Nome da área' }), 'x{Escape}')
    expect(onRename).not.toHaveBeenCalled()
    expect(onRenameCancel).toHaveBeenCalled()
  })

  it('a new area opens with the name ready to type, all selected', () => {
    setup({ renaming: true })
    const input = screen.getByRole('textbox', { name: 'Nome da área' }) as HTMLInputElement
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('Biologia'.length)
  })

  it('the color button offers the presets; picking one recolors', async () => {
    const { user, onRecolor } = setup()
    await user.click(screen.getByRole('button', { name: 'Cor da área' }))
    const preset = AREA_COLORS[3]!
    await user.click(screen.getByRole('button', { name: preset.name }))
    expect(onRecolor).toHaveBeenCalledWith(preset.hex)
    // A paleta fecha depois de escolher.
    expect(screen.queryByRole('button', { name: preset.name })).toBeNull()
  })

  it('the current color is marked in the palette', async () => {
    const { user } = setup({ color: AREA_COLORS[1]!.hex })
    await user.click(screen.getByRole('button', { name: 'Cor da área' }))
    expect(
      screen.getByRole('button', { name: AREA_COLORS[1]!.name }).getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('any other color can be chosen with the color picker', async () => {
    const { user, onRecolor } = setup()
    await user.click(screen.getByRole('button', { name: 'Cor da área' }))
    fireEvent.change(screen.getByLabelText('Outra cor'), { target: { value: '#112233' } })
    expect(onRecolor).toHaveBeenCalledWith('#112233')
  })

  it('Organizar, Recolher and Excluir call their actions', async () => {
    const { user, onArrange, onToggleCollapse, onDelete } = setup()
    await user.click(screen.getByRole('button', { name: 'Organizar' }))
    await user.click(screen.getByRole('button', { name: 'Recolher' }))
    await user.click(screen.getByRole('button', { name: 'Excluir área' }))
    expect(onArrange).toHaveBeenCalledOnce()
    expect(onToggleCollapse).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('a collapsed area offers to expand, and so does a double click on it', async () => {
    const { user, onToggleCollapse, view } = setup({ collapsed: true })
    expect(screen.getByRole('button', { name: 'Expandir' })).toBeTruthy()
    await user.dblClick(view.container.querySelector('.area-label') as HTMLElement)
    expect(onToggleCollapse).toHaveBeenCalledOnce()
  })

  it('"Revisar" only in Estudos, with how many cards are due', async () => {
    setup({ reviewable: false, dueCount: 4 })
    expect(screen.queryByRole('button', { name: /Revisar/ })).toBeNull()
    cleanup()
    const { user, onReview } = setup({ reviewable: true, dueCount: 4 })
    await user.click(screen.getByRole('button', { name: 'Revisar (4)' }))
    expect(onReview).toHaveBeenCalledOnce()
  })

  it('an open area has no big name inside it (on the map it is drawn above the notes)', () => {
    const { view } = setup()
    expect(view.container.querySelector('.area-label')).toBeNull()
  })

  it('the big name of a collapsed area takes you to the area', async () => {
    const { user, onFocus, view } = setup({ collapsed: true })
    const label = view.container.querySelector('.area-label') as HTMLElement
    expect(label.textContent).toContain('Biologia')
    await user.click(label)
    expect(onFocus).toHaveBeenCalledOnce()
  })
})
