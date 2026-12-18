// Aba Estudos: abas, painel de estudos, aviso de atraso e a sessão de revisão.

import type { PhoneSyncApi } from '../study/PhoneSyncSection'
import type { NoteSummary } from '../../../core/board'
import type { InkLevel } from '../../../core/ink'
import { loadInkEnabled, saveInkEnabled } from '../study/inkPrefs'
import {
  isValidTimerSeconds,
  loadTimerPrefs,
  saveTimerPrefs,
  type TimerPrefs
} from '../study/timerPrefs'
import { loadSections, saveSections } from '../study/sectionPrefs'
import type { BoardSummary } from '../../../core/board'
import type { Id, Rating, Space, StudySettings } from '../../../core/model'
import { NO_BLOCK, type StudyStats } from '../../../core/study'
import type { PreviewOption, StudyBadge } from '../../../core/studyService'
import type { NotePlotApi } from '../../../shared/ipc'
import type { BoardState } from './boardStore'

export interface ReviewCardState {
  noteId: Id
  text: string
  preview: PreviewOption[]
  badge: StudyBadge | null
}

export interface ReviewState {
  /** Seções (blocos) desta revisão, misturadas; ausente = todas. NO_BLOCK = cards sem bloco. */
  blockIds?: Id[]
  /** Revisão dos cards selecionados no canvas (só os vencidos). */
  noteIds?: Id[]
  /** null = fila acabou (tela de fim). */
  current: ReviewCardState | null
  revealed: boolean
  /** Cards ainda na fila (inclui o atual). */
  remaining: number
  done: number
  shownAt: number
}

export interface AwayBanner {
  daysAway: number | null
  pending: number
  overdue: number
  new: number
}

export interface StudySlice {
  tab: Space
  /** Tinta da memória dos cards que não estão inteiros (id ausente = inteira). */
  memory: Record<Id, InkLevel>
  /** Preferência desta máquina; vem ligada. */
  inkEnabled: boolean
  /**
   * Pede o mapa de novo: a tinta muda com o tempo, sem nada mudar na pasta. Só na aba Estudos com
   * a tinta ligada. Nunca mostra erro: o relógio de 60 s repetiria o aviso a cada minuto.
   */
  refreshMemory(): Promise<void>
  /**
   * Pede os selos recalculados para agora: o board só chega quando a pasta muda, e sem isso
   * "Próxima · em 3 d" e "Para hoje" ficariam parados com o app aberto. Só na aba Estudos, sem aviso
   * de erro (roda no relógio de 60 s). Troca só as notas cujo selo mudou.
   */
  refreshBadges(): Promise<void>
  /** Ao abrir uma pasta: o mapa da anterior não vale mais. */
  clearMemory(): void
  setInkEnabled(enabled: boolean): void
  /** Cronômetro da frente na revisão; preferência desta máquina, vem ligado com 30 s. */
  reviewTimer: TimerPrefs
  /** Valor fora do intervalo é ignorado (o formulário já não manda, mas o estado nunca o guarda). */
  setReviewTimer(timer: TimerPrefs): void
  /** Cards selecionados no canvas da aba Estudos (Shift+arrastar). */
  selection: Id[]
  /** Quantos deles estão vencidos; null = menos de 2 selecionados (não há o que oferecer). */
  selectionDue: number | null
  setSelection(noteIds: Id[]): void
  startSelectionReview(): Promise<void>
  /** Revisa só os cards vencidos destas notas (seleção, área); sem nenhum, avisa `empty`. */
  startNotesReview(noteIds: Id[], empty: string): Promise<void>
  studyStats: StudyStats | null
  awayBanner: AwayBanner | null
  review: ReviewState | null
  setTab(tab: Space): void
  refreshStudy(): Promise<void>
  /** Depois de abrir uma pasta: com cards atrasados, vai direto para a aba Estudos (decisão 26). */
  afterFolderOpened(): Promise<void>
  dismissBanner(): void
  moveToSpace(noteId: Id, space: Space): Promise<void>
  /**
   * Começa a revisão das seções escolhidas. Com blockId (botão do bloco), escolhe só aquele bloco
   * antes, e a escolha aparece no seletor.
   */
  startReview(blockId?: Id): Promise<void>
  /** Seções escolhidas para revisar (null = todas); vale para o painel e para a sessão aberta. */
  reviewSections: Id[] | null
  /** Quanto cada seção tem para revisar agora (blocos de Estudos e NO_BLOCK). */
  sectionCounts: Record<Id, number>
  /** Tamanho da fila das seções escolhidas; null quando são todas (vale studyStats.today). */
  sectionPending: number | null
  /**
   * Troca as seções a qualquer momento. Lista vazia volta a todas. Na sessão aberta, a fila muda na
   * hora; o card da tela fica se ainda estiver no recorte. A revisão da seleção do canvas ignora.
   */
  setReviewSections(blockIds: Id[] | null): Promise<void>
  reveal(): void
  answer(rating: Rating): Promise<void>
  undoAnswer(): Promise<void>
  buryCurrent(): Promise<void>
  suspendCurrent(): Promise<void>
  endReview(): void
  /** Configurações de estudo da pasta abertas para edição; null = tela fechada. */
  studySettings: StudySettings | null
  openStudySettings(): Promise<void>
  closeStudySettings(): void
  saveStudySettings(patch: Partial<StudySettings>): Promise<void>
  /** Sincronização com o celular (seção das configurações de estudo). */
  phoneSync: PhoneSyncApi
}

