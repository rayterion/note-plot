// Ponte entre uma IA e o app. A IA só precisa ler e gravar arquivos: ela sobrescreve
// .noteplot/ai/commands.json, o app executa pelos mesmos caminhos da janela (lixeira, sem
// sobreposição, cards de estudo) e responde em result.json. Protocolo completo em aiGuide.ts.

import { textWarnings, type MathChecker } from './aiChecks'
import { isArrangeMode, type ArrangeMode } from './arrange'
import type { CreateNoteInput, NoteHighlight, NoteSummary, NoteText, TrashItem } from './board'
import { isDay } from './highlight'
import type { Block, Id, Link, Point, Space, StudySettings } from './model'
import type { AiChannel, AiCommandFile } from './ports'
import type { SearchResponse } from './search'
import { isNoteColor, isNoteIcon, type NoteColor, type NoteIcon } from './style'
import { aiGuide } from './aiGuide'

export const AI_PROTOCOL = 1

/** Sem nenhuma atividade da IA por este tempo, o modo IA desliga: ela pode ter travado. */
export const AI_LEASE_MS = 5 * 60_000
/** Comandos mais velhos que isto, ao abrir a pasta, foram deixados com o app fechado: não rodam. */
export const AI_STALE_MS = 2 * 60_000
/** JSON quebrado mais novo que isto pode ser um arquivo ainda sendo gravado: espera. */
export const AI_PARTIAL_MS = 5_000

/** Tempo para a janela mostrar uma operação; perto da duração da câmera em Canvas.tsx. */
export const AI_STEP_MS = 650
/** Um lote nunca passa disto só por mostrar o trabalho: a IA está esperando a resposta. */
export const AI_BATCH_BUDGET_MS = 6_000
/** Cada aviso à janela leva o board inteiro: em lotes enormes, nem toda operação ganha o seu. */
export const AI_MIN_NOTIFY_MS = 250

const MAX_AGENT = 40
const MAX_TASK = 120
const MAX_SUMMARY = 200

export type AiEndReason = 'finished' | 'stopped' | 'expired'

export interface AiSessionEnd {
  agent: string
  summary: string
  actions: number
  reason: AiEndReason
}

export type AiStatus =
  | { state: 'idle'; last?: AiSessionEnd }
  | { state: 'active'; agent: string; task: string; startedAt: string; actions: number }

/** Onde a janela deve olhar: uma nota ou bloco, ou uma aba inteira. */
export type AiFocus = { kind: 'node'; id: Id } | { kind: 'space'; space: Space }

/** O que a ponte usa do app: são os mesmos métodos que a janela chama. */
export interface AiOps {
  createNote(input: CreateNoteInput): Promise<{ id: Id; fileName: string }>
  saveNote(
    id: Id,
    text: string,
    baseHash: string | null
  ): Promise<
    { ok: true; note: { hash: string } } | { ok: false; reason: 'conflict'; disk: NoteText | null }
  >
  setNoteTitle(id: Id, title: string): Promise<{ fileName: string }>
  moveNote(id: Id, position: Point): Promise<unknown>
  setNoteStyle(
    id: Id,
    patch: { color?: NoteColor | null; icon?: NoteIcon | null }
  ): Promise<unknown>
  setNoteHighlights(changes: NoteHighlight[]): Promise<unknown>
  setNoteTags(id: Id, tags: string[]): Promise<{ tags: string[] }>
  duplicateNote(id: Id): Promise<{ id: Id; fileName: string }>
  addNoteCategory(id: Id, blockId: Id): Promise<unknown>
  removeNoteCategory(id: Id, blockId: Id): Promise<unknown>
  moveNoteCategory(id: Id, fromBlockId: Id, toBlockId: Id): Promise<unknown>
  setNoteSpace(id: Id, space: Space): Promise<unknown>
  deleteNote(id: Id): Promise<{ trashId: Id }>
  restoreFromTrash(trashId: Id): Promise<unknown>
  createBlock(input: { name: string; position: Point; space?: Space }): Promise<{ id: Id }>
  updateBlock(id: Id, patch: { name?: string }): Promise<unknown>
  moveBlock(id: Id, position: Point): Promise<unknown>
  deleteBlock(id: Id): Promise<{ trashId: Id }>
  arrangeBlock(blockId: Id, mode?: ArrangeMode): Promise<{ notes: unknown[] }>
  arrangeAll(space: Space, mode?: ArrangeMode): Promise<{ notes: unknown[] }>
  createLink(fromNoteId: Id, toNoteId: Id): Promise<{ id: Id }>
  removeLink(id: Id): Promise<void>
  search(
    query: string,
    space?: Space
  ): Promise<Pick<SearchResponse, 'results' | 'total' | 'warnings'>>
  suspendCard(noteId: Id, suspended: boolean): Promise<unknown>
  buryCard(noteId: Id): Promise<unknown>
  setStudySettings(patch: Partial<StudySettings>): Promise<unknown>
}

