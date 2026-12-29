// Contrato IPC entre o processo principal e a janela.
// Cada canal é uma função assíncrona; o preload expõe `createApi` e o main usa `registerHandlers`.

import type { AiFocus, AiStatus } from '../core/aiBridge'
import type { ArrangeMode } from '../core/arrange'
import type {
  AreaPatch,
  ArrangeResult,
  BlockPatch,
  BoardSummary,
  CreateAreaInput,
  CreateBlockInput,
  CreateNoteInput,
  NoteHighlight,
  NotePosition,
  NoteStylePatch,
  NoteSummary,
  NoteText,
  TrashItem
} from '../core/board'
import type { InkLevel } from '../core/ink'
import type {
  Area,
  Block,
  Id,
  Link,
  PhoneSyncConfig,
  Point,
  Rating,
  Space,
  StudySettings
} from '../core/model'
import type { PhoneSyncInfo } from '../core/phoneSync'
import type { NoteVersion } from '../core/ports'
import type { QueueItem, StudyStats } from '../core/study'
import type { PreviewOption, StudyBadge } from '../core/studyService'
import type { SearchResponse } from '../core/search'
import type { SemanticStatus } from '../core/semantic'
import type { StartupState } from '../core/startup'
import type { Theme } from '../core/theme'
import type { UpdateStatus } from '../core/update'

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
}

export type OpenFolderResult =
  | { ok: true; folder: string; snapshot: BoardSummary }
  | { ok: false; reason: 'missing'; folder: string }

export interface RecentFolder {
  folder: string
  exists: boolean
}

export type SaveNoteResult =
  | { ok: true; note: NoteSummary }
  /** O arquivo mudou (ou sumiu) desde a versão aberta no editor. Nada foi gravado. */
  | { ok: false; reason: 'conflict'; disk: NoteText | null }

export interface CopyOptions {
  /** Põe o título (do metadado) antes do conteúdo. Por padrão copia só o conteúdo. */
  withTitle?: boolean
  /** Texto do editor com edição ainda não salva; sem ele, copia o que está no disco. */
  text?: string
  /** Valores das variáveis `{{nome}}` do template; o .txt não muda. */
  vars?: Record<string, string>
}

export interface MovedBlockSummary {
  block: Block
  notes: NoteSummary[]
}

export interface ArrangeSummary extends Omit<ArrangeResult, 'notes'> {
  notes: NoteSummary[]
}

export interface CreatedAreaSummary {
  area: Area
  /** Cartões fora da seleção que cairiam dentro da área nova e foram afastados. */
  notes: NoteSummary[]
  blocks: Block[]
}

export interface MovedAreaSummary {
  areas: Area[]
  notes: NoteSummary[]
  blocks: Block[]
}

export interface ArrangedAreaSummary extends ArrangeSummary {
  areas: Area[]
}

