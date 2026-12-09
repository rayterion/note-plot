// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AREA_COLORS } from '../../../core/areas'
import { AreaBody, AreaTab, type AreaBodyProps, type AreaTabProps } from './AreaCard'

afterEach(cleanup)

function tab(over: Partial<AreaTabProps> = {}) {
  const props: AreaTabProps = {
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
    onGrab: vi.fn(),
    ...over
  }
  const view = render(<AreaTab {...props} />)
  return { ...props, view, user: userEvent.setup() }
}

function body(over: Partial<AreaBodyProps> = {}) {
  const props: AreaBodyProps = {
    name: 'Biologia',
    color: '#7fb4ec',
    collapsed: false,
    noteCount: 3,
    dueCount: 0,
    reviewable: false,
    onToggleCollapse: vi.fn(),
    onFocus: vi.fn(),
    ...over
  }
  const view = render(<AreaBody {...props} />)
  return { ...props, view, user: userEvent.setup() }
}

const theTab = () => screen.getByTestId('area-tab')

describe('AreaTab', () => {
  it('shows the name and how many notes are inside', () => {
    tab()
    expect(theTab().textContent).toContain('Biologia')
    expect(theTab().textContent).toContain('3 notas')
  })

  it('one note uses the singular', () => {
    tab({ noteCount: 1 })
    expect(theTab().textContent).toContain('1 nota')
  })

  it('carries the area color', () => {
    tab({ color: '#e598bb' })
    expect(theTab().style.getPropertyValue('--area-color')).toBe('#e598bb')
  })

  it('pressing on the tab grabs the area (to drag it)', async () => {
    const { user, onGrab } = tab()
    await user.pointer({ keys: '[MouseLeft>]', target: screen.getByText('Biologia') })
    expect(onGrab).toHaveBeenCalledOnce()
  })

  it('pressing a button of the tab does not grab', async () => {
    const { user, onGrab } = tab()
    const button = screen.getByRole('button', { name: 'Organizar' })
    await user.pointer({ keys: '[MouseLeft>]', target: button })
    expect(onGrab).not.toHaveBeenCalled()
  })

  it('the right button does not grab', async () => {
    const { user, onGrab } = tab()
    await user.pointer({ keys: '[MouseRight>]', target: theTab() })
    expect(onGrab).not.toHaveBeenCalled()
  })

  it('double click on the name renames; Enter saves', async () => {
    const { user, onRename } = tab()
    await user.dblClick(screen.getByText('Biologia'))
    const input = screen.getByRole('textbox', { name: 'Nome da área' })
    await user.clear(input)
    await user.type(input, 'Química{Enter}')
    expect(onRename).toHaveBeenCalledWith('Química')
  })

  it('while renaming, pressing in the field does not grab', async () => {
    const { user, onGrab } = tab()
    await user.dblClick(screen.getByText('Biologia'))
    vi.mocked(onGrab).mockClear()
    await user.pointer({
      keys: '[MouseLeft>]',
      target: screen.getByRole('textbox', { name: 'Nome da área' })
    })
    expect(onGrab).not.toHaveBeenCalled()
  })

  it('Escape cancels the rename without saving', async () => {
    const { user, onRename, onRenameCancel } = tab()
    await user.dblClick(screen.getByText('Biologia'))
    await user.type(screen.getByRole('textbox', { name: 'Nome da área' }), 'x{Escape}')
    expect(onRename).not.toHaveBeenCalled()
    expect(onRenameCancel).toHaveBeenCalled()
  })

  it('a new area opens with the name ready to type, all selected', () => {
    tab({ renaming: true })
    const input = screen.getByRole('textbox', { name: 'Nome da área' }) as HTMLInputElement
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('Biologia'.length)
  })

  it('the color button offers the presets; picking one recolors and closes', async () => {
    const { user, onRecolor } = tab()
    await user.click(screen.getByRole('button', { name: 'Cor da área' }))
    const preset = AREA_COLORS[3]!
    await user.click(screen.getByRole('button', { name: preset.name }))
    expect(onRecolor).toHaveBeenCalledWith(preset.hex)
    expect(screen.queryByRole('button', { name: preset.name })).toBeNull()
  })

  it('the current color is marked in the palette', async () => {
    const { user } = tab({ color: AREA_COLORS[1]!.hex })
    await user.click(screen.getByRole('button', { name: 'Cor da área' }))
    expect(
      screen.getByRole('button', { name: AREA_COLORS[1]!.name }).getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('any other color can be chosen with the color picker', async () => {
    const { user, onRecolor } = tab()
    await user.click(screen.getByRole('button', { name: 'Cor da área' }))
    fireEvent.change(screen.getByLabelText('Outra cor'), { target: { value: '#112233' } })
    expect(onRecolor).toHaveBeenCalledWith('#112233')
  })

  it('Organizar, Recolher and Excluir call their actions', async () => {
    const { user, onArrange, onToggleCollapse, onDelete } = tab()
    await user.click(screen.getByRole('button', { name: 'Organizar' }))
    await user.click(screen.getByRole('button', { name: 'Recolher' }))
    await user.click(screen.getByRole('button', { name: 'Excluir área' }))
    expect(onArrange).toHaveBeenCalledOnce()
    expect(onToggleCollapse).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('a collapsed area offers to expand', () => {
    tab({ collapsed: true })
    expect(screen.getByRole('button', { name: 'Expandir' })).toBeTruthy()
  })

  it('"Revisar" only in Estudos, with how many cards are due', async () => {
    tab({ reviewable: false, dueCount: 4 })
    expect(screen.queryByRole('button', { name: /Revisar/ })).toBeNull()
    cleanup()
    const { user, onReview } = tab({ reviewable: true, dueCount: 4 })
    await user.click(screen.getByRole('button', { name: 'Revisar (4)' }))
    expect(onReview).toHaveBeenCalledOnce()
  })
})

describe('AreaBody', () => {
  it('the color fills the area through a CSS variable', () => {
    const { view } = body({ color: '#e598bb' })
    const card = view.container.querySelector('.area-card') as HTMLElement
    expect(card.style.getPropertyValue('--area-color')).toBe('#e598bb')
  })

  it('an open area has nothing inside but the color (the notes are the content)', () => {
    const { view } = body()
    expect(view.container.querySelector('.area-label')).toBeNull()
    expect(view.container.textContent).toBe('')
  })

  it('a collapsed area shows the name and count; click goes to it, double click expands', async () => {
    const { user, onFocus, onToggleCollapse, view } = body({ collapsed: true })
    const label = view.container.querySelector('.area-label') as HTMLElement
    expect(label.textContent).toContain('Biologia')
    expect(label.textContent).toContain('3 notas')
    await user.click(label)
    expect(onFocus).toHaveBeenCalled()
    await user.dblClick(label)
    expect(onToggleCollapse).toHaveBeenCalledOnce()
  })

  it('in Estudos, the collapsed label says how many cards are due', () => {
    const { view } = body({ collapsed: true, reviewable: true, dueCount: 2 })
    expect(view.container.textContent).toContain('2 para revisar')
  })
})
