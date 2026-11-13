// Formatação visual do texto de uma nota: um subconjunto de Markdown, fórmulas LaTeX e as lacunas
// dos cards. O .txt não muda; isto é só a forma de mostrar. Sem DOM aqui: sai uma árvore que a
// janela desenha (e que os testes conferem).
//
// Feito para conviver com o que já existe no app:
// - quebras de linha valem como estão (uma nota em texto puro continua igual);
// - `#tag` não é título (título pede espaço depois do `#`);
// - `R$ 50` e `US$5` não abrem fórmula; `snake_case` não vira itálico;
// - `[ ]` e `[x]` no começo da linha são tarefas, com o mesmo número que o cartão usa para marcar;
// - `{{c1::resposta}}` é lacuna (escondida ou mostrada), `{{nome}}` continua texto.

import { findClozes } from './card'
import { parseChecklist } from './checklist'

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'bold' | 'italic' | 'strike' | 'mark'; c: Inline[] }
  | { t: 'code'; v: string }
  /** Fórmula LaTeX; `display` = centralizada, em tamanho grande (`$$…$$`). */
  | { t: 'math'; v: string; display: boolean }
  | { t: 'link'; href: string; c: Inline[] }
  /** Lacuna escondida: `[...]` ou a dica. */
  | { t: 'blank'; hint: string | null }
  /** Lacuna revelada: a resposta, realçada. */
  | { t: 'answer'; c: Inline[] }
  | { t: 'br' }

export interface ListItem {
  c: Inline[]
  /** Tarefa `[ ]` / `[x]`. `index` é o número dela no texto (ver checklist.ts); null = só leitura. */
  task: { checked: boolean; index: number | null } | null
  children: ListBlock[]
}

export interface ListBlock {
  t: 'list'
  ordered: boolean
  /** Número do primeiro item de uma lista numerada. */
  start: number
  items: ListItem[]
}

export type CalloutKind = 'note' | 'tip' | 'important' | 'warning' | 'caution' | 'example'

export type Block =
  | { t: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; c: Inline[] }
  | { t: 'paragraph'; c: Inline[] }
  | ListBlock
  /** Citação (`>`); com `[!NOTE]` e parentes na primeira linha, vira um quadro de destaque. */
  | { t: 'quote'; kind: CalloutKind | null; title: Inline[]; blocks: Block[] }
  | { t: 'code'; lang: string; v: string }
  | { t: 'math'; v: string }
  | { t: 'rule' }
  | {
      t: 'table'
      align: ('left' | 'center' | 'right' | null)[]
      head: Inline[][]
      rows: Inline[][][]
    }

export interface RichOptions {
  /** Lacunas: 'hide' mostra `[...]` (frente do card); 'show' mostra a resposta realçada. */
  cloze?: 'hide' | 'show'
}

const CALLOUTS: Record<string, CalloutKind> = {
  note: 'note',
  nota: 'note',
  info: 'note',
  tip: 'tip',
  dica: 'tip',
  important: 'important',
  importante: 'important',
  warning: 'warning',
  aviso: 'warning',
  atencao: 'warning',
  caution: 'caution',
  cuidado: 'caution',
  danger: 'caution',
  example: 'example',
  exemplo: 'example'
}

const ALNUM = /[\p{L}\p{N}]/u
const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch)
const isAlnum = (ch: string | undefined) => ch !== undefined && ALNUM.test(ch)
const SAFE_LINK = /^(https?:\/\/|mailto:)/i
const AUTOLINK = /^https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"]/
/** Caracteres que `\` torna literais. Antes de letra, a barra fica (é LaTeX solto no texto). */
const ESCAPABLE = '\\`*_~=$[]{}#|>-!.+()'

// ---- Dentro da linha ----

