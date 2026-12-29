// API falsa para testar o store da janela sem o processo principal.

import type { AiFocus, AiStatus } from '../../../core/aiBridge'
import type { BoardSummary, NoteSummary } from '../../../core/board'
import type { SemanticStatus } from '../../../core/semantic'
import type { UpdateStatus } from '../../../core/update'
import type { StudyStats } from '../../../core/study'
import type { NotePlotApi } from '../../../shared/ipc'

export function summary(over: Partial<NoteSummary> = {}): NoteSummary {
  return {
    id: 'N1',
    fileName: 'N1-oi.txt',
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: '2026-11-03T00:00:00.000Z',
    updatedAt: '2026-11-03T00:00:00.000Z',
    title: 'Oi',
    hash: 'h1',
    words: 1,
    checks: null,
    preview: '',
    long: false,
    color: null,
    icon: null,
    space: 'notes',
    highlightDate: null,
    study: null,
    ...over
  }
}

export function emptyStats(over: Partial<StudyStats> = {}): StudyStats {
  return {
    overdue: 0,
    dueToday: 0,
    today: 0,
    new: 0,
    suspended: 0,
    total: 0,
    forecast: [],
    streak: 0,
    reviewsByDay: [],
    lastReviewAt: null,
    daysAway: null,
    ...over
  }
}

export interface FakeApi {
  api: NotePlotApi
  emitBoardChanged: (s: BoardSummary) => void
  emitSemantic: (s: SemanticStatus) => void
  emitUpdate: (s: UpdateStatus) => void
  emitAi: (s: AiStatus) => void
  emitAiFocus: (t: AiFocus) => void
}

export function fakeApi(over: Partial<NotePlotApi> = {}, notes = [summary()]): FakeApi {
  const fail = async (): Promise<never> => {
    throw new Error('não esperado')
  }
  const emitters: Partial<FakeApi> = {}
  const api: NotePlotApi = {
    getAppInfo: async () => ({ name: 'note-plot', version: '1', platform: 'linux' }),
    getStartup: async () => ({ kind: 'open', folder: '/notas' }),
    pickFolder: async () => null,
    openFolder: async (folder) => ({
      ok: true,
      folder,
      snapshot: { notes, blocks: [], links: [], areas: [] }
    }),
    createNote: fail,
    readNote: fail,
    saveNote: fail,
    copyNote: fail,
    getTemplateVars: fail,
    setNoteStyle: fail,
    setNoteTags: fail,
    duplicateNote: fail,
    toggleNoteCheck: fail,
    listNoteVersions: fail,
    readNoteVersion: fail,
    restoreNoteVersion: fail,
    setNoteHighlights: fail,
    getTheme: async () => 'system',
    setTheme: async () => {},
    getToday: async () => '2026-11-04',
    setNoteTitle: fail,
    moveNote: fail,
    addNoteCategory: fail,
    arrangeBlock: fail,
    arrangeAll: fail,
    placeNotes: fail,
    removeNoteCategory: fail,
    moveNoteCategory: fail,
    createBlock: fail,
    updateBlock: fail,
    moveBlock: fail,
    createArea: fail,
    updateArea: fail,
    moveArea: fail,
    growAreas: async () => [],
    arrangeArea: fail,
    deleteArea: fail,
    createLink: fail,
    removeLink: fail,
    search: fail,
    setNoteSpace: fail,
    deleteNote: fail,
    deleteBlock: fail,
    restoreFromTrash: fail,
    listTrash: async () => [],
    emptyTrash: fail,
    getStudyQueue: async () => [],
    getStudySections: async () => ({}),
    getStudySelection: async () => [],
    getStudyStats: async () => emptyStats(),
    getStudyCard: fail,
    getMemoryMap: async () => ({}),
    getStudyBadges: async () => ({}),
    reviewCard: fail,
    undoReview: async () => null,
    suspendCard: fail,
    buryCard: fail,
    getStudySettings: async () => ({
      retention: 0.9,
      dayStartHour: 4,
      newPerDay: null,
      reviewsPerDay: null
    }),
    setStudySettings: fail,
    getPhoneSync: fail,
    setPhoneSync: fail,
    syncPhone: fail,
    getSemanticStatus: async () => ({ state: 'idle' }),
    getRecentFolders: async () => [],
    getUpdateStatus: async () => ({ state: 'disabled' }),
    installUpdate: fail,
    getAiStatus: async () => ({ state: 'idle' }),
    stopAiMode: async () => {},
    copyAiPrompt: async () => ({ words: 1500 }),
    openExternal: async () => {},
    on: (event, listener) => {
      if (event === 'boardChanged')
        emitters.emitBoardChanged = listener as FakeApi['emitBoardChanged']
      else if (event === 'semanticStatus')
        emitters.emitSemantic = listener as FakeApi['emitSemantic']
      else if (event === 'aiStatus') emitters.emitAi = listener as FakeApi['emitAi']
      else if (event === 'aiFocus') emitters.emitAiFocus = listener as FakeApi['emitAiFocus']
      else emitters.emitUpdate = listener as FakeApi['emitUpdate']
      return () => {}
    },
    ...over
  }
  return {
    api,
    emitBoardChanged: (s) => emitters.emitBoardChanged?.(s),
    emitSemantic: (s) => emitters.emitSemantic?.(s),
    emitUpdate: (s) => emitters.emitUpdate?.(s),
    emitAi: (s) => emitters.emitAi?.(s),
    emitAiFocus: (t) => emitters.emitAiFocus?.(t)
  }
}
