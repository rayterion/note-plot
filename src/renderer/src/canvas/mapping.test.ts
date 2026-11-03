import { describe, expect, it } from 'vitest'
import type { NoteSummary } from '../../../core/board'
import type { Block, Link } from '../../../core/model'
import { toCanvas } from './mapping'

const block: Block = { id: 'B1', name: 'Casa', position: { x: 0, y: 0 }, color: '#f6c344' }

function note(id: string, categoryId: string | null): NoteSummary {
  return {
    id,
    fileName: `${id}.txt`,
    position: { x: 1, y: 2 },
    categoryId,
    tags: [],
    createdAt: '',
    updatedAt: '',
    title: id,
    hash: 'h',
    words: 2,
    preview: 'corpo',
    long: false,
    color: 'azul',
    icon: 'prompt',
    space: 'notes'
  }
}

describe('toCanvas', () => {
  it('maps notes and blocks to nodes', () => {
    const { nodes } = toCanvas([note('N1', null)], [block], [])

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
      categoryId: null
    })
  })

  it('draws a wire from each categorized note to its block', () => {
    const { edges } = toCanvas([note('N1', 'B1'), note('N2', null)], [block], [])

    expect(edges).toEqual([{ id: 'cat-N1', kind: 'note-block', source: 'B1', target: 'N1' }])
  })

  it('skips the wire when the block is missing', () => {
    expect(toCanvas([note('N1', 'SUMIU')], [], []).edges).toEqual([])
  })

  it('draws note-to-note links with their own kind', () => {
    const link: Link = { id: 'L1', fromNoteId: 'N1', toNoteId: 'N2' }

    const { edges } = toCanvas([note('N1', null), note('N2', null)], [], [link])

    expect(edges).toEqual([
      { id: 'link-L1', kind: 'note-note', source: 'N1', target: 'N2', linkId: 'L1' }
    ])
  })

  it('puts blocks before notes so notes render on top', () => {
    const { nodes } = toCanvas([note('N1', null)], [block], [])
    expect(nodes.map((n) => n.kind)).toEqual(['block', 'note'])
  })
})
