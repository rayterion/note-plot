// Parser da busca: texto livre + filtros cat:, tag:, data:, ligada:.

export interface DateRange {
  from?: Date
  /** Exclusivo. */
  to?: Date
}

export interface QueryFilters {
  colors: string[]
  icons: string[]
  categories: string[]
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
const FILTERS = new Set(['cat', 'tag', 'data', 'ligada', 'cor', 'icone'])

// Nome do filtro sem acento: "ícone:" e "icone:" valem o mesmo.
const filterName = (raw: string) => raw.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function parseQuery(input: string, now: Date): ParsedQuery {
  const text: string[] = []
  const warnings: string[] = []
  const filters: QueryFilters = {
    colors: [],
    icons: [],
    categories: [],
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
    if (name === 'cat') filters.categories.push(value)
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
