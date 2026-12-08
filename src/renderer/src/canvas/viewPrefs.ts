// Como ver o canvas de longe, nesta máquina (localStorage), como a tinta e o editor.

export interface ViewPrefs {
  /** De longe, a nota sem cor fica com um tom da cor do seu primeiro bloco. */
  inheritColors: boolean
  showMinimap: boolean
}

const KEY = 'note-plot:view'
const OFF: ViewPrefs = { inheritColors: false, showMinimap: false }

/** As duas vêm desligadas; só `true` liga. */
export function loadViewPrefs(): ViewPrefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (typeof raw !== 'object' || raw === null) return { ...OFF }
    const v = raw as Record<string, unknown>
    return { inheritColors: v['inheritColors'] === true, showMinimap: v['showMinimap'] === true }
  } catch {
    return { ...OFF }
  }
}

export function saveViewPrefs(prefs: ViewPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // Preferência é só conveniência; sem armazenamento, vale para esta sessão.
  }
}
