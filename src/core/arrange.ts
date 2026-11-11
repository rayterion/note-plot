// Jeitos de organizar as notas: cada clique no botão "Organizar" passa para o próximo.

import { fold } from './fold'
import { BLOCK_COLUMNS } from './layout'

export type ArrangeMode = 'grid' | 'column' | 'pairs' | 'title' | 'recent'

interface ArrangeSpec {
  /** Como o aviso diz: "Organizado em grade". */
  label: string
  /** Colunas embaixo do bloco. Nunca mais que as da grade: os blocos vizinhos não se invadem. */
  columns: number
  order: 'reading' | 'title' | 'recent'
}

export const ARRANGE_SPECS: Record<ArrangeMode, ArrangeSpec> = {
  grid: { label: 'em grade', columns: BLOCK_COLUMNS, order: 'reading' },
  column: { label: 'em coluna', columns: 1, order: 'reading' },
  pairs: { label: 'em duas colunas', columns: 2, order: 'reading' },
  title: { label: 'por título (A–Z)', columns: BLOCK_COLUMNS, order: 'title' },
  recent: { label: 'pelas mais recentes', columns: BLOCK_COLUMNS, order: 'recent' }
}

/** A ordem em que os cliques passam pelos jeitos; o primeiro é o de sempre (grade). */
export const ARRANGE_MODES = Object.keys(ARRANGE_SPECS) as ArrangeMode[]

export const isArrangeMode = (v: unknown): v is ArrangeMode =>
  typeof v === 'string' && Object.hasOwn(ARRANGE_SPECS, v)

/** O jeito seguinte, dando a volta no fim. */
export function nextArrangeMode(mode: ArrangeMode | null): ArrangeMode {
  const at = mode === null ? -1 : ARRANGE_MODES.indexOf(mode)
  return ARRANGE_MODES[(at + 1) % ARRANGE_MODES.length]!
}

interface Sortable {
  id: string
  title: string
  updatedAt: string
  position: { x: number; y: number }
}

/** Ordem das notas num jeito de organizar. Empates caem na ordem de leitura, depois no id. */
export function arrangeOrder<T extends Sortable>(notes: readonly T[], mode: ArrangeMode): T[] {
  const reading = (a: T, b: T) =>
    a.position.y - b.position.y || a.position.x - b.position.x || a.id.localeCompare(b.id)
  const { order } = ARRANGE_SPECS[mode]
  return [...notes].sort((a, b) => {
    if (order === 'title') {
      // Notas sem título vão para o fim, em vez de abrirem a lista.
      const ta = fold(a.title.trim())
      const tb = fold(b.title.trim())
      if ((ta === '') !== (tb === '')) return ta === '' ? 1 : -1
      return ta.localeCompare(tb, 'pt', { numeric: true }) || reading(a, b)
    }
    if (order === 'recent') return b.updatedAt.localeCompare(a.updatedAt) || reading(a, b)
    return reading(a, b)
  })
}
