// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SearchResult } from '../../../core/search'
import { Highlighted, SearchBar } from './SearchBar'

afterEach(cleanup)

const result = (over: Partial<SearchResult>): SearchResult => ({
  noteId: 'N1',
  title: 'Trocar lâmpada',
  titleHighlights: [[7, 14]],
  snippet: 'da cozinha',
  snippetHighlights: [[3, 10]],
  categoryName: 'Casa',
  score: 1,
  match: 'text',
  ...over
})

function setup(props: Partial<Parameters<typeof SearchBar>[0]> = {}) {
  const handlers = { onQueryChange: vi.fn(), onPick: vi.fn(), onClear: vi.fn(), onCopy: vi.fn() }
  const utils = render(
    <SearchBar
      query=""
      results={null}
      warnings={[]}
      semantic={{ state: 'ready', count: 1 }}
      {...handlers}
      {...props}
    />
  )
  return { ...handlers, ...utils, user: userEvent.setup() }
}

describe('Highlighted', () => {
  it('wraps the ranges in <mark>', () => {
    const { container } = render(<Highlighted text="Trocar lâmpada" ranges={[[7, 14]]} />)
    expect(container.querySelector('mark')?.textContent).toBe('lâmpada')
    expect(container.textContent).toBe('Trocar lâmpada')
  })

  it('renders plain text without ranges', () => {
    const { container } = render(<Highlighted text="abc" ranges={[]} />)
    expect(container.querySelector('mark')).toBeNull()
  })
})

describe('SearchBar', () => {
  it('reports every keystroke', async () => {
    const { user, onQueryChange } = setup()

    await user.type(screen.getByRole('searchbox'), 'luz')

    expect(onQueryChange.mock.calls.map(([q]) => q)).toEqual(['l', 'u', 'z'])
  })

  it('lists results with title, highlighted snippet and category', () => {
    setup({ query: 'coz', results: [result({})] })

    const option = screen.getByRole('option')
    expect(option.textContent).toContain('Trocar lâmpada')
    expect(option.textContent).toContain('Casa')
    expect([...option.querySelectorAll('mark')].map((m) => m.textContent)).toEqual([
      'lâmpada',
      'cozinha'
    ])
  })

  it('labels notes without category', () => {
    setup({ query: 'x', results: [result({ categoryName: null })] })
    expect(screen.getByRole('option').textContent).toMatch(/sem categoria/i)
  })

  it('says when nothing was found', () => {
    setup({ query: 'xyz', results: [] })
    expect(screen.getByText(/nada encontrado/i)).toBeTruthy()
  })

  it('shows warnings', () => {
    setup({ query: 'data:x', results: [], warnings: ['Data inválida em data:x'] })
    expect(screen.getByText('Data inválida em data:x')).toBeTruthy()
  })

  it('clicking a result picks it', async () => {
    const { user, onPick } = setup({ query: 'x', results: [result({ noteId: 'N7' })] })

    await user.click(screen.getByRole('option'))

    expect(onPick).toHaveBeenCalledWith('N7')
  })

  it('arrows move the selection and Enter picks it', async () => {
    const { user, onPick } = setup({
      query: 'x',
      results: [result({ noteId: 'A' }), result({ noteId: 'B' }), result({ noteId: 'C' })]
    })
    await user.click(screen.getByRole('searchbox'))

    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{Enter}')

    expect(onPick).toHaveBeenCalledWith('B')
  })

  it('Enter picks the first result by default', async () => {
    const { user, onPick } = setup({ query: 'x', results: [result({ noteId: 'A' })] })
    await user.click(screen.getByRole('searchbox'))

    await user.keyboard('{Enter}')

    expect(onPick).toHaveBeenCalledWith('A')
  })

  it('Escape clears the search', async () => {
    const { user, onClear } = setup({ query: 'x', results: [] })
    await user.click(screen.getByRole('searchbox'))

    await user.keyboard('{Escape}')

    expect(onClear).toHaveBeenCalledOnce()
  })

  it('Ctrl+K focuses the search box from anywhere', async () => {
    const { user } = setup()

    await user.keyboard('{Control>}k{/Control}')

    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
  })

  it('shows the result count', () => {
    setup({ query: 'x', results: [result({ noteId: 'A' }), result({ noteId: 'B' })] })
    expect(screen.getByText(/2 notas/)).toBeTruthy()
  })
})

