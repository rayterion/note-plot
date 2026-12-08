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

/**
 * Abaixo deste zoom nem o título de longe no máximo (FAR_TITLE_MAX × zoom < 8 px) dá para ler: o
 * canvas vira mapa. Cartão vira bloco de cor com ícone ou inicial; quem nomeia são os rótulos.
 */
export const MAP_ZOOM = 0.2

/** O menor zoom do canvas (minZoom do React Flow). */
export const MIN_ZOOM = 0.05

export type ZoomTier = 'detail' | 'far' | 'map'

/** Três jeitos de ver: de perto (tudo), de longe (só título) e mapa (só cor e rótulos). */
export function zoomTier(zoom: number): ZoomTier {
  if (!(zoom >= MAP_ZOOM)) return 'map'
  return zoom < DETAIL_ZOOM ? 'far' : 'detail'
}

/** Tamanho na tela dos rótulos que não encolhem com o zoom (blocos, áreas, notas marcadas). */
export const LABEL_SCREEN_PX = 14

/**
 * Tamanho no canvas que mostra um rótulo com LABEL_SCREEN_PX na tela. De perto, é texto normal;
 * em degraus de 2 px, como o título de longe.
 */
export function labelPx(zoom: number): number {
  const z = zoom > MIN_ZOOM ? zoom : MIN_ZOOM
  return Math.max(LABEL_SCREEN_PX, Math.round(LABEL_SCREEN_PX / z / 2) * 2)
}
