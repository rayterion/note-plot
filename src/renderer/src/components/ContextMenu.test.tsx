// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NoteContextMenu } from './ContextMenu'

afterEach(cleanup)

const BLOCKS = [
  { id: 'B1', name: 'Casa', color: '#f6c344' },
  { id: 'B2', name: 'Trabalho', color: '#7bc47f' }
]

function setup(
  categoryIds: string[] = ['B1'],
  blocks = BLOCKS,
  highlightDate: string | null = null
) {
  const handlers = {
    onToggleCategory: vi.fn(),
    onOpen: vi.fn(),
    onCopy: vi.fn(),
    onCopyWithTitle: vi.fn(),
    onCopyTemplate: vi.fn(),
    onColor: vi.fn(),
    onIcon: vi.fn(),
    onMove: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    onHighlightChange: vi.fn()
  }
  render(
    <NoteContextMenu
      x={10}
      y={20}
      color="azul"
      icon={null}
      space="notes"
      blocks={blocks}
      categoryIds={categoryIds}
      highlightDate={highlightDate}
      {...handlers}
    />
  )
  return { ...handlers, user: userEvent.setup() }
}

describe('NoteContextMenu highlight', () => {
  it('sets the date and stays open, so it can still be corrected', () => {
    const { onHighlightChange, onClose } = setup()

    fireEvent.change(screen.getByLabelText('Data de destaque'), {
      target: { value: '2026-11-10' }
    })

    expect(onHighlightChange).toHaveBeenCalledWith('2026-11-10')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('shows the date of the note and removes it', async () => {
    const { onHighlightChange } = setup(['B1'], BLOCKS, '2026-11-10')

    expect(screen.getByLabelText<HTMLInputElement>('Data de destaque').value).toBe('2026-11-10')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remover data' }))

    expect(onHighlightChange).toHaveBeenCalledWith(null)
  })
})

describe('NoteContextMenu', () => {
  it.each([
    ['Abrir', 'onOpen'],
    ['Copiar', 'onCopy'],
    ['Copiar com título', 'onCopyWithTitle'],
    ['Copiar preenchendo {{variáveis}}…', 'onCopyTemplate']
  ] as const)('"%s" calls %s and closes', async (label, handler) => {
    const h = setup()
    await h.user.click(screen.getByRole('menuitem', { name: label }))
    expect(h[handler]).toHaveBeenCalledOnce()
    expect(h.onClose).toHaveBeenCalled()
  })

  it('picks a color, or none, and marks the current one', async () => {
    const h = setup()
    expect(screen.getByRole('menuitemradio', { name: 'azul' }).getAttribute('aria-checked')).toBe(
      'true'
    )

    await h.user.click(screen.getByRole('menuitemradio', { name: 'verde' }))
    expect(h.onColor).toHaveBeenCalledWith('verde')

    await h.user.click(screen.getByRole('menuitemradio', { name: 'Sem cor' }))
    expect(h.onColor).toHaveBeenLastCalledWith(null)
  })

  it('lists the blocks of the tab and checks the ones the note is in', () => {
    setup(['B2'])
    const item = (name: string) => screen.getByRole('menuitemcheckbox', { name })
    expect(item('Casa').getAttribute('aria-checked')).toBe('false')
    expect(item('Trabalho').getAttribute('aria-checked')).toBe('true')
  })

  it('puts the note in a block, or takes it out, and stays open to pick more', async () => {
    const h = setup(['B1'])

    await h.user.click(screen.getByRole('menuitemcheckbox', { name: 'Trabalho' }))
    expect(h.onToggleCategory).toHaveBeenCalledWith('B2', true)

    await h.user.click(screen.getByRole('menuitemcheckbox', { name: 'Casa' }))
    expect(h.onToggleCategory).toHaveBeenLastCalledWith('B1', false)
    expect(h.onClose).not.toHaveBeenCalled()
  })

  it('says when there is no block to pick', () => {
    setup([], [])
    expect(screen.queryByRole('menuitemcheckbox')).toBeNull()
    expect(screen.getByText(/nenhum bloco/i)).toBeTruthy()
  })

  it('picks an icon, or none', async () => {
    const h = setup()

    await h.user.click(screen.getByRole('menuitemradio', { name: 'Prompt' }))
    expect(h.onIcon).toHaveBeenCalledWith('prompt')

    await h.user.click(screen.getByRole('menuitemradio', { name: 'Sem ícone' }))
    expect(h.onIcon).toHaveBeenLastCalledWith(null)
  })

  it('moves a Notas note to Estudos', async () => {
    const h = setup()
    await h.user.click(screen.getByRole('menuitem', { name: 'Mover para Estudos' }))
    expect(h.onMove).toHaveBeenCalledWith('study')
  })

  it('deletes the note', async () => {
    const h = setup()
    await h.user.click(screen.getByRole('menuitem', { name: 'Excluir nota' }))
    expect(h.onDelete).toHaveBeenCalledOnce()
  })

  it('Escape closes', async () => {
    const h = setup()
    await h.user.keyboard('{Escape}')
    expect(h.onClose).toHaveBeenCalled()
  })
})

describe('NoteContextMenu — stays inside the window', () => {
  it('opened near the bottom-right corner, it moves up and left to fit', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 600 })
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 240,
      height: 420,
      top: 0,
      left: 0,
      right: 240,
      bottom: 420,
      x: 0,
      y: 0,
      toJSON: () => ({})
    })
    render(
      <NoteContextMenu
        x={700}
        y={500}
        color={null}
        icon={null}
        space="notes"
        blocks={[]}
        categoryIds={[]}
        highlightDate={null}
        onHighlightChange={vi.fn()}
        onToggleCategory={vi.fn()}
        onOpen={vi.fn()}
        onCopy={vi.fn()}
        onCopyWithTitle={vi.fn()}
        onCopyTemplate={vi.fn()}
        onColor={vi.fn()}
        onIcon={vi.fn()}
        onMove={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />
    )
    const menu = screen.getByRole('menu')
    expect(parseFloat(menu.style.top)).toBeLessThanOrEqual(600 - 420)
    expect(parseFloat(menu.style.left)).toBeLessThanOrEqual(800 - 240)
    spy.mockRestore()
  })
})
