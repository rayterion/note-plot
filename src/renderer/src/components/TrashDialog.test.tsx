// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TrashItem } from '../../../core/board'
import { TrashDialog } from './TrashDialog'

afterEach(cleanup)

const items: TrashItem[] = [
  {
    id: 'T2',
    kind: 'block',
    title: 'Casa',
    space: 'notes',
    deletedAt: '2026-11-03T13:05:00.000Z',
    noteCount: 3
  },
  {
    id: 'T1',
    kind: 'note',
    title: 'Verbos irregulares',
    space: 'study',
    deletedAt: '2026-11-01T09:00:00.000Z',
    noteCount: 0
  }
]

function setup(list: TrashItem[] = items) {
  const onRestore = vi.fn()
  const onEmpty = vi.fn()
  const onClose = vi.fn()
  render(<TrashDialog items={list} onRestore={onRestore} onEmpty={onEmpty} onClose={onClose} />)
  return { onRestore, onEmpty, onClose, user: userEvent.setup() }
}

describe('TrashDialog', () => {
  it('lists each item with its kind, the tab it was in and when it was deleted', () => {
    setup()
    const rows = screen.getAllByRole('listitem')

    expect(rows).toHaveLength(2)
    expect(rows[0]!.textContent).toContain('Casa')
    expect(rows[0]!.textContent).toContain('Categoria · 3 notas')
    expect(rows[1]!.textContent).toContain('Verbos irregulares')
    expect(rows[1]!.textContent).toContain('Nota · Estudos')
    expect(within(rows[1]!).getByText(/01\/11\/2026/)).toBeTruthy()
  })

  it('restores one item', async () => {
    const { user, onRestore } = setup()
    const row = screen.getAllByRole('listitem')[1]!

    await user.click(within(row).getByRole('button', { name: 'Restaurar' }))

    expect(onRestore).toHaveBeenCalledWith('T1')
  })

  it('emptying asks for confirmation first; cancel keeps everything', async () => {
    const { user, onEmpty } = setup()

    await user.click(screen.getByRole('button', { name: 'Esvaziar lixeira' }))
    expect(onEmpty).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/2 itens.*não dá para desfazer/i)

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(onEmpty).not.toHaveBeenCalled()
  })

  it('confirming empties the trash', async () => {
    const { user, onEmpty } = setup()

    await user.click(screen.getByRole('button', { name: 'Esvaziar lixeira' }))
    await user.click(screen.getByRole('button', { name: 'Apagar de vez' }))

    expect(onEmpty).toHaveBeenCalledOnce()
  })

  it('an empty trash says so and offers nothing to empty', () => {
    setup([])
    expect(screen.getByText('A lixeira está vazia.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Esvaziar lixeira' })).toBeNull()
  })

  it('an area says it is an area and which tab it was in', () => {
    setup([{ ...items[0]!, kind: 'area', title: 'Biologia', space: 'study', noteCount: 0 }])
    expect(screen.getByRole('listitem').textContent).toContain('Área · Estudos')
  })

  it('a category with one note uses the singular', () => {
    setup([{ ...items[0]!, noteCount: 1 }])
    expect(screen.getByRole('listitem').textContent).toContain('Categoria · 1 nota')
  })

  it('Esc and the close button close it; Esc first cancels a pending confirmation', async () => {
    const { user, onClose } = setup()

    await user.click(screen.getByRole('button', { name: 'Esvaziar lixeira' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()

    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
