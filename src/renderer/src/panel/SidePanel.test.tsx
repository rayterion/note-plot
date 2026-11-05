// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PanelState } from '../store/panel'
import { SidePanel, type EditorComponent, type SidePanelProps } from './SidePanel'

afterEach(cleanup)

// Editor de mentira: o CodeMirror real é coberto pelos testes e2e.
const FakeEditor: EditorComponent = ({ value, onChange }) => (
  <textarea aria-label="editor" value={value} onChange={(e) => onChange(e.target.value)} />
)

function setup(panel: Partial<PanelState> = {}, over: Partial<SidePanelProps> = {}) {
  const handlers = {
    onChange: vi.fn(),
    onSave: vi.fn(),
    onClose: vi.fn(),
    onCopy: vi.fn(),
    onResolve: vi.fn(),
    onToggleMaximize: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onHighlightChange: vi.fn(),
    onHighlightDismiss: vi.fn()
  }
  render(
    <SidePanel
      panel={{
        noteId: 'N1',
        text: 'um dois três quatro',
        baseHash: 'h',
        status: 'saved',
        revision: 1,
        focusTitle: false,
        ...panel
      }}
      title="Título"
      icon="prompt"
      color={null}
      maximized={false}
      highlightDate={null}
      today="2026-11-04"
      Editor={FakeEditor}
      {...handlers}
      {...over}
    />
  )
  return { ...handlers, user: userEvent.setup() }
}

describe('SidePanel highlight', () => {
  const dateField = () => screen.queryByLabelText<HTMLInputElement>('Data de destaque')

  it('keeps the editor big: no date, no highlight row', () => {
    setup()
    expect(screen.queryByTestId('panel-highlight')).toBeNull()
  })

  it('the calendar button opens the date field', async () => {
    const { user, onHighlightChange } = setup()

    await user.click(screen.getByRole('button', { name: 'Data de destaque da nota' }))
    fireEvent.change(dateField()!, { target: { value: '2026-11-10' } })

    expect(onHighlightChange).toHaveBeenCalledWith('2026-11-10')
  })

  it('a note waiting for its day shows the date, with no dismiss', () => {
    setup({}, { highlightDate: '2026-11-10' })

    expect(dateField()!.value).toBe('2026-11-10')
    expect(screen.queryByRole('button', { name: 'Dispensar' })).toBeNull()
    expect(screen.getByTestId('panel-highlight').dataset.active).toBeUndefined()
  })

  it('a highlighted note says so and can be dismissed', async () => {
    const { user, onHighlightDismiss } = setup({}, { highlightDate: '2026-11-01' })

    expect(screen.getByTestId('panel-highlight').textContent).toContain('01/11/2026')
    expect(screen.getByTestId('panel-highlight').dataset.active).toBe('true')
    await user.click(screen.getByRole('button', { name: 'Dispensar' }))

    expect(onHighlightDismiss).toHaveBeenCalledOnce()
  })

  it('a highlighted note offers only "Dispensar", which can be undone', () => {
    setup({}, { highlightDate: '2026-11-01' })
    expect(screen.queryByRole('button', { name: 'Remover data' })).toBeNull()
  })
})

describe('SidePanel', () => {
  it('shows the title (from the metadata) in an editable field, and the live word count', () => {
    setup()
    expect((screen.getByRole('textbox', { name: 'Título' }) as HTMLInputElement).value).toBe(
      'Título'
    )
    expect(screen.getByTestId('panel-words').textContent).toBe('4 palavras')
  })

  it('renames on Enter and on blur, trimmed; Escape restores', async () => {
    const h = setup()
    const input = screen.getByRole('textbox', { name: 'Título' })

    await h.user.clear(input)
    await h.user.type(input, '  Novo nome {Enter}')
    expect(h.onRename).toHaveBeenLastCalledWith('Novo nome')

    await h.user.type(input, 'xyz{Escape}')
    expect((input as HTMLInputElement).value).toBe('Título')
  })

  it('a new note starts with the cursor in the title, and tells the editor not to take focus', () => {
    const seen: boolean[] = []
    const Spy: EditorComponent = (p) => {
      seen.push(p.autoFocus)
      return <FakeEditor {...p} />
    }
    setup({ focusTitle: true }, { Editor: Spy })
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Título' }))
    expect(seen.at(-1)).toBe(false)
  })

  it('an existing note lets the editor take focus', () => {
    const seen: boolean[] = []
    const Spy: EditorComponent = (p) => {
      seen.push(p.autoFocus)
      return <FakeEditor {...p} />
    }
    setup({}, { Editor: Spy })
    expect(seen.at(-1)).toBe(true)
  })

  it.each([
    ['saved', 'Salvo'],
    ['dirty', 'Não salvo'],
    ['saving', 'Salvando…'],
    ['error', 'Erro ao salvar'],
    ['loading', 'Abrindo…']
  ] as const)('status %s reads "%s"', (status, label) => {
    setup({ status })
    expect(screen.getByTestId('panel-status').textContent).toBe(label)
  })

  it('forwards typing to onChange', async () => {
    const { user, onChange } = setup()
    await user.type(screen.getByLabelText('editor'), '!')
    expect(onChange).toHaveBeenCalledWith('um dois três quatro!')
  })

  it('header has a delete button', async () => {
    const h = setup()
    await h.user.click(screen.getByRole('button', { name: 'Excluir nota' }))
    expect(h.onDelete).toHaveBeenCalledOnce()
  })

  it('header buttons: copy, maximize, close', async () => {
    const h = setup()
    await h.user.click(screen.getByRole('button', { name: /copiar/i }))
    await h.user.click(screen.getByRole('button', { name: /maximizar/i }))
    await h.user.click(screen.getByRole('button', { name: /fechar/i }))
    expect(h.onCopy).toHaveBeenCalledOnce()
    expect(h.onToggleMaximize).toHaveBeenCalledOnce()
    expect(h.onClose).toHaveBeenCalledOnce()
  })

  it('a conflict shows the three choices', async () => {
    const h = setup({ status: 'conflict', conflict: { text: 'outro', hash: 'h2' } })

    expect(screen.getByRole('alert').textContent).toMatch(/mudou fora do app/i)
    await h.user.click(screen.getByRole('button', { name: /usar a versão do disco/i }))
    await h.user.click(screen.getByRole('button', { name: /manter a minha/i }))
    await h.user.click(screen.getByRole('button', { name: /salvar a minha como cópia/i }))

    expect(h.onResolve.mock.calls.map(([c]) => c)).toEqual(['disk', 'mine', 'copy'])
  })

  it('a deleted file explains it and offers to recreate it with my text', async () => {
    const h = setup({ status: 'conflict', conflict: null })

    expect(screen.getByRole('alert').textContent).toMatch(/apagado/i)
    await h.user.click(screen.getByRole('button', { name: /recriar/i }))

    expect(h.onResolve).toHaveBeenCalledWith('mine')
  })

  it('no conflict bar normally', () => {
    setup()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
