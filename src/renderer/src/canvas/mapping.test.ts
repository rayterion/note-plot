import { describe, expect, it } from 'vitest'
import type { NoteSummary } from '../../../core/board'
import type { Block, Link } from '../../../core/model'
import { toCanvas } from './mapping'

const block: Block = { id: 'B1', name: 'Casa', position: { x: 0, y: 0 }, color: '#f6c344' }

function note(id: string, ...categoryIds: string[]): NoteSummary {
  return {
    id,
    fileName: `${id}.txt`,
    position: { x: 1, y: 2 },
    categoryIds,
    tags: [],
    createdAt: '',
    updatedAt: '',
    title: id,
    hash: 'h',
    words: 2,
    checks: null,
    preview: 'corpo',
    long: false,
    color: 'azul',
    icon: 'prompt',
    highlightDate: null,
    space: 'notes'
  }
}

describe('toCanvas highlight', () => {
  const TODAY = '2026-11-04'
  const highlightOf = (highlightDate: string | null, today = TODAY) => {
    const { nodes } = toCanvas([{ ...note('N1'), highlightDate }], [], [], today)
    return nodes[0]?.kind === 'note' ? nodes[0].highlight : undefined
  }

  it('is the day of the highlight once it has arrived', () => {
    expect(highlightOf(TODAY)).toBe(TODAY)
    expect(highlightOf('2026-11-01')).toBe('2026-11-01')
  })

  it('is null before the day and without a date', () => {
    expect(highlightOf('2026-11-05')).toBeNull()
    expect(highlightOf(null)).toBeNull()
  })

  it('appears when the day turns', () => {
    expect(highlightOf('2026-11-05', '2026-11-05')).toBe('2026-11-05')
  })
})

describe('toCanvas', () => {
  it('maps notes and blocks to nodes', () => {
    const { nodes } = toCanvas([note('N1')], [block], [], '2026-11-04')

    expect(nodes).toContainEqual({
      id: 'B1',
      kind: 'block',
      position: { x: 0, y: 0 },
      name: 'Casa',
      color: '#f6c344',
      reviewable: false
    })
    expect(nodes).toContainEqual({
      id: 'N1',
      kind: 'note',
      position: { x: 1, y: 2 },
      title: 'N1',
      preview: 'corpo',
      long: false,
      words: 2,
      color: 'azul',
      icon: 'prompt',
      study: null,
      highlight: null,
      tags: [],
      checks: null,
      categoryIds: []
    })
  })

  it('draws a wire from each categorized note to its block', () => {
    const { edges } = toCanvas([note('N1', 'B1'), note('N2')], [block], [], '2026-11-04')

    expect(edges).toEqual([{ id: 'cat-N1-B1', kind: 'note-block', source: 'B1', target: 'N1' }])
  })

  it('draws one wire per block for a note in two blocks', () => {
    const trabalho: Block = { ...block, id: 'B2', name: 'Trabalho' }

    const { edges } = toCanvas([note('N1', 'B1', 'B2')], [block, trabalho], [], '2026-11-04')

    expect(edges).toEqual([
      { id: 'cat-N1-B1', kind: 'note-block', source: 'B1', target: 'N1' },
      { id: 'cat-N1-B2', kind: 'note-block', source: 'B2', target: 'N1' }
    ])
  })

  it('an uncategorized note has no category wire', () => {
    expect(toCanvas([note('N1')], [block], [], '2026-11-04').edges).toEqual([])
  })

  it('skips the wire when the block is missing', () => {
    expect(toCanvas([note('N1', 'SUMIU', 'B1')], [block], [], '2026-11-04').edges).toEqual([
      { id: 'cat-N1-B1', kind: 'note-block', source: 'B1', target: 'N1' }
    ])
  })

  it('draws note-to-note links with their own kind', () => {
    const link: Link = { id: 'L1', fromNoteId: 'N1', toNoteId: 'N2' }

    const { edges } = toCanvas([note('N1'), note('N2')], [], [link], '2026-11-04')

    expect(edges).toEqual([
      { id: 'link-L1', kind: 'note-note', source: 'N1', target: 'N2', linkId: 'L1' }
    ])
  })

  it('puts blocks before notes so notes render on top', () => {
    const { nodes } = toCanvas([note('N1')], [block], [], '2026-11-04')
    expect(nodes.map((n) => n.kind)).toEqual(['block', 'note'])
  })
})
