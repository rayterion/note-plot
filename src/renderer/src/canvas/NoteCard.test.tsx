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
    expect(card.textContent).toBe('Prompt de revisão')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('the color fills the card and the icon is shown', () => {
    far({ color: 'azul', icon: 'estrela' })
    const card = screen.getByTestId('note-card')
    expect(card.dataset.color).toBe('azul')
    expect(card.style.getPropertyValue('--note-color')).toBe('#4a8fe0')
    expect(card.querySelector('[data-icon="estrela"]')).not.toBeNull()
  })

  it('an untitled note says so', () => {
    far({ title: '' })
    expect(screen.getByTestId('note-card').textContent).toBe('Sem título')
  })

  it('double click asks to come closer and open', async () => {
    const { user, onOpen } = far()
    await user.dblClick(screen.getByTestId('note-card'))
    expect(onOpen).toHaveBeenCalledOnce()
  })
})
