// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditorComponent } from '../panel/SidePanel'
import type { ReviewState } from '../store/study'
import { ReviewSession, type ReviewSessionProps } from './ReviewSession'

afterEach(cleanup)

const Reader: EditorComponent = ({ value }) => <pre data-testid="reader">{value}</pre>

const review = (over: Partial<ReviewState> = {}): ReviewState => ({
  current: {
    noteId: 'N1',
    text: 'Profase, metáfase, anáfase, telófase.',
    preview: [
      { rating: 1, label: '10 min' },
      { rating: 2, label: '1 d' },
      { rating: 3, label: '3 d' },
      { rating: 4, label: '8 d' }
    ],
    badge: { status: 'due', phase: 'review', due: '', overdueDays: 0, changed: false, nextIn: null }
  },
  revealed: false,
  remaining: 12,
  done: 3,
  shownAt: 0,
  ...over
})

function setup(over: Partial<ReviewSessionProps> = {}) {
  const handlers = {
    onReveal: vi.fn(),
    onAnswer: vi.fn(),
    onUndo: vi.fn(),
    onBury: vi.fn(),
    onSuspend: vi.fn(),
    onEdit: vi.fn(),
    onCopy: vi.fn(),
    onClose: vi.fn()
  }
  render(
    <ReviewSession
      review={review()}
      title="Fases da mitose"
      Reader={Reader}
      {...handlers}
      {...over}
    />
  )
  return { ...handlers, user: userEvent.setup() }
}

describe('ReviewSession', () => {
  it('shows only the front (title) and the progress', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Fases da mitose' })).toBeTruthy()
    expect(screen.queryByTestId('reader')).toBeNull()
    expect(screen.getByTestId('review-progress').textContent).toBe('3 revisadas · faltam 12')
  })

  it('Space or the button reveals the answer', async () => {
    const h = setup()
    await h.user.keyboard(' ')
    await h.user.click(screen.getByRole('button', { name: /mostrar resposta/i }))
    expect(h.onReveal).toHaveBeenCalledTimes(2)
  })

  it('revealed: shows the content and the four answers with the next interval', () => {
    setup({ review: review({ revealed: true }) })
    expect(screen.getByTestId('reader').textContent).toContain('Profase')
    expect(
      screen
        .getAllByRole('button', { name: /^(Errei|Difícil|Bom|Fácil)/ })
        .map((b) => b.textContent)
    ).toEqual(['Errei10 min', 'Difícil1 d', 'Bom3 d', 'Fácil8 d'])
  })

  it('keys 1–4 answer only after revealing', async () => {
    const h = setup()
    await h.user.keyboard('3')
    expect(h.onAnswer).not.toHaveBeenCalled()
    cleanup()

    const r = setup({ review: review({ revealed: true }) })
    await r.user.keyboard('3')
    await r.user.click(screen.getByRole('button', { name: /^Fácil/ }))
    expect(r.onAnswer.mock.calls.map(([x]) => x)).toEqual([3, 4])
  })

  it('Ctrl+Z undoes, Esc ends the session', async () => {
    const h = setup()
    await h.user.keyboard('{Control>}z{/Control}')
    await h.user.keyboard('{Escape}')
    expect(h.onUndo).toHaveBeenCalledOnce()
    expect(h.onClose).toHaveBeenCalledOnce()
  })

  it('side actions: postpone, pause, edit, copy', async () => {
    const h = setup()
    await h.user.click(screen.getByRole('button', { name: /adiar/i }))
    await h.user.click(screen.getByRole('button', { name: /pausar/i }))
    await h.user.click(screen.getByRole('button', { name: /editar/i }))
    await h.user.click(screen.getByRole('button', { name: /copiar/i }))
    expect([h.onBury, h.onSuspend, h.onEdit, h.onCopy].map((f) => f.mock.calls.length)).toEqual([
      1, 1, 1, 1
    ])
  })

  it('warns when the note changed since the last review', () => {
    setup({
      review: review({
        current: {
          ...review().current!,
          badge: {
            status: 'due',
            phase: 'review',
            due: '',
            overdueDays: 0,
            changed: true,
            nextIn: null
          }
        }
      })
    })
    expect(screen.getByText(/mudou desde a última revisão/i)).toBeTruthy()
  })

  it('end of the queue: says it and offers to close', async () => {
    const h = setup({ review: review({ current: null, remaining: 0, done: 15 }) })
    expect(screen.getByText(/tudo revisado por agora/i)).toBeTruthy()
    expect(screen.getByText(/15 revisões/)).toBeTruthy()
    await h.user.click(screen.getByRole('button', { name: /voltar/i }))
    expect(h.onClose).toHaveBeenCalledOnce()
  })
})
