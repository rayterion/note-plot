// Frente e verso de um card de estudo, tirados do próprio .txt.
//
// - Uma linha só com `---` separa a pergunta (antes) da resposta (depois).
// - Lacunas `{{c1::resposta}}` ou `{{c1::resposta::dica}}` ficam escondidas na frente.
// - Sem nada disso, vale a regra de sempre: a frente é o título e o verso é o conteúdo inteiro.
//
// O arquivo não muda: é só a forma de mostrar. As lacunas não se confundem com as variáveis de
// template (`{{nome}}`), que não aceitam `::`.

const SEPARATOR = /^[ \t]*-{3,}[ \t]*$/
const CLOZE = /\{\{c\d+::((?:(?!\}\}|::)[\s\S])+)(?:::((?:(?!\}\})[\s\S])*))?\}\}/g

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

/** Troca cada lacuna por `[...]` (ou pela dica, `[dica]`). */
export function hideClozes(text: string): { text: string; blanks: number } {
  let blanks = 0
  const hidden = text.replace(CLOZE, (_whole, _answer: string, hint?: string) => {
    blanks++
    return hint?.trim() ? `[${hint.trim()}]` : '[...]'
  })
  return { text: hidden, blanks }
}

/** Troca cada lacuna pela resposta. */
export function fillClozes(text: string): string {
  return text.replace(CLOZE, (_whole, answer: string) => answer)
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