interface Ctx {
  api: NotePlotApi
  set: (partial: Partial<BoardState>) => void
  get: () => BoardState
  putNote: (note: NoteSummary) => void
  attempt: (action: () => Promise<void>) => Promise<void>
  setSnapshot: (snapshot: BoardSummary) => void
}

export function createStudySlice({
  api,
  set,
  get,
  putNote,
  attempt,
  setSnapshot
}: Ctx): StudySlice {
  // Cada pedido de mapa ganha um número; respostas antigas são descartadas.
  let memorySeq = 0
  let selectionSeq = 0
  let badgeSeq = 0
  let sectionsSeq = 0

  /** A fila de uma sessão: da seleção, das seções escolhidas ou geral. */
  const queueOf = (review: Pick<ReviewState, 'blockIds' | 'noteIds'>) =>
    review.noteIds ? api.getStudySelection(review.noteIds) : api.getStudyQueue(review.blockIds)

  const folderOf = () => {
    const screen = get().screen
    return screen.kind === 'board' ? screen.folder : null
  }

  /** Só seções que existem: blocos de Estudos da pasta e NO_BLOCK. Nada sobrando = todas. */
  function validSections(ids: Id[] | null): Id[] | null {
    if (!ids) return null
    const blocks = get().blocks
    const kept = [...new Set(ids)].filter((id) => id === NO_BLOCK || blocks[id]?.space === 'study')
    return kept.length > 0 ? kept : null
  }

  /** Contagem por seção e a fila das escolhidas. Sem aviso de erro: é só informação. */
  async function refreshSections(): Promise<void> {
    const seq = ++sectionsSeq
    const chosen = get().reviewSections
    try {
      const [counts, queue] = await Promise.all([
        api.getStudySections(),
        chosen ? api.getStudyQueue(chosen) : Promise.resolve(null)
      ])
      if (seq !== sectionsSeq) return
      set({ sectionCounts: counts, sectionPending: queue ? queue.length : null })
    } catch {
      // Ficam os números que já estão na tela; o próximo pedido tenta de novo.
    }
  }

  async function refreshSelection(): Promise<void> {
    const seq = ++selectionSeq
    const { selection, tab } = get()
    // A contagem de vencidos só existe na aba Estudos; nas duas, a seleção serve às ações em lote.
    if (tab !== 'study' || selection.length < 2) {
      set({ selectionDue: null })
      return
    }
    try {
      const queue = await api.getStudySelection(selection)
      if (seq === selectionSeq) set({ selectionDue: queue.length })
    } catch {
      // A contagem é só um aviso; a sessão confere a fila de novo ao começar.
    }
  }

  const sameIds = (a: Id[], b: Id[]) =>
    a.length === b.length && [...a].sort().join() === [...b].sort().join()

  async function loadCard(noteId: Id): Promise<ReviewCardState> {
    const [{ badge, preview }, { text }] = await Promise.all([
      api.getStudyCard(noteId),
      api.readNote(noteId)
    ])
    return { noteId, text, preview, badge }
  }

  /** Pede a fila de novo ao processo principal (cards em aprendizado podem voltar) e mostra o primeiro. */
  async function showNext(): Promise<void> {
    const review = get().review
    if (!review) return
    const queue = await queueOf(review)
    const next = queue[0]
    const current = next ? await loadCard(next.noteId) : null
    // Fim da sessão ou troca de seções no meio do caminho: esta resposta ficou velha.
    if (get().review?.blockIds !== review.blockIds) return
    set({
      review: {
        ...get().review!,
        current,
        revealed: false,
        remaining: queue.length,
        shownAt: Date.now()
      }
    })
  }

  const patchReview = (p: Partial<ReviewState>) => {
    const review = get().review
    if (review) set({ review: { ...review, ...p } })
  }

  return {
    tab: 'notes',
    memory: {},
    inkEnabled: loadInkEnabled(),
    reviewTimer: loadTimerPrefs(),

    selection: [],
    selectionDue: null,

    setSelection(noteIds) {
      const unique = [...new Set(noteIds)]
      if (sameIds(unique, get().selection)) return
      set({ selection: unique })
      void refreshSelection()
    },

    startSelectionReview: () => get().startNotesReview(get().selection, 'Nada vencido na seleção'),

    startNotesReview: (noteIds, empty) =>
      attempt(async () => {
        const queue = await api.getStudySelection(noteIds)
        if (queue.length === 0) {
          set({ toast: { message: empty, seq: (get().toast?.seq ?? 0) + 1 } })
          return
        }
        set({
          awayBanner: null,
          review: {
            noteIds,
            current: null,
            revealed: false,
            remaining: queue.length,
            done: 0,
            shownAt: Date.now()
          }
        })
        await showNext()
      }),

    async refreshBadges() {
      const { tab, screen } = get()
      if (tab !== 'study' || screen.kind !== 'board') return
      const seq = ++badgeSeq
      try {
        const badges = await api.getStudyBadges()
        const now = get().screen
        if (seq !== badgeSeq || now.kind !== 'board' || now.folder !== screen.folder) return
        const notes = get().notes
        const changed: Record<Id, NoteSummary> = {}
        for (const [id, badge] of Object.entries(badges)) {
          const note = notes[id]
          if (!note || note.space !== 'study') continue
          if (JSON.stringify(note.study) !== JSON.stringify(badge)) {
            changed[id] = { ...note, study: badge }
          }
        }
        if (Object.keys(changed).length > 0) set({ notes: { ...notes, ...changed } })
      } catch {
        // Ficam os selos que já estão na tela; o próximo pedido tenta de novo.
      }
    },

    async refreshMemory() {
      const { tab, inkEnabled, screen } = get()
      if (tab !== 'study' || !inkEnabled || screen.kind !== 'board') return
      const seq = ++memorySeq
      try {
        const memory = await api.getMemoryMap()
        const now = get().screen
        if (seq === memorySeq && now.kind === 'board' && now.folder === screen.folder) {
          set({ memory })
        }
      } catch {
        // Fica a última tinta conhecida; o próximo pedido tenta de novo.
      }
    },

    clearMemory() {
      memorySeq++
      badgeSeq++
      set({ memory: {} })
    },

    setInkEnabled(enabled) {
      saveInkEnabled(enabled)
      set({ inkEnabled: enabled })
      if (enabled) void get().refreshMemory()
    },

    setReviewTimer(timer) {
      if (!isValidTimerSeconds(timer.seconds)) return
      saveTimerPrefs(timer)
      set({ reviewTimer: { enabled: timer.enabled, seconds: timer.seconds } })
    },
    studyStats: null,
    awayBanner: null,
    review: null,
    reviewSections: null,
    sectionCounts: {},
    sectionPending: null,

    async setReviewSections(ids) {
      const chosen = validSections(ids)
      const folder = folderOf()
      if (folder) saveSections(folder, chosen)
      set({ reviewSections: chosen })
      const review = get().review
      if (review && !review.noteIds) {
        const blockIds = chosen ?? undefined
        const updated = { ...review, blockIds }
        set({ review: updated })
        await attempt(async () => {
          const queue = await api.getStudyQueue(blockIds)
          if (get().review?.blockIds !== blockIds) return
          const current = review.current
          if (current && queue.some((q) => q.noteId === current.noteId)) {
            patchReview({ remaining: queue.length })
          } else {
            await showNext()
          }
        })
      }
      await refreshSections()
    },

    setTab(tab) {
      if (get().tab === tab) return
      set({ tab, focus: null, selection: [], selectionDue: null })
      selectionSeq++
      if (tab === 'study') {
        void get().refreshMemory()
        void get().refreshBadges()
      }
      const { search } = get()
      if (search.results !== null) void get().setSearchQuery(search.query)
    },

    refreshStudy: () =>
      attempt(async () => {
        set({ studyStats: await api.getStudyStats() })
        await Promise.all([get().refreshMemory(), refreshSections()])
      }),

    async afterFolderOpened() {
      const folder = folderOf()
      set({ reviewSections: validSections(folder ? loadSections(folder) : null) })
      await get().refreshStudy()
      const stats = get().studyStats
      if (!stats || stats.overdue === 0) return
      set({
        tab: 'study',
        awayBanner: {
          daysAway: stats.daysAway,
          pending: stats.overdue + stats.dueToday + stats.new,
          overdue: stats.overdue,
          new: stats.new
        }
      })
      await get().refreshMemory()
    },

    dismissBanner: () => set({ awayBanner: null }),

    moveToSpace: (noteId, space) =>
      attempt(async () => {
        putNote(await api.setNoteSpace(noteId, space))
        set({
          toast: {
            message: space === 'study' ? 'Movida para Estudos' : 'Movida para Notas',
            seq: (get().toast?.seq ?? 0) + 1
          }
        })
        await get().refreshStudy()
      }),

    startReview: (blockId) =>
      attempt(async () => {
        if (blockId) {
          const folder = folderOf()
          if (folder) saveSections(folder, [blockId])
          set({ reviewSections: [blockId] })
          void refreshSections()
        }
        const blockIds = get().reviewSections ?? undefined
        const queue = await api.getStudyQueue(blockIds)
        if (queue.length === 0) {
          set({ toast: { message: 'Nada para revisar agora', seq: (get().toast?.seq ?? 0) + 1 } })
          return
        }
        set({
          awayBanner: null,
          review: {
            blockIds,
            current: null,
            revealed: false,
            remaining: queue.length,
            done: 0,
            shownAt: Date.now()
          }
        })
        await showNext()
      }),

    reveal() {
      if (get().review?.current) patchReview({ revealed: true })
    },

    answer: (rating) =>
      attempt(async () => {
        const review = get().review
        if (!review?.current || !review.revealed) return
        const durationMs = Date.now() - review.shownAt
        putNote(await api.reviewCard(review.current.noteId, rating, durationMs))
        patchReview({ done: review.done + 1 })
        void get().refreshMemory()
        void refreshSections()
        await showNext()
      }),

    undoAnswer: () =>
      attempt(async () => {
        const review = get().review
        if (!review) return
        const noteId = await api.undoReview()
        if (!noteId) return
        void get().refreshMemory()
        const [card, queue] = await Promise.all([loadCard(noteId), queueOf(review)])
        patchReview({
          current: card,
          revealed: false,
          done: Math.max(0, review.done - 1),
          remaining: queue.length,
          shownAt: Date.now()
        })
      }),

    buryCurrent: () =>
      attempt(async () => {
        const current = get().review?.current
        if (!current) return
        putNote(await api.buryCard(current.noteId))
        void get().refreshMemory()
        await showNext()
      }),

    suspendCurrent: () =>
      attempt(async () => {
        const current = get().review?.current
        if (!current) return
        putNote(await api.suspendCard(current.noteId, true))
        void get().refreshMemory()
        await showNext()
      }),

    endReview() {
      set({ review: null })
      void get().refreshStudy()
      void refreshSelection()
    },

    studySettings: null,

    phoneSync: {
      info: () => api.getPhoneSync(),
      save: (config) => api.setPhoneSync(config),
      syncNow: () => api.syncPhone()
    },

    openStudySettings: () =>
      attempt(async () => set({ studySettings: await api.getStudySettings() })),

    closeStudySettings: () => set({ studySettings: null }),

    saveStudySettings: (patch) =>
      attempt(async () => {
        const { board } = await api.setStudySettings(patch)
        // Os selos (Para hoje, Atrasada) dependem da hora de virada: o board vem já recalculado.
        setSnapshot(board)
        set({
          studySettings: null,
          toast: { message: 'Configurações de estudo salvas', seq: (get().toast?.seq ?? 0) + 1 }
        })
        await get().refreshStudy()
      })
  }
}
