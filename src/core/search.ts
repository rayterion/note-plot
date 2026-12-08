// Busca: texto (pelo índice) + filtros (aqui, sobre o snapshot) + trecho com destaques.

import { areaItemsOf, deepMembersOf } from './areas'
import type { InkLevel } from './ink'
import type { BoardSnapshot, NoteView } from './board'
import { fold, type Range } from './fold'
import type { Block, Id, Space } from './model'
import type { TextIndex } from './ports'
import { parseQuery, type QueryFilters } from './query'
import type { SemanticHit } from './semantic'
import type { StudyBadge } from './studyService'

export interface SearchContext {
  /** Espaço da aba aberta; sem ele, busca nos dois. O filtro espaço: tem prioridade. */
  space?: Space
  /** Estado de estudo de uma nota (filtros estado: e vence:). */
  studyOf?: (noteId: Id) => StudyBadge | null
  /** Tinta da memória de uma nota (filtro memoria:); null = sem tinta. */
  inkOf?: (noteId: Id) => InkLevel | null
}
import { highlightRanges, makeSnippet } from './snippet'

export interface SearchResult {
  noteId: Id
  title: string
  titleHighlights: Range[]
  snippet: string
  snippetHighlights: Range[]
  categoryName: string | null
  score: number
  /** Achada pelo texto ou só pelo significado. */
  match: 'text' | 'semantic'
}

export interface SearchMatch {
  noteId: Id
  match: 'text' | 'semantic'
}

export interface SearchResponse {
  /** Os melhores resultados, com trecho e destaques (só estes aparecem na lista). */
  results: SearchResult[]
  /** Todas as notas que casam, na ordem, para o realce no canvas. */
  matches: SearchMatch[]
  total: number
  warnings: string[]
}

/** Montar trechos com destaque custa caro; só os primeiros vão detalhados. */
export const DETAILED_RESULTS = 50

export interface Search {
  query(
    input: string,
    snapshot: BoardSnapshot,
    now: Date,
    semantic?: SemanticHit[],
    context?: SearchContext
  ): SearchResponse
}

const NO_CATEGORY = 'nenhuma'
const HASHTAG = /(?:^|\s)#([\p{L}\p{N}_-]+)/gu

export function noteTags(note: NoteView): string[] {
  const fromText = [...note.text.matchAll(HASHTAG)].map((m) => m[1]!)
  return [...new Set([...note.tags, ...fromText].map(fold))]
}

interface Context {
  /** Nomes (sem acento, minúsculos) das áreas em que cada nota está, contando as de fora. */
  areasOf: Map<Id, string[]>
  blocks: Map<Id, Block>
  notes: Map<Id, NoteView>
  neighbors: Map<Id, Id[]>
}

const DAY_MS = 86_400_000

function matchesStudy(badge: StudyBadge | null, f: QueryFilters, now: Date): boolean {
  if (f.states.length === 0 && f.due.length === 0) return true
  if (!badge) return false
  const stateOk = f.states.every((s) => {
    if (s === 'novo') return badge.status === 'new'
    if (s === 'pausado') return badge.status === 'suspended'
    if (s === 'adiado') return badge.status === 'buried'
    if (s === 'aprendendo') return badge.phase === 'learning' || badge.phase === 'relearning'
    return badge.phase === 'review'
  })
  const dueOk = f.due.every((d) => {
    if (badge.status === 'new' || badge.status === 'suspended') return false
    if (d === 'atrasada') return badge.status === 'overdue'
    if (d === 'hoje') return badge.status === 'overdue' || badge.status === 'due'
    const days = Number(d.slice(0, -1))
    return Date.parse(badge.due) <= now.getTime() + days * DAY_MS
  })
  return stateOk && dueOk
}

function matchesMemory(level: InkLevel | null, f: QueryFilters): boolean {
  if (f.memory.length === 0) return true
  return level !== null && f.memory.includes(level)
}

function spacesFor(f: QueryFilters, context: SearchContext): Set<Space> | null {
  if (f.space.includes('todos')) return null
  const chosen = new Set<Space>()
  if (f.space.includes('notas')) chosen.add('notes')
  if (f.space.includes('estudos')) chosen.add('study')
  if (chosen.size > 0) return chosen
  return context.space ? new Set([context.space]) : null
}

/** Nomes dos blocos da nota que existem, na ordem dela. */
function categoryNames(note: NoteView, ctx: Context): string[] {
  return note.categoryIds.flatMap((id) => ctx.blocks.get(id)?.name ?? [])
}

