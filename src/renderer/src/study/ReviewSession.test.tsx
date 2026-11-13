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
    expect(screen.getByTestId('review-answer').textContent).toContain('Profase')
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

describe('ReviewSession — sections', () => {
  it('shows the section picker it is given, on the card and on the end screen', () => {
    setup({ sections: <div data-testid="picker" /> })
    expect(screen.getByTestId('picker')).toBeTruthy()
    cleanup()
    setup({ review: review({ current: null }), sections: <div data-testid="picker" /> })
    expect(screen.getByTestId('picker')).toBeTruthy()
  })

  it('at the end of a review of some sections, it says others can be chosen', () => {
    setup({ review: review({ current: null, blockIds: ['BIO'] }) })
    expect(screen.getByText(/nada mais nestas seções/i)).toBeTruthy()
  })

  it('at the end of a review of every section, the usual message', () => {
    setup({ review: review({ current: null }) })
    expect(screen.getByRole('heading', { name: /tudo revisado/i })).toBeTruthy()
    expect(screen.queryByText(/nada mais nestas seções/i)).toBeNull()
  })
})

describe('ReviewSession — question and answer inside the note (--- and blanks)', () => {
  const card = (text: string, revealed = false) =>
    review({ current: { ...review().current!, text }, revealed })

  it('a plain note has no question under the title, and reveals the whole content', () => {
    setup({ review: card('explicação inteira', true) })
    expect(screen.queryByTestId('review-question')).toBeNull()
    expect(screen.getByTestId('review-answer').textContent).toBe('explicação inteira')
  })

  it('shows what comes before --- as the question, hiding the answer', () => {
    setup({ review: card('Qual a capital da França?\n---\nParis') })
    expect(screen.getByTestId('review-question').textContent).toBe('Qual a capital da França?')
    expect(screen.queryByTestId('reader')).toBeNull()
    expect(document.body.textContent).not.toContain('Paris')
  })

  it('after revealing, keeps the question and shows only the answer in the reader', () => {
    setup({ review: card('Qual a capital da França?\n---\nParis', true) })
    expect(screen.getByTestId('review-question').textContent).toBe('Qual a capital da França?')
    expect(screen.getByTestId('review-answer').textContent).toBe('Paris')
  })

  it('hides the blanks in front and fills them in when revealed, with no empty reader', () => {
    const text = 'A {{c1::mitocôndria}} produz {{c2::ATP::energia}}.'
    setup({ review: card(text) })
    // Lacuna escondida: reticências, ou a dica.
    expect(screen.getByTestId('review-question').textContent).toBe('A … produz energia.')
    expect(screen.getAllByTestId('blank')).toHaveLength(2)
    expect(document.body.textContent).not.toContain('mitocôndria')
    cleanup()

    setup({ review: card(text, true) })
    expect(screen.getByTestId('review-question').textContent).toBe('A mitocôndria produz ATP.')
    expect(screen.getAllByTestId('answer').map((a) => a.textContent)).toEqual([
      'mitocôndria',
      'ATP'
    ])
    expect(screen.queryByTestId('review-answer')).toBeNull()
    expect(screen.queryByTestId('reader')).toBeNull()
    // Sem verso para ler, as respostas continuam ali para dar a nota.
    expect(screen.getByRole('button', { name: /Bom/ })).toBeTruthy()
  })

  it('the question keeps its line breaks', () => {
    setup({ review: card('linha 1\nlinha 2\n---\nresposta') })
    const question = screen.getByTestId('review-question')
    expect(question.textContent).toBe('linha 1linha 2')
    expect(question.querySelectorAll('br')).toHaveLength(1)
  })

  it('an empty note still reveals an (empty) answer, as before', () => {
    setup({ review: card('', true) })
    expect(screen.getByTestId('review-answer').textContent).toBe('')
  })

  it('Space still reveals and the keys still answer on a card with a question', async () => {
    const h = setup({ review: card('P\n---\nR') })
    await h.user.keyboard(' ')
    expect(h.onReveal).toHaveBeenCalledOnce()
    cleanup()

    const revealed = setup({ review: card('P\n---\nR', true) })
    await revealed.user.keyboard('3')
    expect(revealed.onAnswer).toHaveBeenCalledWith(3)
  })
})

