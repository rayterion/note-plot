import type { NoteSummary } from '../../../core/board'
import type { Block, Link } from '../../../core/model'
import type { CanvasEdge, CanvasNode } from './types'

export function toCanvas(
  notes: NoteSummary[],
  blocks: Block[],
  links: Link[]
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const blockIds = new Set(blocks.map((b) => b.id))
  const nodes: CanvasNode[] = [
    ...blocks.map((b): CanvasNode => ({
      id: b.id,
      kind: 'block',
      position: b.position,
      name: b.name,
      color: b.color,
      reviewable: b.space === 'study'
    })),
    ...notes.map((n): CanvasNode => ({
      id: n.id,
      kind: 'note',
      position: n.position,
      title: n.title,
      preview: n.preview,
      long: n.long,
      words: n.words,
      color: n.color,
      icon: n.icon,
      study: n.study ?? null,
      categoryId: n.categoryId
    }))
  ]
  const edges: CanvasEdge[] = [
    ...notes
      .filter((n) => n.categoryId !== null && blockIds.has(n.categoryId))
      .map((n): CanvasEdge => ({
        id: `cat-${n.id}`,
        kind: 'note-block',
        source: n.categoryId!,
        target: n.id
      })),
    ...links.map((l): CanvasEdge => ({
      id: `link-${l.id}`,
      kind: 'note-note',
      source: l.fromNoteId,
      target: l.toNoteId,
      linkId: l.id
    }))
  ]
  return { nodes, edges }
}