export interface IpcHandlers {
  getAppInfo: () => Promise<AppInfo>
  getStartup: () => Promise<StartupState>
  pickFolder: () => Promise<string | null>
  openFolder: (folder: string) => Promise<OpenFolderResult>
  createNote: (input: CreateNoteInput) => Promise<NoteSummary>
  readNote: (id: Id) => Promise<NoteText>
  saveNote: (id: Id, text: string, baseHash: string | null) => Promise<SaveNoteResult>
  copyNote: (id: Id, options?: CopyOptions) => Promise<{ words: number }>
  /** Variáveis `{{nome}}` da nota (do texto do editor, se dado), na ordem em que aparecem. */
  getTemplateVars: (id: Id, text?: string) => Promise<string[]>
  setNoteStyle: (id: Id, patch: NoteStylePatch) => Promise<NoteSummary>
  /** Troca as tags da nota; devolve a nota com as tags já limpas. */
  setNoteTags: (id: Id, tags: string[]) => Promise<NoteSummary>
  /** Cópia da nota ao lado dela (texto, blocos, cor, ícone e tags). */
  duplicateNote: (id: Id) => Promise<NoteSummary>
  /** Marca ou desmarca a tarefa `index` do texto; `baseHash` é a versão que o cartão mostrava. */
  toggleNoteCheck: (id: Id, index: number, baseHash: string | null) => Promise<SaveNoteResult>
  /** Versões antigas do texto da nota, da mais recente para a mais antiga. */
  listNoteVersions: (id: Id) => Promise<NoteVersion[]>
  readNoteVersion: (id: Id, versionId: string) => Promise<string>
  /** Põe uma versão antiga de volta (o texto atual vira versão antes). */
  restoreNoteVersion: (id: Id, versionId: string) => Promise<NoteSummary>
  /** Define, troca ou tira (dispensa) datas de destaque; devolve as notas que mudaram. */
  setNoteHighlights: (changes: NoteHighlight[]) => Promise<NoteSummary[]>
  /** Dia de hoje (AAAA-MM-DD) pelo relógio do processo principal. */
  getToday: () => Promise<string>
  setNoteTitle: (id: Id, title: string) => Promise<NoteSummary>
  moveNote: (id: Id, position: Point) => Promise<NoteSummary>
  /** Põe a nota também neste bloco (uma nota pode estar em vários). */
  addNoteCategory: (id: Id, blockId: Id) => Promise<NoteSummary>
  removeNoteCategory: (id: Id, blockId: Id) => Promise<NoteSummary>
  /** Troca um dos blocos da nota por outro. */
  moveNoteCategory: (id: Id, fromBlockId: Id, toBlockId: Id) => Promise<NoteSummary>
  /** Botão "Organizar" do bloco: as notas dele em grade embaixo dele. */
  arrangeBlock: (blockId: Id, mode?: ArrangeMode) => Promise<ArrangeSummary>
  /** Botão "Organizar tudo" da aba. Cada clique pede o jeito seguinte (`mode`). */
  arrangeAll: (space: Space, mode?: ArrangeMode) => Promise<ArrangeSummary>
  /** Desfaz um "Organizar": põe as notas de volta nestas posições. */
  placeNotes: (positions: NotePosition[]) => Promise<NoteSummary[]>
  createBlock: (input: CreateBlockInput) => Promise<Block>
  updateBlock: (id: Id, patch: BlockPatch) => Promise<Block>
  moveBlock: (id: Id, position: Point) => Promise<MovedBlockSummary>
  /**
   * Área nova: num retângulo (vai para a vaga vazia mais perto) ou em volta das notas e blocos de
   * `around` ("Agrupar em área", que afasta o que mais cairia dentro).
   */
  createArea: (input: CreateAreaInput) => Promise<CreatedAreaSummary>
  /** Nome, cor, recolher e tamanho (que nunca deixa ninguém de dentro para fora). */
  updateArea: (id: Id, patch: AreaPatch) => Promise<Area>
  /** Move a área com tudo o que está dentro dela. */
  moveArea: (id: Id, position: Point) => Promise<MovedAreaSummary>
  /** Depois de soltar cartões: as áreas em que caíram crescem para caber; devolve as que mudaram. */
  growAreas: (ids: Id[]) => Promise<Area[]>
  /** Botão "Organizar" da área; cada clique pede o jeito seguinte. */
  arrangeArea: (id: Id, mode?: ArrangeMode) => Promise<ArrangedAreaSummary>
  /** A área vai para a lixeira; as notas de dentro ficam. */
  deleteArea: (id: Id) => Promise<{ trashId: Id }>
  createLink: (fromNoteId: Id, toNoteId: Id) => Promise<Link>
  removeLink: (id: Id) => Promise<void>
  /** Busca no espaço da aba aberta (o filtro espaço: pode ampliar). */
  search: (query: string, space?: Space) => Promise<SearchResponse>
  setNoteSpace: (id: Id, space: Space) => Promise<NoteSummary>
  /** Move a nota para a lixeira da pasta. */
  deleteNote: (id: Id) => Promise<{ trashId: Id }>
  /** Remove o bloco; as notas ficam, sem categoria. */
  deleteBlock: (id: Id) => Promise<{ trashId: Id; notes: NoteSummary[] }>
  /** Desfaz uma exclusão; devolve o estado inteiro (notas, blocos e fios restaurados). */
  restoreFromTrash: (trashId: Id) => Promise<BoardSummary>
  /** Lixeira da pasta aberta, do mais recente para o mais antigo. */
  listTrash: () => Promise<TrashItem[]>
  /** Apaga de vez o que está na lixeira (a janela pede confirmação antes). */
  emptyTrash: () => Promise<{ removed: number }>
  /**
   * Fila do momento; com blockIds, só dessas seções (blocos), misturadas. NO_BLOCK traz os cards
   * sem bloco; lista vazia = fila vazia.
   */
  getStudyQueue: (blockIds?: Id[]) => Promise<QueueItem[]>
  /** Quanto cada seção (bloco de Estudos, ou NO_BLOCK) tem para revisar agora. */
  getStudySections: () => Promise<Record<Id, number>>
  /** Fila dos cards selecionados no canvas: só os vencidos, na ordem de sempre. */
  getStudySelection: (noteIds: Id[]) => Promise<QueueItem[]>
  getStudyStats: () => Promise<StudyStats>
  getStudyCard: (noteId: Id) => Promise<{ badge: StudyBadge | null; preview: PreviewOption[] }>
  /** Tinta dos cards que não estão inteiros. Muda com o tempo, por isso não vem no board. */
  getMemoryMap: () => Promise<Record<Id, InkLevel>>
  /** Selos das notas de Estudos recalculados para agora: "Para hoje" vira "Atrasada" sem a pasta mudar. */
  getStudyBadges: () => Promise<Record<Id, StudyBadge>>
  reviewCard: (noteId: Id, rating: Rating, durationMs: number) => Promise<NoteSummary>
  /** Desfaz a última revisão desta sessão; devolve a nota (ou null). */
  undoReview: () => Promise<Id | null>
  suspendCard: (noteId: Id, suspended: boolean) => Promise<NoteSummary>
  buryCard: (noteId: Id) => Promise<NoteSummary>
  getStudySettings: () => Promise<StudySettings>
  /** Grava as configurações de estudo da pasta; devolve o board com os selos já pelas regras novas. */
  setStudySettings: (
    patch: Partial<StudySettings>
  ) => Promise<{ settings: StudySettings; board: BoardSummary }>
  /** Como está a sincronização com o celular. Os segredos nunca vêm: só se estão preenchidos. */
  getPhoneSync: () => Promise<PhoneSyncInfo>
  /** Guarda (ou, com null, apaga) o endereço, o token e a frase-senha, e começa a sincronizar. */
  setPhoneSync: (config: PhoneSyncConfig | null) => Promise<PhoneSyncInfo>
  /** Sincroniza agora. Nunca rejeita por falha de rede: o erro vem em `lastError`. */
  syncPhone: () => Promise<PhoneSyncInfo>
  getSemanticStatus: () => Promise<SemanticStatus>
  getRecentFolders: () => Promise<RecentFolder[]>
  getUpdateStatus: () => Promise<UpdateStatus>
  /** Fecha o app e instala a atualização baixada; sem atualização pronta, não faz nada. */
  installUpdate: () => Promise<void>
  /** Modo IA agora (a janela pode abrir com uma sessão já em andamento). */
  getAiStatus: () => Promise<AiStatus>
  /** O usuário encerrou o modo IA: a IA é recusada no próximo comando. */
  stopAiMode: () => Promise<void>
  /** Copia o prompt da aba (Notas, ou Estudos com o guia de flashcards) com a pasta aberta. */
  copyAiPrompt: (space?: Space) => Promise<{ words: number }>
  /** Abre um link de uma nota no navegador do sistema (só http, https e mailto). */
  openExternal: (url: string) => Promise<void>
  /** Tema da janela (preferência desta máquina). */
  getTheme: () => Promise<Theme>
  setTheme: (theme: Theme) => Promise<void>
}

