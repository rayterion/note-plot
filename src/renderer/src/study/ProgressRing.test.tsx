// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ProgressRing } from './ProgressRing'

afterEach(cleanup)

const ring = () => screen.getByRole('img')
const filled = () => Number(ring().querySelector('.ring-value')!.getAttribute('stroke-dashoffset'))

describe('ProgressRing', () => {
  it('fills in proportion to what is done', () => {
    render(<ProgressRing done={3} total={12} label="3 de 12" />)
    expect(filled()).toBeCloseTo(0.75)
  })

  it('says it in words: the ring is not only for the eyes', () => {
    render(<ProgressRing done={3} total={12} label="3 de 12 revisões" />)
    expect(ring().getAttribute('aria-label')).toBe('3 de 12 revisões')
  })

  it('nothing to do is an empty ring, not a division by zero', () => {
    render(<ProgressRing done={0} total={0} label="nada" />)
    expect(filled()).toBe(1)
  })

  it('never goes past full', () => {
    render(<ProgressRing done={9} total={4} label="tudo" />)
    expect(filled()).toBe(0)
  })

  it('two rings on the page do not share the gradient id', () => {
    render(
      <>
        <ProgressRing done={1} total={2} label="a" />
        <ProgressRing done={1} total={2} label="b" />
      </>
    )
    const ids = [...document.querySelectorAll('linearGradient')].map((g) => g.id)
    expect(new Set(ids).size).toBe(2)
  })

  it('shows what it is given in the middle', () => {
    render(
      <ProgressRing done={1} total={2} label="a">
        <strong>42</strong>
      </ProgressRing>
    )
    expect(screen.getByText('42')).toBeTruthy()
  })
})
