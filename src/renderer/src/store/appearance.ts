// Aparência: o tema (guardado pelo processo principal, que pinta a janela) e o conforto da noite.

import type { Theme } from '../../../core/theme'
import type { NotePlotApi } from '../../../shared/ipc'
import { applyComfort, loadComfort, saveComfort, type Comfort } from '../theme/comfort'
import { fadeTheme } from '../theme/fade'
import type { BoardState } from './boardStore'

export interface AppearanceSlice {
  theme: Theme
  comfort: Comfort
  setTheme(theme: Theme): Promise<void>
  setComfort(comfort: Comfort): void
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  attempt: (action: () => Promise<void>, onError?: () => void) => Promise<void>
}

export function createAppearanceSlice({ api, set, get, attempt }: Ctx): AppearanceSlice {
  return {
    theme: 'system',
    comfort: loadComfort(),

    setTheme(theme) {
      const before = get().theme
      if (theme === before) return Promise.resolve()
      set({ theme })
      return attempt(
        () => fadeTheme(() => api.setTheme(theme)),
        () => set({ theme: before })
      )
    },

    setComfort(comfort) {
      set({ comfort })
      saveComfort(comfort)
      applyComfort(comfort)
    }
  }
}
