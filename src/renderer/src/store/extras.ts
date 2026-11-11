// Tags, duplicar, listas de tarefas, histórico de versões e ações na seleção.

import type { NoteSummary } from '../../../core/board'
import { versionHash } from '../../../core/history'
import type { Id, Space } from '../../../core/model'
import type { NoteVersion } from '../../../core/ports'
import type { NoteColor } from '../../../core/style'
import { normalizeTags } from '../../../core/tags'
import type { NotePlotApi } from '../../../shared/ipc'
import type { BoardState } from './boardStore'
import type { UndoAction } from './panel'

export interface HistoryState {
  noteId: Id
  /** Da mais recente para a mais antiga. */
  versions: NoteVersion[]
  /** Versão escolhida na lista e o texto dela (null enquanto carrega). */
  selected: string | null
  text: string | null
}

export interface ExtrasSlice {
  setNoteTags(noteId: Id, tags: string[]): Promise<void>
  /** Copia a nota (com o que estiver no editor) e abre a cópia para dar um nome. */
  duplicateNote(noteId: Id): Promise<void>
  /** Clique na caixinha de uma tarefa do cartão. */
  toggleCheck(noteId: Id, index: number): Promise<void>
  /** Tela do histórico de versões; null = fechada. */
  history: HistoryState | null
  openHistory(noteId: Id): Promise<void>
  pickVersion(versionId: string): Promise<void>
  restoreVersion(): Promise<void>
  closeHistory(): void
  /** Notas selecionadas que ainda existem na aba aberta. */
  selectedNotes(): NoteSummary[]
  bulkSetColor(color: NoteColor | null): Promise<void>
  bulkAddCategory(blockId: Id): Promise<void>
  bulkAddTag(tag: string): Promise<void>
  bulkMoveToSpace(space: Space): Promise<void>
  bulkDelete(): Promise<void>
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  putNote: (note: NoteSummary) => void
  attempt: (action: () => Promise<void>) => Promise<void>
}

const countLabel = (n: number) => (n === 1 ? '1 nota' : `${n} notas`)

