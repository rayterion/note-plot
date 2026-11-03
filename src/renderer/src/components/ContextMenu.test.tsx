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
    onColor: vi.fn(),
    onIcon: vi.fn(),
    onMove: vi.fn(),
    onClose: vi.fn()
  }
  render(<NoteContextMenu x={10} y={20} color="azul" icon={null} space="notes" {...handlers} />)
  return { ...handlers, user: userEvent.setup() }
}

describe('NoteContextMenu', () => {
  it.each([
    ['Abrir', 'onOpen'],
    ['Copiar', 'onCopy'],
    ['Copiar com título', 'onCopyWithTitle']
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

  it('Escape closes', async () => {
    const h = setup()
    await h.user.keyboard('{Escape}')
    expect(h.onClose).toHaveBeenCalled()
  })
})
