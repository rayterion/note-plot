// Cronômetro da revisão (ligado e quantos segundos), nesta máquina (localStorage), como a tinta.
// É ritmo pessoal, não regra da pasta: por isso não vai para .noteplot/settings/study.json.

const KEY = 'note-plot:review-timer'

export interface TimerPrefs {
  enabled: boolean
  /** Tempo para pensar na frente antes do aviso de ver a resposta. */
  seconds: number
}

export const MIN_TIMER_SECONDS = 1
export const MAX_TIMER_SECONDS = 3600

export const DEFAULT_TIMER: TimerPrefs = { enabled: true, seconds: 30 }

export function isValidTimerSeconds(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_TIMER_SECONDS && n <= MAX_TIMER_SECONDS
}

/** Cada campo estranho cai no padrão sozinho, sem levar o outro junto. */
export function loadTimerPrefs(): TimerPrefs {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULT_TIMER }
    const { enabled, seconds } = parsed as Record<string, unknown>
    return {
      enabled: typeof enabled === 'boolean' ? enabled : DEFAULT_TIMER.enabled,
      seconds:
        typeof seconds === 'number' && isValidTimerSeconds(seconds)
          ? seconds
          : DEFAULT_TIMER.seconds
    }
  } catch {
    return { ...DEFAULT_TIMER }
  }
}

export function saveTimerPrefs(prefs: TimerPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // Preferência é só conveniência; sem armazenamento, vale para esta sessão.
  }
}
