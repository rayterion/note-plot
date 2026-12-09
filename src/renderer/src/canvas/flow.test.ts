// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  createKeyedStore,
  createMatchStore,
  inkAttributes,
  findDropTarget,
  matchStates,
  AREA_Z,
  BLOCK_Z,
  EDGE_Z,
  REMOVABLE_EDGE,
  removalOf,
  toFlowEdges,
  toFlowNodes,
  type EdgeOptions,
  type FlowNode
} from './flow'
import type { Box } from './sides'
import type { CanvasEdge, CanvasNode } from './types'

const noteNode = (x: number, y: number): CanvasNode => ({
  id: 'N1',
  kind: 'note',
  position: { x, y },
  title: 'T',
  preview: 'T',
  long: false,
  words: 1,
  color: null,
  icon: null,
  study: null,
  highlight: null,
  tags: [],
  checks: null,
  tint: null,
  categoryIds: []
})

describe('toFlowNodes', () => {
  it('updates the card when its highlight changes', () => {
    const before = toFlowNodes([noteNode(0, 0)], [])
    const highlighted = { ...noteNode(0, 0), highlight: '2026-11-04' } as CanvasNode

    const [after] = toFlowNodes([highlighted], before)

    expect(after!.data).toMatchObject({ highlight: '2026-11-04' })
  })

  it('updates the card when its tags or its task progress change', () => {
    const before = toFlowNodes([noteNode(0, 0)], [])
    const tagged = toFlowNodes([{ ...noteNode(0, 0), tags: ['casa'] } as CanvasNode], before)
    expect(tagged[0]).not.toBe(before[0])
    expect(tagged[0]?.data).toMatchObject({ tags: ['casa'] })

    const ticked = toFlowNodes(
      [{ ...noteNode(0, 0), tags: ['casa'], checks: { done: 1, total: 2 } } as CanvasNode],
      tagged
    )
    expect(ticked[0]).not.toBe(tagged[0])
    expect(ticked[0]?.data).toMatchObject({ checks: { done: 1, total: 2 } })
  })

  it('keeps the very same node when tags and progress are equal but new objects', () => {
    const node = {
      ...noteNode(0, 0),
      tags: ['a', 'b'],
      checks: { done: 1, total: 2 }
    } as CanvasNode
    const again = { ...node, tags: ['a', 'b'], checks: { done: 1, total: 2 } } as CanvasNode
    const before = toFlowNodes([node], [])
    const after = toFlowNodes([again], before)
    expect(after[0]).toBe(before[0])
  })

  it('maps notes and blocks to their node types', () => {
    const flow = toFlowNodes(
      [
        noteNode(0, 0),
        {
          id: 'B1',
          kind: 'block',
          position: { x: 0, y: 0 },
          name: 'C',
          color: '#000',
          reviewable: false,
          noteCount: 0
        }
      ],
      []
    )
    expect(flow.map((n) => n.type)).toEqual(['note', 'block'])
  })

  it('keeps what only React Flow knows (measured size, selection)', () => {
    const prev = toFlowNodes([noteNode(0, 0)], []).map((n) => ({
      ...n,
      measured: { width: 200, height: 100 },
      selected: true
    })) as FlowNode[]

    const [next] = toFlowNodes([noteNode(0, 0)], prev)

    expect(next).toMatchObject({ measured: { width: 200, height: 100 }, selected: true })
  })

  it('does not fight the user while a node is being dragged', () => {
    const prev = toFlowNodes([noteNode(0, 0)], []).map((n) => ({
      ...n,
      position: { x: 50, y: 50 },
      dragging: true
    })) as FlowNode[]

    const [next] = toFlowNodes([noteNode(999, 999)], prev)

    expect(next!.position).toEqual({ x: 50, y: 50 })
  })

  it('animates nodes moved by the app (attraction, block drag, other machine)', () => {
    const prev = toFlowNodes([noteNode(0, 0)], [])

    const [moved] = toFlowNodes([noteNode(300, 0)], prev)
    const [still] = toFlowNodes([noteNode(0, 0)], prev)

    expect(moved!.className).toContain('np-animate')
    expect(still!.className ?? '').not.toContain('np-animate')
  })

  it('does not animate a brand-new node', () => {
    const [fresh] = toFlowNodes([noteNode(10, 10)], [])
    expect(fresh!.className ?? '').not.toContain('np-animate')
  })
})