describe('ReviewSession — formatted card, with the raw text one click away', () => {
  const card = (text: string, revealed = false) =>
    review({ current: { ...review().current!, text }, revealed })
  const rich = '## Definição\n\nA área é $\\frac{b \\cdot h}{2}$.\n\n- **base**\n- altura'

  it('draws headings, lists and formulas in the answer instead of the markup', () => {
    setup({ review: card(rich, true) })
    const answer = screen.getByTestId('review-answer')
    expect(answer.querySelector('h2')?.textContent).toBe('Definição')
    expect(answer.querySelectorAll('li')).toHaveLength(2)
    expect(answer.querySelector('strong')?.textContent).toBe('base')
    expect(answer.querySelector('[data-testid="math"] .katex')).not.toBeNull()
    expect(answer.textContent).not.toContain('**')
    expect(answer.textContent).not.toContain('##')
  })

  it('"Texto" shows the raw file in the reader; "Visual" brings the card back', async () => {
    const h = setup({ review: card(rich, true) })

    await h.user.click(screen.getByRole('button', { name: /Texto/ }))

    expect(screen.getByTestId('reader').textContent).toBe(rich)
    expect(screen.queryByTestId('review-answer')).toBeNull()

    await h.user.click(screen.getByRole('button', { name: /Visual/ }))

    expect(screen.queryByTestId('reader')).toBeNull()
    expect(screen.getByTestId('review-answer')).toBeTruthy()
  })

  it('the raw view of the question still hides the blanks before revealing', async () => {
    const h = setup({ review: card('A {{c1::zebra}} tem listras\n---\nresposta') })

    await h.user.click(screen.getByRole('button', { name: /Texto/ }))

    expect(screen.getByTestId('review-question').tagName).toBe('PRE')
    expect(screen.getByTestId('review-question').textContent).toBe('A [...] tem listras')
    expect(document.body.textContent).not.toContain('zebra')
  })

  it('a formula in the title is drawn in the heading', () => {
    setup({ title: 'Derivada de $x^2$' })
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.querySelector('.katex')).not.toBeNull()
    expect(heading.textContent).toContain('Derivada de')
  })

  it('a broken formula shows its source, marked, and the rest of the card still renders', () => {
    setup({ review: card('antes $\\frac{1}{$ depois\n\n- item', true) })
    const answer = screen.getByTestId('review-answer')
    const error = screen.getByTestId('math-error')
    expect(error.textContent).toBe('$\\frac{1}{$')
    expect(error.getAttribute('title')).toMatch(/Fórmula inválida/)
    expect(answer.textContent).toContain('antes')
    expect(answer.querySelectorAll('li')).toHaveLength(1)
  })

  it('a formula hidden in a blank is not in the page before revealing', () => {
    setup({ review: card('A área é {{c1::$\\pi r^{2}$}}') })
    expect(screen.queryByTestId('math')).toBeNull()
    expect(document.body.innerHTML).not.toContain('pi r')
    cleanup()

    setup({ review: card('A área é {{c1::$\\pi r^{2}$}}', true) })
    expect(screen.getByTestId('answer').querySelector('.katex')).not.toBeNull()
  })

  it('tasks inside a card are shown but cannot be ticked during the review', () => {
    setup({ review: card('- [ ] passo um\n- [x] passo dois', true) })
    const boxes = screen.getAllByRole('checkbox') as HTMLButtonElement[]
    expect(boxes.map((b) => b.disabled)).toEqual([true, true])
    expect(boxes.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true'])
  })
})
