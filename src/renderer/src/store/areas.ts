// Áreas: criar, agrupar a seleção, nome, cor, recolher, tamanho, mover com o que está dentro,
// crescer quando um cartão cai dentro, excluir, revisar e ir até ela.

import {
  areaItemsOf,
  centerOf,
  clampAreaRect,
  containsPoint,
  deepMembersOf
} from '../../../core/areas'
import type { NoteSummary } from '../../../core/board'
import { BLOCK_FOOTPRINT, NOTE_FOOTPRINT, rectAt } from '../../../core/layout'
import type { Area, Block, Bounds, Id, Point } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import { loadViewPrefs, saveViewPrefs } from '../canvas/viewPrefs'
import type { BoardState } from './boardStore'

export interface AreasSlice {
  areas: Record<Id, Area>
  /** Blocos selecionados no canvas (entram no "Agrupar em área" junto com as notas). */
  selectedBlocks: Id[]
  /** Área com o nome aberto para editar (acabou de nascer); null = nenhuma. */
  renamingAreaId: Id | null
  setSelectedBlocks(blockIds: Id[]): void
  /** "Nova área": uma área vazia centrada neste ponto, na aba aberta. */
  createArea(center: Point): Promise<void>
  /** "Agrupar em área": envolve as notas e os blocos selecionados. */
  groupSelection(): Promise<void>
  renameArea(id: Id, name: string): Promise<void>
  cancelAreaRename(): void
  recolorArea(id: Id, color: string): Promise<void>
  toggleAreaCollapsed(id: Id): Promise<void>
  /** Mostra o tamanho novo na hora; fica o que a pasta responder (que nunca deixa ninguém de fora). */
  resizeArea(id: Id, rect: Bounds): Promise<void>
  /** Move a área e o que está dentro na hora; se a pasta recusar, tudo volta. */
  moveArea(id: Id, position: Point): Promise<void>
  /** Depois de soltar cartões: se algum caiu numa área, ela cresce para que caiba inteiro. */
  growAreasAround(ids: Id[]): Promise<void>
  deleteArea(id: Id): Promise<void>
  /** Revisa os cards vencidos dentro da área (como a revisão da seleção). */
  reviewArea(id: Id): Promise<void>
  /** Enquadra a área inteira no canvas. */
  focusArea(id: Id): void
  /** Notas dentro da área, contando as das áreas menores dentro dela. */
  areaNoteIds(id: Id): Id[]
  /** Visão (preferência desta máquina): nota sem cor usa a cor do bloco, de longe. */
  inheritColors: boolean
  setInheritColors(on: boolean): void
  showMinimap: boolean
  setShowMinimap(on: boolean): void
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  attempt: (action: () => Promise<void>, onError?: () => void) => Promise<void>
}

/** Tamanho de uma área nova vazia: cabe uma grade de 3 × 2 notas. */
const NEW_AREA = { w: NOTE_FOOTPRINT.w * 3 + 80, h: NOTE_FOOTPRINT.h * 2 + 104 }

const byId = <T extends { id: Id }>(items: T[]): Record<Id, T> =>
  Object.fromEntries(items.map((i) => [i.id, i]))

