// Estado da janela. Fala com o processo principal só pela NotePlotApi.

import { createStore, type StoreApi } from 'zustand/vanilla'
import type { BoardSummary, NoteSummary } from '../../../core/board'
import type { Block, Id, Link, Point } from '../../../core/model'
import type { SearchMatch, SearchResult } from '../../../core/search'
import type { SemanticStatus } from '../../../core/semantic'
import type { UpdateStatus } from '../../../core/update'
import type {
  ArrangeSummary,
  NotePlotApi,
  OpenFolderResult,
  RecentFolder
} from '../../../shared/ipc'
import {
  ARRANGE_MODES,
  ARRANGE_SPECS,
  nextArrangeMode,
  type ArrangeMode
} from '../../../core/arrange'
import { createAiSlice, type AiSlice } from './ai'
import { createAppearanceSlice, type AppearanceSlice } from './appearance'
import { createAreasSlice, type AreasSlice } from './areas'
import { createExtrasSlice, type ExtrasSlice } from './extras'
import { errorMessage } from './errors'
import { createHighlightSlice, type HighlightSlice } from './highlight'
import { createPanelSlice, type PanelSlice, type UndoAction } from './panel'
import { createStudySlice, type StudySlice } from './study'
import { createTrashSlice, type TrashSlice } from './trash'

export { AUTOSAVE_MS } from './panel'

export type Screen =
  | { kind: 'loading' }
  | { kind: 'choose'; reason: 'first-run' }
  | { kind: 'choose'; reason: 'missing'; missingFolder: string }
  | { kind: 'board'; folder: string }

export interface SearchState {
  query: string
  /** null = sem busca ativa (canvas normal). */
  results: SearchResult[] | null
  /** Todas as notas que casam (o canvas realça todas; a lista mostra só `results`). */
  matches: SearchMatch[]
  total: number
  warnings: string[]
}

export interface BoardState
  extends
    PanelSlice,
    StudySlice,
    TrashSlice,
    HighlightSlice,
    AiSlice,
    ExtrasSlice,
    AreasSlice,
    AppearanceSlice {
  screen: Screen
  notes: Record<Id, NoteSummary>
  blocks: Record<Id, Block>
  links: Link[]
  error: string | null
  search: SearchState
  /**
   * Pedido para o canvas centralizar uma nota ou bloco; `seq` muda a cada pedido. Sem nó, mostra a
   * aba inteira. `follow` é a câmera acompanhando a IA: mais suave, sem mudar o zoom à toa.
   * `fit` enquadra o nó inteiro (uma área), em vez de aproximar até o zoom de leitura.
   */
  focus: { nodeId: Id | null; seq: number; follow?: boolean; fit?: boolean } | null
  semantic: SemanticStatus
  /** Atualização automática do app (só no app instalado no Windows). */
  update: UpdateStatus
  recentFolders: RecentFolder[]
  /** Última nota clicada no canvas (alvo do Ctrl+Shift+C). */
  selectedNoteId: Id | null

  init(): Promise<void>
  chooseFolder(): Promise<void>
  openFolder(folder: string): Promise<void>
  createNote(position: Point): Promise<void>
  addNoteToBlock(blockId: Id): Promise<void>
  moveNote(id: Id, position: Point): Promise<void>
  createBlock(position: Point): Promise<void>
  renameBlock(id: Id, name: string): Promise<void>
  moveBlock(id: Id, position: Point): Promise<void>
  /** Põe a nota também neste bloco. */
  addNoteCategory(noteId: Id, blockId: Id): Promise<void>
  removeNoteCategory(noteId: Id, blockId: Id): Promise<void>
  /** O fio de categoria foi arrastado de um bloco para outro. */
  moveNoteCategory(noteId: Id, fromBlockId: Id, toBlockId: Id): Promise<void>
  createLink(fromNoteId: Id, toNoteId: Id): Promise<void>
  removeLink(id: Id): Promise<void>
  applySnapshot(snapshot: BoardSummary): void
  selectNote(noteId: Id | null): void
  setSearchQuery(query: string): Promise<void>
  clearSearch(): void
  focusNote(noteId: Id): void
  /** Aproxima o canvas da nota e a abre no painel (duplo clique num cartão visto de longe). */
  requestEdit(noteId: Id): Promise<void>
  /** Move a nota para a lixeira (salva e fecha o painel antes, se ela estiver aberta). */
  deleteNote(noteId: Id): Promise<void>
  /** Remove a categoria; as notas ficam, sem categoria. */
  deleteBlock(blockId: Id): Promise<void>
  undoDelete(trashId: Id): Promise<void>
  /** Botão "Organizar" do bloco. */
  arrangeBlock(blockId: Id): Promise<void>
  /** Botão "Organizar tudo" da aba aberta. */
  arrangeAll(): Promise<void>
  /** Botão "Organizar" da área: as notas dela em grade, dentro dela; cada clique, outro jeito. */
  arrangeArea(areaId: Id): Promise<void>
  /** "Desfazer" do aviso: exclusão ou organização. */
  undo(action: UndoAction): Promise<void>
  /** Salva a nota aberta e reinicia instalando a atualização baixada. */
  installUpdate(): Promise<void>
  dismissError(): void
}

