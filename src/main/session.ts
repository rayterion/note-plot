// Liga config local, pasta aberta e NoteBoard aos canais IPC. Sem Electron aqui: tudo vem por deps.

import { createAiBridge, type AiBridge, type AiFocus, type AiStatus } from '../core/aiBridge'
import { promptFor } from '../core/aiGuide'
import {
  summarizeNote,
  type ArrangeResult,
  type BoardSnapshot,
  type BoardSummary,
  type NoteBoard,
  type NoteSummary,
  type NoteView
} from '../core/board'
import type { PhoneSyncConfig } from '../core/model'
import { PHONE_SYNC_OFF, createPhoneSync, type PhoneSync } from '../core/phoneSync'
import type { StudyService } from '../core/studyService'
import type {
  AiChannel,
  FolderWatcher,
  LocalConfigStore,
  SyncRemote,
  Unsubscribe
} from '../core/ports'
import { parseQuery } from '../core/query'
import type { Search } from '../core/search'
import type { SemanticHit, SemanticIndex, SemanticStatus } from '../core/semantic'
import { localDay } from '../core/highlight'
import { decideStartup, rememberFolder } from '../core/startup'
import { fillTemplate, findTemplateVars } from '../core/template'
import { isTheme, themeOf, type Theme } from '../core/theme'
import { normalizeText } from '../core/text'
import type { UpdateService } from '../core/update'
import type { AppInfo, ArrangeSummary, IpcHandlers } from '../shared/ipc'

export interface SessionDeps {
  config: LocalConfigStore
  folderExists: (folder: string) => Promise<boolean>
  pickFolder: () => Promise<string | null>
  openBoard: (folder: string) => NoteBoard
  appInfo: () => AppInfo
  watcher: FolderWatcher
  /** Avisa a janela de que a pasta mudou por fora. */
  notify: (snapshot: BoardSummary) => void
  onError?: (error: unknown) => void
  /** Um índice novo por pasta aberta. */
  createSearch: () => Search
  now: () => Date
  /** Índice de significado da pasta; ausente = busca semântica desligada. */
  createSemantic?: (folder: string, onStatus: (status: SemanticStatus) => void) => SemanticIndex
  notifySemantic?: (status: SemanticStatus) => void
  writeClipboard: (text: string) => void
  /** Serviço de revisão espaçada da pasta; ausente = aba Estudos desligada. */
  createStudy?: (folder: string) => StudyService
  /** Atualização automática; ausente = desligada (dev, Linux). */
  updates?: Pick<UpdateService, 'status' | 'install'>
  /** Canal de comandos da IA na pasta; ausente = modo IA desligado. */
  createAiChannel?: (folder: string) => AiChannel
  notifyAi?: (status: AiStatus) => void
  notifyAiFocus?: (target: AiFocus) => void
  /** Pausa entre as operações da IA, para a janela acompanhar; ausente = sem pausa. */
  aiStepMs?: number
  /** Abre um endereço no navegador do sistema; ausente = links não abrem. */
  openExternal?: (url: string) => void | Promise<void>
  /** Diz por que uma fórmula não renderiza (null = renderiza); ausente = a IA não é avisada. */
  checkMath?: (tex: string, display: boolean) => string | null
  /** Cliente do servidor de sincronização do celular; ausente = sincronização desligada. */
  createPhoneRemote?: (config: PhoneSyncConfig) => SyncRemote
  /** Pinta a janela com o tema escolhido. */
  applyTheme?: (theme: Theme) => void
  /** Tempos da sincronização com o celular (os testes encurtam). */
  phoneSync?: { debounceMs?: number; pollMs?: number }
}

/** Só endereços de navegador e e-mail: um link de nota nunca abre arquivo nem roda programa. */
const SAFE_URL = /^(https?:\/\/|mailto:)/i

const NO_STUDY = 'A aba Estudos não está disponível'
const REVIEW_ALREADY_SENT = 'Esta revisão já foi enviada ao celular e não pode mais ser desfeita'
const NO_PHONE_SYNC = 'A sincronização com o celular não está disponível'

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length

const MIN_SEMANTIC_CHARS = 3

export interface Session extends IpcHandlers {
  dispose(): void
}