/** Fim de `$…$` a partir de `from` (logo depois do `$` que abre); -1 se não fecha. */
function closeDollar(s: string, from: number): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') {
      i++
      continue
    }
    if (s[i] !== '$') continue
    // Regra do pandoc: o `$` que fecha vem colado no conteúdo e não é seguido de dígito ("$5 e $10").
    if (isSpace(s[i - 1]) || /\d/.test(s[i + 1] ?? '')) return -1
    return i
  }
  return -1
}

/** Onde fecha um par de marcadores de ênfase aberto em `from` (posição depois do marcador). */
function closeEmphasis(s: string, from: number, mark: string): number {
  for (let i = from; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\') {
      i++
      continue
    }
    // Código e fórmula não fecham ênfase: `**a `b**` c**`.
    if (ch === '`') {
      const end = s.indexOf('`', i + 1)
      if (end > 0) i = end
      continue
    }
    if (!s.startsWith(mark, i)) continue
    if (isSpace(s[i - 1])) continue
    const after = s[i + mark.length]
    if (mark === '*' && (after === '*' || s[i - 1] === '*')) continue
    if (mark === '_' && isAlnum(after)) continue
    if (i === from) continue
    return i
  }
  return -1
}

const EMPHASIS: { mark: string; t: 'bold' | 'italic' | 'strike' | 'mark' }[] = [
  { mark: '**', t: 'bold' },
  { mark: '__', t: 'bold' },
  { mark: '~~', t: 'strike' },
  { mark: '==', t: 'mark' },
  { mark: '*', t: 'italic' },
  { mark: '_', t: 'italic' }
]

export function parseInline(source: string, options: RichOptions = {}): Inline[] {
  const cloze = options.cloze ?? 'show'
  const clozes = new Map(findClozes(source).map((c) => [c.start, c]))
  const out: Inline[] = []
  let text = ''
  const flush = () => {
    if (text) out.push({ t: 'text', v: text })
    text = ''
  }
  const push = (node: Inline) => {
    flush()
    out.push(node)
  }

  let i = 0
  while (i < source.length) {
    const ch = source[i]!
    const next = source[i + 1]

    if (ch === '\n') {
      push({ t: 'br' })
      i++
      continue
    }

    if (ch === '\\') {
      // \( … \) e \[ … \]: os delimitadores de fórmula que as IAs mais usam.
      if (next === '(' || next === '[') {
        const close = source.indexOf(next === '(' ? '\\)' : '\\]', i + 2)
        if (close > 0) {
          push({ t: 'math', v: source.slice(i + 2, close).trim(), display: next === '[' })
          i = close + 2
          continue
        }
      }
      if (next !== undefined && ESCAPABLE.includes(next)) {
        text += next
        i += 2
        continue
      }
      text += ch
      i++
      continue
    }

    if (ch === '`') {
      let run = 1
      while (source[i + run] === '`') run++
      const fence = '`'.repeat(run)
      const close = source.indexOf(fence, i + run)
      if (close > 0) {
        push({ t: 'code', v: source.slice(i + run, close).replace(/^ (.*) $/s, '$1') })
        i = close + run
        continue
      }
      text += fence
      i += run
      continue
    }

    if (ch === '$') {
      if (next === '$') {
        const close = source.indexOf('$$', i + 2)
        if (close > i + 2) {
          push({ t: 'math', v: source.slice(i + 2, close).trim(), display: true })
          i = close + 2
          continue
        }
      } else if (!isSpace(next) && !isAlnum(source[i - 1])) {
        // Colado numa letra ou número ("R$", "US$5") é dinheiro, não fórmula.
        const close = closeDollar(source, i + 1)
        if (close > i + 1) {
          push({ t: 'math', v: source.slice(i + 1, close), display: false })
          i = close + 1
          continue
        }
      }
      text += ch
      i++
      continue
    }

    const found = ch === '{' ? clozes.get(i) : undefined
    if (found) {
      push(
        cloze === 'hide'
          ? { t: 'blank', hint: found.hint }
          : { t: 'answer', c: parseInline(found.answer, options) }
      )
      i = found.end
      continue
    }

    if (ch === '[') {
      const m = /^\[([^\]\n]+)\]\(([^()\s]+)\)/.exec(source.slice(i))
      if (m && SAFE_LINK.test(m[2]!)) {
        push({ t: 'link', href: m[2]!, c: parseInline(m[1]!, options) })
        i += m[0].length
        continue
      }
    }

    if (ch === 'h' && !isAlnum(source[i - 1])) {
      const m = AUTOLINK.exec(source.slice(i))
      if (m) {
        push({ t: 'link', href: m[0], c: [{ t: 'text', v: m[0] }] })
        i += m[0].length
        continue
      }
    }

    const emphasis = EMPHASIS.find((e) => source.startsWith(e.mark, i))
    if (emphasis) {
      const { mark, t } = emphasis
      const inside = i + mark.length
      // Abre colado na palavra; `_` no meio de uma palavra (snake_case) não abre.
      const opens = !isSpace(source[inside]) && !(mark[0] === '_' && isAlnum(source[i - 1]))
      const close = opens ? closeEmphasis(source, inside, mark) : -1
      if (close > 0) {
        push({ t, c: parseInline(source.slice(inside, close), options) })
        i = close + mark.length
        continue
      }
      text += mark
      i = inside
      continue
    }

    text += ch
    i++
  }
  flush()
  return out
}

