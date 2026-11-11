// Tags livres da nota (metadado). A busca compara sem acento e sem caixa, então duas tags que só
// diferem nisso são a mesma: fica a primeira como foi escrita.

import { fold } from './fold'

export const MAX_TAGS = 30
export const MAX_TAG_LENGTH = 40

/** Uma tag como o usuário digitou: sem `#`, sem espaços (viram hífen) e sem vírgula. */
export function cleanTag(raw: string): string {
  return raw
    .normalize('NFC')
    .trim()
    .replace(/^#+/, '')
    .replace(/[,;]+/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, MAX_TAG_LENGTH)
    .replace(/-+$/, '')
}

/** Lista pronta para gravar: limpa, sem vazias e sem repetidas (ignorando acento e caixa). */
export function normalizeTags(raw: readonly string[]): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of raw) {
    const tag = cleanTag(item)
    const key = fold(tag)
    if (!tag || seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length === MAX_TAGS) break
  }
  return tags
}

/** O que foi digitado no campo: várias tags separadas por vírgula, ponto e vírgula ou espaço. */
export function parseTagInput(input: string): string[] {
  return normalizeTags(input.split(/[\s,;]+/))
}

/** Todas as tags em uso, sem repetir, da mais usada para a menos usada (empate: ordem alfabética). */
export function tagsInUse(notes: readonly { tags: readonly string[] }[]): string[] {
  const count = new Map<string, { tag: string; n: number }>()
  for (const note of notes) {
    for (const tag of note.tags) {
      const key = fold(tag)
      const entry = count.get(key)
      if (entry) entry.n++
      else count.set(key, { tag, n: 1 })
    }
  }
  return [...count.values()]
    .sort((a, b) => b.n - a.n || fold(a.tag).localeCompare(fold(b.tag)))
    .map((e) => e.tag)
}

/** Sugestões para o campo: tags em uso que a nota ainda não tem e que começam com o digitado. */
export function suggestTags(
  inUse: readonly string[],
  current: readonly string[],
  typed: string,
  limit = 8
): string[] {
  const has = new Set(current.map(fold))
  const prefix = fold(cleanTag(typed))
  return inUse.filter((t) => !has.has(fold(t)) && fold(t).startsWith(prefix)).slice(0, limit)
}
