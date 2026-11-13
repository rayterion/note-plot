// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Block } from '../../../core/model'
import { NO_BLOCK } from '../../../core/study'
import { SectionPicker, sectionOptions, toggleSection } from './SectionPicker'

afterEach(cleanup)

const block = (id: string, name: string, space: Block['space'] = 'study'): Block => ({
  id,
  name,
  position: { x: 0, y: 0 },
  color: '#888',
  space
})

describe('toggleSection', () => {
  it('from every section, a click picks only that one', () => {
    expect(toggleSection(null, 'BIO')).toEqual(['BIO'])
  })

  it('adds and removes sections from the choice', () => {
    expect(toggleSection(['BIO'], 'HIS')).toEqual(['BIO', 'HIS'])
    expect(toggleSection(['BIO', 'HIS'], 'BIO')).toEqual(['HIS'])
  })

  it('removing the last one goes back to every section', () => {
    expect(toggleSection(['BIO'], 'BIO')).toBeNull()
  })
})

describe('sectionOptions', () => {
  it('lists the Estudos blocks by name, with how much each has (0 when nothing)', () => {
    const blocks = {
      Z: block('Z', 'Zoologia'),
      A: block('A', 'álgebra'),
      N: block('N', 'Lembretes', 'notes')
    }
    expect(sectionOptions(blocks, { Z: 3 }, null)).toEqual([
      { id: 'A', name: 'álgebra', count: 0 },
      { id: 'Z', name: 'Zoologia', count: 3 }
    ])
  })

  it('adds "Sem bloco" at the end when there are cards without a block', () => {
    const blocks = { A: block('A', 'Bio') }
    expect(sectionOptions(blocks, { [NO_BLOCK]: 2 }, null).at(-1)).toEqual({
      id: NO_BLOCK,
      name: 'Sem bloco',
      count: 2
    })
    expect(sectionOptions(blocks, {}, null).map((o) => o.id)).toEqual(['A'])
  })

  it('keeps "Sem bloco" while it is chosen, even with nothing left to review', () => {
    expect(sectionOptions({}, {}, [NO_BLOCK]).map((o) => o.id)).toEqual([NO_BLOCK])
  })
})

describe('SectionPicker', () => {
  const options = [
    { id: 'BIO', name: 'Bio', count: 3 },
    { id: 'HIS', name: 'História', count: 0 }
  ]

  it('shows every section with its count; "Todas" is on when nothing is chosen', () => {
    render(<SectionPicker options={options} selected={null} onChange={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Seções para revisar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Todas' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: /Bio\s*3/ }).getAttribute('aria-pressed')).toBe(
      'false'
    )
    expect(screen.getByRole('button', { name: /História\s*0/ })).toBeTruthy()
  })

  it('clicking a section picks it; clicking "Todas" goes back to every section', async () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <SectionPicker options={options} selected={null} onChange={onChange} />
    )

    await userEvent.click(screen.getByRole('button', { name: /Bio/ }))
    expect(onChange).toHaveBeenLastCalledWith(['BIO'])

    rerender(<SectionPicker options={options} selected={['BIO']} onChange={onChange} />)
    expect(screen.getByRole('button', { name: /Bio/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Todas' }).getAttribute('aria-pressed')).toBe('false')

    await userEvent.click(screen.getByRole('button', { name: /História/ }))
    expect(onChange).toHaveBeenLastCalledWith(['BIO', 'HIS'])

    await userEvent.click(screen.getByRole('button', { name: 'Todas' }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('a section with nothing to review is still clickable, only quieter', () => {
    render(<SectionPicker options={options} selected={null} onChange={vi.fn()} />)
    const empty = screen.getByRole('button', { name: /História/ })
    expect(empty.hasAttribute('disabled')).toBe(false)
    expect(empty.getAttribute('data-empty')).toBe('true')
  })

  it('does not keep the focus after a click (Espaço still reveals the answer)', async () => {
    render(<SectionPicker options={options} selected={null} onChange={vi.fn()} />)
    const bio = screen.getByRole('button', { name: /Bio/ })
    await userEvent.click(bio)
    expect(document.activeElement).not.toBe(bio)
  })

  it('without blocks there is nothing to choose, so it does not show', () => {
    const { container } = render(
      <SectionPicker
        options={[{ id: NO_BLOCK, name: 'Sem bloco', count: 2 }]}
        selected={null}
        onChange={vi.fn()}
      />
    )
    expect(container.firstChild).toBeNull()
  })
})