type AiNoteView = Pick<
  NoteSummary,
  | 'id'
  | 'title'
  | 'fileName'
  | 'space'
  | 'categoryIds'
  | 'position'
  | 'color'
  | 'icon'
  | 'highlightDate'
  | 'tags'
  | 'createdAt'
  | 'updatedAt'
  | 'words'
  | 'hash'
  | 'study'
>

export interface AiBoardView {
  notes: AiNoteView[]
  blocks: Block[]
  links: Link[]
  trash: TrashItem[]
  today: string
}

export interface AiBridgeDeps {
  channel: AiChannel
  ops: AiOps
  view: () => Promise<AiBoardView>
  now: () => Date
  onStatus: (status: AiStatus) => void
  /** Os métodos gravam sem avisar a janela (quem os chama costuma ser ela). */
  onBoardChanged: () => void
  onError?: (error: unknown) => void
  /** Pede à janela para mostrar o que a IA está fazendo. Sempre depois do board que o contém. */
  onFocus?: (target: AiFocus) => void
  /** Diz por que uma fórmula não renderiza; ausente = as fórmulas não são conferidas. */
  checkMath?: MathChecker
  /** Pausa por operação, para dar tempo de ver; sem ela, o lote roda de uma vez. */
  stepMs?: number
  wait?: (ms: number) => Promise<void>
}

export interface AiBridge {
  /** Confere a pasta: comandos novos e IA sumida. Chamada a cada mudança e na releitura periódica. */
  poll(): Promise<void>
  /** O usuário encerrou pelo botão: a IA recebe a recusa no próximo comando. */
  stop(): void
  /** A pasta mudou por fora (a IA editou um .txt direto). */
  boardChanged(): Promise<void>
  status(): AiStatus
  /** Grava o manual na pasta. */
  prepare(): Promise<void>
  /** Pasta fechada: espera a operação em andamento e desliga. */
  dispose(): Promise<void>
}

export const AI_OPS = [
  'begin',
  'end',
  'createNote',
  'setText',
  'setTitle',
  'moveNote',
  'setStyle',
  'setHighlight',
  'setTags',
  'duplicateNote',
  'addToBlock',
  'removeFromBlock',
  'moveToBlock',
  'setSpace',
  'deleteNote',
  'restore',
  'createBlock',
  'renameBlock',
  'moveBlock',
  'deleteBlock',
  'arrangeBlock',
  'arrangeAll',
  'link',
  'unlink',
  'search',
  'suspendCard',
  'buryCard',
  'setStudySettings'
] as const

export type AiOpName = (typeof AI_OPS)[number]

type Args = Record<string, unknown>
type Answer = Record<string, unknown>

const OP_NAMES: readonly string[] = AI_OPS
/** Só consulta: não conta como ação nem avisa a janela. */
const READ_ONLY: readonly string[] = ['search']

