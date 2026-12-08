// Cronômetro da revisão: quanto falta para responder a frente do card.
// Puro (recebe o tempo decorrido), para o componente só cuidar do relógio.

/** A partir de quantos segundos restantes o cronômetro fica vermelho. */
export const WARN_AT_SECONDS = 10

export type TimerPhase = 'normal' | 'warning' | 'expired'

export interface TimerState {
  /** Segundos inteiros restantes, arredondados para cima (mostra 30 até passar 1 s inteiro). */
  remaining: number
  phase: TimerPhase
}

export function timerState(limitSeconds: number, elapsedMs: number): TimerState {
  const elapsed = Math.max(0, elapsedMs)
  const remaining = Math.max(0, Math.ceil((limitSeconds * 1000 - elapsed) / 1000))
  const phase: TimerPhase =
    remaining === 0 ? 'expired' : remaining <= WARN_AT_SECONDS ? 'warning' : 'normal'
  return { remaining, phase }
}

/** 90 → "1:30". */
export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
