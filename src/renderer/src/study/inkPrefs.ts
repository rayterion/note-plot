// Tinta da memória ligada ou não, nesta máquina (localStorage), como as preferências do editor.

const KEY = 'note-plot:ink'

/** Vem ligada; só "off" desliga. */
export function loadInkEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function saveInkEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEY, enabled ? 'on' : 'off')
  } catch {
    // Preferência é só conveniência; sem armazenamento, vale para esta sessão.
  }
}
