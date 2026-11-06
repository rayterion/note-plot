// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiStatus } from '../../../core/aiBridge'
import { AI_EXIT_MS, AiOverlay } from './AiOverlay'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const active = (over: Partial<Extract<AiStatus, { state: 'active' }>> = {}): AiStatus => ({
  state: 'active',
  agent: 'Claude',
  task: 'Organizar receitas',
  startedAt: '2026-11-06T12:00:00.000Z',
  actions: 0,
  ...over
})

const follow = { following: true, onToggleFollow: () => {} }

const overlay = () => screen.queryByTestId('ai-overlay')

describe('AiOverlay', () => {
  it('shows nothing in normal use', () => {
    render(<AiOverlay status={{ state: 'idle' }} touched={[]} onStop={vi.fn()} {...follow} />)
    expect(overlay()).toBeNull()
  })

  it('announces AI mode, with the agent and the task', () => {
    render(<AiOverlay status={active()} touched={[]} onStop={vi.fn()} {...follow} />)
    const sign = screen.getByRole('status')
    expect(sign.textContent).toContain('Modo IA')
    expect(sign.textContent).toContain('Claude')
    expect(sign.textContent).toContain('Organizar receitas')
  })

  it('counts the actions once there are any', () => {
    const { rerender } = render(
      <AiOverlay status={active()} touched={[]} onStop={vi.fn()} {...follow} />
    )
    expect(screen.getByRole('status').textContent).not.toContain('ação')

    rerender(
      <AiOverlay status={active({ actions: 1 })} touched={[]} onStop={vi.fn()} {...follow} />
    )
    expect(screen.getByRole('status').textContent).toContain('1 ação')

    rerender(
      <AiOverlay status={active({ actions: 12 })} touched={[]} onStop={vi.fn()} {...follow} />
    )
    expect(screen.getByRole('status').textContent).toContain('12 ações')
  })

  it('takes the colors of the AI that is running', () => {
    render(
      <AiOverlay status={active({ agent: 'ChatGPT' })} touched={[]} onStop={vi.fn()} {...follow} />
    )
    expect(overlay()!.dataset['agent']).toBe('openai')
    expect(overlay()!.style.getPropertyValue('--ai-1')).toMatch(/^#/)
  })

  it('never takes clicks from the app, except on the stop button', async () => {
    const onStop = vi.fn()
    render(<AiOverlay status={active()} touched={[]} onStop={onStop} {...follow} />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Encerrar' }))

    expect(onStop).toHaveBeenCalledOnce()
  })

  it('the follow button shows its state and toggles', async () => {
    const onToggleFollow = vi.fn()
    const { rerender } = render(
      <AiOverlay
        status={active()}
        touched={[]}
        onStop={vi.fn()}
        following
        onToggleFollow={onToggleFollow}
      />
    )
    const button = screen.getByRole('button', { name: 'Seguir a IA' })
    expect(button.getAttribute('aria-pressed')).toBe('true')

    await userEvent.setup().click(button)
    expect(onToggleFollow).toHaveBeenCalledOnce()

    rerender(
      <AiOverlay
        status={active()}
        touched={[]}
        onStop={vi.fn()}
        following={false}
        onToggleFollow={onToggleFollow}
      />
    )
    expect(button.getAttribute('aria-pressed')).toBe('false')
  })

  it('fades out, then leaves the page', () => {
    vi.useFakeTimers()
    const { rerender } = render(
      <AiOverlay status={active()} touched={[]} onStop={vi.fn()} {...follow} />
    )

    rerender(<AiOverlay status={{ state: 'idle' }} touched={[]} onStop={vi.fn()} {...follow} />)
    expect(overlay()!.classList.contains('leaving')).toBe(true)
    expect(screen.queryByRole('status')).toBeNull()

    act(() => {
      vi.advanceTimersByTime(AI_EXIT_MS + 1)
    })
    expect(overlay()).toBeNull()
  })

  it('a new session during the fade cancels it', () => {
    vi.useFakeTimers()
    const { rerender } = render(
      <AiOverlay status={active()} touched={[]} onStop={vi.fn()} {...follow} />
    )
    rerender(<AiOverlay status={{ state: 'idle' }} touched={[]} onStop={vi.fn()} {...follow} />)
    rerender(<AiOverlay status={active()} touched={[]} onStop={vi.fn()} {...follow} />)

    act(() => {
      vi.advanceTimersByTime(AI_EXIT_MS + 1)
    })

    expect(overlay()!.classList.contains('leaving')).toBe(false)
  })

  it('lights up the notes the AI touched', () => {
    render(<AiOverlay status={active()} touched={['N1', 'N2']} onStop={vi.fn()} {...follow} />)
    const css = overlay()!.querySelector('style')!.textContent
    expect(css).toContain('[data-note-id="N1"] .note-card')
    expect(css).toContain('[data-note-id="N2"] .note-card')
  })

  it('never writes an unsafe id into the page styles', () => {
    render(
      <AiOverlay
        status={active()}
        touched={['x"]{}body{display:none']}
        onStop={vi.fn()}
        {...follow}
      />
    )
    expect(overlay()!.querySelector('style')?.textContent ?? '').not.toContain('display')
  })
})
