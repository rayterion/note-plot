// Painel lateral: o texto completo de uma nota, com gravação automática e conflitos.
// Regra central: o texto digitado nunca é descartado sem o usuário escolher.

import type {
  NoteHighlight,
  NotePosition,
  NoteStylePatch,
  NoteSummary,
  NoteText
} from '../../../core/board'
import type { Id } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import type { BoardState } from './boardStore'
import { errorMessage } from './errors'

/** O que o "Desfazer" do aviso desfaz. */
export type UndoAction =
  | { kind: 'trash'; trashId: Id }
  /** Excluir a seleção: todas voltam de uma vez. */
  | { kind: 'trash-many'; trashIds: Id[] }
  /** Restaurar uma versão: o texto de antes (guardado como versão) volta. */
  | { kind: 'version'; noteId: Id; versionId: string }
  /** Organizar: as notas voltam para onde estavam. */
  | { kind: 'layout'; positions: NotePosition[] }
  /** Dispensar destaque: as notas voltam a ter estas datas. */
  | { kind: 'highlight'; changes: NoteHighlight[] }

export interface ToastState {
  message: string
  seq: number
  undo?: UndoAction
}

export const AUTOSAVE_MS = 1000

export type PanelStatus = 'loading' | 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'

export interface PanelState {
  noteId: Id
  /** Texto atual do editor. */
  text: string
  /** Hash da versão do disco em que o editor se baseia (para detectar conflito ao salvar). */
  baseHash: string
  status: PanelStatus
  /** Versão do disco em conflito com a edição; null = o arquivo sumiu. */
  conflict?: NoteText | null
  /** Muda quando o texto vem de fora (disco), para o editor substituir o conteúdo. */
  revision: number
  /** Nota recém-criada: o cursor começa no título. */
  focusTitle: boolean
}

export type ConflictChoice = 'disk' | 'mine' | 'copy'

export interface PanelSlice {
  panel: PanelState | null
  /** Aviso rápido; com `undo`, mostra "Desfazer" (exclusões, organizar). */
  toast: ToastState | null
  openNote(noteId: Id, options?: { focusTitle?: boolean }): Promise<void>
  editPanel(text: string): void
  savePanel(): Promise<void>
  closePanel(): Promise<void>
  resolveConflict(choice: ConflictChoice): Promise<void>
  copyNote(
    noteId: Id,
    options?: { withTitle?: boolean; vars?: Record<string, string> }
  ): Promise<void>
  /** Caixa para preencher as variáveis {{nome}} antes de copiar; null = fechada. */
  template: { noteId: Id; vars: string[] } | null
  /** Procura as variáveis; sem nenhuma, copia como está. */
  startTemplateCopy(noteId: Id): Promise<void>
  closeTemplate(): void
  /** Título fica no metadado: renomear não mexe no texto do editor. */
  renameNote(noteId: Id, title: string): Promise<void>
  setNoteStyle(noteId: Id, patch: NoteStylePatch): Promise<void>
  /** Chamado depois de aplicar um snapshot vindo de fora. */
  syncPanelWithBoard(): void
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  putNote: (note: NoteSummary) => void
  attempt: (action: () => Promise<void>) => Promise<void>
  fail: (message: string) => void
}

const COPY_OFFSET = 260

