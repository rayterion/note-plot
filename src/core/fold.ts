// Comparação sem acento e sem caixa, mantendo o caminho de volta para o texto original (para destacar).

export type Range = [start: number, end: number]

const MARKS = /\p{M}/gu
const WORD = /[\p{L}\p{N}]/u

export const fold = (s: string): string => s.normalize('NFD').replace(MARKS, '').toLowerCase()

/** `map[i]` é o índice no original do i-ésimo caractere do texto normalizado. */
export function foldWithMap(original: string): { folded: string; map: number[] } {
  // Caminho rápido: texto sem acentos só muda de caixa, e os índices não mudam.
  if (/^[\x00-\x7f]*$/.test(original)) {
    return {
      folded: original.toLowerCase(),
      map: Array.from({ length: original.length }, (_, i) => i)
    }
  }
  let folded = ''
  const map: number[] = []
  let i = 0
  for (const ch of original) {
    const f = fold(ch)
    for (let k = 0; k < f.length; k++) map.push(i)
    folded += f
    i += ch.length
  }
  return { folded, map }
}

/** Ocorrências de `term` no início de palavras de `text`, em índices do texto original. */
export function findTerm(text: string, term: string): Range[] {
  const needle = fold(term)
  if (!needle) return []
  const { folded, map } = foldWithMap(text)
  const ranges: Range[] = []
  for (let pos = folded.indexOf(needle); pos !== -1; pos = folded.indexOf(needle, pos + 1)) {
    if (pos > 0 && WORD.test(folded[pos - 1]!)) continue
    const last = map[pos + needle.length - 1]!
    let end = last + (text.codePointAt(last)! > 0xffff ? 2 : 1)
    while (end < text.length && /\p{M}/u.test(text[end]!)) end++
    ranges.push([map[pos]!, end])
  }
  return ranges
}
