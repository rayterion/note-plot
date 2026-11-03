// Largura do painel lateral: os dois lados (canvas e painel) sempre com espaço mínimo.

export const MIN_SIDE = 320
export const DEFAULT_PANEL_WIDTH = 520

export function clampPanelWidth(desired: number, total: number): number {
  if (total < MIN_SIDE * 2) return Math.round(total / 2)
  return Math.round(Math.min(Math.max(desired, MIN_SIDE), total - MIN_SIDE))
}

/** Duplo clique na divisória: metade da janela, ou de volta à largura anterior. */
export function toggleHalf(
  width: number,
  total: number,
  previous: number
): { width: number; previous: number } {
  const half = Math.round(total / 2)
  return width === half
    ? { width: clampPanelWidth(previous, total), previous }
    : { width: half, previous: width }
}
