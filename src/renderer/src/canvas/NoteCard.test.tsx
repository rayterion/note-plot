// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NoteCard } from './NoteCard'

afterEach(cleanup)

describe('NoteCard', () => {
  it('shows the title and the body', () => {
    render(<NoteCard title="Compras" text={'Compras\nleite\npão'} onSave={vi.fn()} />)

    expect(screen.getByText('Compras')).toBeTruthy()
    expect(screen.getByTestId('note-body').textContent).toBe('leite\npão')
  })

  it('shows a placeholder for an untitled note', () => {
    render(<NoteCard title="" text="" onSave={vi.fn()} />)
    expect(screen.getByText('Sem título')).toBeTruthy()
  })

  it('opens an editor with the full text on double click', async () => {
    const user = userEvent.setup()
    render(<NoteCard title="A" text={'A\nb'} onSave={vi.fn()} />)

    await user.dblClick(screen.getByTestId('note-card'))

    const editor = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(editor.value).toBe('A\nb')
    expect(document.activeElement).toBe(editor)
  })

  it('keeps canvas gestures out of the editor', async () => {
    const user = userEvent.setup()
    render(<NoteCard title="A" text="A" onSave={vi.fn()} />)

    await user.dblClick(screen.getByTestId('note-card'))

    expect(screen.getByRole('textbox').className).toMatch(/nodrag/)
    expect(screen.getByRole('textbox').className).toMatch(/nowheel/)
  })

  it('saves the edited text on blur and closes the editor', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<NoteCard title="A" text="A" onSave={onSave} />)

    await user.dblClick(screen.getByTestId('note-card'))
    await user.type(screen.getByRole('textbox'), ' mais')
    await user.tab()

    expect(onSave).toHaveBeenCalledWith('A mais')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('Escape also saves, so nothing typed is lost', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<NoteCard title="A" text="A" onSave={onSave} />)

    await user.dblClick(screen.getByTestId('note-card'))
    await user.type(screen.getByRole('textbox'), '!{Escape}')

    expect(onSave).toHaveBeenCalledWith('A!')
  })

  it('accepts multi-line text', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<NoteCard title="" text="" onSave={onSave} />)

    await user.dblClick(screen.getByTestId('note-card'))
    await user.type(screen.getByRole('textbox'), 'Título{Enter}corpo')
    await user.tab()

    expect(onSave).toHaveBeenCalledWith('Título\ncorpo')
  })

  it('opens straight in the editor when just created', () => {
    render(<NoteCard title="" text="" onSave={vi.fn()} startEditing />)
    expect(document.activeElement).toBe(screen.getByRole('textbox'))
  })
})
