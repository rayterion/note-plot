// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SelectionReviewBar } from './SelectionReviewBar'

afterEach(cleanup)

describe('SelectionReviewBar', () => {
  it('says how many of the selected cards are due, and reviews them', async () => {
    const onReview = vi.fn()
    render(<SelectionReviewBar total={12} due={5} onReview={onReview} />)
    const button = screen.getByRole('button', { name: 'Revisar seleção (5 de 12)' })
    await userEvent.setup().click(button)
    expect(onReview).toHaveBeenCalled()
  })

  it('nothing due: says so and cannot start', async () => {
    const onReview = vi.fn()
    render(<SelectionReviewBar total={3} due={0} onReview={onReview} />)
    const button = screen.getByRole('button', { name: 'Nada vencido na seleção' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })

  it('explains that only due cards come in', () => {
    render(<SelectionReviewBar total={3} due={1} onReview={vi.fn()} />)
    expect(screen.getByRole('button').getAttribute('title')).toMatch(/só os vencidos/i)
  })
})
