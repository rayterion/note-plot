// Frente e verso de um card de estudo, tirados do próprio .txt.
//
// - Uma linha só com `---` separa a pergunta (antes) da resposta (depois).
// - Lacunas `{{c1::resposta}}` ou `{{c1::resposta::dica}}` ficam escondidas na frente.
// - Sem nada disso, vale a regra de sempre: a frente é o título e o verso é o conteúdo inteiro.
//
// O arquivo não muda: é só a forma de mostrar. As lacunas não se confundem com as variáveis de
// template (`{{nome}}`), que não aceitam `::`.

const SEPARATOR = /^[ \t]*-{3,}[ \t]*$/
export interface CardFaces {
  /** Texto mostrado sob o título antes da resposta; null = só o título. */
  front: string | null
  /** A frente com as lacunas preenchidas, mostrada depois de revelar; null = igual à frente. */
  frontRevealed: string | null
  /** O que aparece ao revelar, no leitor. Pode ser vazio (card só de lacunas). */
  back: string
  /** Quantas lacunas a frente esconde. */
  blanks: number
}

const CLOZE_OPEN = /\{\{c\d+::/g

export interface Cloze {
  /** Onde a lacuna começa e termina (exclusivo) no texto. */
  start: number
  end: number
  answer: string
  /** Dica mostrada no lugar da resposta; null = sem dica. */
  hint: string | null
}

/**
 * Acha as lacunas contando chaves: a resposta pode ter chaves de LaTeX (`{{c1::$\frac{a}{b}$}}`), e
 * só o `}}` que fecha fora delas termina a lacuna. `::` fora de chaves separa a dica.
 */
export function findClozes(text: string): Cloze[] {
  const found: Cloze[] = []
  CLOZE_OPEN.lastIndex = 0
  for (let m = CLOZE_OPEN.exec(text); m; m = CLOZE_OPEN.exec(text)) {
    const from = m.index + m[0].length
    let depth = 0
    let split = -1
    let close = -1
    for (let i = from; i < text.length; i++) {
      const ch = text[i]
      if (ch === '\\') {
        i++ // `\{` e `\}` são chaves escritas, não contam
      } else if (ch === '{') {
        depth++
      } else if (ch === '}') {
        if (depth > 0) depth--
        else if (text[i + 1] === '}') {
          close = i
          break
        }
      } else if (ch === ':' && text[i + 1] === ':' && depth === 0 && split < 0) {
        split = i
      }
    }
    if (close < 0) continue
    const answer = text.slice(from, split < 0 ? close : split)
    if (answer === '') continue
    const hint = split < 0 ? '' : text.slice(split + 2, close).trim()
    found.push({ start: m.index, end: close + 2, answer, hint: hint || null })
    CLOZE_OPEN.lastIndex = close + 2
  }
  return found
}

function replaceClozes(text: string, replace: (cloze: Cloze) => string): string {
  let out = ''
  let at = 0
  for (const cloze of findClozes(text)) {
    out += text.slice(at, cloze.start) + replace(cloze)
    at = cloze.end
  }
  return out + text.slice(at)
}

/** Troca cada lacuna por `[...]` (ou pela dica, `[dica]`). */
export function hideClozes(text: string): { text: string; blanks: number } {
  let blanks = 0
  const hidden = replaceClozes(text, ({ hint }) => {
    blanks++
    return hint ? `[${hint}]` : '[...]'
  })
  return { text: hidden, blanks }
}

/** Troca cada lacuna pela resposta. */
export function fillClozes(text: string): string {
  return replaceClozes(text, ({ answer }) => answer)
}

/** Parte antes e depois da primeira linha `---`; null se não há separador com pergunta antes. */
export function splitAtSeparator(text: string): { before: string; after: string } | null {
  const lines = text.split('\n')
  const at = lines.findIndex((l) => SEPARATOR.test(l))
  if (at < 0) return null
  const before = lines.slice(0, at).join('\n').trim()
  // Um `---` logo no começo é enfeite, não separador: não há pergunta antes dele.
  if (!before) return null
  return {
    before,
    after: lines
      .slice(at + 1)
      .join('\n')
      .replace(/^\n+/, '')
  }
}

export function cardFaces(text: string): CardFaces {
  const split = splitAtSeparator(text)
  if (split) {
    const { text: front, blanks } = hideClozes(split.before)
    return {
      front,
      frontRevealed: blanks > 0 ? fillClozes(split.before) : null,
      // Lacunas no verso já aparecem respondidas: ele só é visto depois de revelar.
      back: fillClozes(split.after),
      blanks
    }
  }
  const { text: hidden, blanks } = hideClozes(text)
  if (blanks > 0) {
    return { front: hidden.trim(), frontRevealed: fillClozes(text).trim(), back: '', blanks }
  }
  return { front: null, frontRevealed: null, back: text, blanks: 0 }
}

export interface CardSources {
  /**
   * Texto-fonte da pergunta, com as lacunas ainda escritas (quem desenha decide se esconde ou
   * mostra); null = a frente é só o título.
   */
  front: string | null
  /** Texto-fonte do verso; vazio num card só de lacunas. */
  back: string
  blanks: number
}

/** Como `cardFaces`, mas devolve o texto cru de cada lado, para ser desenhado com formatação. */
export function cardSources(text: string): CardSources {
  const split = splitAtSeparator(text)
  if (split) {
    return { front: split.before, back: split.after, blanks: findClozes(split.before).length }
  }
  const blanks = findClozes(text).length
  return blanks > 0
    ? { front: text.trim(), back: '', blanks }
    : { front: null, back: text, blanks: 0 }
}
