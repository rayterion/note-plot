// Cartões vistos de longe: abaixo do zoom de detalhe, o título cresce para compensar o zoom.

/** Abaixo deste zoom o texto fica ilegível: o cartão mostra só ícone e título (bem menos para desenhar). */
export const DETAIL_ZOOM = 0.4

/** Tamanho do título na tela que se tenta manter, enquanto couber no cartão. */
const SCREEN_TARGET_PX = 12
/**
 * Tamanhos no canvas. O máximo cabe em três linhas (altura de linha 1,15) nos 138 px de conteúdo do
 * cartão de longe (200×160 com bordas e respiro, dentro do NOTE_FOOTPRINT): 3 × 40 × 1,15 = 138.
 */
export const FAR_TITLE_MIN = 16
export const FAR_TITLE_MAX = 40

export const isFarZoom = (zoom: number): boolean => zoom < DETAIL_ZOOM

/** Em degraus de 2 px: menos atualizações de estilo enquanto o zoom anda. */
export function farTitlePx(zoom: number): number {
  if (!(zoom > 0)) return FAR_TITLE_MAX
  const px = Math.round(SCREEN_TARGET_PX / zoom / 2) * 2
  return Math.min(FAR_TITLE_MAX, Math.max(FAR_TITLE_MIN, px))
}
