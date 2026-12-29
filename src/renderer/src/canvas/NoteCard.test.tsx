// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FarNoteCard, NoteCard, type FarNoteCardProps, type NoteCardProps } from './NoteCard'

afterEach(cleanup)

function setup(over: Partial<NoteCardProps> = {}) {
  const props: NoteCardProps = {
    title: 'Lembrete',
    preview: 'comprar pão',
    long: false,
    words: 3,
    color: null,
    icon: null,
    onOpen: vi.fn(),
    onCopy: vi.fn(),
    ...over
  }
  render(<NoteCard {...props} />)
  return { ...props, user: userEvent.setup() }
}

describe('NoteCard highlight', () => {
  it('a note without an active highlight looks normal', () => {
    setup({ highlight: null })
    expect(screen.queryByTestId('note-highlight')).toBeNull()
    expect(screen.getByTestId('note-card').className).not.toContain('highlighted')
  })

  it('stands out and shows the day', () => {
    setup({ highlight: '2026-11-04', onDismissHighlight: vi.fn() })
    expect(screen.getByTestId('note-card').className).toContain('highlighted')
    expect(screen.getByTestId('note-highlight').textContent).toContain('04/11/2026')
  })

  it('comes before the text: a long preview cannot push it out of the card', () => {
    setup({ highlight: '2026-11-04', onDismissHighlight: vi.fn() })
    expect(screen.getByTestId('note-card').firstElementChild).toBe(
      screen.getByTestId('note-highlight')
    )
  })

  it('dismisses that note without opening it', async () => {
    const onDismissHighlight = vi.fn()
    const { user, onOpen } = setup({ highlight: '2026-11-04', onDismissHighlight })

    await user.dblClick(screen.getByRole('button', { name: 'Dispensar destaque' }))

    expect(onDismissHighlight).toHaveBeenCalled()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('also stands out when seen from far away', () => {
    render(<FarNoteCard title="Longe" color={null} icon={null} highlighted onOpen={vi.fn()} />)
    expect(screen.getByTestId('note-card').className).toContain('highlighted')
  })
})

describe('NoteCard', () => {
  it('shows title and preview of a short note', () => {
    setup()
    expect(screen.getByText('Lembrete')).toBeTruthy()
    expect(screen.getByTestId('note-body').textContent).toBe('comprar pão')
  })

  it('a long note shows only title and size, no body', () => {
    setup({ title: 'Prompt de revisão', preview: 'instruções…', long: true, words: 5231 })
    expect(screen.queryByTestId('note-body')).toBeNull()
    expect(screen.getByTestId('note-size').textContent).toBe('5.231 palavras')
  })

  it('shows a placeholder for an untitled note', () => {
    setup({ title: '', preview: '' })
    expect(screen.getByText('Sem título')).toBeTruthy()
  })

  it('has no inline editor any more: double click asks to open the note', async () => {
    const { user, onOpen } = setup()

    await user.dblClick(screen.getByTestId('note-card'))

    expect(onOpen).toHaveBeenCalledOnce()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('the copy button copies without opening', async () => {
    const { user, onCopy, onOpen } = setup()

    await user.click(screen.getByRole('button', { name: /copiar/i }))

    expect(onCopy).toHaveBeenCalledOnce()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('applies the note color and shows its icon', () => {
    setup({ color: 'azul', icon: 'prompt' })
    const card = screen.getByTestId('note-card')
    expect(card.dataset.color).toBe('azul')
    expect(card.querySelector('[data-icon="prompt"]')).not.toBeNull()
  })

  it('no color and no icon by default', () => {
    setup()
    const card = screen.getByTestId('note-card')
    expect(card.dataset.color).toBeUndefined()
    expect(card.querySelector('[data-icon]')).toBeNull()
  })

  it('a study card shows its badge', () => {
    setup({
      study: {
        status: 'overdue',
        phase: 'review',
        due: '',
        overdueDays: 2,
        changed: false,
        nextIn: null
      }
    })
    expect(screen.getByTestId('study-badge').textContent).toBe('Atrasada · 2 d')
    expect(screen.getByTestId('study-badge').dataset.status).toBe('overdue')
  })

  it('no badge outside Estudos', () => {
    setup()
    expect(screen.queryByTestId('study-badge')).toBeNull()
  })
})

describe('FarNoteCard (seen from far away)', () => {
  function far(over: Partial<FarNoteCardProps> = {}) {
    const props: FarNoteCardProps = {
      title: 'Prompt de revisão',
      color: null,
      icon: null,
      onOpen: vi.fn(),
      ...over
    }
    render(<FarNoteCard {...props} />)
    return { ...props, user: userEvent.setup() }
  }

  it('shows only the title, without preview or buttons', () => {
    far()
    const card = screen.getByTestId('note-card')
    expect(card.classList.contains('far')).toBe(true)
    expect(card.querySelector('.far-title')!.textContent).toBe('Prompt de revisão')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('the color fills the card and the icon is shown', () => {
    far({ color: 'azul', icon: 'estrela' })
    const card = screen.getByTestId('note-card')
    expect(card.dataset.color).toBe('azul')
    expect(card.style.getPropertyValue('--note-color')).toBe('var(--c-azul)')
    expect(card.querySelector('[data-icon="estrela"]')).not.toBeNull()
  })

  it('an untitled note says so', () => {
    far({ title: '' })
    expect(screen.getByTestId('note-card').querySelector('.far-title')!.textContent).toBe(
      'Sem título'
    )
  })

  it('a note without a color carries its block tint (the canvas decides if it shows)', () => {
    far({ tint: '#123456' })
    const card = screen.getByTestId('note-card')
    expect(card.dataset.tint).toBe('')
    expect(card.style.getPropertyValue('--note-tint')).toBe('#123456')
  })

  it('no tint, no tint attribute', () => {
    far({ tint: null })
    expect(screen.getByTestId('note-card').dataset.tint).toBeUndefined()
  })

  it('a map glyph: the icon when there is one', () => {
    far({ icon: 'cerebro' })
    const glyph = screen.getByTestId('note-card').querySelector('.far-glyph')!
    expect(glyph.getAttribute('aria-hidden')).toBe('true')
    expect(glyph.querySelector('[data-icon="cerebro"]')).not.toBeNull()
  })

  it('a map glyph: otherwise the first letter of the title, in capitals', () => {
    far({ title: '  ética e moral' })
    expect(screen.getByTestId('note-card').querySelector('.far-glyph')!.textContent).toBe('É')
  })

  it('a map glyph for an untitled note', () => {
    far({ title: '' })
    expect(screen.getByTestId('note-card').querySelector('.far-glyph')!.textContent).toBe('?')
  })

  it('double click asks to come closer and open', async () => {
    const { user, onOpen } = far()
    await user.dblClick(screen.getByTestId('note-card'))
    expect(onOpen).toHaveBeenCalledOnce()
  })
})

describe('NoteCard tags', () => {
  it('a note without tags shows no tag row', () => {
    setup()
    expect(screen.queryByTestId('note-tags')).toBeNull()
  })

  it('shows up to three tags and counts the rest', () => {
    setup({ tags: ['a', 'b', 'c', 'd', 'e'] })
    const row = screen.getByTestId('note-tags')
    expect([...row.querySelectorAll('.note-tag')].map((t) => t.textContent)).toEqual([
      '#a',
      '#b',
      '#c'
    ])
    expect(row.querySelector('.note-tag-more')?.textContent).toBe('+2')
    expect(row.querySelector('.note-tag-more')?.getAttribute('title')).toBe('d, e')
  })

  it('clicking a tag searches for it, without opening the note', async () => {
    const onTagClick = vi.fn()
    const { user, onOpen } = setup({ tags: ['casa'], onTagClick })

    await user.dblClick(screen.getByRole('button', { name: '#casa' }))

    expect(onTagClick).toHaveBeenCalledWith('casa')
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('come before the text: a long preview cannot push them out of the card', () => {
    setup({ tags: ['casa'], preview: 'linha\n'.repeat(40) })
    const card = screen.getByTestId('note-card')
    const order = [...card.children].map((c) => c.getAttribute('data-testid') ?? c.className)
    expect(order.indexOf('note-tags')).toBeLessThan(order.indexOf('note-body'))
  })

  it('the tag buttons do not start a drag of the card', () => {
    setup({ tags: ['casa'] })
    expect(screen.getByRole('button', { name: '#casa' }).className).toContain('nodrag')
  })
})

describe('NoteCard checklist', () => {
  const list = 'Mercado\n[ ] leite\n- [x] pão'

  it('a note without tasks keeps the plain preview', () => {
    setup({ preview: 'só texto [x] no meio' })
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.getByTestId('note-body').textContent).toBe('só texto [x] no meio')
  })

  it('draws a box per task, checked or not, and keeps the other lines as text', () => {
    setup({ preview: list })
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true'])
    expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual(['leite', 'pão'])
    expect(screen.getByTestId('note-body').textContent).toContain('leite')
    expect(screen.getByTestId('note-body').textContent).toContain('Mercado')
    // A marca crua não aparece: quem mostra o estado é a caixinha.
    expect(screen.getByTestId('note-body').textContent).not.toContain('[')
  })

  it('clicking a box toggles that task by its number in the text', async () => {
    const onToggleCheck = vi.fn()
    const { user } = setup({ preview: list, onToggleCheck })

    await user.click(screen.getByRole('checkbox', { name: 'pão' }))

    expect(onToggleCheck).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('a double click on a box does not open the note', async () => {
    const onToggleCheck = vi.fn()
    const { user, onOpen } = setup({ preview: list, onToggleCheck })

    await user.dblClick(screen.getByRole('checkbox', { name: 'leite' }))

    expect(onOpen).not.toHaveBeenCalled()
    expect(onToggleCheck).toHaveBeenCalledTimes(2)
  })

  it('a long note shows only the progress, next to its size', () => {
    setup({ long: true, words: 900, preview: list, checks: { done: 2, total: 7 } })
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.getByTestId('note-size').textContent).toBe('900 palavras · 2/7 tarefas')
  })

  it('one task is singular; no tasks, no progress', () => {
    setup({ long: true, words: 900, checks: { done: 0, total: 1 } })
    expect(screen.getByTestId('note-checks').textContent).toBe(' · 0/1 tarefa')
    cleanup()
    setup({ long: true, words: 900, checks: null })
    expect(screen.queryByTestId('note-checks')).toBeNull()
  })

  it('a double click on the text of a task opens the note, like the rest of the card', async () => {
    const onToggleCheck = vi.fn()
    const { user, onOpen } = setup({ preview: list, onToggleCheck })

    await user.dblClick(screen.getByText('leite'))

    expect(onOpen).toHaveBeenCalled()
    expect(onToggleCheck).not.toHaveBeenCalled()
  })

  it('a task without text still has a named box', () => {
    setup({ preview: '[ ]\n[x] feita' })
    expect(screen.getAllByRole('checkbox').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Tarefa',
      'feita'
    ])
  })

  it('the boxes do not start a drag of the card', () => {
    setup({ preview: list })
    for (const box of screen.getAllByRole('checkbox')) expect(box.className).toContain('nodrag')
  })
})

describe('NoteCard formatting', () => {
  it('draws the formatting of a short note instead of the markup', () => {
    setup({ preview: '## Lista\n- **um**\n- dois e $x^2$' })
    const body = screen.getByTestId('note-body')
    expect(body.querySelector('h2')?.textContent).toBe('Lista')
    expect(body.querySelectorAll('li')).toHaveLength(2)
    expect(body.querySelector('strong')?.textContent).toBe('um')
    expect(body.querySelector('.katex')).not.toBeNull()
    expect(body.textContent).not.toContain('**')
  })

  it('a formula in the title is drawn; an ordinary title is left alone', () => {
    setup({ title: 'Área: $\\pi r^2$' })
    expect(document.querySelector('.note-title .katex')).not.toBeNull()
    cleanup()
    setup({ title: 'Custa R$ 5' })
    expect(document.querySelector('.note-title')?.textContent).toBe('Custa R$ 5')
    expect(document.querySelector('.note-title .katex')).toBeNull()
  })

  it('a study card with a question shows only the front: the canvas does not give the answer away', () => {
    const study = {
      status: 'new' as const,
      phase: 'new' as const,
      due: '',
      overdueDays: 0,
      changed: false,
      nextIn: null
    }
    setup({ preview: 'Qual a capital?\n---\nParis', study })
    expect(screen.getByTestId('note-body').textContent).toBe('Qual a capital?')
    cleanup()

    setup({ preview: 'A capital é {{c1::Paris}}', study })
    expect(screen.getByTestId('note-body').textContent).toBe('A capital é …')
    expect(document.body.textContent).not.toContain('Paris')
  })

  it('the same text in the Notes tab is shown whole (there is nothing to hide there)', () => {
    setup({ preview: 'A capital é {{c1::Paris}}', study: null })
    expect(screen.getByTestId('note-body').textContent).toBe('A capital é Paris')
  })

  it('a plain study card (no question, no blanks) still shows its content', () => {
    setup({
      preview: 'prófase, metáfase',
      study: {
        status: 'new',
        phase: 'new',
        due: '',
        overdueDays: 0,
        changed: false,
        nextIn: null
      }
    })
    expect(screen.getByTestId('note-body').textContent).toBe('prófase, metáfase')
  })

  it('tasks on the front of a card with a question are read-only (their number would not match the file)', () => {
    const onToggleCheck = vi.fn()
    setup({
      preview: '- [ ] passo\n---\nresposta',
      onToggleCheck,
      study: {
        status: 'new',
        phase: 'new',
        due: '',
        overdueDays: 0,
        changed: false,
        nextIn: null
      }
    })
    expect((screen.getByRole('checkbox') as HTMLButtonElement).disabled).toBe(true)
  })
})
