import type { NoteSummary } from '../../../core/board'
import { isHighlighted } from '../../../core/highlight'
import type { Block, Link } from '../../../core/model'
import type { CanvasEdge, CanvasNode } from './types'

export function toCanvas(
  notes: NoteSummary[],
  blocks: Block[],
  links: Link[],
  today: string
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
      highlight: isHighlighted(n, today) ? n.highlightDate : null,
      tags: n.tags,
      checks: n.checks,
      categoryIds: n.categoryIds
    }))
  ]
  const edges: CanvasEdge[] = [
    // Um fio por bloco da nota (pode ter vários); bloco que sumiu não ganha fio.
    ...notes.flatMap((n) =>
      n.categoryIds
        .filter((blockId) => blockIds.has(blockId))
        .map((blockId): CanvasEdge => ({
          id: `cat-${n.id}-${blockId}`,
          kind: 'note-block',
          source: blockId,
          target: n.id
        }))
    ),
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