const wordsLabel = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'palavra' : 'palavras'}`

export function createPanelSlice({ api, set, get, putNote, attempt, fail }: Ctx): PanelSlice {
  let timer: ReturnType<typeof setTimeout> | null = null
  let saving: Promise<void> | null = null

  const patch = (p: Partial<PanelState>) => {
    const current = get().panel
    if (current) set({ panel: { ...current, ...p } })
  }

  const cancelAutosave = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }

  const scheduleAutosave = () => {
    cancelAutosave()
    timer = setTimeout(() => void get().savePanel(), AUTOSAVE_MS)
  }

  async function loadFromDisk(noteId: Id): Promise<void> {
    const { text, hash } = await api.readNote(noteId)
    const current = get().panel
    if (current?.noteId !== noteId) return
    patch({
      text,
      baseHash: hash,
      status: 'saved',
      conflict: undefined,
      revision: current.revision + 1
    })
  }

  async function showConflictFromDisk(noteId: Id): Promise<void> {
    const disk = await api.readNote(noteId).catch(() => null)
    if (get().panel?.noteId === noteId) patch({ status: 'conflict', conflict: disk })
  }

  /** Salva o que estiver pendente. Falso se não dá para largar o painel sem perder texto. */
  async function flush(): Promise<boolean> {
    cancelAutosave()
    if (saving) await saving
    const p = get().panel
    if (!p) return true
    if (p.status === 'dirty' || p.status === 'error') await get().savePanel()
    const after = get().panel
    if (after?.status === 'conflict') {
      fail('Resolva o conflito do arquivo antes de fechar ou trocar de nota.')
      return false
    }
    return after?.status !== 'error'
  }

  /** Texto do editor quando a nota aberta tem edição ainda não salva (copiar usa o que se vê). */
  function unsavedText(noteId: Id): string | undefined {
    const p = get().panel
    const unsaved = p?.noteId === noteId && p.status !== 'saved' && p.status !== 'loading'
    return unsaved ? p.text : undefined
  }

  return {
    panel: null,
    toast: null,

    openNote: (noteId, options = {}) =>
      attempt(async () => {
        if (get().panel?.noteId === noteId) return
        if (!(await flush())) return
        set({
          panel: {
            noteId,
            text: '',
            baseHash: '',
            status: 'loading',
            revision: (get().panel?.revision ?? 0) + 1,
            focusTitle: Boolean(options.focusTitle)
          }
        })
        await loadFromDisk(noteId)
      }),

    editPanel(text) {
      const p = get().panel
      if (!p || p.status === 'loading') return
      const status = p.status === 'conflict' ? 'conflict' : 'dirty'
      patch({ text, status })
      if (status === 'dirty') scheduleAutosave()
    },

    savePanel() {
      if (saving) return saving
      const p = get().panel
      if (!p || (p.status !== 'dirty' && p.status !== 'error')) return Promise.resolve()
      cancelAutosave()
      const { noteId, text, baseHash } = p
      patch({ status: 'saving' })
      saving = (async () => {
        try {
          const result = await api.saveNote(noteId, text, baseHash)
          const current = get().panel
          if (current?.noteId !== noteId) return
          if (!result.ok) {
            patch({ status: 'conflict', conflict: result.disk })
            return
          }
          putNote(result.note)
          // Se o usuário digitou durante a gravação, ainda há o que salvar.
          const stillDirty = current.text !== text
          patch({ baseHash: result.note.hash, status: stillDirty ? 'dirty' : 'saved' })
          if (stillDirty) scheduleAutosave()
        } catch (error) {
          patch({ status: 'error' })
          fail(errorMessage(error))
        } finally {
          saving = null
        }
      })()
      return saving
    },

    closePanel: () =>
      attempt(async () => {
        if (!(await flush())) return
        cancelAutosave()
        set({ panel: null })
      }),

    resolveConflict: (choice) =>
      attempt(async () => {
        const p = get().panel
        if (!p || p.status !== 'conflict') return
        if (choice === 'mine') {
          patch({ status: 'saving' })
          const result = await api.saveNote(p.noteId, p.text, null)
          if (!result.ok) {
            patch({ status: 'conflict', conflict: result.disk })
            return
          }
          putNote(result.note)
          patch({ status: 'saved', baseHash: result.note.hash, conflict: undefined })
          return
        }
        if (choice === 'copy') {
          const source = get().notes[p.noteId]
          const position = source
            ? { x: source.position.x + COPY_OFFSET, y: source.position.y }
            : undefined
          putNote(
            await api.createNote({ position, text: p.text, categoryIds: source?.categoryIds ?? [] })
          )
        }
        if (p.conflict === null || p.conflict === undefined) {
          set({ panel: null })
          return
        }
        patch({
          text: p.conflict.text,
          baseHash: p.conflict.hash,
          status: 'saved',
          conflict: undefined,
          revision: p.revision + 1
        })
      }),

    copyNote: (noteId, options = {}) =>
      attempt(async () => {
        const { words } = await api.copyNote(noteId, {
          withTitle: Boolean(options.withTitle),
          text: unsavedText(noteId),
          ...(options.vars ? { vars: options.vars } : {})
        })
        set({
          ...(options.vars ? { template: null } : {}),
          toast: { message: `Copiado · ${wordsLabel(words)}`, seq: (get().toast?.seq ?? 0) + 1 }
        })
      }),

    template: null,

    startTemplateCopy: (noteId) =>
      attempt(async () => {
        const vars = await api.getTemplateVars(noteId, unsavedText(noteId))
        if (vars.length > 0) {
          set({ template: { noteId, vars } })
          return
        }
        const { words } = await api.copyNote(noteId, {
          withTitle: false,
          text: unsavedText(noteId)
        })
        set({
          toast: {
            message: `Sem variáveis {{…}}: copiado como está · ${wordsLabel(words)}`,
            seq: (get().toast?.seq ?? 0) + 1
          }
        })
      }),

    closeTemplate: () => set({ template: null }),

    renameNote: (noteId, title) =>
      attempt(async () => {
        if (get().notes[noteId]?.title === title.trim()) return
        putNote(await api.setNoteTitle(noteId, title))
      }),

    setNoteStyle: (noteId, stylePatch) =>
      attempt(async () => putNote(await api.setNoteStyle(noteId, stylePatch))),

    syncPanelWithBoard() {
      const p = get().panel
      if (!p || p.status === 'loading' || p.status === 'saving') return
      const note = get().notes[p.noteId]
      const pending = p.status === 'dirty' || p.status === 'error'
      if (!note) {
        // A nota sumiu do disco: sem edição, fecha; com edição, guarda o texto como conflito.
        if (pending) {
          cancelAutosave()
          patch({ status: 'conflict', conflict: null })
        } else if (p.status !== 'conflict') set({ panel: null })
        return
      }
      if (note.hash === p.baseHash) return
      if (pending || p.status === 'conflict') {
        cancelAutosave()
        void showConflictFromDisk(p.noteId)
      } else {
        void attempt(() => loadFromDisk(p.noteId))
      }
    }
  }
}
