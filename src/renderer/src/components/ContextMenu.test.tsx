// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NoteContextMenu } from './ContextMenu'

afterEach(cleanup)

function setup() {
  const handlers = {
    onOpen: vi.fn(),
    onCopy: vi.fn(),
    onCopyWithTitle: vi.fn(),
    onCopyTemplate: vi.fn(),
    onColor: vi.fn(),
    onIcon: vi.fn(),
    onMove: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn()
  }
  render(<NoteContextMenu x={10} y={20} color="azul" icon={null} space="notes" {...handlers} />)
  return { ...handlers, user: userEvent.setup() }
}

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
