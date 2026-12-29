// A doca, embaixo do canvas: criar, organizar, mudar a visão e chamar a IA.

import { Frame, LayoutGrid, Plus, Sparkles, SquareStack } from 'lucide-react'
import { usePresence } from '../theme/usePresence'

export interface AiPrompt {
  label: string
  title: string
  onCopy: () => void
}

export interface DockProps {
  /** Com várias notas selecionadas, a barra da seleção fica no lugar dela. */
  hidden: boolean
  onNewNote: () => void
  onNewBlock: () => void
  onNewArea: () => void
  onArrange: () => void
  aiPrompt?: AiPrompt
  /** O menu Visão. */
  children?: React.ReactNode
}

export function Dock({
  hidden,
  onNewNote,
  onNewBlock,
  onNewArea,
  onArrange,
  aiPrompt,
  children
}: DockProps): React.JSX.Element | null {
  const { mounted, leaving } = usePresence(!hidden)
  if (!mounted) return null
  return (
    <div
      className="dock"
      role="toolbar"
      aria-label="Criar e organizar"
      data-leaving={leaving || undefined}
      inert={leaving}
    >
      <button
        type="button"
        className="dock-main"
        aria-label="Nova nota"
        title="Nova nota (Ctrl+N)"
        onClick={onNewNote}
      >
        <Plus size={17} aria-hidden />
        <span>Nota</span>
      </button>
      <button
        type="button"
        aria-label="Novo bloco"
        title="Novo bloco (Ctrl+B)"
        onClick={onNewBlock}
      >
        <SquareStack size={16} aria-hidden />
        <span>Bloco</span>
      </button>
      <button
        type="button"
        aria-label="Nova área"
        title="Uma região colorida que agrupa notas e blocos; arraste cartões para dentro. Para envolver a seleção: Ctrl+G"
        onClick={onNewArea}
      >
        <Frame size={16} aria-hidden />
        <span>Área</span>
      </button>
      <button
        type="button"
        aria-label="Organizar tudo"
        title="Cada nota embaixo do seu bloco; as sem categoria, à esquerda. Cada clique organiza de um jeito: grade, coluna, duas colunas, por título, mais recentes"
        onClick={onArrange}
      >
        <LayoutGrid size={16} aria-hidden />
        <span>Organizar</span>
      </button>
      {children}
      {aiPrompt && (
        <>
          <span className="dock-divider" aria-hidden />
          <button
            type="button"
            className="dock-ai"
            aria-label={aiPrompt.label}
            title={aiPrompt.title}
            onClick={aiPrompt.onCopy}
          >
            <Sparkles size={16} aria-hidden />
            <span>{aiPrompt.label}</span>
          </button>
        </>
      )}
    </div>
  )
}
