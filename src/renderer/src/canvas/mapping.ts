import { areaItemsOf, deepMembersOf } from '../../../core/areas'
import type { NoteSummary } from '../../../core/board'
import { isHighlighted } from '../../../core/highlight'
import type { Area, Block, Id, Link } from '../../../core/model'
import type { CanvasEdge, CanvasNode } from './types'

const isDue = (n: NoteSummary) => n.study?.status === 'due' || n.study?.status === 'overdue'

/** Notas, blocos e fios de uma aba; `areas` só as da mesma aba. */
export function toCanvas(
  notes: NoteSummary[],
  blocks: Block[],
  links: Link[],
  today: string,
  areas: Area[] = []
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const blockById = new Map(blocks.map((b) => [b.id, b]))
  const blockIds = new Set(blockById.keys())
  const noteById = new Map(notes.map((n) => [n.id, n]))
  const notesPerBlock = new Map<Id, number>()
  for (const n of notes) {
    for (const id of n.categoryIds) notesPerBlock.set(id, (notesPerBlock.get(id) ?? 0) + 1)
  }

  // Quem está dentro de cada área (pelo centro, descendo pelas menores); as recolhidas escondem.
  const items =
    areas.length > 0 ? areaItemsOf({ notes, blocks, areas }, areas[0]!.space ?? 'notes') : []
  const hidden = new Set<Id>()
  const inArea = new Set<Id>()
  const counts = new Map<Id, { noteCount: number; dueCount: number }>()
  for (const area of areas) {
    const members = deepMembersOf(area, items)
    const inside = members.filter((m) => m.kind === 'note').map((m) => noteById.get(m.id)!)
    for (const n of inside) inArea.add(n.id)
    counts.set(area.id, { noteCount: inside.length, dueCount: inside.filter(isDue).length })
    if (area.collapsed) for (const m of members) hidden.add(m.id)
  }
  const bySize = [...areas].sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)
  const hide = (id: Id) => (hidden.has(id) ? { hidden: true } : {})

  const nodes: CanvasNode[] = [
    ...bySize.map((a): CanvasNode => ({
      id: a.id,
      kind: 'area',
      position: { x: a.rect.x, y: a.rect.y },
      size: { w: a.rect.w, h: a.rect.h },
      name: a.name,
      color: a.color,
      collapsed: a.collapsed === true,
      reviewable: a.space === 'study',
      ...counts.get(a.id)!,
      ...hide(a.id)
    })),
    ...blocks.map((b): CanvasNode => ({
      id: b.id,
      kind: 'block',
      position: b.position,
      name: b.name,
      color: b.color,
      reviewable: b.space === 'study',
      noteCount: notesPerBlock.get(b.id) ?? 0,
      ...hide(b.id)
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
      categoryIds: n.categoryIds,
      tint: n.color
        ? null
        : (n.categoryIds.map((id) => blockById.get(id)?.color).find(Boolean) ?? null),
      ...(inArea.has(n.id) || n.categoryIds.some((id) => blockById.has(id))
        ? { attached: true }
        : {}),
      ...hide(n.id)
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
