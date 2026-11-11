// Listas de tarefas dentro do .txt: linhas que começam com `[ ]` ou `[x]` (com ou sem `- ` antes).
// O arquivo continua texto puro; o cartão só desenha a caixinha e, ao clicar, troca o caractere.

/** Marcador no começo da linha: recuo, traço opcional, `[ ]` ou `[x]` e um espaço (ou fim da linha). */
const CHECK = /^([ \t]*(?:[-*+][ \t]+)?\[)([ xX])(\](?:[ \t]+|$))(.*)$/

export interface CheckItem {
  /** Linha (a partir de 0) em que a tarefa está. */
  line: number
  checked: boolean
  label: string
}

export type TextLine =
  | { kind: 'text'; text: string }
  /** `index` é a posição entre as tarefas do texto (a primeira é 0). */
  | { kind: 'check'; index: number; checked: boolean; label: string }

export interface CheckProgress {
  done: number
  total: number
}

export function parseChecklist(text: string): CheckItem[] {
  const items: CheckItem[] = []
  text.split('\n').forEach((raw, line) => {
    const m = CHECK.exec(raw)
    if (m) items.push({ line, checked: m[2] !== ' ', label: m[4]!.trim() })
  })
  return items
}

/** O texto linha a linha, dizendo quais são tarefas: é o que o cartão desenha. */
export function checklistLines(text: string): TextLine[] {
  let index = 0
  return text.split('\n').map((raw): TextLine => {
    const m = CHECK.exec(raw)
    return m
      ? { kind: 'check', index: index++, checked: m[2] !== ' ', label: m[4]!.trim() }
      : { kind: 'text', text: raw }
  })
}

/** Quantas tarefas e quantas feitas; null se o texto não tem nenhuma. */
export function checkProgress(text: string): CheckProgress | null {
  // Caminho rápido para arquivos grandes sem nenhuma caixinha.
  if (!text.includes('[')) return null
  const items = parseChecklist(text)
  if (items.length === 0) return null
  return { done: items.filter((i) => i.checked).length, total: items.length }
}

/**
 * Marca ou desmarca a tarefa de número `index`; só aquele caractere muda. null se não há essa tarefa
 * (o texto mudou desde que o cartão foi desenhado).
 */
export function toggleCheck(text: string, index: number): string | null {
  if (!Number.isInteger(index) || index < 0) return null
  const lines = text.split('\n')
  let seen = 0
  for (let i = 0; i < lines.length; i++) {
    const m = CHECK.exec(lines[i]!)
    if (!m) continue
    if (seen++ === index) {
      lines[i] = `${m[1]}${m[2] === ' ' ? 'x' : ' '}${m[3]}${m[4]}`
      return lines.join('\n')
    }
  }
  return null
}
