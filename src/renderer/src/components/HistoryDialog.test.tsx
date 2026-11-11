// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HistoryState } from '../store/extras'
import { HistoryDialog, versionAge, versionWhen } from './HistoryDialog'

afterEach(cleanup)

const now = new Date(2026, 10, 10, 12, 0)
const at = (daysAgo: number, minutesAgo = 0) =>
  new Date(now.getTime() - daysAgo * 86_400_000 - minutesAgo * 60_000).toISOString()

const versions = [
  { id: 'v2', savedAt: at(0, 5) },
  { id: 'v1', savedAt: at(3) }
]

function setup(over: Partial<HistoryState> = {}) {
  const props = { onPick: vi.fn(), onRestore: vi.fn(), onClose: vi.fn() }
  const history: HistoryState = {
    noteId: 'N1',
    versions,
    selected: 'v2',
    text: 'uma versão antiga',
    ...over
  }
  render(<HistoryDialog history={history} title="Prompt" now={now} {...props} />)
  return { ...props, user: userEvent.setup() }
}

describe('versionAge and versionWhen', () => {
  it('says how long ago in the biggest unit that fits', () => {
    expect(versionAge(at(0, 0), now)).toBe('agora há pouco')
    expect(versionAge(at(0, 5), now)).toBe('há 5 min')
    expect(versionAge(at(0, 125), now)).toBe('há 2 h')
    expect(versionAge(at(1), now)).toBe('há 1 dia')
    expect(versionAge(at(40), now)).toBe('há 40 dias')
  })

  it('an unreadable date shows nothing instead of NaN', () => {
    expect(versionAge('x', now)).toBe('')
    expect(versionWhen('x')).toBe('')
  })

  it('formats the local date and time', () => {
    expect(versionWhen(new Date(2026, 0, 2, 3, 4).toISOString())).toBe('02/01/2026 03:04')
  })
})

describe('HistoryDialog', () => {
  it('lists the versions, newest first, with the selected one marked', () => {
    setup()
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items[0]).toContain('há 5 min')
    expect(items[1]).toContain('há 3 dias')
    expect(
      screen
        .getAllByRole('listitem')
        .map((li) => li.querySelector('button')?.getAttribute('aria-current'))
    ).toEqual(['true', 'false'])
  })

  it('shows the text of the selected version and its size', () => {
    setup()
    expect(screen.getByTestId('history-text').textContent).toBe('uma versão antiga')
    expect(screen.getByTestId('history-meta').textContent).toBe('3 palavras')
  })

  it('keeps line breaks and spaces of the text exactly as saved', () => {
    setup({ text: 'linha 1\n  linha 2\n' })
    expect(screen.getByTestId('history-text').textContent).toBe('linha 1\n  linha 2\n')
    expect(screen.getByTestId('history-text').tagName).toBe('PRE')
  })

  it('clicking another version asks for it', async () => {
    const { user, onPick } = setup()
    await user.click(screen.getAllByRole('listitem')[1]!.querySelector('button')!)
    expect(onPick).toHaveBeenCalledExactlyOnceWith('v1')
  })

  it('cannot restore while the version is still loading', () => {
    setup({ text: null })
    const button = screen.getByRole('button', { name: 'Restaurar esta versão' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Abrindo…')).toBeTruthy()
  })

  it('restores the version shown', async () => {
    const { user, onRestore } = setup()
    await user.click(screen.getByRole('button', { name: 'Restaurar esta versão' }))
    expect(onRestore).toHaveBeenCalledTimes(1)
  })

  it('without versions explains where they come from and offers nothing to restore', () => {
    setup({ versions: [], selected: null, text: null })
    expect(screen.getByText(/Ainda não há versões/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Restaurar esta versão' })).toBeNull()
  })

  it('closes with Esc, with the button and with a click outside, but not inside', async () => {
    const { user, onClose } = setup()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    await user.click(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('dialog').parentElement!)
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('the heading names the note', () => {
    setup()
    expect(screen.getByRole('heading').textContent).toBe('Histórico de versões · Prompt')
  })
})