// ---- Blocos ----

const FENCE = /^[ \t]*(```+|~~~+)[ \t]*([^\s`]*)[ \t]*$/
const HEADING = /^[ \t]{0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/
const RULE = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const QUOTE = /^[ \t]*>[ \t]?(.*)$/
const BULLET = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/
const BARE_TASK = /^([ \t]*)\[([ xX])\](?:[ \t]+(.*))?$/
const TASK = /^\[([ xX])\](?:[ \t]+(.*))?$/
const TABLE_RULE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/
const CALLOUT = /^\[!([\p{L}]+)\][ \t]*(.*)$/u

const indentOf = (ws: string) => [...ws].reduce((n, ch) => n + (ch === '\t' ? 4 : 1), 0)

/** Células de uma linha de tabela; `\|` é uma barra escrita. */
function tableCells(line: string): string[] {
  const cells: string[] = []
  let cell = ''
  const trimmed = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cell += '|'
      i++
    } else if (trimmed[i] === '|') {
      cells.push(cell.trim())
      cell = ''
    } else cell += trimmed[i]
  }
  cells.push(cell.trim())
  return cells
}

const isTableStart = (lines: string[], i: number) =>
  lines[i]!.includes('|') &&
  lines[i + 1] !== undefined &&
  lines[i + 1]!.includes('-') &&
  (lines[i + 1]!.includes('|') || lines[i]!.trim().startsWith('|')) &&
  TABLE_RULE.test(lines[i + 1]!)

/** Linha em que um bloco de fórmula aberto em `i` fecha; -1 se não fecha. */
function mathBlockEnd(lines: string[], i: number, open: string, close: string): number {
  const first = lines[i]!.trim()
  if (first.length >= open.length + close.length && first.endsWith(close)) return i
  for (let j = i + 1; j < lines.length; j++) {
    if (lines[j]!.trim().endsWith(close)) return j
  }
  return -1
}

interface Ctx {
  options: RichOptions
  /** Número de cada tarefa pela linha do texto original; null = sem marcar (trecho de citação). */
  taskAt: ((line: number) => number | null) | null
}

function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i]!
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    BULLET.test(line) ||
    BARE_TASK.test(line) ||
    isTableStart(lines, i) ||
    /^[ \t]*(\$\$|\\\[)/.test(line)
  )
}

