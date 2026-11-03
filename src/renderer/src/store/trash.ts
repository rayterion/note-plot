// Tela da lixeira da pasta: listar, restaurar a qualquer momento e esvaziar (decisão 50).

import type { BoardSummary, TrashItem } from '../../../core/board'
import type { Id } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import type { BoardState } from './boardStore'

export interface TrashSlice {
  /** null = tela fechada. */
  trash: TrashItem[] | null
  openTrash(): Promise<void>
  closeTrash(): void
  /** Relê a lista se a tela está aberta (mudança vinda de fora, outra máquina). */
  refreshTrash(): Promise<void>
  restoreTrashItem(trashId: Id): Promise<void>
  /** Apaga de vez; a tela pede confirmação antes de chamar. */
  emptyTrash(): Promise<void>
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  setSnapshot: (snapshot: BoardSummary) => void
  attempt: (action: () => Promise<void>) => Promise<void>
}

const itemsLabel = (n: number) => (n === 1 ? '1 item' : `${n} itens`)

export function createTrashSlice({ api, set, get, setSnapshot, attempt }: Ctx): TrashSlice {
  const toast = (message: string) =>
    set({ toast: { message, seq: (get().toast?.seq ?? 0) + 1 } })

  return {
    trash: null,

    openTrash: () => attempt(async () => set({ trash: await api.listTrash() })),

    closeTrash: () => set({ trash: null }),

    async refreshTrash() {
      if (get().trash === null) return
      try {
        const items = await api.listTrash()
        if (get().trash !== null) set({ trash: items })
      } catch {
        // A lista antiga continua na tela; a próxima mudança tenta de novo.
      }
    },

    restoreTrashItem: (trashId) =>
      attempt(async () => {
        const item = get().trash?.find((i) => i.id === trashId)
        setSnapshot(await api.restoreFromTrash(trashId))
        set({ trash: await api.listTrash() })
        toast(item ? `Restaurado: ${item.title}` : 'Restaurado')
        void get().refreshStudy()
      }),

    emptyTrash: () =>
      attempt(async () => {
        const { removed } = await api.emptyTrash()
        set({ trash: [] })
        toast(`Lixeira esvaziada · ${itemsLabel(removed)}`)
      })
  }
}