/** Operações cujo `id` é o que a janela deve mostrar depois de feitas. */
const SHOWS_ID: readonly string[] = [
  'setText',
  'setTitle',
  'moveNote',
  'setStyle',
  'setHighlight',
  'setTags',
  'addToBlock',
  'removeFromBlock',
  'moveToBlock',
  'setSpace',
  'renameBlock',
  'moveBlock',
  'arrangeBlock',
  'suspendCard',
  'buryCard'
]
/** Depois de excluir não há o que mostrar: a janela vai até lá antes. */
const SHOWS_BEFORE: readonly string[] = ['deleteNote', 'deleteBlock']
/** A câmera precisa chegar e ainda sobrar um instante para ver o item antes de ele sumir. */
const BEFORE_WEIGHT = 1.5

const NOT_ACTIVE = 'AI mode is off: send a begin operation before anything else.'
const STOPPED =
  'The user stopped AI mode. Do not continue: tell the user and wait for new instructions.'

function str(args: Args, key: string): string {
  const value = args[key]
  if (typeof value !== 'string' || value === '')
    throw new Error(`"${key}" must be a non-empty string`)
  return value
}

function optionalText(args: Args, key: string): string | undefined {
  const value = args[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`"${key}" must be a string`)
  return value
}

function point(value: unknown): Point {
  const p = value as Partial<Point> | null | undefined
  if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) {
    throw new Error('"position" must be { "x": number, "y": number }')
  }
  return { x: p!.x!, y: p!.y! }
}

const optionalPoint = (value: unknown): Point | undefined =>
  value === undefined || value === null ? undefined : point(value)

function space(value: unknown): Space {
  if (value !== 'notes' && value !== 'study') throw new Error('"space" must be "notes" or "study"')
  return value
}

const optionalSpace = (value: unknown): Space | undefined =>
  value === undefined || value === null ? undefined : space(value)

function color(value: unknown): NoteColor | null {
  if (value !== null && !isNoteColor(value)) throw new Error(`Invalid color: ${String(value)}`)
  return value
}

function icon(value: unknown): NoteIcon | null {
  if (value !== null && !isNoteIcon(value)) throw new Error(`Invalid icon: ${String(value)}`)
  return value
}

function day(value: unknown): string | null {
  if (value !== null && !isDay(value))
    throw new Error(`Invalid date (use YYYY-MM-DD): ${String(value)}`)
  return value
}

function tagList(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((t) => typeof t === 'string')) {
    throw new Error('"tags" must be a list of strings')
  }
  return value as string[]
}

function arrangeMode(value: unknown): ArrangeMode | undefined {
  if (value === undefined || value === null) return undefined
  if (!isArrangeMode(value)) throw new Error(`Invalid arrange mode: ${String(value)}`)
  return value
}

const stylePatch = (a: Args) => ({
  ...(a['color'] === undefined ? {} : { color: color(a['color']) }),
  ...(a['icon'] === undefined ? {} : { icon: icon(a['icon']) })
})

/** Uma linha por nota: dá para achar uma nota com busca de texto, sem interpretar o arquivo todo. */
export function renderBoard({ notes, blocks, links, trash, today }: AiBoardView): string {
  const rows = (items: unknown[]) =>
    items.length === 0
      ? '[]'
      : `[\n${items.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]`
  const noteRows = notes.map(({ study, ...note }) => (study ? { ...note, study } : note))
  return `{
  "protocol": ${AI_PROTOCOL},
  "today": ${JSON.stringify(today)},
  "notes": ${rows(noteRows)},
  "blocks": ${rows(blocks)},
  "links": ${rows(links)},
  "trash": ${rows(trash)}
}
`
}

type Parsed =
  | { kind: 'partial'; id: string | null; message: string }
  | { kind: 'invalid'; id: string | null; message: string }
  | { kind: 'batch'; id: string; ops: unknown[] }

