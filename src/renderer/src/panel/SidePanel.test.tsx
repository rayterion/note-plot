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

describe('SidePanel — Visual and Texto', () => {
  const RICH = '# Receita\n\n- [ ] farinha\n- [x] ovos\n\nÁrea: $\\pi r^2$'
  const pressed = (name: string) =>
    screen.getByRole('button', { name }).getAttribute('aria-pressed')

  it('a note with formatting opens formatted, read-only', () => {
    setup({ text: RICH })
    const visual = screen.getByTestId('panel-visual')
    expect(visual.querySelector('h1')?.textContent).toBe('Receita')
    expect(visual.querySelector('[data-testid="math"] .katex')).not.toBeNull()
    expect(screen.queryByLabelText('editor')).toBeNull()
    expect(pressed('Visual')).toBe('true')
    expect(pressed('Texto')).toBe('false')
  })

  it('a plain-text note opens in the editor, as always', () => {
    setup({ text: 'só texto\nem duas linhas, R$ 5 e #tag' })
    expect(screen.getByLabelText('editor')).toBeTruthy()
    expect(screen.queryByTestId('panel-visual')).toBeNull()
    expect(pressed('Texto')).toBe('true')
  })

  it('a new note opens in the editor even if it already has formatting', () => {
    setup({ text: RICH, focusTitle: true })
    expect(screen.getByLabelText('editor')).toBeTruthy()
  })

  it('"Texto" shows the raw file to edit, and "Visual" comes back with what was typed', async () => {
    const { user } = setup({ text: RICH })

    await user.click(screen.getByRole('button', { name: 'Texto' }))

    expect((screen.getByLabelText('editor') as HTMLTextAreaElement).value).toBe(RICH)
    expect(screen.queryByTestId('panel-visual')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Visual' }))
    expect(screen.getByTestId('panel-visual').querySelector('h1')).not.toBeNull()
  })

  it('Ctrl+E switches both ways', async () => {
    const { user } = setup({ text: RICH })

    await user.keyboard('{Control>}e{/Control}')
    expect(screen.getByLabelText('editor')).toBeTruthy()

    await user.keyboard('{Control>}e{/Control}')
    expect(screen.getByTestId('panel-visual')).toBeTruthy()
  })

  it('typing markup in the editor does not flip the view under the cursor', () => {
    const base = {
      noteId: 'N1',
      baseHash: 'h',
      status: 'dirty' as const,
      revision: 1,
      focusTitle: false
    }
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
    const props = {
      title: 'T',
      icon: null,
      color: null,
      maximized: false,
      highlightDate: null,
      today: '2026-11-04',
      Editor: FakeEditor,
      ...handlers
    }
    const { rerender } = render(<SidePanel panel={{ ...base, text: 'texto simples' }} {...props} />)
    expect(screen.getByLabelText('editor')).toBeTruthy()

    rerender(<SidePanel panel={{ ...base, text: '# agora com título' }} {...props} />)

    expect(screen.getByLabelText('editor')).toBeTruthy()
    expect(screen.queryByTestId('panel-visual')).toBeNull()
  })

  it('waits for the text to arrive before choosing the view', () => {
    const { rerenderWith } = setupLoading()
    expect(screen.queryByTestId('panel-visual')).toBeNull()
    expect(screen.queryByLabelText('editor')).toBeNull()

    rerenderWith({ text: RICH, status: 'saved' })

    expect(screen.getByTestId('panel-visual')).toBeTruthy()
  })

  it('ticking a task in the formatted view asks to toggle it in the file', async () => {
    const onToggleTask = vi.fn()
    const { user } = setup({ text: RICH }, { onToggleTask })

    await user.click(screen.getByRole('checkbox', { name: 'ovos' }))

    expect(onToggleTask).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('a formatted note that became empty explains how to write', async () => {
    const { user } = setup({ text: '' })
    await user.click(screen.getByRole('button', { name: 'Visual' }))
    expect(screen.getByTestId('panel-visual').textContent).toMatch(/Nota vazia/)
  })

  it('the word count and the save state are the same in both views', async () => {
    const { user } = setup({ text: RICH, status: 'saved' })
    const words = screen.getByTestId('panel-words').textContent
    await user.click(screen.getByRole('button', { name: 'Texto' }))
    expect(screen.getByTestId('panel-words').textContent).toBe(words)
    expect(screen.getByTestId('panel-status').textContent).toBe('Salvo')
  })

  it('a conflict is still shown above the formatted view', () => {
    setup({ text: RICH, status: 'conflict', conflict: { text: 'outro', hash: 'x' } })
    expect(screen.getByRole('alert').textContent).toMatch(/mudou fora do app/)
    expect(screen.getByTestId('panel-visual')).toBeTruthy()
  })

  /** Painel ainda carregando; `rerenderWith` entrega o texto, como o store faz. */
  function setupLoading() {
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
    const base: PanelState = {
      noteId: 'N1',
      text: '',
      baseHash: '',
      status: 'loading',
      revision: 1,
      focusTitle: false
    }
    const view = (panel: PanelState) => (
      <SidePanel
        panel={panel}
        title="T"
        icon={null}
        color={null}
        maximized={false}
        highlightDate={null}
        today="2026-11-04"
        Editor={FakeEditor}
        {...handlers}
      />
    )
    const { rerender } = render(view(base))
    return { rerenderWith: (over: Partial<PanelState>) => rerender(view({ ...base, ...over })) }
  }
})
