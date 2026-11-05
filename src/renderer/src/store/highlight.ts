// Destaque por data: o dia de hoje na janela, definir a data, dispensar e desfazer.

import type { NoteHighlight, NoteSummary } from '../../../core/board'
import { highlightedNotes } from '../../../core/highlight'
import type { Id } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import type { BoardState } from './boardStore'

export interface HighlightSlice {
  /** Hoje (AAAA-MM-DD). Vem do processo principal; só muda quando o dia vira. */
  today: string
  refreshToday(): Promise<void>
  /** Define, troca ou (com null) tira a data. */
  setNoteHighlight(noteId: Id, date: string | null): Promise<void>
  /** Botão "Dispensar" de uma nota: a data sai, com "Desfazer". */
  dismissHighlight(noteId: Id): Promise<void>
  /** "Dispensar todas": só as da aba aberta (as da outra aba podem nem ter sido vistas). */
  dismissAllHighlights(): Promise<void>
  /** "Desfazer" do aviso: as notas voltam a ter as datas que tinham. */
  restoreHighlights(changes: NoteHighlight[]): Promise<void>
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  putNotes: (notes: NoteSummary[]) => void
  attempt: (action: () => Promise<void>) => Promise<void>
}

const dismissedLabel = (n: number) =>
  n === 1 ? '1 destaque dispensado' : `${n} destaques dispensados`

export function createHighlightSlice({ api, set, get, putNotes, attempt }: Ctx): HighlightSlice {
  const dismiss = (notes: NoteSummary[], message: string) =>
    attempt(async () => {
      if (notes.length === 0) return
      const changes = notes.map((n) => ({ id: n.id, date: n.highlightDate }))
      putNotes(await api.setNoteHighlights(notes.map((n) => ({ id: n.id, date: null }))))
      set({
        toast: {
          message,
          seq: (get().toast?.seq ?? 0) + 1,
          undo: { kind: 'highlight', changes }
        }
      })
    })

  return {
    today: '',

    async refreshToday() {
      try {
        const today = await api.getToday()
        if (today !== get().today) set({ today })
      } catch {
        // Fica o último dia conhecido; a próxima consulta tenta de novo.
      }
    },

    setNoteHighlight: (noteId, date) =>
      attempt(async () => putNotes(await api.setNoteHighlights([{ id: noteId, date }]))),

    dismissHighlight(noteId) {
      const note = get().notes[noteId]
      return dismiss(note?.highlightDate ? [note] : [], 'Destaque dispensado')
    },

    dismissAllHighlights() {
      const { notes, tab, today } = get()
      const active = highlightedNotes(Object.values(notes), tab, today)
      return dismiss(active, dismissedLabel(active.length))
    },

    restoreHighlights: (changes) =>
      attempt(async () => putNotes(await api.setNoteHighlights(changes)))
  }
}