describe('toFlowEdges', () => {
  const cat: CanvasEdge = { id: 'cat-N1-B1', kind: 'note-block', source: 'B1', target: 'N1' }
  const link: CanvasEdge = {
    id: 'link-L1',
    kind: 'note-note',
    source: 'N1',
    target: 'N2',
    linkId: 'L1'
  }
  const boxes = new Map<string, Box>([
    ['B1', { x: 0, y: 0, w: 200, h: 60 }],
    ['N1', { x: 0, y: 400, w: 200, h: 100 }],
    ['N2', { x: 600, y: 400, w: 200, h: 100 }]
  ])
  const flowEdges = (edges: CanvasEdge[], over: Partial<EdgeOptions> = {}) =>
    toFlowEdges(edges, { boxOf: (id) => boxes.get(id), ...over })

  it('the block end of a category wire can be dragged to another block', () => {
    const [edge] = flowEdges([cat])
    expect(edge).toMatchObject({ reconnectable: 'source' })
  })

  it('category wires can be selected and deleted (takes the note out of the block)', () => {
    const [edge] = flowEdges([cat])
    expect(edge).toMatchObject({
      selectable: true,
      deletable: true,
      className: 'edge-note-block',
      data: { kind: 'note-block' }
    })
  })

  it('every wire is drawn with the edge that has a remove (×) button', () => {
    for (const edge of flowEdges([cat, link])) expect(edge.type).toBe(REMOVABLE_EDGE)
  })

  it('note-to-note wires can be selected and deleted, with their own style', () => {
    const [edge] = flowEdges([link])
    expect(edge).toMatchObject({
      reconnectable: false,
      selectable: true,
      deletable: true,
      className: 'edge-note-note',
      data: { kind: 'note-note', linkId: 'L1' }
    })
  })

  it('wires leave from the sides that face each other', () => {
    const [down, across] = flowEdges([cat, link])
    expect(down).toMatchObject({ sourceHandle: 's-bottom', targetHandle: 't-top' })
    expect(across).toMatchObject({ sourceHandle: 's-right', targetHandle: 't-left' })
  })

  it('a note above its block gets a wire going up, not one looping over the block', () => {
    const above = new Map(boxes).set('N1', { x: 0, y: -400, w: 200, h: 100 })
    const [edge] = toFlowEdges([cat], { boxOf: (id) => above.get(id) })
    expect(edge).toMatchObject({ sourceHandle: 's-top', targetHandle: 't-bottom' })
  })

  it('falls back to the usual sides while a node is not measured yet', () => {
    const [c, l] = toFlowEdges([cat, link], { boxOf: () => undefined })
    expect(c).toMatchObject({ sourceHandle: 's-bottom', targetHandle: 't-top' })
    expect(l).toMatchObject({ sourceHandle: 's-right', targetHandle: 't-left' })
  })

  it('draws every wire beneath the cards, so wires never cover a note or a block', () => {
    for (const edge of flowEdges([cat, link])) expect(edge.zIndex).toBeLessThan(BLOCK_Z)
  })

  it('marks the selected wires', () => {
    const [c, l] = flowEdges([cat, link], { selected: new Set(['link-L1']) })
    expect(c!.selected).toBe(false)
    expect(l!.selected).toBe(true)
  })

  it('returns the very same edge object when nothing changed (no re-render while dragging)', () => {
    const first = flowEdges([cat, link])
    const again = flowEdges([cat, link], { previous: first })
    expect(again[0]).toBe(first[0])
    expect(again[1]).toBe(first[1])
  })

  it('builds a new edge when its sides change', () => {
    const first = flowEdges([cat])
    const moved = new Map(boxes).set('N1', { x: 900, y: 0, w: 200, h: 100 })
    const [edge] = toFlowEdges([cat], { boxOf: (id) => moved.get(id), previous: first })
    expect(edge).not.toBe(first[0])
    expect(edge).toMatchObject({ sourceHandle: 's-right', targetHandle: 't-left' })
  })
})

