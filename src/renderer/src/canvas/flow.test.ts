// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { findDropTarget, toFlowEdges, toFlowNodes, type FlowNode } from './flow'
import type { CanvasNode } from './types'

const noteNode = (x: number, y: number): CanvasNode => ({
  id: 'N1',
  kind: 'note',
  position: { x, y },
  title: 'T',
  text: 'T',
  categoryId: null
})

describe('toFlowNodes', () => {
  it('maps notes and blocks to their node types', () => {
    const flow = toFlowNodes(
      [
        noteNode(0, 0),
        { id: 'B1', kind: 'block', position: { x: 0, y: 0 }, name: 'C', color: '#000' }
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
  it('only the block end of a category wire can be dragged', () => {
    const [edge] = toFlowEdges([{ id: 'cat-N1', kind: 'note-block', source: 'B1', target: 'N1' }])
    expect(edge).toMatchObject({ reconnectable: 'source', selectable: false, deletable: false })
  })

  it('note-to-note wires can be selected and deleted, with their own style', () => {
    const [edge] = toFlowEdges([
      { id: 'link-L1', kind: 'note-note', source: 'N1', target: 'N2', linkId: 'L1' }
    ])
    expect(edge).toMatchObject({
      reconnectable: false,
      selectable: true,
      deletable: true,
      className: 'edge-note-note'
    })
  })

  it('connects each wire kind to its own handles', () => {
    const [cat, link] = toFlowEdges([
      { id: 'cat-N1', kind: 'note-block', source: 'B1', target: 'N1' },
      { id: 'link-L1', kind: 'note-note', source: 'N1', target: 'N2', linkId: 'L1' }
    ])
    expect(cat).toMatchObject({ sourceHandle: 'cat-out', targetHandle: 'cat-in' })
    expect(link).toMatchObject({ sourceHandle: 'link-out', targetHandle: 'link-in' })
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

describe('toFlowNodes — search highlight', () => {
  const nodes: CanvasNode[] = [
    { id: 'B1', kind: 'block', position: { x: 0, y: 0 }, name: 'Casa', color: '#000' },
    { id: 'B2', kind: 'block', position: { x: 0, y: 0 }, name: 'Trab', color: '#000' },
    { id: 'N1', kind: 'note', position: { x: 0, y: 0 }, title: '', text: '', categoryId: 'B1' },
    { id: 'N2', kind: 'note', position: { x: 0, y: 0 }, title: '', text: '', categoryId: 'B2' }
  ]
  const cls = (flow: FlowNode[], id: string) => flow.find((n) => n.id === id)!.className ?? ''

  it('lights matching notes and dims the others', () => {
    const flow = toFlowNodes(nodes, [], new Map([['N1', 'text']]))
    expect(cls(flow, 'N1')).toContain('np-match')
    expect(cls(flow, 'N2')).toContain('np-dim')
  })

  it('keeps the block of a matching note lit and dims the rest', () => {
    const flow = toFlowNodes(nodes, [], new Map([['N1', 'text']]))
    expect(cls(flow, 'B1')).not.toContain('np-dim')
    expect(cls(flow, 'B2')).toContain('np-dim')
  })

  it('no highlight without a search', () => {
    const flow = toFlowNodes(nodes, [], null)
    expect(flow.map((n) => n.className ?? '').join(' ')).not.toMatch(/np-(match|dim)/)
  })

  it('keeps the animation class alongside the highlight', () => {
    const prev = toFlowNodes(nodes, [])
    const moved = nodes.map((n) => (n.id === 'N1' ? { ...n, position: { x: 99, y: 0 } } : n))
    const flow = toFlowNodes(moved, prev, new Map([['N1', 'text']]))
    expect(cls(flow, 'N1')).toContain('np-animate')
    expect(cls(flow, 'N1')).toContain('np-match')
  })
})

describe('toFlowNodes — meaning matches', () => {
  const nodes: CanvasNode[] = [
    { id: 'B1', kind: 'block', position: { x: 0, y: 0 }, name: 'Casa', color: '#000' },
    { id: 'N1', kind: 'note', position: { x: 0, y: 0 }, title: '', text: '', categoryId: 'B1' },
    { id: 'N2', kind: 'note', position: { x: 0, y: 0 }, title: '', text: '', categoryId: null }
  ]

  it('marks meaning-only matches as related, not dimmed, and keeps their block lit', () => {
    const flow = toFlowNodes(nodes, [], new Map([['N1', 'semantic']]))
    const cls = (id: string) => flow.find((n) => n.id === id)!.className ?? ''
    expect(cls('N1')).toContain('np-related')
    expect(cls('N1')).not.toContain('np-dim')
    expect(cls('B1')).not.toContain('np-dim')
    expect(cls('N2')).toContain('np-dim')
  })
})
