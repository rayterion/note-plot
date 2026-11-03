// Busca: texto (pelo índice) + filtros (aqui, sobre o snapshot) + trecho com destaques.

import type { BoardSnapshot, NoteView } from './board'
import { fold, type Range } from './fold'
import type { Block, Id } from './model'
import type { TextIndex } from './ports'
import { parseQuery, type QueryFilters } from './query'
import type { SemanticHit } from './semantic'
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
  query(input: string, snapshot: BoardSnapshot, now: Date, semantic?: SemanticHit[]): SearchResponse
}

const NO_CATEGORY = 'nenhuma'
const HASHTAG = /(?:^|\s)#([\p{L}\p{N}_-]+)/gu

export function noteTags(note: NoteView): string[] {
  const fromText = [...note.text.matchAll(HASHTAG)].map((m) => m[1]!)
  return [...new Set([...note.tags, ...fromText].map(fold))]
}

interface Context {
  blocks: Map<Id, Block>
  notes: Map<Id, NoteView>
  neighbors: Map<Id, Id[]>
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
  if (f.categories.length > 0) {
    const block = note.categoryId ? ctx.blocks.get(note.categoryId) : undefined
    const ok = f.categories.some((c) =>
      fold(c) === NO_CATEGORY ? !block : block !== undefined && fold(block.name).includes(fold(c))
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
  return {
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
    query(input, snapshot, now, semantic = []) {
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

      const matching = candidates.filter(({ note }) => matchesFilters(note, parsed.filters, ctx))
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
            categoryName: note.categoryId ? (ctx.blocks.get(note.categoryId)?.name ?? null) : null,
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