function parseCommands(raw: string): Parsed {
  let value: unknown
  try {
    value = JSON.parse(raw.replace(/^﻿/, ''))
  } catch (error) {
    return {
      kind: 'partial',
      id: /"id"\s*:\s*"([^"]+)"/.exec(raw)?.[1] ?? null,
      message: `commands.json is not valid JSON: ${(error as Error).message}`
    }
  }
  const { id, ops } = (value ?? {}) as { id?: unknown; ops?: unknown }
  if (typeof id !== 'string' || id === '') {
    return { kind: 'invalid', id: null, message: '"id" must be a non-empty string' }
  }
  if (!Array.isArray(ops)) return { kind: 'invalid', id, message: '"ops" must be a list' }
  return { kind: 'batch', id, ops }
}

function idOfResult(raw: string | null): string | null {
  if (raw === null) return null
  try {
    return (JSON.parse(raw) as { id?: string | null }).id ?? null
  } catch {
    return null
  }
}

export function createAiBridge(deps: AiBridgeDeps): AiBridge {
  const { channel, ops, view, now, onStatus, onBoardChanged, onError, onFocus, checkMath } = deps

  /** Avisos sobre o que acabou de ser gravado (fórmula que não renderiza, barra não duplicada). */
  const warned = (answer: Answer, parts: [where: string, text: string][]): Answer => {
    const warnings = parts.flatMap(([where, text]) => textWarnings(where, text, checkMath))
    return warnings.length > 0 ? { ...answer, warnings } : answer
  }
  const { stepMs = 0, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = deps

  let status: AiStatus = { state: 'idle' }
  let stoppedByUser = false
  let lastActivity = 0
  let lastId: string | null = null
  let invalidStamp: number | null = null
  let firstPoll = true
  let disposed = false
  let running: Promise<void> | null = null
  let pollAgain = false
  /** Apelidos (`ref`) da sessão: a IA ainda não conhece o id de quem acabou de criar. */
  const refs = new Map<string, Id>()

  const clock = () => now().getTime()
  const active = () => (status.state === 'active' ? status : null)
  const id = (args: Args, key: string): Id => {
    const value = str(args, key)
    return refs.get(value) ?? value
  }

  const setStatus = (next: AiStatus) => {
    status = next
    onStatus(next)
  }

  async function writeBoard(): Promise<void> {
    await channel.writeBoard(renderBoard(await view()))
  }

  function endedStatus(reason: AiEndReason, summary: string): AiStatus {
    const current = active()
    if (!current) return { state: 'idle' }
    const { agent, actions } = current
    return { state: 'idle', last: { agent, summary, actions, reason } }
  }

  function remember(args: Args, created: Id): void {
    const ref = optionalText(args, 'ref')
    if (ref) refs.set(ref, created)
  }

  const handlers: Record<Exclude<AiOpName, 'begin' | 'end'>, (a: Args) => Promise<Answer>> = {
    async createNote(a) {
      const style = stylePatch(a)
      const highlightDate = a['highlightDate'] === undefined ? null : day(a['highlightDate'])
      const blocks = (a['blocks'] ?? []) as unknown
      if (!Array.isArray(blocks)) throw new Error('"blocks" must be a list of block ids')
      const tags = a['tags'] === undefined ? [] : tagList(a['tags'])
      const note = await ops.createNote({
        title: str(a, 'title'),
        text: optionalText(a, 'text') ?? '',
        categoryIds: blocks.map((b) => refs.get(String(b)) ?? String(b)),
        space: optionalSpace(a['space']),
        position: optionalPoint(a['position'])
      })
      remember(a, note.id)
      if (Object.keys(style).length > 0) await ops.setNoteStyle(note.id, style)
      if (tags.length > 0) await ops.setNoteTags(note.id, tags)
      if (highlightDate) await ops.setNoteHighlights([{ id: note.id, date: highlightDate }])
      return warned({ id: note.id, fileName: note.fileName }, [
        ['title', str(a, 'title')],
        ['text', optionalText(a, 'text') ?? '']
      ])
    },
    async setText(a) {
      const noteId = id(a, 'id')
      const result = await ops.saveNote(
        noteId,
        optionalText(a, 'text') ?? '',
        optionalText(a, 'baseHash') ?? null
      )
      if (result.ok) {
        return warned({ id: noteId, hash: result.note.hash }, [
          ['text', optionalText(a, 'text') ?? '']
        ])
      }
      throw new Error(
        result.disk
          ? `The note changed on disk (current hash ${result.disk.hash}): read it again.`
          : 'The file of this note no longer exists.'
      )
    },
    async setTitle(a) {
      const noteId = id(a, 'id')
      const { fileName } = await ops.setNoteTitle(noteId, str(a, 'title'))
      return warned({ id: noteId, fileName }, [['title', str(a, 'title')]])
    },
    async moveNote(a) {
      await ops.moveNote(id(a, 'id'), point(a['position']))
      return {}
    },
    async setStyle(a) {
      await ops.setNoteStyle(id(a, 'id'), stylePatch(a))
      return {}
    },
    async setHighlight(a) {
      const noteId = id(a, 'id')
      const date = day(a['date'] ?? null)
      // O núcleo ignora nota que sumiu; para a IA isso é um erro, não um sucesso silencioso.
      if (!(await view()).notes.some((n) => n.id === noteId)) {
        throw new Error(`Note not found: ${noteId}`)
      }
      await ops.setNoteHighlights([{ id: noteId, date }])
      return {}
    },
    async setTags(a) {
      const { tags } = await ops.setNoteTags(id(a, 'id'), tagList(a['tags']))
      return { tags }
    },
    async duplicateNote(a) {
      const copy = await ops.duplicateNote(id(a, 'id'))
      remember(a, copy.id)
      return { id: copy.id, fileName: copy.fileName }
    },
    async addToBlock(a) {
      await ops.addNoteCategory(id(a, 'id'), id(a, 'blockId'))
      return {}
    },
    async removeFromBlock(a) {
      await ops.removeNoteCategory(id(a, 'id'), id(a, 'blockId'))
      return {}
    },
    async moveToBlock(a) {
      await ops.moveNoteCategory(id(a, 'id'), id(a, 'fromBlockId'), id(a, 'toBlockId'))
      return {}
    },
    async setSpace(a) {
      await ops.setNoteSpace(id(a, 'id'), space(a['space']))
      return {}
    },
    async deleteNote(a) {
      return ops.deleteNote(id(a, 'id'))
    },
    async restore(a) {
      await ops.restoreFromTrash(str(a, 'trashId'))
      return {}
    },
    async createBlock(a) {
      const block = await ops.createBlock({
        name: str(a, 'name'),
        position: optionalPoint(a['position']) ?? { x: 0, y: 0 },
        space: optionalSpace(a['space'])
      })
      remember(a, block.id)
      return { id: block.id }
    },
    async renameBlock(a) {
      await ops.updateBlock(id(a, 'id'), { name: str(a, 'name') })
      return {}
    },
    async moveBlock(a) {
      await ops.moveBlock(id(a, 'id'), point(a['position']))
      return {}
    },
    async deleteBlock(a) {
      const { trashId } = await ops.deleteBlock(id(a, 'id'))
      return { trashId }
    },
    async arrangeBlock(a) {
      return { moved: (await ops.arrangeBlock(id(a, 'id'), arrangeMode(a['mode']))).notes.length }
    },
    async arrangeAll(a) {
      const mode = arrangeMode(a['mode'])
      return { moved: (await ops.arrangeAll(space(a['space'] ?? 'notes'), mode)).notes.length }
    },
    async link(a) {
      const link = await ops.createLink(id(a, 'from'), id(a, 'to'))
      return { id: link.id }
    },
    async unlink(a) {
      await ops.removeLink(id(a, 'id'))
      return {}
    },
    async search(a) {
      const { results, total, warnings } = await ops.search(
        str(a, 'query'),
        optionalSpace(a['space'])
      )
      return {
        total,
        warnings,
        results: results.map(({ noteId, title, snippet, categoryName }) => ({
          noteId,
          title,
          snippet,
          category: categoryName
        }))
      }
    },
    async suspendCard(a) {
      await ops.suspendCard(id(a, 'id'), a['suspended'] !== false)
      return {}
    },
    async buryCard(a) {
      await ops.buryCard(id(a, 'id'))
      return {}
    },
    async setStudySettings(a) {
      const { retention, dayStartHour, newPerDay, reviewsPerDay } = a as Partial<StudySettings>
      await ops.setStudySettings({
        ...(retention === undefined ? {} : { retention }),
        ...(dayStartHour === undefined ? {} : { dayStartHour }),
        ...(newPerDay === undefined ? {} : { newPerDay }),
        ...(reviewsPerDay === undefined ? {} : { reviewsPerDay })
      })
      return {}
    }
  }

  function begin(a: Args): Answer {
    const agent = str(a, 'agent').slice(0, MAX_AGENT)
    const task = (optionalText(a, 'task') ?? '').slice(0, MAX_TASK)
    const current = active()
    stoppedByUser = false
    if (!current) refs.clear()
    setStatus(
      current
        ? { ...current, agent, task }
        : { state: 'active', agent, task, startedAt: now().toISOString(), actions: 0 }
    )
    return {}
  }

  /** `end` só avisa a janela depois do board: as últimas mudanças ainda aparecem no modo IA. */
  function runOne(name: string, args: Args): Answer | Promise<Answer> {
    if (name === 'begin') return begin(args)
    if (name === 'end') return {}
    if (!active()) throw new Error(stoppedByUser ? STOPPED : NOT_ACTIVE)
    if (!OP_NAMES.includes(name)) {
      throw new Error(`Unknown operation "${name}". Valid: ${AI_OPS.join(', ')}`)
    }
    return handlers[name as keyof typeof handlers](args)
  }

  function node(args: Args, key: string): AiFocus | null {
    const value = args[key]
    return typeof value === 'string' && value
      ? { kind: 'node', id: refs.get(value) ?? value }
      : null
  }

  function focusAfter(name: string, args: Args, answer: Answer): AiFocus | null {
    if (name === 'createNote' || name === 'createBlock' || name === 'duplicateNote') {
      return node(answer, 'id')
    }
    if (name === 'link') return node(args, 'from')
    if (name === 'arrangeAll') return { kind: 'space', space: space(args['space'] ?? 'notes') }
    return SHOWS_ID.includes(name) ? node(args, 'id') : null
  }

  async function runBatch(batchId: string, list: unknown[]): Promise<void> {
    const results: Answer[] = []
    let error: string | null = null
    let skipped = 0
    let unseen = false
    let focus: AiFocus | null = null
    let lastShown = 0
    let ending: AiStatus | null = null
    const weight = (item: unknown) =>
      SHOWS_BEFORE.includes(String((item as Args | null)?.['op'])) ? BEFORE_WEIGHT : 1
    const total = list.reduce<number>((sum, item) => sum + weight(item), 0)
    const pace = total > 0 ? Math.min(stepMs, AI_BATCH_BUDGET_MS / total) : 0
    const pause = (units = 1) => (pace > 0 ? wait(pace * units) : Promise.resolve())

    /** Janela primeiro: quando o pedido de olhar chega, o item novo já está lá. */
    const show = () => {
      lastShown = clock()
      unseen = false
      onBoardChanged()
      onStatus(status)
      if (focus) onFocus?.(focus)
      focus = null
    }

    for (const [index, item] of list.entries()) {
      if (disposed) {
        skipped = list.length - index
        error = 'The notes folder was closed in Note Plot.'
        break
      }
      const args = (item ?? {}) as Args
      const name = String(args['op'] ?? '')
      try {
        const before = active() && SHOWS_BEFORE.includes(name) ? node(args, 'id') : null
        if (before) {
          onFocus?.(before)
          await pause(BEFORE_WEIGHT)
        }
        const answer = await runOne(name, args)
        const ref = name === 'createNote' || name === 'createBlock' ? args['ref'] : undefined
        results.push({ op: name, ok: true, ...(ref ? { ref } : {}), ...answer })
        if (name === 'end') {
          ending = endedStatus(
            'finished',
            (optionalText(args, 'summary') ?? '').slice(0, MAX_SUMMARY)
          )
        } else if (name !== 'begin' && !READ_ONLY.includes(name)) {
          const current = active()
          if (current) status = { ...current, actions: current.actions + 1 }
          unseen = true
          focus = focusAfter(name, args, answer) ?? focus
          if (clock() - lastShown >= AI_MIN_NOTIFY_MS) show()
          if (!before) await pause()
        }
      } catch (e) {
        error = e instanceof Error ? e.message : String(e)
        results.push({ op: name, ok: false, error })
        skipped = list.length - index - 1
        break
      }
    }

    lastActivity = clock()
    const hadSession = active() !== null
    if (unseen) show()
    if (ending) setStatus(ending)
    if (hadSession && !disposed) await writeBoard()
    await reply({
      id: batchId,
      ok: error === null,
      aiMode: active() ? 'on' : 'off',
      ...(error === null ? {} : { error, skipped }),
      results
    })
  }

  const reply = (result: Answer) =>
    channel.writeResult(`${JSON.stringify({ protocol: AI_PROTOCOL, ...result }, null, 2)}\n`)

  /** Devolve true se rodou um lote novo. */
  async function handle(file: AiCommandFile, first: boolean): Promise<boolean> {
    const age = clock() - file.mtimeMs
    const parsed = parseCommands(file.raw)
    if (parsed.kind !== 'batch') {
      if (invalidStamp === file.mtimeMs) return false
      if (parsed.kind === 'partial' && age <= AI_PARTIAL_MS) return false
      invalidStamp = file.mtimeMs
      await reply({
        id: parsed.id,
        ok: false,
        aiMode: active() ? 'on' : 'off',
        error: parsed.message
      })
      return false
    }
    if (parsed.id === lastId) return false
    lastId = parsed.id
    if (idOfResult(await channel.readResult()) === parsed.id) return false
    if (first && age > AI_STALE_MS) {
      await reply({
        id: parsed.id,
        ok: false,
        aiMode: 'off',
        error: 'This file was written while Note Plot was closed. Send it again with a new id.'
      })
      return false
    }
    await runBatch(parsed.id, parsed.ops)
    return true
  }

  async function step(): Promise<void> {
    const first = firstPoll
    firstPoll = false
    const file = await channel.readCommands()
    const ran = file !== null && (await handle(file, first))
    if (!ran && active() && clock() - lastActivity > AI_LEASE_MS) {
      setStatus(endedStatus('expired', ''))
    }
  }

  return {
    poll() {
      if (disposed) return Promise.resolve()
      if (running) {
        pollAgain = true
        return running
      }
      running = (async () => {
        do {
          pollAgain = false
          try {
            await step()
          } catch (error) {
            onError?.(error)
          }
        } while (pollAgain && !disposed)
        running = null
      })()
      return running
    },

    stop() {
      if (!active()) return
      stoppedByUser = true
      setStatus(endedStatus('stopped', ''))
    },

    async boardChanged() {
      if (!active()) return
      lastActivity = clock()
      await writeBoard().catch((error) => onError?.(error))
    },

    status: () => status,

    prepare: () => channel.writeGuide(aiGuide()),

    async dispose() {
      disposed = true
      await running
      if (active()) setStatus({ state: 'idle' })
    }
  }
}
