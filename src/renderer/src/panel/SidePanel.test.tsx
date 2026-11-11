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

describe('SidePanel tags, history and duplicate', () => {
  const tagHandlers = () => ({ onTagsChange: vi.fn(), onHistory: vi.fn(), onDuplicate: vi.fn() })

  it('a note without tags shows no tag row until the button is clicked', async () => {
    const { user } = setup({}, tagHandlers())
    expect(screen.queryByTestId('panel-tags')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Tags da nota' }))

    expect(screen.getByTestId('panel-tags')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Nova tag'))
  })

  it('a note with tags always shows them, and the row cannot be hidden', () => {
    setup({}, { ...tagHandlers(), tags: ['casa', 'urgente'] })
    expect(screen.getAllByTestId('tag-chip').map((c) => c.textContent)).toEqual([
      '#casa',
      '#urgente'
    ])
    expect(
      (screen.getByRole('button', { name: 'Tags da nota' }) as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('typing a tag sends the whole new list', async () => {
    const handlers = tagHandlers()
    const { user } = setup({}, { ...handlers, tags: ['casa'] })

    await user.type(screen.getByLabelText('Nova tag'), 'ideia{Enter}')

    expect(handlers.onTagsChange).toHaveBeenCalledExactlyOnceWith(['casa', 'ideia'])
  })

  it('suggests the tags already used in the folder', async () => {
    const { user } = setup({}, { ...tagHandlers(), tags: ['casa'], knownTags: ['casa', 'carro'] })

    await user.type(screen.getByLabelText('Nova tag'), 'c')

    expect(screen.getByTestId('tag-suggestions').textContent).toBe('#carro')
  })

  it('opens the version history and duplicates from the header', async () => {
    const handlers = tagHandlers()
    const { user } = setup({}, handlers)

    await user.click(screen.getByRole('button', { name: 'Histórico de versões' }))
    await user.click(screen.getByRole('button', { name: 'Duplicar nota' }))

    expect(handlers.onHistory).toHaveBeenCalledTimes(1)
    expect(handlers.onDuplicate).toHaveBeenCalledTimes(1)
  })

  it('without those handlers the header has no such buttons (review reader, old callers)', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Tags da nota' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Histórico de versões' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Duplicar nota' })).toBeNull()
  })

  it('editing tags does not touch the text of the note', async () => {
    const handlers = tagHandlers()
    const { user, onChange } = setup({}, { ...handlers, tags: ['casa'] })

    await user.click(screen.getByRole('button', { name: 'Remover a tag casa' }))

    expect(handlers.onTagsChange).toHaveBeenCalledExactlyOnceWith([])
    expect(onChange).not.toHaveBeenCalled()
  })
})
