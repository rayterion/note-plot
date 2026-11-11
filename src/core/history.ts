// Histórico de versões do texto de uma nota: regras de quando guardar e de quanto manter.
// As versões ficam em .noteplot/history/<noteId>/<id>.txt, em texto puro.

import { contentHash } from './hash'
import type { NoteVersion } from './ports'

/**
 * Intervalo mínimo entre duas versões guardadas da mesma nota. O painel grava a cada segundo
 * enquanto se digita; sem isso, cada tecla viraria um arquivo. Fica guardado o texto de antes de
 * cada sessão de edição.
 */
export const HISTORY_MIN_INTERVAL_MS = 5 * 60_000
/** Versões mantidas por nota; as mais antigas saem. */
export const HISTORY_MAX_VERSIONS = 30

const pad = (n: number, size = 2) => String(n).padStart(size, '0')

/** Id seguro em nome de arquivo (Windows inclusive) e ordenável por data: carimbo UTC + hash do texto. */
export function versionId(savedAt: Date, text: string): string {
  const d = savedAt
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  const time = `${pad(d.getUTCHours())}-${pad(d.getUTCMinutes())}-${pad(d.getUTCSeconds())}-${pad(d.getUTCMilliseconds(), 3)}`
  return `${day}T${time}Z_${contentHash(text)}`
}

const VERSION_ID = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z_([0-9a-f]{1,16})$/

/** Lê a data de volta do id; null se o nome não é de uma versão (arquivo estranho na pasta). */
export function parseVersionId(id: string): NoteVersion | null {
  const m = VERSION_ID.exec(id)
  if (!m) return null
  const savedAt = `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`
  return Number.isNaN(Date.parse(savedAt)) ? null : { id, savedAt }
}

/** Hash do texto guardado numa versão (está no id). */
export function versionHash(id: string): string | null {
  return VERSION_ID.exec(id)?.[6] ?? null
}

/**
 * Decide se o texto que vai ser sobrescrito merece virar versão.
 * `latest` é a versão mais recente da nota (ou null).
 */
export function shouldSnapshot(input: {
  previous: string
  next: string
  latest: NoteVersion | null
  now: Date
  /** Restaurar uma versão sempre guarda a atual, para dar para voltar atrás. */
  force?: boolean
}): boolean {
  const { previous, next, latest, now, force = false } = input
  if (previous === next || previous.trim() === '') return false
  // O mesmo texto já é a última versão guardada: não repete.
  if (latest && versionHash(latest.id) === contentHash(previous)) return false
  if (force || !latest) return true
  return now.getTime() - Date.parse(latest.savedAt) >= HISTORY_MIN_INTERVAL_MS
}

/** Versões que passam do limite (as mais antigas). `versions` vem da mais recente para a mais antiga. */
export function versionsToPrune(
  versions: readonly NoteVersion[],
  max = HISTORY_MAX_VERSIONS
): NoteVersion[] {
  return versions.slice(Math.max(0, max))
}
