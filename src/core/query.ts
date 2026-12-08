// Parser da busca: texto livre + filtros cat:, tag:, data:, ligada:.

import { INK_NAMES, type InkLevel } from './ink'

export interface DateRange {
  from?: Date
  /** Exclusivo. */
  to?: Date
}

export interface QueryFilters {
  /** Fase 7: novo | aprendendo | revisao | pausado | adiado */
  states: string[]
  /** Fase 7: hoje | atrasada | Nd */
  due: string[]
  /** Fase 7: todos | notas | estudos */
  space: string[]
  /** Tinta da memória: apagada | fraca | desbotando | boa | firme (vários = qualquer um). */
  memory: InkLevel[]
  /** Listas de tarefas: abertas | feitas | sim | nao (vários = qualquer um). */
  tasks: string[]
  colors: string[]
  icons: string[]
  categories: string[]
  /** Nomes (ou parte) das áreas em que a nota está; "nenhuma" = fora de todas. */
  areas: string[]
  tags: string[]
  linkedTo: string[]
  dates: DateRange[]
}

export interface ParsedQuery {
  text: string
  filters: QueryFilters
  warnings: string[]
  /** Nada para buscar: o canvas volta ao normal. */
  isEmpty: boolean
}

const TOKEN = /(\p{L}+):(?:"([^"]*)"|(\S*))|\S+/gu
const FILTERS = new Set([
  'cat',
  'tag',
  'data',
  'ligada',
  'cor',
  'icone',
  'estado',
  'vence',
  'espaco',
  'memoria',
  'tarefas',
  'tarefa',
  'area'
])
const STATES = new Set(['novo', 'aprendendo', 'revisao', 'pausado', 'adiado'])
const SPACES = new Set(['todos', 'notas', 'estudos'])
// Singular e plural valem o mesmo: tarefas:aberta = tarefas:abertas.
const TASKS: Record<string, string> = {
  abertas: 'abertas',
  aberta: 'abertas',
  pendentes: 'abertas',
  pendente: 'abertas',
  feitas: 'feitas',
  feita: 'feitas',
  sim: 'sim',
  nao: 'nao'
}
const isDueValue = (v: string) => v === 'hoje' || v === 'atrasada' || /^\d+d$/.test(v)

// Nome do filtro sem acento: "ícone:" e "icone:" valem o mesmo.
const filterName = (raw: string) => raw.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function parseQuery(input: string, now: Date): ParsedQuery {
  const text: string[] = []
  const warnings: string[] = []
  const filters: QueryFilters = {
    states: [],
    due: [],
    space: [],
    memory: [],
    tasks: [],
    colors: [],
    icons: [],
    categories: [],
    areas: [],
    tags: [],
    linkedTo: [],
    dates: []
  }

  for (const m of input.matchAll(TOKEN)) {
    const name = m[1] ? filterName(m[1]) : undefined
    if (!name || !FILTERS.has(name)) {
      text.push(m[0])
      continue
    }
    const value = (m[2] ?? m[3] ?? '').trim()
    if (!value) {
      warnings.push(`Filtro ${name}: sem valor`)
      continue
    }
    const folded = filterName(value)
    if (name === 'memoria') {
      const level = (INK_NAMES as readonly string[]).indexOf(folded)
      if (level < 0) warnings.push(`Valor desconhecido em memória:${value}`)
      else filters.memory.push(level as InkLevel)
      continue
    }
    if (name === 'tarefas' || name === 'tarefa') {
      const task = Object.hasOwn(TASKS, folded) ? TASKS[folded] : undefined
      if (task === undefined) warnings.push(`Valor desconhecido em tarefas:${value}`)
      else filters.tasks.push(task)
      continue
    }
    if (name === 'estado' || name === 'vence' || name === 'espaco') {
      const ok =
        name === 'estado'
          ? STATES.has(folded)
          : name === 'vence'
            ? isDueValue(folded)
            : SPACES.has(folded)
      const label = name === 'espaco' ? 'espaço' : name
      if (!ok) warnings.push(`Valor desconhecido em ${label}:${value}`)
      else
        (name === 'estado' ? filters.states : name === 'vence' ? filters.due : filters.space).push(
          folded
        )
      continue
    }
    if (name === 'cat') filters.categories.push(value)
    else if (name === 'area') filters.areas.push(value)
    else if (name === 'cor') filters.colors.push(value)
    else if (name === 'icone') filters.icons.push(value)
    else if (name === 'tag') filters.tags.push(value.replace(/^#/, ''))
    else if (name === 'ligada') filters.linkedTo.push(value)
    else {
      const range = parseDate(value, now)
      if (range) filters.dates.push(range)
      else warnings.push(`Data inválida em data:${value}`)
    }
  }

  const joined = text.join(' ')
  // espaço: só escolhe onde buscar; sozinho, lista tudo daquele espaço.
  const hasFilters = Object.values(filters).some((f) => f.length > 0)
  return { text: joined, filters, warnings, isEmpty: joined === '' && !hasFilters }
}

interface Period {
  start: Date
  end: Date
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

function parsePeriod(value: string, now: Date): Period | null {
  const today = startOfDay(now)
  if (value === 'hoje') return { start: today, end: addDays(today, 1) }
  if (value === 'ontem') return { start: addDays(today, -1), end: today }
  const lastDays = /^(\d+)d$/.exec(value)
  if (lastDays) {
    const n = Number(lastDays[1])
    return n > 0 ? { start: addDays(today, -(n - 1)), end: addDays(today, 1) } : null
  }
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value)
  if (!m) return null
  const y = Number(m[1])
  if (!m[2]) return { start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1) }
  const month = Number(m[2]) - 1
  if (month < 0 || month > 11) return null
  if (!m[3]) return { start: new Date(y, month, 1), end: new Date(y, month + 1, 1) }
  const d = Number(m[3])
  const start = new Date(y, month, d)
  if (start.getMonth() !== month || start.getDate() !== d) return null
  return { start, end: addDays(start, 1) }
}

function parseDate(value: string, now: Date): DateRange | null {
  const range = /^(.+)\.\.(.+)$/.exec(value)
  if (range) {
    const a = parsePeriod(range[1]!, now)
    const b = parsePeriod(range[2]!, now)
    return a && b ? { from: a.start, to: b.end } : null
  }
  const op = /^(>=|<=|>|<)(.+)$/.exec(value)
  const period = parsePeriod(op ? op[2]! : value, now)
  if (!period) return null
  switch (op?.[1]) {
    case '>':
      return { from: period.end }
    case '>=':
      return { from: period.start }
    case '<':
      return { to: period.start }
    case '<=':
      return { to: period.end }
    default:
      return { from: period.start, to: period.end }
  }
}