describe('findDropTarget', () => {
  function el(html: string): Element {
    const root = document.createElement('div')
    root.innerHTML = html
    return root.querySelector('[data-hit]')!
  }

  it('finds the block under the pointer', () => {
    expect(findDropTarget([el('<div data-block-id="B2"><span data-hit>x</span></div>')])).toEqual({
      kind: 'block',
      id: 'B2'
    })
  })

  it('finds the note under the pointer', () => {
    expect(findDropTarget([el('<div data-note-id="N2"><p data-hit>x</p></div>')])).toEqual({
      kind: 'note',
      id: 'N2'
    })
  })

  it('uses the topmost element first', () => {
    const note = el('<div data-note-id="N2"><p data-hit>x</p></div>')
    const block = el('<div data-block-id="B2"><p data-hit>x</p></div>')
    expect(findDropTarget([note, block])).toEqual({ kind: 'note', id: 'N2' })
  })

  it('returns null over empty canvas', () => {
    expect(findDropTarget([el('<div class="react-flow__pane" data-hit></div>')])).toBeNull()
  })
})

describe('matchStates', () => {
  const nodes: CanvasNode[] = [
    {
      id: 'B1',
      kind: 'block',
      position: { x: 0, y: 0 },
      name: 'Casa',
      color: '#000',
      reviewable: false,
      noteCount: 0
    },
    {
      id: 'B2',
      kind: 'block',
      position: { x: 0, y: 0 },
      name: 'Trab',
      color: '#000',
      reviewable: false,
      noteCount: 0
    },
    {
      id: 'N1',
      kind: 'note',
      position: { x: 0, y: 0 },
      title: '',
      preview: '',
      long: false,
      words: 0,
      color: null,
      icon: null,
      study: null,
      highlight: null,
      tags: [],
      checks: null,
      tint: null,
      categoryIds: ['B1']
    },
    {
      id: 'N2',
      kind: 'note',
      position: { x: 0, y: 0 },
      title: '',
      preview: '',
      long: false,
      words: 0,
      color: null,
      icon: null,
      study: null,
      highlight: null,
      tags: [],
      checks: null,
      tint: null,
      categoryIds: ['B2']
    },
    {
      id: 'N3',
      kind: 'note',
      position: { x: 0, y: 0 },
      title: '',
      preview: '',
      long: false,
      words: 0,
      color: null,
      icon: null,
      study: null,
      highlight: null,
      tags: [],
      checks: null,
      tint: null,
      categoryIds: ['B1', 'B2']
    }
  ]

  it('is empty without a search', () => {
    expect(matchStates(nodes, null)).toEqual(new Map())
  })

  it('marks text and meaning matches, and the blocks that contain them', () => {
    const states = matchStates(
      nodes,
      new Map([
        ['N1', 'text'],
        ['N3', 'semantic']
      ])
    )
    expect(states).toEqual(
      new Map([
        ['N1', 'text'],
        ['N3', 'semantic'],
        ['B1', 'block'],
        ['B2', 'block']
      ])
    )
  })

  it('ignores matches for notes not on the canvas', () => {
    expect(matchStates(nodes, new Map([['SUMIU', 'text']]))).toEqual(new Map())
  })
})

describe('createMatchStore', () => {
  it('notifies only nodes whose state changed', () => {
    const store = createMatchStore()
    const seen: Record<string, (string | undefined)[]> = { A: [], B: [] }
    for (const id of ['A', 'B']) {
      store.subscribe(id, () => seen[id]!.push(store.get(id)))
    }

    store.set(new Map([['A', 'text']]))
    store.set(new Map([['A', 'text']]))
    store.set(new Map([['A', 'semantic']]))

    expect(seen.A).toEqual(['text', 'semantic'])
    expect(seen.B).toEqual([])
  })

  it('clears every state and tells the affected nodes', () => {
    const store = createMatchStore()
    const calls: string[] = []
    store.subscribe('A', () => calls.push('A'))
    store.set(new Map([['A', 'text']]))

    store.set(new Map())

    expect(store.get('A')).toBeUndefined()
    expect(calls).toEqual(['A', 'A'])
  })

  it('unsubscribe stops notifications', () => {
    const store = createMatchStore()
    const calls: string[] = []
    const off = store.subscribe('A', () => calls.push('A'))
    off()
    store.set(new Map([['A', 'text']]))
    expect(calls).toEqual([])
  })
})