function parseList(lines: string[], from: number, offset: number, ctx: Ctx) {
  interface Open {
    indent: number
    list: ListBlock
  }
  const root: ListBlock[] = []
  const stack: Open[] = []
  let i = from
  for (; i < lines.length; i++) {
    const line = lines[i]!
    const bullet = BULLET.exec(line)
    const bare = bullet ? null : BARE_TASK.exec(line)
    if (!bullet && !bare) {
      // Linha recuada depois de um item continua o texto dele.
      const last = stack.at(-1)?.list.items.at(-1)
      if (last && line.trim() !== '' && /^[ \t]+/.test(line) && !startsBlock(lines, i)) {
        last.c.push({ t: 'br' }, ...parseInline(line.trim(), ctx.options))
        continue
      }
      break
    }
    const indent = indentOf((bullet ?? bare)![1]!)
    const marker = bullet?.[2] ?? ''
    const ordered = /\d/.test(marker)
    const body = bullet ? bullet[3]! : line.trimStart()
    const task = TASK.exec(body)
    const item: ListItem = {
      c: parseInline(task ? (task[2] ?? '') : body, ctx.options),
      task: task
        ? { checked: task[1] !== ' ', index: ctx.taskAt ? ctx.taskAt(offset + i) : null }
        : null,
      children: []
    }
    while (stack.length > 0 && indent < stack.at(-1)!.indent) stack.pop()
    const top = stack.at(-1)
    if (top && indent === top.indent && top.list.ordered === ordered) {
      top.list.items.push(item)
      continue
    }
    const list: ListBlock = {
      t: 'list',
      ordered,
      start: ordered ? Number.parseInt(marker, 10) : 1,
      items: [item]
    }
    if (top && indent === top.indent) stack.pop() // mesma altura, outro tipo: lista nova
    const parent = stack.at(-1)?.list.items.at(-1)
    if (parent) parent.children.push(list)
    else root.push(list)
    stack.push({ indent, list })
  }
  return { blocks: root, next: i }
}

function parseBlocks(lines: string[], offset: number, ctx: Ctx): Block[] {
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]!
    if (line.trim() === '') {
      i++
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const mark = fence[1]!
      const body: string[] = []
      let j = i + 1
      for (; j < lines.length; j++) {
        const end = FENCE.exec(lines[j]!)
        if (end && end[1]!.startsWith(mark) && end[2] === '') break
        body.push(lines[j]!)
      }
      blocks.push({ t: 'code', lang: fence[2] ?? '', v: body.join('\n') })
      i = j + 1
      continue
    }

    const mathOpen = /^[ \t]*(\$\$|\\\[)/.exec(line)
    if (mathOpen) {
      const [open, close] = mathOpen[1] === '$$' ? ['$$', '$$'] : ['\\[', '\\]']
      const end = mathBlockEnd(lines, i, open, close)
      if (end >= 0) {
        const raw = lines
          .slice(i, end + 1)
          .join('\n')
          .trim()
        blocks.push({ t: 'math', v: raw.slice(open.length, raw.length - close.length).trim() })
        i = end + 1
        continue
      }
    }

    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({
        t: 'heading',
        level: heading[1]!.length as 1 | 2 | 3 | 4 | 5 | 6,
        c: parseInline(heading[2]!, ctx.options)
      })
      i++
      continue
    }

    if (RULE.test(line)) {
      blocks.push({ t: 'rule' })
      i++
      continue
    }

    if (QUOTE.test(line)) {
      const inner: string[] = []
      while (i < lines.length && QUOTE.test(lines[i]!)) inner.push(QUOTE.exec(lines[i++]!)![1]!)
      const callout = CALLOUT.exec(inner[0] ?? '')
      const key = callout?.[1]!.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      const kind = key !== undefined && Object.hasOwn(CALLOUTS, key) ? CALLOUTS[key]! : null
      blocks.push({
        t: 'quote',
        kind,
        title: kind ? parseInline(callout![2]!, ctx.options) : [],
        // As tarefas de dentro da citação não têm número: o cartão não as conta.
        blocks: parseBlocks(kind ? inner.slice(1) : inner, 0, { ...ctx, taskAt: null })
      })
      continue
    }

    if (isTableStart(lines, i)) {
      const head = tableCells(line)
      const align = tableCells(lines[i + 1]!).map((cell) => {
        const left = cell.startsWith(':')
        const right = cell.endsWith(':')
        return left && right ? 'center' : right ? 'right' : left ? 'left' : null
      })
      const rows: Inline[][][] = []
      let j = i + 2
      for (; j < lines.length && lines[j]!.trim() !== '' && lines[j]!.includes('|'); j++) {
        const cells = tableCells(lines[j]!)
        // Linha curta ganha células vazias; sobra é descartada, como nos outros leitores.
        rows.push(head.map((_, col) => parseInline(cells[col] ?? '', ctx.options)))
      }
      blocks.push({
        t: 'table',
        align: head.map((_, col) => align[col] ?? null),
        head: head.map((cell) => parseInline(cell, ctx.options)),
        rows
      })
      i = j
      continue
    }

    if (BULLET.test(line) || BARE_TASK.test(line)) {
      const list = parseList(lines, i, offset, ctx)
      blocks.push(...list.blocks)
      i = list.next
      continue
    }

    const paragraph = [line]
    i++
    while (i < lines.length && lines[i]!.trim() !== '' && !startsBlock(lines, i)) {
      paragraph.push(lines[i++]!)
    }
    blocks.push({ t: 'paragraph', c: parseInline(paragraph.join('\n'), ctx.options) })
  }
  return blocks
}

