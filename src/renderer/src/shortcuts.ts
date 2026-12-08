// Atalhos de teclado: uma tabela única, usada tanto para reagir às teclas quanto na ajuda (F1).

export type ShortcutAction =
  | 'newNote'
  | 'newBlock'
  | 'fitView'
  | 'openFolder'
  | 'help'
  | 'copyNote'
  | 'closePanel'
  | 'duplicateNote'
  | 'groupArea'

export interface Shortcut {
  keys: string
  description: string
  action?: ShortcutAction
}

export const SHORTCUTS: Shortcut[] = [
  {
    keys: 'Ctrl+K',
    description: 'Buscar (↑/↓ escolhem, Enter abre, Ctrl+Enter copia sem abrir, Esc limpa)'
  },
  { keys: 'Ctrl+N', description: 'Nova nota (abre no painel)', action: 'newNote' },
  {
    keys: 'Ctrl+Shift+C',
    description: 'Copiar o conteúdo da nota aberta ou selecionada',
    action: 'copyNote'
  },
  {
    keys: 'Ctrl+D',
    description: 'Duplicar a nota selecionada ou aberta (fora do texto)',
    action: 'duplicateNote'
  },
  { keys: 'Ctrl+S', description: 'Salvar agora (o painel também salva sozinho)' },
  {
    keys: 'Ctrl+E no painel',
    description:
      'Alternar entre Visual (títulos, listas, tabelas, fórmulas) e Texto (o arquivo cru, para editar)'
  },
  { keys: 'Ctrl+F no painel', description: 'Localizar e substituir no texto' },
  {
    keys: 'Ctrl+= / Ctrl+- no painel',
    description: 'Aumentar ou diminuir a fonte do editor (Ctrl+0 volta ao padrão)'
  },
  { keys: 'Esc', description: 'Fechar o painel (fora do texto)', action: 'closePanel' },
  { keys: 'Ctrl+B', description: 'Novo bloco de categoria', action: 'newBlock' },
  {
    keys: 'Ctrl+G',
    description: 'Agrupar as notas e blocos selecionados numa área colorida',
    action: 'groupArea'
  },
  {
    keys: 'Arrastar a aba da área',
    description:
      'Mover a área com tudo o que está dentro; as alças da borda mudam o tamanho. Soltar uma nota dentro a põe na área'
  },
  { keys: 'Ctrl+0', description: 'Enquadrar todas as notas', action: 'fitView' },
  { keys: 'Ctrl+O', description: 'Trocar de pasta', action: 'openFolder' },
  { keys: 'Duplo clique no fundo', description: 'Nova nota ali' },
  { keys: 'Duplo clique na nota', description: 'Abrir no painel lateral' },
  {
    keys: 'Botão direito na nota',
    description:
      'Copiar (ou preenchendo as {{variáveis}}), duplicar, histórico de versões, tags, cor, ícone, mover de aba, excluir'
  },
  {
    keys: 'Clique na caixinha do cartão',
    description: 'Marcar ou desmarcar uma tarefa: linhas que começam com [ ] ou [x] no texto'
  },
  { keys: 'Clique numa #tag do cartão', description: 'Buscar as notas com essa tag' },
  {
    keys: 'Organizar (várias vezes)',
    description:
      'Cada clique organiza de um jeito: grade, coluna, duas colunas, por título, mais recentes'
  },
  { keys: 'Lixeira no bloco', description: 'Excluir a categoria (as notas ficam, sem categoria)' },
  { keys: 'Arrastar a divisória', description: 'Mudar a largura do painel (duplo clique: metade)' },
  { keys: 'Arrastar a ponta do fio', description: 'Mudar a nota de bloco' },
  { keys: 'Arrastar o ponto azul', description: 'Ligar uma nota a outra' },
  { keys: 'Delete', description: 'Apagar o fio selecionado' },
  {
    keys: 'Shift+arrastar',
    description:
      'Selecionar vários cartões: cor, categoria, tag, mover ou excluir todos de uma vez (na aba Estudos, também revisar só os vencidos)'
  },
  {
    keys: '--- no texto (Estudos)',
    description: 'Separa pergunta e resposta do card; {{c1::palavra}} esconde a palavra até revelar'
  },
  { keys: 'Espaço (revisão)', description: 'Mostrar a resposta' },
  { keys: '1 · 2 · 3 · 4 (revisão)', description: 'Errei · Difícil · Bom · Fácil' },
  { keys: 'Ctrl+Z (revisão)', description: 'Desfazer a última resposta' },
  {
    keys: 'Botão direito → Mover',
    description: 'Levar a nota para Estudos (ou de volta para Notas)'
  },
  { keys: 'F1 ou ?', description: 'Mostrar esta ajuda', action: 'help' }
]

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target.getAttribute('contenteditable') === 'true' ||
    target.closest('.cm-editor') !== null ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  )
}

export function matchShortcut(event: KeyboardEvent): ShortcutAction | null {
  const typing = isTyping(event.target)
  const mod = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()
  if (mod && event.shiftKey && !event.altKey && key === 'c') return 'copyNote'
  if (!mod && event.key === 'Escape') return typing ? null : 'closePanel'
  if (mod && !event.shiftKey && !event.altKey) {
    if (key === 'o') return 'openFolder'
    if (typing) return null
    if (key === 'n') return 'newNote'
    if (key === 'd') return 'duplicateNote'
    if (key === 'b') return 'newBlock'
    if (key === 'g') return 'groupArea'
    if (key === '0') return 'fitView'
    return null
  }
  if (!mod && event.key === 'F1') return 'help'
  if (!mod && event.key === '?' && !typing) return 'help'
  return null
}
