// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HighlightDateField } from './HighlightDateField'

afterEach(cleanup)

const input = () => screen.getByLabelText<HTMLInputElement>('Data de destaque')
const type = (value: string) => fireEvent.change(input(), { target: { value } })

describe('HighlightDateField', () => {
  it('shows the current date', () => {
    render(<HighlightDateField date="2026-11-10" onChange={vi.fn()} />)
    expect(input().value).toBe('2026-11-10')
  })

  it('is empty without a date, and has nothing to remove', () => {
    render(<HighlightDateField date={null} onChange={vi.fn()} />)
    expect(input().value).toBe('')
    expect(screen.queryByRole('button', { name: 'Remover data' })).toBeNull()
  })

  it('saves the picked day', () => {
    const onChange = vi.fn()
    render(<HighlightDateField date={null} onChange={onChange} />)

    type('2026-11-10')

    expect(onChange).toHaveBeenCalledExactlyOnceWith('2026-11-10')
  })

  it('does not save the half-typed year, and keeps it in the field', () => {
    // Digitar "2026" passa por 0002, 0020, 0202: datas válidas, que destacariam a nota na hora.
    const onChange = vi.fn()
    render(<HighlightDateField date={null} onChange={onChange} />)

    type('0002-11-10')
    expect(input().value).toBe('0002-11-10')
    type('0202-11-10')
    expect(onChange).not.toHaveBeenCalled()

    type('2026-11-10')
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2026-11-10')
  })

  it('emptying the field while typing does not remove the date', () => {
    const onChange = vi.fn()
    render(<HighlightDateField date="2026-11-10" onChange={onChange} />)

    type('')

    expect(onChange).not.toHaveBeenCalled()
  })

  it('removes the date with the button', async () => {
    const onChange = vi.fn()
    render(<HighlightDateField date="2026-11-10" onChange={onChange} />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Remover data' }))

    expect(onChange).toHaveBeenCalledExactlyOnceWith(null)
  })

  it('can hide the remove button (the panel offers "Dispensar" instead)', () => {
    render(<HighlightDateField date="2026-11-10" removable={false} onChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Remover data' })).toBeNull()
  })

  it('follows a date changed elsewhere', () => {
    const { rerender } = render(<HighlightDateField date="2026-11-10" onChange={vi.fn()} />)

    rerender(<HighlightDateField date={null} onChange={vi.fn()} />)

    expect(input().value).toBe('')
  })
})