export function parseRich(source: string, options: RichOptions = {}): Block[] {
  const byLine = new Map(parseChecklist(source).map((item, index) => [item.line, index]))
  return parseBlocks(source.split('\n'), 0, {
    options,
    taskAt: (line) => byLine.get(line) ?? null
  })
}

// ---- Consultas sobre a árvore ----

export interface Formula {
  tex: string
  display: boolean
}

function inlineFormulas(nodes: Inline[], out: Formula[]): void {
  for (const n of nodes) {
    if (n.t === 'math') out.push({ tex: n.v, display: n.display })
    else if ('c' in n) inlineFormulas(n.c, out)
  }
}

function blockFormulas(blocks: Block[], out: Formula[]): void {
  const lists = (list: ListBlock) => {
    for (const item of list.items) {
      inlineFormulas(item.c, out)
      item.children.forEach(lists)
    }
  }
  for (const b of blocks) {
    if (b.t === 'math') out.push({ tex: b.v, display: true })
    else if (b.t === 'heading' || b.t === 'paragraph') inlineFormulas(b.c, out)
    else if (b.t === 'list') lists(b)
    else if (b.t === 'quote') {
      inlineFormulas(b.title, out)
      blockFormulas(b.blocks, out)
    } else if (b.t === 'table') {
      b.head.forEach((cell) => inlineFormulas(cell, out))
      b.rows.forEach((row) => row.forEach((cell) => inlineFormulas(cell, out)))
    }
  }
}

/** Todas as fórmulas de um texto (inclusive as de dentro das lacunas), na ordem. */
export function mathFormulas(source: string): Formula[] {
  const out: Formula[] = []
  blockFormulas(parseRich(source, { cloze: 'show' }), out)
  return out
}

/** Verdadeiro se o texto tem algo que a visão formatada desenha diferente do texto puro. */
export function hasRichMarkup(source: string): boolean {
  const blocks = parseRich(source, { cloze: 'show' })
  const plainInline = (nodes: Inline[]) => nodes.every((n) => n.t === 'text' || n.t === 'br')
  return !blocks.every((b) => b.t === 'paragraph' && plainInline(b.c))
}

/** O texto de uma linha sem a formatação (para títulos de janela, dicas e nomes de arquivo). */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      if (n.t === 'text' || n.t === 'code' || n.t === 'math') return n.v
      if (n.t === 'br') return ' '
      if (n.t === 'blank') return n.hint ? `[${n.hint}]` : '[...]'
      return inlineText(n.c)
    })
    .join('')
}