describe('toFlowNodes — reuse (performance with thousands of notes)', () => {
  const nodes: CanvasNode[] = [
    {
      id: 'N1',
      kind: 'note',
      position: { x: 0, y: 0 },
      title: 'A',
      preview: '',
      long: false,
      words: 0,
      color: null,
      icon: null,
      study: null,
      highlight: null,
      tags: [],
      checks: null,
      tint: null,
      categoryIds: []
    },
    {
      id: 'N2',
      kind: 'note',
      position: { x: 300, y: 0 },
      title: 'B',
      preview: '',
      long: false,
      words: 0,
      color: null,
      icon: null,
      study: null,
      highlight: null,
      tags: [],
      checks: null,
      tint: null,
      categoryIds: ['B1', 'B2']
    }
  ]

  it('returns the very same node object when nothing changed', () => {
    const prev = toFlowNodes(nodes, [])
    const next = toFlowNodes(nodes, prev)
    expect(next[0]).toBe(prev[0])
    expect(next[1]).toBe(prev[1])
  })

  it('keeps the same data object when only the position changes', () => {
    const prev = toFlowNodes(nodes, [])
    const moved = [{ ...nodes[0]!, position: { x: 5, y: 5 } } as CanvasNode, nodes[1]!]
    const next = toFlowNodes(moved, prev)
    expect(next[0]).not.toBe(prev[0])
    expect(next[0]!.data).toBe(prev[0]!.data)
  })

  it('builds new data when the text changes', () => {
    const prev = toFlowNodes(nodes, [])
    const edited = [{ ...nodes[0]!, preview: 'A2', title: 'A2' } as CanvasNode, nodes[1]!]
    const next = toFlowNodes(edited, prev)
    expect(next[0]!.data).toMatchObject({ title: 'A2', preview: 'A2' })
    expect(next[1]).toBe(prev[1])
  })
})

describe('removalOf', () => {
  it('a category wire takes the note out of the block', () => {
    expect(removalOf({ source: 'B1', target: 'N1', data: { kind: 'note-block' } })).toEqual({
      kind: 'category',
      noteId: 'N1',
      blockId: 'B1',
      label: 'Tirar a nota deste bloco'
    })
  })

  it('a note-to-note wire removes the link', () => {
    expect(
      removalOf({ source: 'N1', target: 'N2', data: { kind: 'note-note', linkId: 'L1' } })
    ).toEqual({ kind: 'link', linkId: 'L1', label: 'Remover ligação' })
  })

  it('a wire without data cannot be removed', () => {
    expect(removalOf({ source: 'N1', target: 'N2' })).toBeNull()
  })
})

describe('inkAttributes', () => {
  it('a card with full ink carries nothing', () => {
    expect(inkAttributes(undefined)).toEqual({})
  })

  it.each([
    [0, 'apagada'],
    [1, 'fraca'],
    [2, 'desbotando'],
    [3, 'boa']
  ] as const)('level %i marks the node and names it in words', (level, name) => {
    expect(inkAttributes(level)).toEqual({ 'data-ink': level, title: `Memória: ${name}` })
  })
})

describe('the ink store notifies only who changed', () => {
  it('the same levels again wake nobody; a new level wakes that note alone', () => {
    const store = createKeyedStore<number>()
    const a = vi.fn()
    const b = vi.fn()
    store.subscribe('A', a)
    store.subscribe('B', b)
    store.set(
      new Map([
        ['A', 1],
        ['B', 2]
      ])
    )
    a.mockClear()
    b.mockClear()

    store.set(
      new Map([
        ['A', 1],
        ['B', 2]
      ])
    )
    expect(a).not.toHaveBeenCalled()
    expect(b).not.toHaveBeenCalled()

    store.set(
      new Map([
        ['A', 0],
        ['B', 2]
      ])
    )
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).not.toHaveBeenCalled()
  })
})

