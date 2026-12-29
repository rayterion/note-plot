// O que a busca (Ctrl+K) sabe fazer, além de achar notas.

import {
  CircleHelp,
  FolderOpen,
  Frame,
  GraduationCap,
  LayoutGrid,
  Map as MapIcon,
  Maximize,
  Monitor,
  Moon,
  Play,
  Plus,
  Sparkles,
  SquareStack,
  StickyNote,
  Sun,
  Trash2,
  type LucideIcon
} from 'lucide-react'
import type { Space } from '../../core/model'
import type { Theme } from '../../core/theme'
import type { CanvasCommand } from './canvas/types'
import type { PaletteAction } from './components/SearchBar'

export interface PaletteContext {
  tab: Space
  theme: Theme
  showMinimap: boolean
  /** Com a revisão na frente, o canvas não aparece: nada de criar cartões nele. */
  reviewing: boolean
  /** Cards na fila de hoje. */
  pending: number
  canvas: (action: CanvasCommand['action']) => void
  arrangeAll: () => void
  copyAiPrompt: () => void
  setTab: (tab: Space) => void
  startReview: () => void
  setTheme: (theme: Theme) => void
  setShowMinimap: (on: boolean) => void
  chooseFolder: () => void
  openTrash: () => void
  showHelp: () => void
}

const THEME_ACTIONS: { theme: Theme; label: string; Icon: LucideIcon; keywords: string }[] = [
  { theme: 'dark', label: 'Tema da noite', Icon: Moon, keywords: 'escuro dark olhos' },
  { theme: 'light', label: 'Tema claro', Icon: Sun, keywords: 'light dia' },
  { theme: 'system', label: 'Tema do sistema', Icon: Monitor, keywords: 'automatico' }
]

export function paletteActions(ctx: PaletteContext): PaletteAction[] {
  const actions: PaletteAction[] = []
  const add = (
    id: string,
    label: string,
    Icon: LucideIcon,
    run: () => void,
    more: Pick<PaletteAction, 'keys' | 'keywords'> = {}
  ) => actions.push({ id, label, icon: <Icon size={15} aria-hidden />, run, ...more })

  if (!ctx.reviewing) {
    add('note', 'Nova nota', Plus, () => ctx.canvas('newNote'), {
      keys: 'Ctrl+N',
      keywords: 'criar'
    })
    add('block', 'Novo bloco', SquareStack, () => ctx.canvas('newBlock'), {
      keys: 'Ctrl+B',
      keywords: 'criar categoria'
    })
    add('area', 'Nova área', Frame, () => ctx.canvas('newArea'), { keywords: 'criar regiao' })
    add('arrange', 'Organizar tudo', LayoutGrid, ctx.arrangeAll, { keywords: 'arrumar grade' })
    add('fit', 'Enquadrar tudo', Maximize, () => ctx.canvas('fitView'), {
      keys: 'Ctrl+0',
      keywords: 'zoom ver'
    })
    add(
      'minimap',
      ctx.showMinimap ? 'Ocultar o minimapa' : 'Mostrar o minimapa',
      MapIcon,
      () => ctx.setShowMinimap(!ctx.showMinimap),
      { keywords: 'visao mapa' }
    )
    if (ctx.tab === 'study' && ctx.pending > 0) {
      add('review', `Começar a revisão (${ctx.pending})`, Play, ctx.startReview, {
        keywords: 'revisar estudar'
      })
    }
  }
  if (ctx.tab === 'notes') {
    add('tab', 'Ir para Estudos', GraduationCap, () => ctx.setTab('study'), { keywords: 'aba' })
  } else {
    add('tab', 'Ir para Notas', StickyNote, () => ctx.setTab('notes'), { keywords: 'aba' })
  }
  add(
    'ai',
    ctx.tab === 'study' ? 'Copiar prompt de flashcards' : 'Copiar prompt para IA',
    Sparkles,
    ctx.copyAiPrompt,
    { keywords: 'claude inteligencia' }
  )
  for (const { theme, label, Icon, keywords } of THEME_ACTIONS) {
    if (theme !== ctx.theme)
      add(`theme-${theme}`, label, Icon, () => ctx.setTheme(theme), { keywords })
  }
  add('folder', 'Trocar de pasta', FolderOpen, ctx.chooseFolder, { keys: 'Ctrl+O' })
  add('trash', 'Abrir a lixeira', Trash2, ctx.openTrash, { keywords: 'excluidas restaurar' })
  add('help', 'Ver os atalhos', CircleHelp, ctx.showHelp, { keys: 'F1', keywords: 'ajuda teclado' })
  return actions
}
