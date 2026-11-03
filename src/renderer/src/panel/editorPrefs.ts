// Preferências do editor nesta máquina (localStorage): quebra de linha, fonte e tamanho da fonte.

export const FONT_MIN = 10
export const FONT_MAX = 28
export const FONT_DEFAULT = 14

export interface EditorPrefs {
  wrap: boolean
  mono: boolean
  /** Em px. Ctrl+= / Ctrl+- dentro do editor; Ctrl+0 volta ao padrão. */
  fontSize: number
}

export const DEFAULT_PREFS: EditorPrefs = { wrap: true, mono: false, fontSize: FONT_DEFAULT }

const PREFS_KEY = 'note-plot:editor'

const clampFont = (n: number) => Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(n)))

/** Tolerante: o que estiver estranho volta ao padrão, campo a campo. */
export function parsePrefs(raw: string | null): EditorPrefs {
  let data: unknown
  try {
    data = JSON.parse(raw ?? '{}')
  } catch {
    return { ...DEFAULT_PREFS }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ...DEFAULT_PREFS }
  const d = data as Record<string, unknown>
  return {
    wrap: typeof d['wrap'] === 'boolean' ? d['wrap'] : DEFAULT_PREFS.wrap,
    mono: typeof d['mono'] === 'boolean' ? d['mono'] : DEFAULT_PREFS.mono,
    fontSize:
      typeof d['fontSize'] === 'number' && Number.isFinite(d['fontSize'])
        ? clampFont(d['fontSize'])
        : DEFAULT_PREFS.fontSize
  }
}

/** +1 / -1 px; 0 volta ao padrão. */
export function stepFontSize(size: number, delta: -1 | 0 | 1): number {
  return delta === 0 ? FONT_DEFAULT : clampFont(size + delta)
}

export function loadPrefs(): EditorPrefs {
  try {
    return parsePrefs(localStorage.getItem(PREFS_KEY))
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function savePrefs(prefs: EditorPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Preferência é só conveniência; sem armazenamento, vale para esta sessão.
  }
}
