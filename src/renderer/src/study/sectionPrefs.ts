// Seções (blocos) escolhidas para revisar, nesta máquina (localStorage), uma escolha por pasta.
// Os ids de bloco são de cada pasta, então misturar pastas numa lista só não faria sentido.

const KEY = 'note-plot:review-sections'

type Saved = Record<string, string[]>

function readAll(): Saved {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Saved) : {}
  } catch {
    return {}
  }
}

/** null = todas as seções (o padrão, e também o que sobra de um valor estranho). */
export function loadSections(folder: string): string[] | null {
  const ids = readAll()[folder]
  if (!Array.isArray(ids) || ids.length === 0) return null
  return ids.every((id) => typeof id === 'string') ? ids : null
}

export function saveSections(folder: string, ids: string[] | null): void {
  const all = readAll()
  if (ids === null || ids.length === 0) delete all[folder]
  else all[folder] = ids
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // Preferência é só conveniência; sem armazenamento, vale para esta sessão.
  }
}