export function createSession(deps: SessionDeps): Session {
  let board: NoteBoard | null = null
  let search: Search | null = null
  let study: StudyService | null = null
  let semantic: SemanticIndex | null = null
  let semanticStatus: SemanticStatus = { state: 'idle' }
  let stopWatching: Unsubscribe | null = null
  let reloadQueued = false
  let folder: string | null = null
  let ai: AiBridge | null = null

  // Uma operação por vez: evita que uma releitura troque o estado no meio de uma gravação.
  let chain: Promise<unknown> = Promise.resolve()
  function exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(fn, fn)
    chain = run.catch(() => {})
    return run
  }

  // Sincronização com o celular (só existe se o app trouxe um cliente do servidor).
  const phoneSync: PhoneSync | null = deps.createPhoneRemote
    ? createPhoneSync({
        config: deps.config,
        createRemote: deps.createPhoneRemote,
        now: deps.now,
        onError: deps.onError,
        debounceMs: deps.phoneSync?.debounceMs,
        pollMs: deps.phoneSync?.pollMs,
        read: () =>
          exclusive(async () =>
            board && study
              ? {
                  notes: board.snapshot().notes,
                  blocks: board.snapshot().blocks,
                  data: study.data()
                }
              : null
          ),
        importReviews: (reviews) =>
          exclusive(async () => {
            const added = (await study?.importReviews(reviews)) ?? 0
            // As revisões do celular mudam selos e tinta: a janela precisa ver.
            if (added > 0 && board) deps.notify(summarize(board.snapshot()))
            return added
          })
      })
    : null

  function current(): NoteBoard {
    if (!board) throw new Error('Nenhuma pasta de notas aberta')
    return board
  }

  function currentStudy(): StudyService {
    if (!study) throw new Error(NO_STUDY)
    return study
  }

  /** O que a janela recebe de uma nota: resumo + selo de estudo (se for do espaço Estudos). */
  const summary = (note: NoteView): NoteSummary => ({
    ...summarizeNote(note),
    study: study?.badge(note) ?? null
  })

  const summarize = (s: BoardSnapshot): BoardSummary => ({
    notes: s.notes.map(summary),
    blocks: s.blocks,
    links: s.links,
    areas: s.areas
  })

  const arranged = ({ notes, previous }: ArrangeResult): ArrangeSummary => ({
    notes: notes.map(summary),
    previous
  })

  const noteOf = (b: NoteBoard, id: string): NoteView => {
    const note = b.snapshot().notes.find((n) => n.id === id)
    if (!note) throw new Error(`Nota não encontrada: ${id}`)
    return note
  }

  function syncSemantic(target: NoteBoard): void {
    if (semantic && board === target) void semantic.sync(target.snapshot().notes)
  }

  const onBoard =
    <A extends unknown[], R>(fn: (b: NoteBoard, ...args: A) => Promise<R>) =>
    (...args: A): Promise<R> =>
      exclusive(async () => {
        const b = current()
        const result = await fn(b, ...args)
        syncSemantic(b)
        // Nota nova (ou movida) no espaço Estudos vira card.
        await study?.sync(b.snapshot().notes)
        phoneSync?.changed()
        return result
      })

  async function semanticHits(query: string): Promise<SemanticHit[]> {
    const text = parseQuery(query, deps.now()).text
    if (!semantic || text.length < MIN_SEMANTIC_CHARS) return []
    try {
      return await semantic.search(text)
    } catch (error) {
      deps.onError?.(error)
      return []
    }
  }

  function scheduleReload(target: NoteBoard): void {
    if (reloadQueued) return
    reloadQueued = true
    void exclusive(async () => {
      reloadQueued = false
      if (board !== target) return
      const { changed, snapshot } = await target.reload()
      const studyChanged = (await study?.reload(snapshot.notes)) ?? false
      if ((changed || studyChanged) && board === target) {
        phoneSync?.changed()
        deps.notify(summarize(snapshot))
        if (changed) syncSemantic(target)
        // Sem await: o mapa pede a mesma fila `exclusive` em que estamos.
        if (changed) void ai?.boardChanged()
      }
    }).catch((error) => deps.onError?.(error))
  }

  /** A ponte da IA por pasta. Ela usa os mesmos métodos da janela, fora da fila `exclusive`. */
  function startAi(opened: string, target: NoteBoard): void {
    const channel = deps.createAiChannel?.(opened)
    if (!channel) return
    const bridge = createAiBridge({
      channel,
      ops: session,
      view: () =>
        exclusive(async () => ({
          ...summarize(target.snapshot()),
          trash: await target.listTrash(),
          today: localDay(deps.now())
        })),
      now: deps.now,
      onStatus: (status) => deps.notifyAi?.(status),
      onBoardChanged: () => {
        if (board === target) deps.notify(summarize(target.snapshot()))
      },
      onError: deps.onError,
      onFocus: (target) => deps.notifyAiFocus?.(target),
      checkMath: deps.checkMath,
      stepMs: deps.aiStepMs
    })
    ai = bridge
    // Pasta somente leitura: o app segue normal, só a IA é que não vai conseguir gravar aqui.
    bridge.prepare().catch((error) => deps.onError?.(error))
    void bridge.poll()
  }

  const session: Session = {
    getAppInfo: async () => deps.appInfo(),

    getStartup: async () => decideStartup(await deps.config.load(), deps.folderExists),

    pickFolder: () => deps.pickFolder(),

    async openFolder(opened) {
      if (!(await deps.folderExists(opened))) {
        return { ok: false, reason: 'missing', folder: opened }
      }
      // Antes da fila: um lote em andamento não pode continuar na pasta nova.
      await ai?.dispose()
      ai = null
      return exclusive(async () => {
        const next = deps.openBoard(opened)
        const snapshot = await next.load()
        stopWatching?.()
        board = next
        folder = opened
        search = deps.createSearch()
        study = deps.createStudy?.(opened) ?? null
        await study?.load(snapshot.notes)
        const index = deps.createSemantic?.(opened, (status) => {
          if (semantic !== index) return
          semanticStatus = status
          deps.notifySemantic?.(status)
        })
        semantic = index ?? null
        syncSemantic(next)
        startAi(opened, next)
        stopWatching = deps.watcher.watch(opened, () => {
          scheduleReload(next)
          void ai?.poll()
        })
        await deps.config.save(rememberFolder(await deps.config.load(), opened))
        phoneSync?.start()
        return { ok: true, folder: opened, snapshot: summarize(snapshot) } as const
      })
    },

    createNote: onBoard(async (b, input) => {
      const note = await b.createNote(input)
      await study?.sync([note])
      return summary(note)
    }),
    readNote: (id) => exclusive(() => current().readNote(id)),
    saveNote: onBoard(async (b, id, text, baseHash) => {
      const result = await b.saveNoteText(id, text, baseHash)
      return result.ok ? { ok: true, note: summary(result.note) } : result
    }),
    copyNote: (id, options = {}) =>
      exclusive(async () => {
        const b = current()
        const raw = normalizeText(options.text ?? (await b.readNote(id)).text)
        const content = options.vars ? fillTemplate(raw, options.vars) : raw
        const title = b.snapshot().notes.find((n) => n.id === id)?.title ?? ''
        const text = options.withTitle && title ? `${title}\n\n${content}` : content
        deps.writeClipboard(text)
        return { words: countWords(text) }
      }),
    getTemplateVars: (id, text) =>
      exclusive(async () => findTemplateVars(text ?? (await current().readNote(id)).text)),
    setNoteStyle: onBoard(async (b, id, patch) => summary(await b.setNoteStyle(id, patch))),
    setNoteTags: onBoard(async (b, id, tags) => summary(await b.setNoteTags(id, tags))),
    duplicateNote: onBoard(async (b, id) => {
      const note = await b.duplicateNote(id)
      // Cópia de um card de estudo já nasce como card novo.
      await study?.sync([note])
      return summary(note)
    }),
    toggleNoteCheck: onBoard(async (b, id, index, baseHash) => {
      const result = await b.toggleNoteCheck(id, index, baseHash)
      return result.ok ? { ok: true, note: summary(result.note) } : result
    }),
    listNoteVersions: (id) => exclusive(() => current().listVersions(id)),
    readNoteVersion: (id, versionId) => exclusive(() => current().readVersion(id, versionId)),
    restoreNoteVersion: onBoard(async (b, id, versionId) =>
      summary(await b.restoreVersion(id, versionId))
    ),
    setNoteHighlights: onBoard(async (b, changes) =>
      (await b.setNoteHighlights(changes)).map(summary)
    ),
    getToday: async () => localDay(deps.now()),
    setNoteTitle: onBoard(async (b, id, title) => summary(await b.setNoteTitle(id, title))),
    moveNote: onBoard(async (b, id, position) => summary(await b.moveNote(id, position))),
    addNoteCategory: onBoard(async (b, id, blockId) =>
      summary(await b.addNoteCategory(id, blockId))
    ),
    removeNoteCategory: onBoard(async (b, id, blockId) =>
      summary(await b.removeNoteCategory(id, blockId))
    ),
    moveNoteCategory: onBoard(async (b, id, fromBlockId, toBlockId) =>
      summary(await b.moveNoteCategory(id, fromBlockId, toBlockId))
    ),
    arrangeBlock: onBoard(async (b, blockId, mode) =>
      arranged(await b.arrangeBlock(blockId, mode))
    ),
    arrangeAll: onBoard(async (b, space, mode) => arranged(await b.arrangeAll(space, mode))),
    placeNotes: onBoard(async (b, positions) => (await b.placeNotes(positions)).map(summary)),
    deleteNote: onBoard((b, id) => b.deleteNote(id)),
    deleteBlock: onBoard(async (b, id) => {
      const { trashId, notes } = await b.deleteBlock(id)
      return { trashId, notes: notes.map(summary) }
    }),
    restoreFromTrash: onBoard(async (b, trashId) => summarize(await b.restore(trashId))),
    listTrash: () => exclusive(() => current().listTrash()),
    emptyTrash: () => exclusive(async () => ({ removed: await current().emptyTrash() })),
    setNoteSpace: onBoard(async (b, id, space) => {
      const note = await b.setNoteSpace(id, space)
      await study?.sync([note])
      return summary(note)
    }),
    createBlock: onBoard((b, input) => b.createBlock(input)),
    updateBlock: onBoard((b, id, patch) => b.updateBlock(id, patch)),
    moveBlock: onBoard(async (b, id, position) => {
      const { block, notes } = await b.moveBlock(id, position)
      return { block, notes: notes.map(summary) }
    }),
    createArea: onBoard(async (b, input) => {
      const { area, notes, blocks } = await b.createArea(input)
      return { area, blocks, notes: notes.map(summary) }
    }),
    updateArea: onBoard((b, id, patch) => b.updateArea(id, patch)),
    moveArea: onBoard(async (b, id, position) => {
      const { areas, notes, blocks } = await b.moveArea(id, position)
      return { areas, blocks, notes: notes.map(summary) }
    }),
    growAreas: onBoard(async (b, ids) => {
      if (!Array.isArray(ids)) throw new Error('Os cartões precisam ser uma lista')
      return b.growAreas(ids)
    }),
    arrangeArea: onBoard(async (b, id, mode) => {
      const { areas, ...rest } = await b.arrangeArea(id, mode)
      return { ...arranged(rest), areas }
    }),
    deleteArea: onBoard((b, id) => b.deleteArea(id)),
    createLink: onBoard((b, from, to) => b.createLink(from, to)),
    removeLink: onBoard((b, id) => b.removeLink(id)),

    async search(query, space) {
      // O vetor da consulta é calculado fora da fila: não espera gravações nem as atrasa.
      const hits = await semanticHits(query)
      return exclusive(async () => {
        if (!board || !search) return { results: [], matches: [], total: 0, warnings: [] }
        const snapshot = board.snapshot()
        const byId = new Map(snapshot.notes.map((n) => [n.id, n]))
        return search.query(query, snapshot, deps.now(), hits, {
          space,
          studyOf: (id) => {
            const note = byId.get(id)
            return note && study ? study.badge(note) : null
          },
          inkOf: (id) => {
            const note = byId.get(id)
            return note && study ? study.inkOf(note) : null
          }
        })
      })
    },

    getStudyQueue: (blockIds) =>
      exclusive(async () => {
        if (
          blockIds !== undefined &&
          !(Array.isArray(blockIds) && blockIds.every((id) => typeof id === 'string'))
        ) {
          throw new Error('As seções precisam ser uma lista de blocos')
        }
        return study && board ? study.queue(board.snapshot().notes, blockIds) : []
      }),

    getStudySections: () =>
      exclusive(async () => (study && board ? study.sectionCounts(board.snapshot().notes) : {})),

    getStudyStats: () => exclusive(async () => currentStudy().stats(current().snapshot().notes)),

    getStudySelection: (noteIds) =>
      exclusive(async () => {
        if (!study || !board) return []
        if (!Array.isArray(noteIds)) throw new Error('A seleção precisa ser uma lista de notas')
        return study.selectionQueue(board.snapshot().notes, noteIds)
      }),

    getStudyBadges: () =>
      exclusive(async () => (study && board ? study.badges(board.snapshot().notes) : {})),

    getMemoryMap: () =>
      exclusive(async () => (study && board ? study.memory(board.snapshot().notes) : {})),

    getStudyCard: (noteId) =>
      exclusive(async () => {
        const s = currentStudy()
        return { badge: s.badge(noteOf(current(), noteId)), preview: s.preview(noteId) }
      }),

    reviewCard: (noteId, rating, durationMs) =>
      exclusive(async () => {
        const note = noteOf(current(), noteId)
        await currentStudy().review(note, rating, durationMs)
        phoneSync?.changed()
        return summary(note)
      }),

    undoReview: () =>
      exclusive(async () => {
        const last = currentStudy().peekUndo()
        // Já no servidor, a revisão voltaria na próxima sincronização: melhor dizer que não dá.
        if (last && phoneSync?.isSent(last.id)) throw new Error(REVIEW_ALREADY_SENT)
        const id = await currentStudy().undo()
        phoneSync?.changed()
        return id
      }),

    suspendCard: (noteId, suspended) =>
      exclusive(async () => {
        await currentStudy().suspend(noteId, suspended)
        phoneSync?.changed()
        return summary(noteOf(current(), noteId))
      }),

    buryCard: (noteId) =>
      exclusive(async () => {
        await currentStudy().bury(noteId)
        phoneSync?.changed()
        return summary(noteOf(current(), noteId))
      }),

    getStudySettings: async () => currentStudy().settings(),
    setStudySettings: (patch) =>
      exclusive(async () => {
        const settings = await currentStudy().updateSettings(patch)
        phoneSync?.changed()
        return { settings, board: summarize(current().snapshot()) }
      }),

    getPhoneSync: async () => (phoneSync ? phoneSync.info() : PHONE_SYNC_OFF),
    setPhoneSync: async (config) => {
      if (!phoneSync) throw new Error(NO_PHONE_SYNC)
      const info = await phoneSync.configure(config)
      if (!config) {
        phoneSync.stop()
        return info
      }
      phoneSync.start()
      // Responde com o resultado da primeira sincronização (o ciclo é único: isto só espera pelo que já corre).
      return phoneSync.sync()
    },
    syncPhone: async () => (phoneSync ? phoneSync.sync() : PHONE_SYNC_OFF),

    getSemanticStatus: async () => semanticStatus,

    getAiStatus: async () => ai?.status() ?? { state: 'idle' },
    stopAiMode: async () => ai?.stop(),

    async copyAiPrompt(space) {
      if (!folder) throw new Error('Nenhuma pasta de notas aberta')
      const { platform, version } = deps.appInfo()
      // Vem da janela sem garantia: só 'study' troca o prompt.
      const text = promptFor(space === 'study' ? 'study' : 'notes', { folder, platform, version })
      await ai?.prepare().catch((error) => deps.onError?.(error))
      deps.writeClipboard(text)
      return { words: countWords(text) }
    },

    async openExternal(url) {
      if (typeof url !== 'string' || !SAFE_URL.test(url)) {
        throw new Error('Este endereço não pode ser aberto pelo app')
      }
      await deps.openExternal?.(url)
    },

    getUpdateStatus: async () => deps.updates?.status() ?? { state: 'disabled' },
    installUpdate: async () => deps.updates?.install(),

    getTheme: async () => themeOf((await deps.config.load()).theme),
    setTheme: (theme) =>
      exclusive(async () => {
        if (!isTheme(theme)) throw new Error('Tema desconhecido')
        await deps.config.save({ ...(await deps.config.load()), theme })
        deps.applyTheme?.(theme)
      }),

    async getRecentFolders() {
      const { recentFolders } = await deps.config.load()
      return Promise.all(
        recentFolders.map(async (folder) => ({ folder, exists: await deps.folderExists(folder) }))
      )
    },

    dispose() {
      phoneSync?.stop()
      stopWatching?.()
      stopWatching = null
      void ai?.dispose()
    }
  }
  return session
}
