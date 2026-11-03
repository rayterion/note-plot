// Trecho do corpo da nota em volta do primeiro termo encontrado, com os destaques.

import { findTerm, type Range } from './fold'
import { bodyFromText } from './text'

export interface Snippet {
  text: string
  highlights: Range[]
}

export function highlightRanges(text: string, terms: string[]): Range[] {
  const ranges = terms.flatMap((t) => findTerm(text, t)).sort((a, b) => a[0] - b[0])
  const merged: Range[] = []
  for (const r of ranges) {
    const last = merged.at(-1)
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([r[0], r[1]])
  }
  return merged
}

export function makeSnippet(noteText: string, terms: string[], max = 120): Snippet {
  const body = bodyFromText(noteText).replace(/\s+/g, ' ').trim()
  const ranges = highlightRanges(body, terms)
  const first = ranges[0]
  if (!first) {
    return { text: body.length > max ? body.slice(0, max) + '…' : body, highlights: [] }
  }
  const end = Math.min(body.length, Math.max(0, first[0] - Math.floor(max / 3)) + max)
  const start = Math.max(0, end - max)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < body.length ? '…' : ''
  const highlights = ranges
    .filter(([s, e]) => s < end && e > start)
    .map(([s, e]): Range => [
      Math.max(s, start) - start + prefix.length,
      Math.min(e, end) - start + prefix.length
    ])
  return { text: prefix + body.slice(start, end) + suffix, highlights }
}
