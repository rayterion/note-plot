// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyStats } from '../store/testing'
import { StudyDashboard } from './StudyDashboard'

afterEach(cleanup)

const stats = emptyStats({
  overdue: 40,
  dueToday: 5,
  today: 92,
  new: 47,
  suspended: 2,
  total: 120,
  streak: 6,
  forecast: [
    { day: '2026-11-10', count: 45 },
    { day: '2026-11-11', count: 3 },
    { day: '2026-11-12', count: 0 },
    { day: '2026-11-13', count: 8 },
    { day: '2026-11-14', count: 1 },
    { day: '2026-11-15', count: 0 },
    { day: '2026-11-16', count: 2 }
  ]
})

function setup(over: Partial<Parameters<typeof StudyDashboard>[0]> = {}) {
  const props = {
    stats,
    banner: null,
    onReview: vi.fn(),
    onDismissBanner: vi.fn(),
    onSettings: vi.fn(),
    inkEnabled: true,
    onToggleInk: vi.fn(),
    timer: { enabled: true, seconds: 30 },
    onTimerChange: vi.fn(),
    fading: 0,
    onShowFading: vi.fn(),
    ...over
  }
  render(<StudyDashboard {...props} />)
  return { ...props, user: userEvent.setup() }
}

describe('StudyDashboard', () => {
  it('shows what is pending: overdue, today and new', () => {
    setup()
    expect(screen.getByTestId('study-overdue').textContent).toContain('40')
    expect(screen.getByTestId('study-today').textContent).toContain('92')
    expect(screen.getByTestId('study-new').textContent).toContain('47')
    expect(screen.getByText(/6 dias seguidos/)).toBeTruthy()
  })

  it('"Revisar agora" shows the total pending and starts the session', async () => {
    const h = setup()
    const button = screen.getByRole('button', { name: /revisar agora \(92\)/i })
    await h.user.click(button)
    expect(h.onReview).toHaveBeenCalledOnce()
  })

  it('with sections chosen, the button promises what those sections have', () => {
    setup({ sectionPending: 7 })
    expect(screen.getByRole('button', { name: /revisar agora \(7\)/i })).toBeTruthy()
  })

  it('chosen sections with nothing to review: the button is disabled', () => {
    setup({ sectionPending: 0 })
    expect(
      (screen.getByRole('button', { name: /revisar agora/i }) as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('shows the section picker it is given, above the button', () => {
    setup({ sections: <div data-testid="picker" /> })
    const picker = screen.getByTestId('picker')
    const button = screen.getByRole('button', { name: /revisar agora/i })
    expect(picker.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('nothing pending: the button is disabled', () => {
    setup({ stats: emptyStats({ total: 3 }) })
    expect(
      (screen.getByRole('button', { name: /revisar agora/i }) as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('shows the 7-day forecast', () => {
    setup()
    expect(screen.getAllByTestId('forecast-day')).toHaveLength(7)
    expect(screen.getAllByTestId('forecast-day')[0]!.getAttribute('title')).toMatch(/45/)
  })

  it('the away banner tells how long and how much is pending', async () => {
    const h = setup({ banner: { daysAway: 12, pending: 87, overdue: 40, new: 47 } })
    expect(screen.getByRole('status').textContent).toBe(
      'Você ficou 12 dias sem revisar: 87 pendentes (40 atrasadas, 47 novas).'
    )
    await h.user.click(screen.getByRole('button', { name: /dispensar/i }))
    expect(h.onDismissBanner).toHaveBeenCalledOnce()
  })

  it('opens the study settings', async () => {
    const { user, onSettings } = setup()
    await user.click(screen.getByRole('button', { name: /configurações de estudo/i }))
    expect(onSettings).toHaveBeenCalledOnce()
  })
})

describe('ink toggle', () => {
  it('shows whether the ink is on and switches it', async () => {
    const { user, onToggleInk } = setup({ inkEnabled: true })
    const toggle = screen.getByRole('checkbox', { name: /tinta da memória/i })
    expect((toggle as HTMLInputElement).checked).toBe(true)

    await user.click(toggle)

    expect(onToggleInk).toHaveBeenCalledWith(false)
  })

  it('off, it turns on', async () => {
    const { user, onToggleInk } = setup({ inkEnabled: false })
    const toggle = screen.getByRole('checkbox', { name: /tinta da memória/i })
    expect((toggle as HTMLInputElement).checked).toBe(false)
    await user.click(toggle)
    expect(onToggleInk).toHaveBeenCalledWith(true)
  })
})

describe('fading cards', () => {
  it('counts the cards fading away and shows them on click', async () => {
    const { user, onShowFading } = setup({ fading: 3 })
    await user.click(screen.getByRole('button', { name: /3 apagando/i }))
    expect(onShowFading).toHaveBeenCalled()
  })

  it('one card reads in the singular too', () => {
    setup({ fading: 1 })
    expect(screen.getByRole('button', { name: /1 apagando/i })).toBeTruthy()
  })

  it('nothing fading, nothing to show', () => {
    setup({ fading: 0 })
    expect(screen.queryByRole('button', { name: /apagando/i })).toBeNull()
  })

  it('with the ink off there is no count: the map is not kept up to date', () => {
    setup({ fading: 3, inkEnabled: false })
    expect(screen.queryByRole('button', { name: /apagando/i })).toBeNull()
  })
})

describe('"para hoje" agrees with the badges', () => {
  it('new cards that enter today count as today (the badge says "Nova · revisar hoje")', () => {
    setup({ stats: emptyStats({ new: 3, today: 3, total: 3 }) })
    expect(screen.getByTestId('study-today').textContent).toContain('3')
    expect(screen.getByRole('button', { name: /revisar agora \(3\)/i })).toBeTruthy()
  })

  it('explains what the number includes', () => {
    setup()
    expect(screen.getByTestId('study-today').getAttribute('title')).toMatch(/novas/i)
  })

  it('with a daily limit, the button promises only what the session will show', () => {
    setup({ stats: emptyStats({ new: 30, today: 10, total: 30 }) })
    expect(screen.getByRole('button', { name: /revisar agora \(10\)/i })).toBeTruthy()
  })
})

describe('review timer controls', () => {
  const seconds = () =>
    screen.getByRole('textbox', { name: /segundos por card/i }) as HTMLInputElement
  const toggle = () =>
    screen.getByRole('checkbox', { name: /cronômetro por card/i }) as HTMLInputElement

  it('shows the current setting', () => {
    setup({ timer: { enabled: true, seconds: 45 } })
    expect(toggle().checked).toBe(true)
    expect(seconds().value).toBe('45')
    expect(seconds().disabled).toBe(false)
  })

  it('switches the timer off and on, keeping the seconds', async () => {
    const on = setup({ timer: { enabled: true, seconds: 45 } })
    await on.user.click(toggle())
    expect(on.onTimerChange).toHaveBeenCalledWith({ enabled: false, seconds: 45 })
    cleanup()
    const off = setup({ timer: { enabled: false, seconds: 45 } })
    expect(seconds().disabled).toBe(true)
    await off.user.click(toggle())
    expect(off.onTimerChange).toHaveBeenCalledWith({ enabled: true, seconds: 45 })
  })

  it('a valid number of seconds is saved', async () => {
    const h = setup()
    await h.user.clear(seconds())
    await h.user.type(seconds(), '90')
    expect(h.onTimerChange).toHaveBeenLastCalledWith({ enabled: true, seconds: 90 })
    expect(seconds().getAttribute('aria-invalid')).toBe('false')
  })

  it('an invalid number is flagged and not saved', async () => {
    const h = setup()
    await h.user.clear(seconds())
    expect(seconds().getAttribute('aria-invalid')).toBe('true')
    await h.user.type(seconds(), '0')
    expect(seconds().getAttribute('aria-invalid')).toBe('true')
    await h.user.clear(seconds())
    await h.user.type(seconds(), 'abc')
    expect(seconds().getAttribute('aria-invalid')).toBe('true')
    expect(h.onTimerChange).not.toHaveBeenCalled()
  })

  it('leaving an invalid field puts back the saved value', async () => {
    const h = setup({ timer: { enabled: true, seconds: 30 } })
    await h.user.clear(seconds())
    await h.user.tab()
    expect(seconds().value).toBe('30')
    expect(seconds().getAttribute('aria-invalid')).toBe('false')
  })
})

describe('StudyDashboard progress of the day', () => {
  const today = (done: number, left: number) =>
    emptyStats({
      today: left,
      reviewsByDay: [
        { day: '2026-11-09', count: 30 },
        { day: '2026-11-10', count: done }
      ]
    })

  it('counts what was reviewed today against what is left, not other days', () => {
    setup({ stats: today(6, 18) })
    expect(screen.getByRole('img', { name: '6 de 24 revisões de hoje' })).toBeTruthy()
  })

  it('before the first review of the folder there is nothing done', () => {
    setup({ stats: emptyStats({ today: 5 }) })
    expect(screen.getByRole('img', { name: '0 de 5 revisões de hoje' })).toBeTruthy()
  })

  it('a day already finished is a full ring', () => {
    setup({ stats: today(8, 0) })
    expect(screen.getByRole('img', { name: '8 de 8 revisões de hoje' })).toBeTruthy()
  })
})