export function createExtrasSlice({ api, set, get, putNote, attempt }: Ctx): ExtrasSlice {
  // Cada versão pedida ganha um número; respostas de pedidos antigos são descartadas.
  let versionSeq = 0

  const toast = (message: string, extra: { undo?: UndoAction } = {}) =>
    set({ toast: { message, seq: (get().toast?.seq ?? 0) + 1, ...extra } })

  /**
   * Antes de mexer no arquivo de uma nota aberta: grava o que está no editor. Falso se não deu
   * (erro ou conflito sem resolver); aí a ação não segue, para não passar por cima do texto digitado.
   */
  async function flushOpenNote(noteId: Id): Promise<boolean> {
    const before = get().panel
    if (before?.noteId !== noteId) return true
    if (before.status === 'dirty' || before.status === 'error' || before.status === 'saving') {
      await get().savePanel()
    }
    const after = get().panel
    if (after?.noteId !== noteId) return true
    if (after.status === 'conflict') {
      set({ error: 'Resolva o conflito do arquivo antes de continuar.' })
      return false
    }
    return after.status === 'saved'
  }

  function selectedNotes(): NoteSummary[] {
    const { selection, notes, tab } = get()
    return selection.flatMap((id) => {
      const note = notes[id]
      return note && note.space === tab ? [note] : []
    })
  }

  /** Aplica a mesma mudança a cada nota da seleção; o que já foi feito fica, mesmo se uma falhar. */
  async function eachSelected(
    change: (note: NoteSummary) => Promise<NoteSummary | null>
  ): Promise<number> {
    let changed = 0
    for (const note of selectedNotes()) {
      const updated = await change(note)
      if (!updated) continue
      putNote(updated)
      changed++
    }
    return changed
  }

  return {
    setNoteTags: (noteId, tags) =>
      attempt(async () => putNote(await api.setNoteTags(noteId, tags))),

    duplicateNote: (noteId) =>
      attempt(async () => {
        if (!(await flushOpenNote(noteId))) return
        const copy = await api.duplicateNote(noteId)
        putNote(copy)
        toast('Nota duplicada')
        get().focusNote(copy.id)
        if (copy.space === 'study') void get().refreshStudy()
        await get().openNote(copy.id, { focusTitle: true })
      }),

    toggleCheck: (noteId, index) =>
      attempt(async () => {
        if (!(await flushOpenNote(noteId))) return
        const note = get().notes[noteId]
        if (!note) return
        const result = await api.toggleNoteCheck(noteId, index, note.hash)
        if (!result.ok) {
          set({ error: 'A nota mudou fora do app. Tente de novo em instantes.' })
          return
        }
        putNote(result.note)
        // A nota aberta no painel recarrega o texto com a caixinha marcada.
        get().syncPanelWithBoard()
      }),

    history: null,

    openHistory: (noteId) =>
      attempt(async () => {
        if (!(await flushOpenNote(noteId))) return
        const versions = await api.listNoteVersions(noteId)
        set({ history: { noteId, versions, selected: null, text: null } })
        if (versions[0]) await get().pickVersion(versions[0].id)
      }),

    pickVersion: (versionId) =>
      attempt(async () => {
        const history = get().history
        if (!history) return
        const seq = ++versionSeq
        set({ history: { ...history, selected: versionId, text: null } })
        const text = await api.readNoteVersion(history.noteId, versionId)
        const current = get().history
        if (seq !== versionSeq || current?.noteId !== history.noteId) return
        set({ history: { ...current, selected: versionId, text } })
      }),

    restoreVersion: () =>
      attempt(async () => {
        const history = get().history
        if (!history?.selected) return
        const { noteId, selected } = history
        if (!(await flushOpenNote(noteId))) return
        const before = get().notes[noteId]
        const restored = await api.restoreNoteVersion(noteId, selected)
        putNote(restored)
        get().syncPanelWithBoard()
        versionSeq++
        set({ history: null })
        // O texto de antes virou a versão mais recente: é ela que o "Desfazer" traz de volta.
        const newest = (await api.listNoteVersions(noteId))[0]
        const canUndo =
          before !== undefined &&
          before.hash !== restored.hash &&
          newest !== undefined &&
          versionHash(newest.id) === before.hash
        toast(
          'Versão restaurada',
          canUndo ? { undo: { kind: 'version', noteId, versionId: newest.id } } : {}
        )
        if (restored.space === 'study') void get().refreshStudy()
      }),

    closeHistory() {
      versionSeq++
      set({ history: null })
    },

    selectedNotes,

    bulkSetColor: (color) =>
      attempt(async () => {
        const n = await eachSelected(async (note) =>
          note.color === color ? null : api.setNoteStyle(note.id, { color })
        )
        toast(n === 0 ? 'Nada para mudar' : `Cor mudada em ${countLabel(n)}`)
      }),

    bulkAddCategory: (blockId) =>
      attempt(async () => {
        const n = await eachSelected(async (note) =>
          note.categoryIds.includes(blockId) ? null : api.addNoteCategory(note.id, blockId)
        )
        const name = get().blocks[blockId]?.name ?? 'bloco'
        toast(n === 0 ? `Todas já estão em ${name}` : `${countLabel(n)} em ${name}`)
      }),

    bulkAddTag: (tag) =>
      attempt(async () => {
        const [clean] = normalizeTags([tag])
        if (!clean) return
        const n = await eachSelected(async (note) => {
          const tags = normalizeTags([...note.tags, clean])
          return tags.length === note.tags.length ? null : api.setNoteTags(note.id, tags)
        })
        toast(n === 0 ? `Todas já têm a tag ${clean}` : `Tag ${clean} em ${countLabel(n)}`)
      }),

    bulkMoveToSpace: (space) =>
      attempt(async () => {
        const notes = selectedNotes().filter((n) => n.space !== space)
        for (const note of notes) {
          if (get().panel?.noteId === note.id && !(await flushOpenNote(note.id))) continue
          putNote(await api.setNoteSpace(note.id, space))
        }
        set({ selection: [], selectionDue: null })
        toast(`${countLabel(notes.length)} em ${space === 'study' ? 'Estudos' : 'Notas'}`)
        await get().refreshStudy()
      }),

    bulkDelete: () =>
      attempt(async () => {
        const targets = selectedNotes()
        if (targets.length === 0) return
        const open = get().panel?.noteId
        if (open && targets.some((n) => n.id === open)) {
          await get().closePanel()
          if (get().panel) return // conflito sem resolver: não exclui nada
        }
        const trashIds: Id[] = []
        const gone = new Set<Id>()
        try {
          for (const note of targets) {
            trashIds.push((await api.deleteNote(note.id)).trashId)
            gone.add(note.id)
          }
        } finally {
          // Mesmo se uma exclusão falhar no meio, a tela mostra o que de fato saiu, e dá para desfazer.
          if (gone.size > 0) {
            const notes = { ...get().notes }
            for (const id of gone) delete notes[id]
            const { selectedNoteId } = get()
            set({
              notes,
              links: get().links.filter((l) => !gone.has(l.fromNoteId) && !gone.has(l.toNoteId)),
              selection: get().selection.filter((id) => !gone.has(id)),
              selectionDue: null,
              selectedNoteId: selectedNoteId && gone.has(selectedNoteId) ? null : selectedNoteId,
              toast: {
                message: gone.size === 1 ? 'Nota excluída' : `${gone.size} notas excluídas`,
                seq: (get().toast?.seq ?? 0) + 1,
                undo: { kind: 'trash-many', trashIds }
              }
            })
            void get().refreshStudy()
          }
        }
      })
  }
}
