import { describe, expect, it } from 'vitest'
import type { NoteSummary } from '../../../core/board'
import type { Area, Block, Link } from '../../../core/model'
import { toCanvas } from './mapping'
import type { CanvasNode } from './types'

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
      reviewable: false,
      noteCount: 0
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
      categoryIds: [],
      tint: null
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

describe('toCanvas areas', () => {
  const TODAY = '2026-12-08'
  const area = (over: Partial<Area> = {}): Area => ({
    id: 'A1',
    name: 'Bio',
    rect: { x: 0, y: 0, w: 1000, h: 800 },
    color: '#7fb4ec',
    space: 'notes',
    ...over
  })
  const at = (n: NoteSummary, x: number, y: number): NoteSummary => ({ ...n, position: { x, y } })
  const areaNodes = (nodes: CanvasNode[]) => nodes.filter((n) => n.kind === 'area')

  it('areas come first (under everything), the biggest first, with their rect', () => {
    const big = area({ id: 'BIG', rect: { x: 0, y: 0, w: 3000, h: 3000 } })
    const small = area({ id: 'SMALL', rect: { x: 100, y: 100, w: 400, h: 300 } })
    const { nodes } = toCanvas([note('N1')], [block], [], TODAY, [small, big])

    expect(nodes.slice(0, 2).map((n) => n.id)).toEqual(['BIG', 'SMALL'])
    expect(nodes[1]).toMatchObject({
      kind: 'area',
      position: { x: 100, y: 100 },
      size: { w: 400, h: 300 },
      name: 'Bio',
      color: '#7fb4ec'
    })
  })

  it('counts the notes inside (nested ones too) and the cards due', () => {
    const due = { ...at(note('D'), 100, 100), study: { status: 'due' } as NoteSummary['study'] }
    const late = {
      ...at(note('L'), 400, 100),
      study: { status: 'overdue' } as NoteSummary['study']
    }
    const later = {
      ...at(note('S'), 100, 400),
      study: { status: 'scheduled' } as NoteSummary['study']
    }
    const { nodes } = toCanvas([due, late, later, at(note('OUT'), 5000, 0)], [], [], TODAY, [
      area()
    ])
    expect(areaNodes(nodes)[0]).toMatchObject({ noteCount: 3, dueCount: 2 })
  })

  it('a collapsed area hides what is inside it (and the area stays visible)', () => {
    const inner = area({ id: 'IN', rect: { x: 600, y: 500, w: 300, h: 250 } })
    const { nodes } = toCanvas(
      [at(note('N1'), 100, 100), at(note('OUT'), 5000, 0)],
      [{ ...block, position: { x: 400, y: 100 } }],
      [],
      TODAY,
      [area({ collapsed: true }), inner]
    )
    const hidden = Object.fromEntries(nodes.map((n) => [n.id, n.hidden ?? false]))
    expect(hidden).toEqual({ A1: false, IN: true, B1: true, N1: true, OUT: false })
  })

  it('without areas nothing is hidden and no area node appears', () => {
    const { nodes } = toCanvas([note('N1')], [block], [], TODAY)
    expect(areaNodes(nodes)).toEqual([])
    expect(nodes.every((n) => !n.hidden)).toBe(true)
  })
})

describe('toCanvas tint (block color for notes without a color)', () => {
  const TODAY = '2026-12-08'
  const tintOf = (n: NoteSummary, blocks: Block[] = [block]) => {
    const node = toCanvas([n], blocks, [], TODAY).nodes.find((x) => x.kind === 'note')
    return node?.kind === 'note' ? node.tint : undefined
  }

  it('a note without a color gets the color of its first block', () => {
    const other: Block = { ...block, id: 'B2', color: '#123456' }
    expect(tintOf({ ...note('N1', 'B2', 'B1'), color: null }, [block, other])).toBe('#123456')
  })

  it('a note with its own color, or without a block, has no tint', () => {
    expect(tintOf(note('N1', 'B1'))).toBeNull()
    expect(tintOf({ ...note('N1'), color: null })).toBeNull()
  })

  it('a block that is gone gives no tint (the next one that exists does)', () => {
    expect(tintOf({ ...note('N1', 'GONE'), color: null })).toBeNull()
    expect(tintOf({ ...note('N1', 'GONE', 'B1'), color: null })).toBe(block.color)
  })
})

describe('toCanvas block note count', () => {
  it('each block knows how many notes it has (for which label wins when they collide)', () => {
    const { nodes } = toCanvas(
      [note('N1', 'B1'), note('N2', 'B1'), note('N3')],
      [block],
      [],
      '2026-12-08'
    )
    expect(nodes.find((n) => n.id === 'B1')).toMatchObject({ noteCount: 2 })
  })
})

describe('toCanvas attached (hidden on the map tier, so only the main things show)', () => {
  const TODAY = '2026-12-08'
  const at = (n: NoteSummary, x: number, y: number): NoteSummary => ({ ...n, position: { x, y } })
  const attachedOf = (notes: NoteSummary[], blocks: Block[] = [block], areas: Area[] = []) =>
    Object.fromEntries(
      toCanvas(notes, blocks, [], TODAY, areas)
        .nodes.filter((n) => n.kind === 'note')
        .map((n) => [n.id, n.kind === 'note' && n.attached === true])
    )
  const area: Area = {
    id: 'A1',
    name: 'Bio',
    rect: { x: 0, y: 0, w: 1000, h: 800 },
    color: '#7fb4ec',
    space: 'notes'
  }

  it('a note in a block is attached; a loose note is not', () => {
    expect(attachedOf([at(note('IN', 'B1'), 5000, 0), at(note('LOOSE'), 6000, 0)])).toEqual({
      IN: true,
      LOOSE: false
    })
  })

  it('a note inside an area is attached, even without a block', () => {
    expect(attachedOf([at(note('AREA'), 100, 100), at(note('OUT'), 5000, 0)], [], [area])).toEqual({
      AREA: true,
      OUT: false
    })
  })

  it('a block that no longer exists does not attach', () => {
    expect(attachedOf([at(note('GONE', 'SUMIU'), 5000, 0)])).toEqual({ GONE: false })
  })

  it('blocks and areas themselves are never attached', () => {
    const { nodes } = toCanvas([], [block], [], TODAY, [area])
    expect(nodes.every((n) => n.kind === 'note' || !('attached' in n))).toBe(true)
  })
})