export function createAreasSlice({ api, set, get, attempt }: Ctx): AreasSlice {
  const putAreas = (areas: Area[]) => set({ areas: { ...get().areas, ...byId(areas) } })
  const toast = (message: string, extra: Partial<NonNullable<BoardState['toast']>> = {}) =>
    set({ toast: { message, seq: (get().toast?.seq ?? 0) + 1, ...extra } })

  function itemsOf(space: Area['space'] = 'notes') {
    const { notes, blocks, areas } = get()
    return areaItemsOf(
      { notes: Object.values(notes), blocks: Object.values(blocks), areas: Object.values(areas) },
      space
    )
  }

  function update(id: Id, patch: Parameters<NotePlotApi['updateArea']>[1]): Promise<void> {
    return attempt(async () => putAreas([await api.updateArea(id, patch)]))
  }

  /** A área nova entra, os cartões afastados vão para o lugar novo e a câmera vai até ela. */
  function created({ area, notes, blocks }: Awaited<ReturnType<NotePlotApi['createArea']>>): void {
    set({
      areas: { ...get().areas, [area.id]: area },
      notes: { ...get().notes, ...byId(notes) },
      blocks: { ...get().blocks, ...byId(blocks) },
      renamingAreaId: area.id
    })
    const moved = notes.length + blocks.length
    if (moved > 0) {
      toast(
        `Área criada; ${moved === 1 ? '1 cartão fora da seleção foi afastado' : `${moved} cartões fora da seleção foram afastados`}`
      )
    }
    get().focusArea(area.id)
  }

  const view = loadViewPrefs()
  function setView(patch: Partial<Pick<AreasSlice, 'inheritColors' | 'showMinimap'>>): void {
    set(patch)
    const { inheritColors, showMinimap } = get()
    saveViewPrefs({ inheritColors, showMinimap })
  }

  return {
    inheritColors: view.inheritColors,
    showMinimap: view.showMinimap,
    setInheritColors: (on) => setView({ inheritColors: on }),
    setShowMinimap: (on) => setView({ showMinimap: on }),
    areas: {},
    selectedBlocks: [],
    renamingAreaId: null,

    setSelectedBlocks(blockIds) {
      const unique = [...new Set(blockIds)]
      const current = get().selectedBlocks
      if (unique.length === current.length && unique.every((id, i) => id === current[i])) return
      set({ selectedBlocks: unique })
    },

    createArea: (center) =>
      attempt(async () => {
        const rect = {
          x: center.x - NEW_AREA.w / 2,
          y: center.y - NEW_AREA.h / 2,
          ...NEW_AREA
        }
        created(await api.createArea({ rect, space: get().tab }))
      }),

    groupSelection: () =>
      attempt(async () => {
        const { selection, selectedBlocks, tab } = get()
        const around = [...selection, ...selectedBlocks]
        if (around.length === 0) return
        created(await api.createArea({ around, space: tab }))
      }),

    renameArea(id, name) {
      if (get().renamingAreaId === id) set({ renamingAreaId: null })
      const trimmed = name.trim()
      if (!trimmed || get().areas[id]?.name === trimmed) return Promise.resolve()
      return update(id, { name: trimmed })
    },

    cancelAreaRename: () => set({ renamingAreaId: null }),

    recolorArea: (id, color) => update(id, { color }),

    toggleAreaCollapsed(id) {
      const area = get().areas[id]
      if (!area) return Promise.resolve()
      return update(id, { collapsed: !area.collapsed })
    },

    resizeArea(id, requested) {
      const before = get().areas[id]
      if (!before) return Promise.resolve()
      // A mesma regra da pasta, já na tela: a borda para no último cartão de dentro.
      const members = deepMembersOf(before, itemsOf(before.space)).map((m) => m.rect)
      const rect = clampAreaRect(requested, members)
      putAreas([{ ...before, rect }])
      return attempt(
        async () => putAreas([await api.updateArea(id, { rect })]),
        () => putAreas([{ ...get().areas[id]!, rect: before.rect }])
      )
    },

    moveArea(id, position) {
      const area = get().areas[id]
      if (!area) return Promise.resolve()
      const dx = position.x - area.rect.x
      const dy = position.y - area.rect.y
      const members = deepMembersOf(area, itemsOf(area.space))
      const { notes, blocks, areas } = get()
      const shift = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy })
      const before = { notes, blocks, areas }
      const movedNotes: Record<Id, NoteSummary> = {}
      const movedBlocks: Record<Id, Block> = {}
      const movedAreas: Record<Id, Area> = {
        [id]: { ...area, rect: { ...area.rect, ...position } }
      }
      for (const m of members) {
        if (m.kind === 'note')
          movedNotes[m.id] = { ...notes[m.id]!, position: shift(notes[m.id]!.position) }
        else if (m.kind === 'block') {
          movedBlocks[m.id] = { ...blocks[m.id]!, position: shift(blocks[m.id]!.position) }
        } else {
          const a = areas[m.id]!
          movedAreas[m.id] = { ...a, rect: { ...a.rect, ...shift(a.rect) } }
        }
      }
      set({
        notes: { ...notes, ...movedNotes },
        blocks: { ...blocks, ...movedBlocks },
        areas: { ...areas, ...movedAreas }
      })
      return attempt(
        async () => {
          const moved = await api.moveArea(id, position)
          set({
            notes: { ...get().notes, ...byId(moved.notes) },
            blocks: { ...get().blocks, ...byId(moved.blocks) },
            areas: { ...get().areas, ...byId(moved.areas) }
          })
          // Quem estava fora e agora ficou embaixo da área passa a ser dela: ela cresce para caber.
          const now = get().areas[id]
          if (!now) return
          const wereInside = new Set(members.map((m) => m.id))
          const newcomers = deepMembersOf(now, itemsOf(now.space))
            .filter((m) => m.kind !== 'area' && !wereInside.has(m.id))
            .map((m) => m.id)
          if (newcomers.length > 0) await get().growAreasAround(newcomers)
        },
        () => {
          // Só o que esta ação mexeu volta; o resto pode ter mudado enquanto isso.
          const restore = <T>(now: Record<Id, T>, old: Record<Id, T>, ids: string[]) => ({
            ...now,
            ...Object.fromEntries(ids.filter((k) => old[k]).map((k) => [k, old[k]!]))
          })
          set({
            notes: restore(get().notes, before.notes, Object.keys(movedNotes)),
            blocks: restore(get().blocks, before.blocks, Object.keys(movedBlocks)),
            areas: restore(get().areas, before.areas, Object.keys(movedAreas))
          })
        }
      )
    },

    async growAreasAround(ids) {
      const { notes, blocks, areas } = get()
      const all = Object.values(areas)
      const landed = ids.some((id) => {
        const note = notes[id]
        const block = blocks[id]
        const item = note
          ? { space: note.space, rect: rectAt(note.position, NOTE_FOOTPRINT) }
          : block
            ? { space: block.space ?? 'notes', rect: rectAt(block.position, BLOCK_FOOTPRINT) }
            : null
        if (!item) return false
        const center = centerOf(item.rect)
        return all.some((a) => (a.space ?? 'notes') === item.space && containsPoint(a.rect, center))
      })
      if (!landed) return
      await attempt(async () => putAreas(await api.growAreas(ids)))
    },

    deleteArea: (id) =>
      attempt(async () => {
        const { trashId } = await api.deleteArea(id)
        const areas = { ...get().areas }
        delete areas[id]
        set({ areas })
        toast('Área excluída (as notas ficaram)', { undo: { kind: 'trash', trashId } })
      }),

    reviewArea(id) {
      return get().startNotesReview(get().areaNoteIds(id), 'Nada vencido nesta área')
    },

    focusArea: (id) => set({ focus: { nodeId: id, seq: (get().focus?.seq ?? 0) + 1, fit: true } }),

    areaNoteIds(id) {
      const area = get().areas[id]
      if (!area) return []
      return deepMembersOf(area, itemsOf(area.space))
        .filter((m) => m.kind === 'note')
        .map((m) => m.id)
    }
  }
}
