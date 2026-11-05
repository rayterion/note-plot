// Destaque por data: a partir do dia marcado, a nota fica em evidência até ser dispensada.
// O dia é AAAA-MM-DD, sem hora nem fuso: o mesmo em todas as máquinas que abrem a pasta, e a ordem
// alfabética é a ordem do calendário.

import type { Space } from './model'

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

const pad = (n: number) => String(n).padStart(2, '0')

export function isDay(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = DAY.exec(value)
  if (!match) return false
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number]
  // Date "conserta" 30/02 para março: só é um dia real se os campos voltam iguais.
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 && date.getDate() === day
}

/** O dia no calendário local (e não em UTC: às 23h no Brasil ainda é hoje). */
export function localDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function isHighlighted(note: { highlightDate: string | null }, today: string): boolean {
  return note.highlightDate !== null && note.highlightDate <= today
}

interface Highlightable {
  highlightDate: string | null
  space: Space
  title: string
}

/** Notas em destaque hoje num espaço: as mais antigas primeiro. */
export function highlightedNotes<T extends Highlightable>(
  notes: readonly T[],
  space: Space,
  today: string
): T[] {
  return notes
    .filter((n) => n.space === space && isHighlighted(n, today))
    .sort(
      (a, b) =>
        a.highlightDate!.localeCompare(b.highlightDate!) || a.title.localeCompare(b.title, 'pt-BR')
    )
}

export function formatDay(day: string): string {
  const [year, month, date] = day.split('-')
  return `${date}/${month}/${year}`
}
