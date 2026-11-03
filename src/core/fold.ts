// Comparação sem acento e sem caixa, mantendo o caminho de volta para o texto original (para destacar).

export type Range = [start: number, end: number]

const MARKS = /\p{M}/gu
const WORD = /[\p{L}\p{N}]/u

export const fold = (s: string): string => s.normalize('NFD').replace(MARKS, '').toLowerCase()

// Memória por caractere não ASCII: textos longos repetem os mesmos acentos milhares de vezes, e
// normalizar um caractere de cada vez custa caro. O alfabeto real é pequeno; o teto evita crescer à toa.
const CHAR_CACHE_MAX = 4096
const charCache = new Map<string, string>()
function foldChar(ch: string): string {
  let f = charCache.get(ch)
  if (f === undefined) {
    f = fold(ch)
    if (charCache.size >= CHAR_CACHE_MAX) charCache.clear()
    charCache.set(ch, f)
  }
  return f
}

/** `map[i]` é o índice no original do i-ésimo caractere do texto normalizado. */
export function foldWithMap(original: string): { folded: string; map: number[] } {
  // Caminho rápido: texto sem acentos só muda de caixa, e os índices não mudam.
  if (/^[\x00-\x7f]*$/.test(original)) {
    return {
      folded: original.toLowerCase(),
      map: Array.from({ length: original.length }, (_, i) => i)
    }
  }
  // Trechos ASCII vão em bloco; só os caracteres acentuados passam pela normalização Unicode.
  const parts: string[] = []
  const map: number[] = []
  const n = original.length
  let i = 0
  while (i < n) {
    if (original.charCodeAt(i) < 128) {
      let j = i + 1
      while (j < n && original.charCodeAt(j) < 128) j++
      parts.push(original.slice(i, j).toLowerCase())
      for (let k = i; k < j; k++) map.push(k)
      i = j
      continue
    }
    const ch = String.fromCodePoint(original.codePointAt(i)!)
    const f = foldChar(ch)
    for (let k = 0; k < f.length; k++) map.push(i)
    parts.push(f)
    i += ch.length
  }
  return { folded: parts.join(''), map }
}

/** Texto já normalizado, para buscar vários termos sem normalizar de novo. */
export interface FoldedText {
  original: string
  folded: string
  map: number[]
}

export const foldText = (original: string): FoldedText => ({ original, ...foldWithMap(original) })

/** Ocorrências de `term` no início de palavras de `text`, em índices do texto original. */
export function findTerm(text: string | FoldedText, term: string): Range[] {
  const needle = fold(term)
  if (!needle) return []
  const { original, folded, map } = typeof text === 'string' ? foldText(text) : text
  const ranges: Range[] = []
  for (let pos = folded.indexOf(needle); pos !== -1; pos = folded.indexOf(needle, pos + 1)) {
    if (pos > 0 && WORD.test(folded[pos - 1]!)) continue
    const last = map[pos + needle.length - 1]!
    let end = last + (original.codePointAt(last)! > 0xffff ? 2 : 1)
    while (end < original.length && /\p{M}/u.test(original[end]!)) end++
    ranges.push([map[pos]!, end])
  }
  return ranges
}
