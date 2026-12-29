// Modo IA na janela: quem está mexendo na pasta e o que acabou de mudar.

import type { AiFocus, AiSessionEnd, AiStatus } from '../../../core/aiBridge'
import type { NoteSummary } from '../../../core/board'
import type { Id, Space } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import type { BoardState } from './boardStore'

/** Quanto tempo uma nota mexida pela IA fica acesa (a animação em styles/overlays.css dura menos). */
export const AI_TOUCH_MS = 2600

/** Depois de o usuário soltar o canvas, a câmera espera isto antes de voltar a seguir a IA. */
export const AI_FOLLOW_PAUSE_MS = 4000
/** A mesma nota duas vezes nesse intervalo é um pedido só (mudança no board + pedido da IA). */
const SAME_TARGET_MS = 200

export interface AiSlice {
  ai: AiStatus
  /** Notas que a IA acabou de criar ou mudar. */
  aiTouched: Id[]
  applyAiStatus(status: AiStatus): void
  /** Chamada com as notas novas antes de trocar o estado; devolve a única mudada, se foi uma. */
  markAiTouched(next: NoteSummary[]): Id | null
  /** A câmera acompanha a IA, de aba em aba. O botão no aviso liga e desliga. */
  aiFollow: boolean
  toggleAiFollow(): void
  followAi(target: AiFocus): void
  /** O usuário está movendo o canvas ou uma nota: a câmera não disputa com ele. */
  setUserNavigating(active: boolean): void
  /** Copia o prompt da aba aberta: Notas ou Estudos (flashcards). */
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
  let handsOnUntil = 0
  let lastTarget: { id: Id; at: number } | null = null

  /** Sessão de revisão e caixas abertas têm prioridade: nada as tira da frente do usuário. */
  function userIsBusy(): boolean {
    const { review, trash, studySettings, template } = get()
    return Boolean(review || trash || studySettings || template) || Date.now() < handsOnUntil
  }

  function spaceOf(target: AiFocus): Space | undefined {
    if (target.kind === 'space') return target.space
    const { notes, blocks } = get()
    const block = blocks[target.id]
    // Bloco antigo pode não ter o campo: conta como Notas, como no resto do app.
    return notes[target.id]?.space ?? (block ? (block.space ?? 'notes') : undefined)
  }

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
      if (get().ai.state !== 'active') return null
      const { notes } = get()
      const changed = next.filter(
        (n) => !notes[n.id] || JSON.stringify(notes[n.id]) !== JSON.stringify(n)
      )
      if (changed.length === 0) return null
      set({ aiTouched: changed.map((n) => n.id) })
      if (touchTimer) clearTimeout(touchTimer)
      touchTimer = setTimeout(() => set({ aiTouched: [] }), AI_TOUCH_MS)
      return changed.length === 1 ? changed[0]!.id : null
    },

    aiFollow: true,
    toggleAiFollow: () => set({ aiFollow: !get().aiFollow }),

    followAi(target) {
      if (get().ai.state !== 'active' || !get().aiFollow || userIsBusy()) return
      const space = spaceOf(target)
      if (!space) return
      const nodeId = target.kind === 'node' ? target.id : null
      const now = Date.now()
      if (nodeId && lastTarget?.id === nodeId && now - lastTarget.at < SAME_TARGET_MS) return
      lastTarget = nodeId ? { id: nodeId, at: now } : null
      get().setTab(space)
      set({ focus: { nodeId, seq: (get().focus?.seq ?? 0) + 1, follow: true } })
    },

    setUserNavigating(active) {
      handsOnUntil = active ? Infinity : Date.now() + AI_FOLLOW_PAUSE_MS
    },

    copyAiPrompt: () =>
      attempt(async () => {
        const space = get().tab
        await api.copyAiPrompt(space)
        toast(
          space === 'study'
            ? 'Prompt de flashcards copiado: cole na sua IA e diga a disciplina e o capítulo'
            : 'Prompt copiado: cole na sua IA e diga o que você quer'
        )
      }),

    stopAiMode: () => attempt(() => api.stopAiMode())
  }
}
