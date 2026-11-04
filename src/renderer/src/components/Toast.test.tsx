// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Toast } from './Toast'

afterEach(cleanup)

describe('Toast', () => {
  it('shows the message', () => {
    render(<Toast toast={{ message: 'Copiado', seq: 1 }} onUndo={vi.fn()} />)
    expect(screen.getByRole('status').textContent).toBe('Copiado')
  })

  it('a deletion offers "Desfazer"', async () => {
    const onUndo = vi.fn()
    render(
      <Toast
        toast={{ message: 'Nota excluída', seq: 1, undo: { kind: 'trash', trashId: 'T1' } }}
        onUndo={onUndo}
      />
    )

    await userEvent.setup().click(screen.getByRole('button', { name: 'Desfazer' }))

    expect(onUndo).toHaveBeenCalledWith({ kind: 'trash', trashId: 'T1' })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('organizing offers "Desfazer" too, with the old positions', async () => {
    const onUndo = vi.fn()
    const positions = [{ id: 'N1', position: { x: 1, y: 2 } }]
    render(
      <Toast
        toast={{ message: 'Notas organizadas', seq: 1, undo: { kind: 'layout', positions } }}
        onUndo={onUndo}
      />
    )

    await userEvent.setup().click(screen.getByRole('button', { name: 'Desfazer' }))

    expect(onUndo).toHaveBeenCalledWith({ kind: 'layout', positions })
  })

  it('a plain notice has no "Desfazer"', () => {
    render(<Toast toast={{ message: 'Copiado', seq: 1 }} onUndo={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })
})
