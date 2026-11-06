// Modo IA na janela: quem está mexendo na pasta e o que acabou de mudar.

import type { AiSessionEnd, AiStatus } from '../../../core/aiBridge'
import type { NoteSummary } from '../../../core/board'
import type { Id } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import type { BoardState } from './boardStore'

/** Quanto tempo uma nota mexida pela IA fica acesa (a animação em styles.css dura menos). */
export const AI_TOUCH_MS = 2600

export interface AiSlice {
  ai: AiStatus
  /** Notas que a IA acabou de criar ou mudar. */
  aiTouched: Id[]
  applyAiStatus(status: AiStatus): void
  /** Chamada com as notas novas antes de trocar o estado: compara com as atuais. */
  markAiTouched(next: NoteSummary[]): void
  copyAiPrompt(): Promise<void>
  stopAiMode(): Promise<void>
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  attempt: (action: () => Promise<void>) => Promise<void>
}

const actionsLabel = (n: number) => (n === 1 ? '1 ação' : `${n} ações`)

function endMessage({ agent, actions, summary, reason }: AiSessionEnd): string {
  if (reason === 'stopped') return 'Modo IA encerrado'
  if (reason === 'expired') return `Modo IA encerrado: ${agent} parou de responder`
  const done = actions === 0 ? 'nada mudou' : actionsLabel(actions)
  return [`${agent} terminou`, done, summary].filter(Boolean).join(' · ')
}

export function createAiSlice({ api, set, get, attempt }: Ctx): AiSlice {
  let touchTimer: ReturnType<typeof setTimeout> | null = null

  const toast = (message: string) => set({ toast: { message, seq: (get().toast?.seq ?? 0) + 1 } })

  return {
    ai: { state: 'idle' },
    aiTouched: [],

    applyAiStatus(status) {
      const wasActive = get().ai.state === 'active'
      set({ ai: status })
      if (wasActive && status.state === 'idle' && status.last) toast(endMessage(status.last))
    },

    markAiTouched(next) {
      if (get().ai.state !== 'active') return
      const { notes } = get()
      const changed = next.filter(
        (n) => !notes[n.id] || JSON.stringify(notes[n.id]) !== JSON.stringify(n)
      )
      if (changed.length === 0) return
      set({ aiTouched: changed.map((n) => n.id) })
      if (touchTimer) clearTimeout(touchTimer)
      touchTimer = setTimeout(() => set({ aiTouched: [] }), AI_TOUCH_MS)
    },

    copyAiPrompt: () =>
      attempt(async () => {
        await api.copyAiPrompt()
        toast('Prompt copiado: cole na sua IA e diga o que você quer')
      }),

    stopAiMode: () => attempt(() => api.stopAiMode())
  }
}
