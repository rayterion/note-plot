// Atalhos de teclado: uma tabela única, usada tanto para reagir às teclas quanto na ajuda (F1).

export type ShortcutAction = 'newNote' | 'newBlock' | 'fitView' | 'openFolder' | 'help'

export interface Shortcut {
  keys: string
  description: string
  action?: ShortcutAction
}

export const SHORTCUTS: Shortcut[] = [
  { keys: 'Ctrl+K', description: 'Buscar (↑/↓ escolhem, Enter vai até a nota, Esc limpa)' },
  { keys: 'Ctrl+N', description: 'Nova nota no centro da tela', action: 'newNote' },
  { keys: 'Ctrl+B', description: 'Novo bloco de categoria', action: 'newBlock' },
  { keys: 'Ctrl+0', description: 'Enquadrar todas as notas', action: 'fitView' },
  { keys: 'Ctrl+O', description: 'Trocar de pasta', action: 'openFolder' },
  { keys: 'Duplo clique no fundo', description: 'Nova nota ali' },
  { keys: 'Duplo clique na nota', description: 'Editar (Esc ou clicar fora salva)' },
  { keys: 'Arrastar a ponta do fio', description: 'Mudar a nota de bloco' },
  { keys: 'Arrastar o ponto azul', description: 'Ligar uma nota a outra' },
  { keys: 'Delete', description: 'Apagar o fio selecionado' },
  { keys: 'F1 ou ?', description: 'Mostrar esta ajuda', action: 'help' }
]

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  )
}

export function matchShortcut(event: KeyboardEvent): ShortcutAction | null {
  const typing = isTyping(event.target)
  const mod = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()
  if (mod && !event.shiftKey && !event.altKey) {
    if (key === 'o') return 'openFolder'
    if (typing) return null
    if (key === 'n') return 'newNote'
    if (key === 'b') return 'newBlock'
    if (key === '0') return 'fitView'
    return null
  }
  if (!mod && event.key === 'F1') return 'help'
  if (!mod && event.key === '?' && !typing) return 'help'
  return null
}