function matchesFilters(note: NoteView, f: QueryFilters, ctx: Context): boolean {
  if (f.colors.length > 0) {
    const ok = f.colors.some((c) =>
      fold(c) === NO_CATEGORY ? !note.color : note.color === fold(c)
    )
    if (!ok) return false
  }
  if (f.icons.length > 0) {
    const ok = f.icons.some((i) => (fold(i) === NO_CATEGORY ? !note.icon : note.icon === fold(i)))
    if (!ok) return false
  }
  if (f.tasks.length > 0) {
    const { done = 0, total = 0 } = note.checks ?? {}
    const ok = f.tasks.some((t) => {
      if (t === 'sim') return total > 0
      if (t === 'nao') return total === 0
      if (t === 'abertas') return total > done
      return total > 0 && done === total
    })
    if (!ok) return false
  }
  if (f.categories.length > 0) {
    const names = categoryNames(note, ctx).map(fold)
    const ok = f.categories.some((c) =>
      fold(c) === NO_CATEGORY ? names.length === 0 : names.some((n) => n.includes(fold(c)))
    )
    if (!ok) return false
  }
  if (f.areas.length > 0) {
    const names = ctx.areasOf.get(note.id) ?? []
    const ok = f.areas.some((a) =>
      fold(a) === NO_CATEGORY ? names.length === 0 : names.some((n) => n.includes(fold(a)))
    )
    if (!ok) return false
  }
  if (f.tags.length > 0) {
    const tags = noteTags(note)
    if (!f.tags.every((t) => tags.includes(fold(t)))) return false
  }
  const neighbors = ctx.neighbors.get(note.id) ?? []
  for (const value of f.linkedTo) {
    const v = fold(value)
    if (v === 'sim') {
      if (neighbors.length === 0) return false
    } else if (v === 'nao') {
      if (neighbors.length > 0) return false
    } else if (!neighbors.some((id) => fold(ctx.notes.get(id)?.title ?? '').includes(v))) {
      return false
    }
  }
  const updated = Date.parse(note.updatedAt)
  for (const { from, to } of f.dates) {
    if (from && updated < from.getTime()) return false
    if (to && updated >= to.getTime()) return false
  }
  return true
}

function contextOf(snapshot: BoardSnapshot): Context {
  const neighbors = new Map<Id, Id[]>()
  const add = (a: Id, b: Id) => neighbors.set(a, [...(neighbors.get(a) ?? []), b])
  for (const l of snapshot.links) {
    add(l.fromNoteId, l.toNoteId)
    add(l.toNoteId, l.fromNoteId)
  }
  const areasOf = new Map<Id, string[]>()
  for (const area of snapshot.areas) {
    const items = areaItemsOf(snapshot, area.space ?? 'notes')
    for (const m of deepMembersOf(area, items)) {
      if (m.kind === 'note') areasOf.set(m.id, [...(areasOf.get(m.id) ?? []), fold(area.name)])
    }
  }
  return {
    areasOf,
    blocks: new Map(snapshot.blocks.map((b) => [b.id, b])),
    notes: new Map(snapshot.notes.map((n) => [n.id, n])),
    neighbors
  }
}

export function createSearch(index: TextIndex): Search {
  // Versão indexada de cada nota (hash do texto + título), para reindexar só o que mudou.
  const indexed = new Map<Id, string>()

  function sync(notes: NoteView[]): void {
    const alive = new Set<Id>()
    for (const n of notes) {
      alive.add(n.id)
      const version = `${n.hash}\u0000${n.title}`
      if (indexed.get(n.id) !== version) {
        index.upsert({ id: n.id, title: n.title, body: n.text })
        indexed.set(n.id, version)
      }
    }
    for (const id of [...indexed.keys()]) {
      if (!alive.has(id)) {
        index.remove(id)
        indexed.delete(id)
      }
    }
  }

  return {
    query(input, snapshot, now, semantic = [], context = {}) {
      const parsed = parseQuery(input, now)
      if (parsed.isEmpty) return { results: [], matches: [], total: 0, warnings: parsed.warnings }
      sync(snapshot.notes)
      const ctx = contextOf(snapshot)

      type Candidate = {
        note: NoteView
        score: number
        terms: string[]
        match: 'text' | 'semantic'
      }
      const candidates: Candidate[] = parsed.text
        ? index.search(parsed.text).flatMap((h) => {
            const note = ctx.notes.get(h.id)
            return note ? [{ note, score: h.score, terms: h.terms, match: 'text' as const }] : []
          })
        : [...ctx.notes.values()]
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .map((note) => ({ note, score: 0, terms: [], match: 'text' as const }))

      // Notas parecidas pelo significado entram depois das que o texto achou.
      if (parsed.text) {
        const found = new Set(candidates.map((c) => c.note.id))
        for (const h of semantic) {
          const note = ctx.notes.get(h.id)
          if (note && !found.has(h.id)) {
            candidates.push({ note, score: h.score, terms: [], match: 'semantic' })
            found.add(h.id)
          }
        }
      }

      const spaces = spacesFor(parsed.filters, context)
      const matching = candidates.filter(
        ({ note }) =>
          (spaces === null || spaces.has(note.space)) &&
          matchesFilters(note, parsed.filters, ctx) &&
          matchesStudy(context.studyOf?.(note.id) ?? null, parsed.filters, now) &&
          matchesMemory(context.inkOf?.(note.id) ?? null, parsed.filters)
      )
      const results = matching
        .slice(0, DETAILED_RESULTS)
        .map(({ note, score, terms, match }): SearchResult => {
          const snippet = makeSnippet(note.text, terms)
          return {
            noteId: note.id,
            title: note.title,
            titleHighlights: highlightRanges(note.title, terms),
            snippet: snippet.text,
            snippetHighlights: snippet.highlights,
            categoryName: categoryNames(note, ctx).join(', ') || null,
            score,
            match
          }
        })
      return {
        results,
        matches: matching.map(({ note, match }) => ({ noteId: note.id, match })),
        total: matching.length,
        warnings: parsed.warnings
      }
    }
  }
}