describe('SearchBar — meaning search', () => {
  it('labels results found only by meaning', () => {
    setup({
      query: 'x',
      results: [result({ noteId: 'A' }), result({ noteId: 'B', match: 'semantic' })]
    })
    const [text, meaning] = screen.getAllByRole('option')
    expect(text!.textContent).not.toMatch(/por significado/)
    expect(meaning!.textContent).toMatch(/por significado/)
  })

  it.each([
    [{ state: 'loading-model', progress: 0.42 } as const, /baixando.*42%/i],
    [{ state: 'indexing', done: 12, total: 40 } as const, /12\/40/],
    [{ state: 'unavailable', reason: 'sem rede' } as const, /indisponível.*sem rede/i]
  ])('shows the status %o', (semantic, text) => {
    setup({ semantic })
    expect(screen.getByTestId('semantic-status').textContent).toMatch(text)
  })

  it('shows nothing when meaning search is ready or idle', () => {
    setup({ semantic: { state: 'ready', count: 3 } })
    expect(screen.queryByTestId('semantic-status')).toBeNull()
  })
})

it('shows the full total when only part of the results is listed', () => {
  setup({ query: 'x', results: [result({ noteId: 'A' })], total: 340 })
  expect(screen.getByText(/340 notas \(mostrando 1\)/)).toBeTruthy()
})

it('Ctrl+Enter copies the chosen result without opening it', async () => {
  const { user, onCopy, onPick } = setup({
    query: 'x',
    results: [result({ noteId: 'A' }), result({ noteId: 'B' })]
  })
  await user.click(screen.getByRole('searchbox'))

  await user.keyboard('{ArrowDown}{Control>}{Enter}{/Control}')

  expect(onCopy).toHaveBeenCalledWith('B')
  expect(onPick).not.toHaveBeenCalled()
})

describe('actions in the palette', () => {
  const palette = () => {
    const note = vi.fn()
    const tidy = vi.fn()
    return {
      note,
      tidy,
      actions: [
        { id: 'note', label: 'Nova nota', keys: 'Ctrl+N', run: note },
        { id: 'tidy', label: 'Organizar tudo', keywords: 'arrumar grade', run: tidy }
      ]
    }
  }

  it('shows them all when the empty search gets the focus, and hides them after', async () => {
    const { actions } = palette()
    const { user } = setup({ actions })
    expect(screen.queryByRole('option')).toBeNull()
    await user.click(screen.getByRole('searchbox'))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Nova notaCtrl+N',
      'Organizar tudo'
    ])
    await user.tab()
    expect(screen.queryByRole('option')).toBeNull()
  })

  it('Enter on the empty search does nothing until something is chosen', async () => {
    const { actions, note, tidy } = palette()
    const { user } = setup({ actions })
    await user.click(screen.getByRole('searchbox'))
    await user.keyboard('{Enter}')
    expect(note).not.toHaveBeenCalled()
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(tidy).toHaveBeenCalledTimes(1)
  })

  it('notes come first, so Enter still opens a note', async () => {
    const { actions, note } = palette()
    const { user, onPick } = setup({ query: 'nota', results: [result({})], actions })
    await user.click(screen.getByRole('searchbox'))
    expect(screen.getAllByRole('option')).toHaveLength(2)
    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenCalledWith('N1')
    expect(note).not.toHaveBeenCalled()
  })

  it('finds an action without accents or by a similar word, and arrows reach it', async () => {
    const { actions, tidy } = palette()
    const { user, onClear } = setup({ query: 'arrumár', results: [result({})], actions })
    await user.click(screen.getByRole('searchbox'))
    await user.keyboard('{ArrowDown}{Enter}')
    expect(tidy).toHaveBeenCalledTimes(1)
    expect(onClear).toHaveBeenCalled()
  })

  it('Ctrl+Enter never runs an action', async () => {
    const { actions, note } = palette()
    const { user, onCopy } = setup({ query: 'nova', results: [], actions })
    await user.click(screen.getByRole('searchbox'))
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(note).not.toHaveBeenCalled()
    expect(onCopy).not.toHaveBeenCalled()
  })

  it('waits for the note search before Enter can run an action', async () => {
    const { actions, note } = palette()
    const { user } = setup({ query: 'nova', results: null, actions })
    await user.click(screen.getByRole('searchbox'))
    await user.keyboard('{Enter}')
    expect(note).not.toHaveBeenCalled()
  })
})