export type IpcChannel = keyof IpcHandlers

export const IPC_CHANNELS = [
  'getAppInfo',
  'getStartup',
  'pickFolder',
  'openFolder',
  'createNote',
  'readNote',
  'saveNote',
  'copyNote',
  'getTemplateVars',
  'setNoteStyle',
  'setNoteTags',
  'duplicateNote',
  'toggleNoteCheck',
  'listNoteVersions',
  'readNoteVersion',
  'restoreNoteVersion',
  'setNoteHighlights',
  'getToday',
  'setNoteTitle',
  'moveNote',
  'addNoteCategory',
  'removeNoteCategory',
  'moveNoteCategory',
  'arrangeBlock',
  'arrangeAll',
  'placeNotes',
  'createBlock',
  'updateBlock',
  'moveBlock',
  'createArea',
  'updateArea',
  'moveArea',
  'growAreas',
  'arrangeArea',
  'deleteArea',
  'createLink',
  'removeLink',
  'search',
  'setNoteSpace',
  'deleteNote',
  'deleteBlock',
  'restoreFromTrash',
  'listTrash',
  'emptyTrash',
  'getStudyQueue',
  'getStudySections',
  'getStudySelection',
  'getStudyStats',
  'getStudyCard',
  'getMemoryMap',
  'getStudyBadges',
  'reviewCard',
  'undoReview',
  'suspendCard',
  'buryCard',
  'getStudySettings',
  'setStudySettings',
  'getPhoneSync',
  'setPhoneSync',
  'syncPhone',
  'getSemanticStatus',
  'getRecentFolders',
  'getUpdateStatus',
  'installUpdate',
  'getAiStatus',
  'stopAiMode',
  'copyAiPrompt',
  'openExternal',
  'getTheme',
  'setTheme'
] as const satisfies readonly IpcChannel[]