export type BoardStore = StoreApi<BoardState>

const NEW_BLOCK_NAME = 'Nova categoria'
const NO_SEARCH: SearchState = { query: '', results: null, matches: [], total: 0, warnings: [] }

const byId = <T extends { id: Id }>(items: T[]): Record<Id, T> =>
  Object.fromEntries(items.map((i) => [i.id, i]))

export function createBoardStore(api: NotePlotApi): BoardStore {
  // Cada busca ganha um número; respostas de buscas antigas são descartadas.
  let searchSeq = 0

  const store = createStore<BoardState>()((set, get) => {
    async function refreshRecent(): Promise<void> {
      set({ recentFolders: await api.getRecentFolders() })
    }

    function applyOpen(result: OpenFolderResult): void {
      void refreshRecent().catch(() => {})
      if (!result.ok) {
        set({ screen: { kind: 'choose', reason: 'missing', missingFolder: result.folder } })
        return
      }
      set({ screen: { kind: 'board', folder: result.folder } })
      setSnapshot(result.snapshot)
    }

    /** Abre a pasta e decide a aba inicial (com atraso, Estudos). */
    async function openAndShow(folder: string): Promise<void> {
      const [result, today] = await Promise.all([api.openFolder(folder), api.getToday()])
      set({ today })
      applyOpen(result)
      if (result.ok) {
        set({ tab: 'notes', review: null, awayBanner: null, trash: null, studySettings: null })
        get().clearMemory()
        await get().afterFolderOpened()
      }
    }

    const setSnapshot = ({ notes, blocks, links, areas }: BoardSummary) =>
      set({ notes: byId(notes), blocks: byId(blocks), links, areas: byId(areas ?? []) })

    const putNote = (note: NoteSummary) => set({ notes: { ...get().notes, [note.id]: note } })
    const putNotes = (notes: NoteSummary[]) => set({ notes: { ...get().notes, ...byId(notes) } })

    // Último "Organizar": clicar de novo no mesmo botão passa para o jeito seguinte.
    let lastArrange: { key: string; mode: ArrangeMode } | null = null

    /**
     * Organiza no jeito seguinte ao do último clique no mesmo botão. Um jeito que não mexeria em
     * nada (as notas já estão assim) é pulado: cada clique muda alguma coisa, se houver o que mudar.
     */
    async function arrangeNext(
      key: string,
      run: (mode: ArrangeMode) => Promise<ArrangeSummary>
    ): Promise<void> {
      let mode = nextArrangeMode(lastArrange?.key === key ? lastArrange.mode : null)
      for (let tries = 0; tries < ARRANGE_MODES.length; tries++) {
        const { notes, previous } = await run(mode)
        if (notes.length > 0) {
          lastArrange = { key, mode }
          putNotes(notes)
          const count =
            notes.length === 1 ? '1 nota organizada' : `${notes.length} notas organizadas`
          set({
            toast: {
              message: `${count} ${ARRANGE_SPECS[mode].label}`,
              seq: (get().toast?.seq ?? 0) + 1,
              undo: { kind: 'layout', positions: previous }
            }
          })
          return
        }
        mode = nextArrangeMode(mode)
      }
      set({
        toast: { message: 'As notas já estão organizadas', seq: (get().toast?.seq ?? 0) + 1 }
      })
    }
    const putBlock = (block: Block) => set({ blocks: { ...get().blocks, [block.id]: block } })

    async function attempt(action: () => Promise<void>, onError?: () => void): Promise<void> {
      try {
        await action()
      } catch (error) {
        onError?.()
        set({ error: errorMessage(error) })
      }
    }

    const panel = createPanelSlice({
      api,
      set,
      get,
      putNote,
      attempt,
      fail: (error) => set({ error })
    })

    const study = createStudySlice({ api, set, get, putNote, attempt, setSnapshot })
    const trash = createTrashSlice({ api, set, get, setSnapshot, attempt })
    const highlight = createHighlightSlice({ api, set, get, putNotes, attempt })
    const ai = createAiSlice({ api, set, get, attempt })
    const extras = createExtrasSlice({ api, set, get, putNote, attempt })
    const areas = createAreasSlice({ api, set, get, attempt })
    const appearance = createAppearanceSlice({ api, set, get, attempt })

    return {
      ...panel,
      ...study,
      ...trash,
      ...highlight,
      ...ai,
      ...extras,
      ...areas,
      ...appearance,
      screen: { kind: 'loading' },
      notes: {},
      blocks: {},
      links: [],
      error: null,
      search: NO_SEARCH,
      focus: null,
      semantic: { state: 'idle' },
      update: { state: 'disabled' },
      recentFolders: [],
      selectedNoteId: null,

      init: () =>
        attempt(async () => {
          set({ semantic: await api.getSemanticStatus() })
          // Sem esperar: a atualização nunca atrasa a abertura da pasta.
          api.getUpdateStatus().then(
            (update) => set({ update }),
            () => {}
          )
          api.getAiStatus().then(
            (status) => get().applyAiStatus(status),
            () => {}
          )
          api.getTheme().then(
            (theme) => set({ theme }),
            () => {}
          )
          await refreshRecent()
          const startup = await api.getStartup()
          if (startup.kind === 'open') await openAndShow(startup.folder)
          else set({ screen: startup })
        }),

      chooseFolder: () =>
        attempt(async () => {
          const folder = await api.pickFolder()
          if (folder) await openAndShow(folder)
        }),

      openFolder: (folder) => attempt(() => openAndShow(folder)),

      createNote: (position) =>
        attempt(async () => {
          const note = await api.createNote({ position, space: get().tab })
          putNote(note)
          await get().growAreasAround([note.id])
          await get().openNote(note.id, { focusTitle: true })
        }),

      addNoteToBlock: (blockId) =>
        attempt(async () => {
          const note = await api.createNote({ categoryIds: [blockId] })
          putNote(note)
          await get().openNote(note.id, { focusTitle: true })
        }),

      moveNote(id, position) {
        const current = get().notes[id]
        if (!current) return Promise.resolve()
        putNote({ ...current, position })
        return attempt(
          async () => {
            putNote(await api.moveNote(id, position))
            await get().growAreasAround([id])
          },
          () => putNote({ ...get().notes[id]!, position: current.position })
        )
      },

      createBlock: (position) =>
        attempt(async () =>
          putBlock(await api.createBlock({ name: NEW_BLOCK_NAME, position, space: get().tab }))
        ),

      renameBlock(id, name) {
        const trimmed = name.trim()
        if (!trimmed || get().blocks[id]?.name === trimmed) return Promise.resolve()
        return attempt(async () => putBlock(await api.updateBlock(id, { name: trimmed })))
      },

      moveBlock(id, position) {
        const current = get().blocks[id]
        if (!current) return Promise.resolve()
        putBlock({ ...current, position })
        return attempt(
          async () => {
            const moved = await api.moveBlock(id, position)
            putBlock(moved.block)
            set({ notes: { ...get().notes, ...byId(moved.notes) } })
            await get().growAreasAround([id])
          },
          () => putBlock({ ...get().blocks[id]!, position: current.position })
        )
      },

      addNoteCategory: (noteId, blockId) =>
        attempt(async () => putNote(await api.addNoteCategory(noteId, blockId))),

      removeNoteCategory: (noteId, blockId) =>
        attempt(async () => putNote(await api.removeNoteCategory(noteId, blockId))),

      moveNoteCategory: (noteId, fromBlockId, toBlockId) =>
        attempt(async () => putNote(await api.moveNoteCategory(noteId, fromBlockId, toBlockId))),

      createLink: (fromNoteId, toNoteId) =>
        attempt(async () => {
          const link = await api.createLink(fromNoteId, toNoteId)
          if (!get().links.some((l) => l.id === link.id)) set({ links: [...get().links, link] })
        }),

      removeLink(id) {
        const link = get().links.find((l) => l.id === id)
        if (!link) return Promise.resolve()
        set({ links: get().links.filter((l) => l.id !== id) })
        return attempt(
          () => api.removeLink(id),
          () => set({ links: [...get().links, link] })
        )
      },

      applySnapshot(snapshot) {
        if (get().screen.kind !== 'board') return
        const touched = get().markAiTouched(snapshot.notes)
        setSnapshot(snapshot)
        // Cobre a edição direta no .txt, que não passa pelos comandos da IA.
        if (touched) get().followAi({ kind: 'node', id: touched })
        get().syncPanelWithBoard()
        void get().refreshStudy()
        void get().refreshTrash()
      },

      selectNote: (noteId) => set({ selectedNoteId: noteId }),

      setSearchQuery(query) {
        const seq = ++searchSeq
        if (!query.trim()) {
          set({ search: { ...NO_SEARCH, query } })
          return Promise.resolve()
        }
        set({ search: { ...get().search, query } })
        return attempt(async () => {
          const { results, matches, total, warnings } = await api.search(query, get().tab)
          if (seq === searchSeq) set({ search: { query, results, matches, total, warnings } })
        })
      },

      clearSearch() {
        searchSeq++
        set({ search: NO_SEARCH })
      },

      focusNote: (noteId) => set({ focus: { nodeId: noteId, seq: (get().focus?.seq ?? 0) + 1 } }),

      requestEdit(noteId) {
        get().focusNote(noteId)
        return get().openNote(noteId)
      },

      deleteNote: (noteId) =>
        attempt(async () => {
          if (get().panel?.noteId === noteId) {
            await get().closePanel()
            if (get().panel) return // conflito sem resolver: não exclui
          }
          const { trashId } = await api.deleteNote(noteId)
          const notes = { ...get().notes }
          delete notes[noteId]
          set({
            notes,
            links: get().links.filter((l) => l.fromNoteId !== noteId && l.toNoteId !== noteId),
            selectedNoteId: get().selectedNoteId === noteId ? null : get().selectedNoteId,
            toast: {
              message: 'Nota excluída',
              seq: (get().toast?.seq ?? 0) + 1,
              undo: { kind: 'trash', trashId }
            }
          })
          void get().refreshStudy()
        }),

      deleteBlock: (blockId) =>
        attempt(async () => {
          const { trashId, notes } = await api.deleteBlock(blockId)
          const blocks = { ...get().blocks }
          delete blocks[blockId]
          set({
            blocks,
            notes: { ...get().notes, ...byId(notes) },
            toast: {
              message: 'Categoria excluída (as notas ficaram, sem categoria)',
              seq: (get().toast?.seq ?? 0) + 1,
              undo: { kind: 'trash', trashId }
            }
          })
        }),

      undoDelete: (trashId) =>
        attempt(async () => {
          setSnapshot(await api.restoreFromTrash(trashId))
          set({ toast: { message: 'Restaurado', seq: (get().toast?.seq ?? 0) + 1 } })
          void get().refreshStudy()
        }),

      arrangeBlock: (blockId) =>
        attempt(() => arrangeNext(`block:${blockId}`, (mode) => api.arrangeBlock(blockId, mode))),

      arrangeAll: () => {
        const space = get().tab
        return attempt(() => arrangeNext(`all:${space}`, (mode) => api.arrangeAll(space, mode)))
      },

      arrangeArea: (areaId) =>
        attempt(() =>
          arrangeNext(`area:${areaId}`, async (mode) => {
            const result = await api.arrangeArea(areaId, mode)
            set({ areas: { ...get().areas, ...byId(result.areas) } })
            return result
          })
        ),

      undo(action) {
        if (action.kind === 'trash') return get().undoDelete(action.trashId)
        if (action.kind === 'highlight') return get().restoreHighlights(action.changes)
        if (action.kind === 'trash-many') {
          return attempt(async () => {
            // Uma por vez: cada restauração devolve o board inteiro; vale o último.
            for (const trashId of action.trashIds) setSnapshot(await api.restoreFromTrash(trashId))
            set({ toast: { message: 'Restaurado', seq: (get().toast?.seq ?? 0) + 1 } })
            void get().refreshStudy()
          })
        }
        if (action.kind === 'version') {
          return attempt(async () => {
            putNote(await api.restoreNoteVersion(action.noteId, action.versionId))
            get().syncPanelWithBoard()
            set({ toast: { message: 'Texto de antes de volta', seq: (get().toast?.seq ?? 0) + 1 } })
          })
        }
        return attempt(async () => putNotes(await api.placeNotes(action.positions)))
      },

      installUpdate: () =>
        attempt(async () => {
          // Fechar o painel salva o que estiver pendente; com conflito, ele fica aberto e avisa.
          if (get().panel) await get().closePanel()
          if (get().panel) return
          await api.installUpdate()
        }),

      dismissError: () => set({ error: null })
    }
  })

  // Com busca ativa, qualquer mudança no board (local ou de fora) refaz a busca.
  store.subscribe((state, prev) => {
    const boardChanged =
      state.notes !== prev.notes ||
      state.blocks !== prev.blocks ||
      state.links !== prev.links ||
      state.areas !== prev.areas
    if (boardChanged && state.search.results !== null) {
      void state.setSearchQuery(state.search.query)
    }
  })

  api.on('boardChanged', (snapshot) => {
    store.getState().applySnapshot(snapshot)
    // Revisão feita na outra máquina, nota movida de aba: a tinta acompanha.
    void store.getState().refreshMemory()
  })
  api.on('updateStatus', (update) => store.setState({ update }))
  api.on('aiStatus', (status) => store.getState().applyAiStatus(status))
  api.on('aiFocus', (target) => store.getState().followAi(target))
  api.on('semanticStatus', (semantic) => {
    const wasReady = store.getState().semantic.state === 'ready'
    store.setState({ semantic })
    // Quando o índice de significado fica pronto, a busca aberta ganha os resultados dele.
    const { search } = store.getState()
    if (semantic.state === 'ready' && !wasReady && search.results !== null) {
      void store.getState().setSearchQuery(search.query)
    }
  })
  return store
}
