// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dock, type DockProps } from './Dock'

afterEach(cleanup)

function setup(over: Partial<DockProps> = {}) {
  const props: DockProps = {
    hidden: false,
    onNewNote: vi.fn(),
    onNewBlock: vi.fn(),
    onNewArea: vi.fn(),
    onArrange: vi.fn(),
    aiPrompt: { label: 'Prompt para IA', title: 'Copia um prompt', onCopy: vi.fn() },
    ...over
  }
  const utils = render(<Dock {...props} />)
  return { ...props, ...utils, user: userEvent.setup() }
}

describe('Dock', () => {
  it('every button runs its action', async () => {
    const p = setup()
    for (const [name, action] of [
      ['Nova nota', p.onNewNote],
      ['Novo bloco', p.onNewBlock],
      ['Nova área', p.onNewArea],
      ['Organizar tudo', p.onArrange],
      ['Prompt para IA', p.aiPrompt!.onCopy]
    ] as const) {
      await p.user.click(screen.getByRole('button', { name }))
      expect(action, name).toHaveBeenCalledTimes(1)
    }
  })

  it('shows what comes between arranging and the AI (the view menu)', () => {
    setup({ children: <button type="button">Visão</button> })
    const names = screen
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent)
    expect(names).toEqual([
      'Nova nota',
      'Novo bloco',
      'Nova área',
      'Organizar tudo',
      'Visão',
      'Prompt para IA'
    ])
  })

  it('gives its place to the selection bar', () => {
    setup({ hidden: true })
    expect(screen.queryByRole('toolbar')).toBeNull()
  })
})
