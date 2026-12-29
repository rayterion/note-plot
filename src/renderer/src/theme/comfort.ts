// Conforto do tema da noite: o brilho do texto e a força das cores (styles/tokens.css).
// Fica nesta máquina (localStorage): depende da tela e dos olhos de quem usa.

export const COMFORTS = ['soft', 'medium', 'strong'] as const
export type Comfort = (typeof COMFORTS)[number]

const KEY = 'note-plot:comfort'

const isComfort = (v: unknown): v is Comfort =>
  typeof v === 'string' && (COMFORTS as readonly string[]).includes(v)

export function loadComfort(): Comfort {
  try {
    const saved = localStorage.getItem(KEY)
    return isComfort(saved) ? saved : 'medium'
  } catch {
    return 'medium'
  }
}

export function saveComfort(comfort: Comfort): void {
  try {
    localStorage.setItem(KEY, comfort)
  } catch {
    // Preferência é só conveniência; sem armazenamento, vale para esta sessão.
  }
}

export function applyComfort(comfort: Comfort): void {
  if (typeof document !== 'undefined') document.documentElement.dataset['comfort'] = comfort
}