describe('toFlowNodes — areas', () => {
  const areaNode = (over: Partial<Extract<CanvasNode, { kind: 'area' }>> = {}): CanvasNode => ({
    id: 'A1',
    kind: 'area',
    position: { x: 10, y: 20 },
    size: { w: 800, h: 600 },
    name: 'Bio',
    color: '#7fb4ec',
    collapsed: false,
    noteCount: 2,
    dueCount: 0,
    reviewable: false,
    ...over
  })

  it('an area sits under the wires and the blocks, with its own size', () => {
    const [node] = toFlowNodes([areaNode()], [])
    expect(node).toMatchObject({
      type: 'area',
      position: { x: 10, y: 20 },
      width: 800,
      height: 600,
      zIndex: AREA_Z,
      data: { name: 'Bio', color: '#7fb4ec', noteCount: 2 }
    })
    expect(AREA_Z).toBeLessThan(EDGE_Z)
    expect(AREA_Z).toBeLessThan(BLOCK_Z)
  })

  it('React Flow never drags or selects it: the tab, above the canvas, moves it', () => {
    const [node] = toFlowNodes([areaNode()], [])
    expect(node).toMatchObject({ draggable: false, selectable: false })
    expect(node!.className).toContain('np-area')
  })

  it('keeps the area class while an app move animates it', () => {
    const before = toFlowNodes([areaNode()], [])
    const [moved] = toFlowNodes([areaNode({ position: { x: 500, y: 20 } })], before)
    expect(moved!.className).toContain('np-area')
    expect(moved!.className).toContain('np-animate')
  })

  it('a resize from the app changes the size', () => {
    const before = toFlowNodes([areaNode()], [])
    const [after] = toFlowNodes([areaNode({ size: { w: 900, h: 700 } })], before)
    expect(after).toMatchObject({ width: 900, height: 700 })
  })

  it('returns the same object when nothing changed', () => {
    const before = toFlowNodes([areaNode()], [])
    expect(toFlowNodes([areaNode()], before)[0]).toBe(before[0])
  })

  it('new data (name, color, collapsed, counts) makes a new node', () => {
    const before = toFlowNodes([areaNode()], [])
    for (const change of [
      { name: 'X' },
      { color: '#000000' },
      { collapsed: true },
      { dueCount: 3 }
    ]) {
      expect(toFlowNodes([areaNode(change)], before)[0]).not.toBe(before[0])
    }
  })
})

describe('toFlowNodes — hidden inside a collapsed area', () => {
  it('passes hidden along, and showing again makes a new node', () => {
    const hidden = { ...noteNode(0, 0), hidden: true } as CanvasNode
    const [a] = toFlowNodes([hidden], [])
    expect(a!.hidden).toBe(true)
    const [b] = toFlowNodes([noteNode(0, 0)], [a!])
    expect(b!.hidden).toBeFalsy()
  })

  it('carries the tint of a note and the note count of a block', () => {
    const tinted = { ...noteNode(0, 0), color: null, tint: '#123456' } as CanvasNode
    const [a] = toFlowNodes([tinted], [])
    expect(a!.data).toMatchObject({ tint: '#123456' })
    const before = toFlowNodes([tinted], [])
    const [b] = toFlowNodes([{ ...tinted, tint: '#abcdef' } as CanvasNode], before)
    expect(b).not.toBe(before[0])
  })
})

describe('toFlowNodes — attached notes', () => {
  it('get a class on the node wrapper (the CSS hides them on the map tier)', () => {
    const [node] = toFlowNodes([{ ...noteNode(0, 0), attached: true } as CanvasNode], [])
    expect(node!.className).toContain('np-attached')
  })

  it('a loose note has no such class', () => {
    const [node] = toFlowNodes([noteNode(0, 0)], [])
    expect(node!.className ?? '').not.toContain('np-attached')
  })

  it('becoming attached or loose makes a new node; an app move keeps the class', () => {
    const before = toFlowNodes([noteNode(0, 0)], [])
    const [now] = toFlowNodes([{ ...noteNode(0, 0), attached: true } as CanvasNode], before)
    expect(now).not.toBe(before[0])
    const [moved] = toFlowNodes([{ ...noteNode(300, 0), attached: true } as CanvasNode], [now!])
    expect(moved!.className).toContain('np-attached')
    expect(moved!.className).toContain('np-animate')
  })
})