// Falha na compilação se algum canal de IpcHandlers ficar fora de IPC_CHANNELS.
type MissingChannels = Exclude<IpcChannel, (typeof IPC_CHANNELS)[number]>
const _allChannelsListed: [MissingChannels] extends [never] ? true : MissingChannels = true

/** Eventos do processo principal para a janela. */
export interface IpcEvents {
  /** A pasta mudou por fora (outro sistema, editor externo). */
  boardChanged: BoardSummary
  /** Progresso do modelo/índice de significado. */
  semanticStatus: SemanticStatus
  /** Atualização automática: disponível, baixando, pronta, erro. */
  updateStatus: UpdateStatus
  /** Uma IA entrou, saiu ou fez mais uma ação na pasta. */
  aiStatus: AiStatus
  /** A janela deve mostrar o que a IA está fazendo. */
  aiFocus: AiFocus
}

export type IpcEvent = keyof IpcEvents

export const eventChannel = (event: IpcEvent): string => `event:${event}`

export interface NotePlotEvents {
  on<E extends IpcEvent>(event: E, listener: (payload: IpcEvents[E]) => void): () => void
}

export type NotePlotApi = IpcHandlers & NotePlotEvents

export type Subscribe = (channel: string, listener: (payload: unknown) => void) => () => void

export function createEvents(subscribe: Subscribe): NotePlotEvents {
  return {
    on: (event, listener) =>
      subscribe(eventChannel(event), (payload) => listener(payload as IpcEvents[typeof event]))
  }
}

export type Invoke = (channel: IpcChannel, ...args: unknown[]) => Promise<unknown>

export type Register = (
  channel: IpcChannel,
  listener: (event: unknown, ...args: unknown[]) => unknown
) => void

export function createApi(invoke: Invoke): IpcHandlers {
  const api: Record<string, (...args: unknown[]) => Promise<unknown>> = {}
  for (const channel of IPC_CHANNELS) {
    api[channel] = (...args) => invoke(channel, ...args)
  }
  return api as unknown as IpcHandlers
}

export function registerHandlers(register: Register, handlers: IpcHandlers): void {
  const missing = IPC_CHANNELS.filter((channel) => typeof handlers[channel] !== 'function')
  if (missing.length > 0) {
    throw new Error(`Handlers IPC ausentes: ${missing.join(', ')}`)
  }
  for (const channel of IPC_CHANNELS) {
    const handler = handlers[channel] as (...args: unknown[]) => unknown
    register(channel, (_event, ...args) => handler(...args))
  }
}
