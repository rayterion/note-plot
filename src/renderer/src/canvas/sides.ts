// De que lado de cada caixa sai o fio. Saindo pelos lados que se olham, a curva vai pelo vão
// entre as duas caixas em vez de dar a volta por cima delas.

export type Side = 'top' | 'right' | 'bottom' | 'left'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Sides {
  source: Side
  target: Side
}

/** Lados que se olham: no eixo em que o vão entre as caixas é maior. */
export function facingSides(a: Box, b: Box): Sides {
  // Vão entre as bordas (negativo quando as caixas se sobrepõem naquele eixo).
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
  const dx = b.x + b.w / 2 - (a.x + a.w / 2)
  const dy = b.y + b.h / 2 - (a.y + a.h / 2)
  if (gapX > gapY) {
    return dx >= 0 ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  }
  return dy >= 0 ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
}
