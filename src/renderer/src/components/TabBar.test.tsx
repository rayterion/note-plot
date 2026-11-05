// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TabBar } from './TabBar'

afterEach(cleanup)

describe('TabBar', () => {
  it('shows both tabs, marks the open one, and counts what is pending in Estudos', () => {
    render(<TabBar tab="notes" pending={12} onChange={vi.fn()} />)
    expect(screen.getByRole('tab', { name: 'Notas' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: /Estudos/ }).textContent).toBe('Estudos12')
  })

  it('no counter when nothing is pending', () => {
    render(<TabBar tab="notes" pending={0} onChange={vi.fn()} />)
    expect(screen.getByRole('tab', { name: /Estudos/ }).textContent).toBe('Estudos')
  })

  it('marks the tabs that have highlighted notes', () => {
    render(
      <TabBar tab="notes" pending={0} highlighted={{ notes: 0, study: 2 }} onChange={vi.fn()} />
    )
    expect(screen.getByLabelText('2 em destaque')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Notas/ }).querySelector('.tab-highlight')).toBeNull()
    expect(
      screen.getByRole('tab', { name: /Estudos/ }).querySelector('.tab-highlight')
    ).not.toBeNull()
  })

  it('switches tabs', async () => {
    const onChange = vi.fn()
    render(<TabBar tab="notes" pending={0} onChange={onChange} />)
    await userEvent.setup().click(screen.getByRole('tab', { name: /Estudos/ }))
    expect(onChange).toHaveBeenCalledWith('study')
  })
})
