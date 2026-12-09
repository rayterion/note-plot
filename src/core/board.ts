// Serviço que junta os .txt (conteúdo) com os metadados (posição, categoria, fios).

import {
  BLOCK_COLUMNS,
  BLOCK_FOOTPRINT,
  NOTE_FOOTPRINT,
  fillGrid,
  findFreeSpot,
  inboxAnchor,
  rectAt,
  slotNearBlock,
  type Rect
} from './layout'
import type { Area, Block, Bounds, Id, Link, NoteMeta, Point, Space } from './model'
import {
  AREA_COLORS,
  areaAround,
  areaColumns,
  areaGridOrigin,
  areaItemsOf,
  centerOf,
  clampAreaRect,
  containsPoint,
  deepMembersOf,
  growAreas,
  growToFit,
  isHexColor,
  membersOf,
  sameRect,
  type AreaItem
} from './areas'
import { ARRANGE_SPECS, arrangeOrder, isArrangeMode, type ArrangeMode } from './arrange'
import { categoryFields, categoryIdsOf } from './categories'
import { checkProgress, toggleCheck, type CheckProgress } from './checklist'
import { shouldSnapshot, versionsToPrune } from './history'
import { normalizeTags } from './tags'
import { contentHash } from './hash'
import { isDay } from './highlight'
import { isNoteColor, isNoteIcon, type NoteColor, type NoteIcon } from './style'
import type { StudyBadge } from './studyService'
import type { MetadataRepository, NoteRepository, NoteVersion, TrashEntry } from './ports'
import { appFileName, isAppFileName, normalizeText, titleFromFileName, titleFromText } from './text'

export interface NoteStylePatch {
  color?: NoteColor | null
  icon?: NoteIcon | null
}

/** No disco, `categoryId` + `categoryIds` (ver categories.ts); na memória, só a lista. */
type StoredCategories = 'categoryId' | 'categoryIds'

export interface NoteView extends Omit<NoteMeta, StoredCategories> {
  /** Blocos em que a nota está (pode ser nenhum, um ou vários). */
  categoryIds: Id[]
  space: Space
  color: NoteColor | null
  icon: NoteIcon | null
  text: string
  /** Do metadado; o .txt guarda só o conteúdo. */
  title: string
  /** Dia em que o destaque começa (ver highlight.ts); null = sem destaque. */
  highlightDate: string | null
  /** Hash do texto: identifica a versão (conflitos, cache de vetores, revisões). */
  hash: string
  words: number
  /** Tarefas `[ ]` / `[x]` do texto (ver checklist.ts); null = nenhuma. */
  checks: CheckProgress | null
}

/** O que a janela recebe de cada nota: nunca o texto completo (pode ter milhares de palavras). */
export interface NoteSummary extends Omit<NoteMeta, StoredCategories> {
  categoryIds: Id[]
  space: Space
  color: NoteColor | null
  icon: NoteIcon | null
  title: string
  highlightDate: string | null
  hash: string
  words: number
  checks: CheckProgress | null
  /** Começo do corpo, até PREVIEW_CHARS caracteres. */
  preview: string
  /** Texto maior que PREVIEW_CHARS: o cartão mostra só título e tamanho. */
  long: boolean
  /** Só no espaço Estudos: estado do card (selo de vencimento no cartão). */
  study?: StudyBadge | null
}

export interface BoardSummary {
  notes: NoteSummary[]
  blocks: Block[]
  links: Link[]
  areas: Area[]
}

export const PREVIEW_CHARS = 280

export function summarizeNote({ text, ...rest }: NoteView): NoteSummary {
  return {
    ...rest,
    preview: text.slice(0, PREVIEW_CHARS),
    long: text.length > PREVIEW_CHARS
  }
}

export function summarizeSnapshot(s: BoardSnapshot): BoardSummary {
  return { notes: s.notes.map(summarizeNote), blocks: s.blocks, links: s.links, areas: s.areas }
}

export interface NoteText {
  text: string
  hash: string
}

export type SaveResult =
  | { ok: true; note: NoteView }
  /** O arquivo mudou (ou sumiu) desde a versão que o editor abriu. Nada foi gravado. */
  | { ok: false; reason: 'conflict'; disk: NoteText | null }

export interface BoardSnapshot {
  notes: NoteView[]
  blocks: Block[]
  links: Link[]
  areas: Area[]
}

export interface CreateNoteInput {
  position?: Point
  /** Blocos da nota (todos do mesmo espaço). Sem posição, ela nasce perto do primeiro. */
  categoryIds?: Id[]
  /** Ignorado se há categoria: a nota fica no espaço do bloco. Padrão: 'notes'. */
  space?: Space
  title?: string
  text?: string
}

export interface CreateBlockInput {
  name: string
  position: Point
  space?: Space
}

export interface BlockPatch {
  name?: string
}

export interface CreateAreaInput {
  name?: string
  space?: Space
  /** #rrggbb; sem cor, a próxima da paleta. */
  color?: string
  /** Onde fica. Sem rect, envolve os cartões de `around` ("Agrupar em área"). */
  rect?: Bounds
  /** Notas e blocos (do mesmo espaço) que a área nova envolve. */
  around?: Id[]
}

export interface CreatedArea {
  area: Area
  /** Notas e blocos fora da seleção que cairiam dentro e foram afastados ("Agrupar em área"). */
  notes: NoteView[]
  blocks: Block[]
}

export interface AreaPatch {
  name?: string
  color?: string
  collapsed?: boolean
  /** Novo retângulo; cresce o que for preciso para ninguém de dentro ficar de fora. */
  rect?: Bounds
}

/** O que mudou ao mover uma área: ela, as áreas de dentro, as notas e os blocos que foram junto. */
export interface MovedArea {
  areas: Area[]
  notes: NoteView[]
  blocks: Block[]
}

export interface ArrangedArea extends ArrangeResult {
  /** Áreas que cresceram para caber as notas organizadas. */
  areas: Area[]
}

export interface MovedBlock {
  block: Block
  notes: NoteView[]
}

export interface NotePosition {
  id: Id
  position: Point
}

/** Nova data de destaque de uma nota; null = sem destaque (é assim que se dispensa). */
export interface NoteHighlight {
  id: Id
  date: string | null
}

export interface ArrangeResult {
  /** Notas que mudaram de lugar, já no lugar novo. */
  notes: NoteView[]
  /** Onde elas estavam (para desfazer com placeNotes). */
  previous: NotePosition[]
}

export interface ReloadResult {
  changed: boolean
  snapshot: BoardSnapshot
}

export interface NoteBoard {
  load(): Promise<BoardSnapshot>
  /** Estado atual em memória, sem ler o disco. */
  snapshot(): BoardSnapshot
  /** Relê a pasta (mudanças feitas por fora) e diz se algo mudou. */
  reload(): Promise<ReloadResult>
  createNote(input: CreateNoteInput): Promise<NoteView>
  updateNoteText(id: Id, text: string): Promise<NoteView>
  /** Texto atual da nota, lido do disco. */
  readNote(id: Id): Promise<NoteText>
  /**
   * Salva se o disco ainda tem a versão `baseHash` (a que o editor abriu); senão devolve conflito.
   * `baseHash = null` grava de qualquer jeito (o usuário escolheu "manter a minha").
   */
  saveNoteText(id: Id, text: string, baseHash: string | null): Promise<SaveResult>
  /** A nota fica onde foi solta; só se cair sobre outro cartão vai para a vaga livre mais perto. */
  moveNote(id: Id, position: Point): Promise<NoteView>
  /** Botão "Organizar" do bloco: as notas dele em grade logo abaixo, na ordem de leitura. */
  /** `mode` escolhe o jeito (ver arrange.ts); sem ele, a grade de sempre. */
  arrangeBlock(blockId: Id, mode?: ArrangeMode): Promise<ArrangeResult>
  /** Botão "Organizar tudo": cada nota embaixo do seu bloco; as sem categoria, à esquerda. */
  arrangeAll(space: Space, mode?: ArrangeMode): Promise<ArrangeResult>
  /** Põe as notas exatamente nestas posições (desfazer um "Organizar"). */
  placeNotes(positions: NotePosition[]): Promise<NoteView[]>
  setNoteStyle(id: Id, patch: NoteStylePatch): Promise<NoteView>
  /** Troca as tags da nota (limpas e sem repetidas). Não conta como edição, como a cor. */
  setNoteTags(id: Id, tags: string[]): Promise<NoteView>
  /** Cópia da nota ao lado dela: mesmo texto, blocos, cor, ícone e tags; sem fios nem destaque. */
  duplicateNote(id: Id): Promise<NoteView>
  /**
   * Marca ou desmarca a tarefa de número `index` do texto. Com `baseHash`, só se o disco ainda tem
   * essa versão (senão, conflito); a tarefa que não existe mais é um erro.
   */
  toggleNoteCheck(id: Id, index: number, baseHash: string | null): Promise<SaveResult>
  /** Versões guardadas do texto, da mais recente para a mais antiga. */
  listVersions(id: Id): Promise<NoteVersion[]>
  readVersion(id: Id, versionId: string): Promise<string>
  /** Põe o texto de uma versão de volta; o texto atual vira versão antes. */
  restoreVersion(id: Id, versionId: string): Promise<NoteView>
  /**
   * Define, troca ou tira (dispensa) a data de destaque; devolve as notas que mudaram.
   * Não conta como edição (`updatedAt` fica). Nota que sumiu é ignorada; data inválida não grava nada.
   */
  setNoteHighlights(changes: NoteHighlight[]): Promise<NoteView[]>
  /** Muda o título (no metadado) e renomeia o .txt se o nome é do app; o conteúdo não muda. */
  setNoteTitle(id: Id, title: string): Promise<NoteView>
  /** Põe a nota também neste bloco. Uma nota sem categoria vai para perto dele. */
  addNoteCategory(id: Id, blockId: Id): Promise<NoteView>
  /** Tira a nota deste bloco; as outras categorias e o lugar ficam. */
  removeNoteCategory(id: Id, blockId: Id): Promise<NoteView>
  /** Troca um bloco por outro (o fio foi arrastado até outro bloco); as outras ficam. */
  moveNoteCategory(id: Id, fromBlockId: Id, toBlockId: Id): Promise<NoteView>
  /** Move a nota para a outra aba: sem categoria, na coluna de entrada, sem fios. */
  setNoteSpace(id: Id, space: Space): Promise<NoteView>
  createBlock(input: CreateBlockInput): Promise<Block>
  updateBlock(id: Id, patch: BlockPatch): Promise<Block>
  /** Move o bloco e arrasta junto as notas que só estão nele (as de vários blocos ficam). */
  moveBlock(id: Id, position: Point): Promise<MovedBlock>
  createLink(fromNoteId: Id, toNoteId: Id): Promise<Link>
  removeLink(id: Id): Promise<void>
  /**
   * Área nova. Num retângulo, vai para a vaga vazia mais perto (nunca nasce em cima de cartões ou de
   * outra área). Em volta da seleção, envolve só ela: o que mais cairia dentro é afastado.
   */
  createArea(input: CreateAreaInput): Promise<CreatedArea>
  updateArea(id: Id, patch: AreaPatch): Promise<Area>
  /** Move a área e tudo o que está dentro dela (pelo centro), inclusive áreas menores. */
  moveArea(id: Id, position: Point): Promise<MovedArea>
  /** As áreas em que estes cartões caíram crescem para que caibam inteiros; devolve as que mudaram. */
  growAreas(ids: Id[]): Promise<Area[]>
  /** "Organizar" da área: as notas dela (não as de áreas menores) em grade, dentro dela. */
  arrangeArea(id: Id, mode?: ArrangeMode): Promise<ArrangedArea>
  /** Notas dentro da área, contando as das áreas menores dentro dela. */
  areaNoteIds(id: Id): Id[]
  /** A área vai para a lixeira; as notas de dentro ficam onde estão. */
  deleteArea(id: Id): Promise<{ trashId: Id }>
  /** Move a nota (texto, metadado e fios) para a lixeira da pasta. */
  deleteNote(id: Id): Promise<{ trashId: Id }>
  /** Remove o bloco; as notas dele ficam no mesmo lugar, sem esta categoria. */
  deleteBlock(id: Id): Promise<{ trashId: Id; notes: NoteView[] }>
  /** Desfaz uma exclusão. */
  restore(trashId: Id): Promise<BoardSnapshot>
  /** O que está na lixeira da pasta, do mais recente para o mais antigo. */
  listTrash(): Promise<TrashItem[]>
  /** Apaga de vez tudo o que está na lixeira; devolve quantos itens saíram. */
  emptyTrash(): Promise<number>
}

/** Item da lixeira como a janela mostra (sem o conteúdo). */
export interface TrashItem {
  id: Id
  kind: 'note' | 'block' | 'area'
  title: string
  space: Space
  deletedAt: string
  /** Bloco: quantas notas estavam nele. Nota: 0. */
  noteCount: number
}

export function trashItemOf(entry: TrashEntry): TrashItem {
  const base = { id: entry.id, deletedAt: entry.deletedAt }
  if (entry.kind === 'note') {
    const title = entry.note.title?.trim() || entry.note.fileName.replace(/\.txt$/i, '')
    return { ...base, kind: 'note', title, space: entry.note.space ?? 'notes', noteCount: 0 }
  }
  if (entry.kind === 'area') {
    const { name, space = 'notes' } = entry.area
    return { ...base, kind: 'area', title: name, space, noteCount: 0 }
  }
  return {
    ...base,
    kind: 'block',
    title: entry.block.name,
    space: entry.block.space ?? 'notes',
    noteCount: entry.noteIds.length
  }
}

export interface BoardDeps {
  notes: NoteRepository
  meta: MetadataRepository
  newId: () => Id
  now: () => Date
}

interface State {
  notes: Map<Id, NoteView>
  blocks: Map<Id, Block>
  links: Map<Id, Link>
  areas: Map<Id, Area>
}

const BLOCK_COLORS = ['#f6c344', '#7bc47f', '#6aa9e9', '#e98a6a', '#b38be0', '#e0679b']

function snapshotOf(s: State): BoardSnapshot {
  return {
    notes: [...s.notes.values()],
    blocks: [...s.blocks.values()],
    links: [...s.links.values()],
    areas: [...s.areas.values()]
  }
}

/** Forma canônica para comparar snapshots independentemente da ordem de leitura do disco. */
function fingerprint(s: BoardSnapshot): string {
  const byId = <T extends { id: Id }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id))
  // O hash representa o texto: não serializa megabytes de conteúdo a cada releitura.
  const notes = byId(s.notes).map(({ text: _text, ...rest }) => rest)
  return JSON.stringify([notes, byId(s.blocks), byId(s.links), byId(s.areas)])
}

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length

interface CachedFile {
  mtimeMs: number
  size: number
  text: string
  title: string
  hash: string
  words: number
  checks: CheckProgress | null
}

function cacheEntry(mtimeMs: number, size: number, text: string): CachedFile {
  return {
    mtimeMs,
    size,
    text,
    title: titleFromText(text),
    hash: contentHash(text),
    words: countWords(text),
    checks: checkProgress(text)
  }
}

/** Título da cópia: "Prompt" vira "Prompt (cópia)". */
export const copyTitle = (title: string): string => (title ? `${title} (cópia)` : '')

export function createBoard({ notes: files, meta, newId, now }: BoardDeps): NoteBoard {
  let state: State | null = null
  // Texto e dados derivados de cada arquivo, válidos enquanto data e tamanho não mudarem.
  let cache = new Map<string, CachedFile>()

  function loaded(): State {
    if (!state) throw new Error('Board não carregado: chame load() antes')
    return state
  }

  function noteById(id: Id): NoteView {
    const note = loaded().notes.get(id)
    if (!note) throw new Error(`Nota não encontrada: ${id}`)
    return note
  }

  function blockById(id: Id): Block {
    const block = loaded().blocks.get(id)
    if (!block) throw new Error(`Bloco não encontrado: ${id}`)
    return block
  }

  function areaById(id: Id): Area {
    const area = loaded().areas.get(id)
    if (!area) throw new Error(`Área não encontrada: ${id}`)
    return area
  }

  const spaceOf = (x: { space?: Space }): Space => x.space ?? 'notes'

  /** Tudo o que pode estar dentro de uma área, num espaço: notas, blocos e as outras áreas. */
  function areaItems(space: Space): AreaItem[] {
    const s = loaded()
    return areaItemsOf(
      {
        notes: [...s.notes.values()],
        blocks: [...s.blocks.values()],
        areas: [...s.areas.values()]
      },
      space
    )
  }

  const deepMembers = (area: Area): AreaItem[] => deepMembersOf(area, areaItems(spaceOf(area)))

  async function saveArea(area: Area): Promise<Area> {
    await meta.areas.write(area)
    loaded().areas.set(area.id, area)
    return area
  }

  function checkColor(color: unknown): asserts color is string {
    if (!isHexColor(color)) throw new Error(`Cor inválida: ${String(color)} (use #rrggbb)`)
  }

  function view(
    { categoryId, categoryIds, ...m }: NoteMeta,
    text: string,
    entry?: CachedFile
  ): NoteView {
    const e = entry ?? cacheEntry(0, 0, text)
    return {
      color: null,
      icon: null,
      ...m,
      categoryIds: categoryIdsOf({ categoryId, categoryIds }),
      space: m.space ?? 'notes',
      title: m.title ?? '',
      // Data ilegível não invalida o metadado: a nota perderia lugar e categorias por causa dela.
      highlightDate: isDay(m.highlightDate) ? m.highlightDate : null,
      text,
      hash: e.hash,
      words: e.words,
      checks: e.checks
    }
  }

  // O título é do metadado (é gravado); texto, hash e palavras vêm do .txt.
  function metaOf({
    text: _t,
    hash: _h,
    words: _w,
    checks: _c,
    categoryIds,
    highlightDate,
    ...m
  }: NoteView): NoteMeta {
    return {
      ...m,
      ...categoryFields(categoryIds),
      // Metadado opcional: sem destaque, o campo nem aparece no arquivo.
      ...(highlightDate === null ? {} : { highlightDate })
    }
  }

  /** Blocos da nota que existem (um id pode apontar para um bloco apagado por fora). */
  function blocksOf(note: NoteView): Block[] {
    const s = loaded()
    return note.categoryIds.flatMap((id) => s.blocks.get(id) ?? [])
  }

  function checkSpace(block: Block, space: Space): void {
    if ((block.space ?? 'notes') !== space) {
      throw new Error('O bloco é de outro espaço (Notas/Estudos)')
    }
  }

  /**
   * Grava as novas categorias. Se nenhuma das antigas ficou e entrou um bloco novo, a nota vai
   * para perto dele (como ao arrastar o fio); senão fica onde está.
   */
  function saveCategories(current: NoteView, ids: Id[]): Promise<NoteView> {
    const next = [...new Set(ids)]
    const kept = next.some((id) => current.categoryIds.includes(id))
    const added = next.find((id) => !current.categoryIds.includes(id))
    const position =
      !kept && added !== undefined
        ? slotNearBlock(blockById(added), occupied(loaded(), current.space, { note: current.id }))
        : current.position
    return saveMeta({ ...current, categoryIds: next, position })
  }

  async function saveMeta(note: NoteView): Promise<NoteView> {
    await meta.notes.write(metaOf(note))
    loaded().notes.set(note.id, note)
    return note
  }

  /** Espaço ocupado num canvas (cada aba tem o seu). */
  function occupied(s: State, space: Space, except?: { note?: Id; block?: Id }): Rect[] {
    const rects: Rect[] = []
    for (const n of s.notes.values()) {
      if (n.space === space && n.id !== except?.note) rects.push(rectAt(n.position, NOTE_FOOTPRINT))
    }
    for (const b of s.blocks.values()) {
      if ((b.space ?? 'notes') === space && b.id !== except?.block) {
        rects.push(rectAt(b.position, BLOCK_FOOTPRINT))
      }
    }
    return rects
  }

  function checkMode(mode: unknown): asserts mode is ArrangeMode {
    if (!isArrangeMode(mode)) throw new Error(`Jeito de organizar desconhecido: ${String(mode)}`)
  }

  const belowBlock = (block: Block): Point => ({
    x: block.position.x,
    y: block.position.y + BLOCK_FOOTPRINT.h
  })

  function blockRects(space: Space): Rect[] {
    return [...loaded().blocks.values()]
      .filter((b) => (b.space ?? 'notes') === space)
      .map((b) => rectAt(b.position, BLOCK_FOOTPRINT))
  }

  /** Grava as posições novas das notas que mudaram e devolve onde estavam. */
  async function place(targets: NotePosition[]): Promise<ArrangeResult> {
    const s = loaded()
    const notes: NoteView[] = []
    const previous: NotePosition[] = []
    for (const { id, position } of targets) {
      const current = s.notes.get(id)!
      if (current.position.x === position.x && current.position.y === position.y) continue
      previous.push({ id, position: current.position })
      notes.push(await saveMeta({ ...current, position }))
    }
    return { notes, previous }
  }

  // Última versão guardada de cada nota (null = nenhuma), lida do disco na primeira gravação.
  const latestVersion = new Map<Id, NoteVersion | null>()

  /** Guarda o texto que vai ser sobrescrito, se ele merece virar versão (ver history.ts). */
  async function snapshotBefore(id: Id, previous: string, next: string, force = false) {
    if (!latestVersion.has(id)) latestVersion.set(id, (await meta.history.list(id))[0] ?? null)
    const latest = latestVersion.get(id) ?? null
    if (!shouldSnapshot({ previous, next, latest, now: now(), force })) return
    latestVersion.set(id, await meta.history.add(id, now(), previous))
    for (const old of versionsToPrune(await meta.history.list(id))) {
      await meta.history.remove(id, old.id)
    }
  }

  /** Grava o texto novo; antes, o que está no disco vira versão do histórico (se for o caso). */
  async function writeText(
    current: NoteView,
    raw: string,
    onDisk: string | null,
    force = false
  ): Promise<NoteView> {
    const text = normalizeText(raw)
    if (onDisk !== null) await snapshotBefore(current.id, normalizeText(onDisk), text, force)
    await files.write({ fileName: current.fileName, text })
    return saveMeta(view({ ...metaOf(current), updatedAt: now().toISOString() }, text))
  }

  async function readAll(): Promise<State> {
    const [stats, metas, blocks, links, areas] = await Promise.all([
      files.stats(),
      meta.notes.list(),
      meta.blocks.list(),
      meta.links.list(),
      meta.areas.list()
    ])
    const nextCache = new Map<string, CachedFile>()
    for (const { fileName, mtimeMs, size } of stats) {
      const cached = cache.get(fileName)
      if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
        nextCache.set(fileName, cached)
        continue
      }
      const raw = await files.read(fileName)
      if (raw !== null) nextCache.set(fileName, cacheEntry(mtimeMs, size, normalizeText(raw)))
    }
    cache = nextCache

    const metaByFile = new Map(metas.map((m) => [m.fileName, m]))
    const next: State = {
      notes: new Map(),
      blocks: new Map(blocks.map((b) => [b.id, { ...b, space: b.space ?? 'notes' }])),
      links: new Map(links.map((l) => [l.id, l])),
      areas: new Map(areas.map((a) => [a.id, { ...a, space: a.space ?? 'notes' }]))
    }
    const orphans: { fileName: string; text: string; entry: CachedFile }[] = []
    for (const [fileName, entry] of cache) {
      let m = metaByFile.get(fileName)
      if (!m) {
        orphans.push({ fileName, text: entry.text, entry })
        continue
      }
      if (m.title === undefined) {
        // Metadado antigo: o título era a primeira linha. Copia para o metadado; o .txt não muda.
        m = { ...m, title: titleFromText(entry.text) }
        await meta.notes.write(m)
      }
      next.notes.set(m.id, view(m, entry.text, entry))
    }
    for (const { fileName, text, entry } of orphans) {
      const stamp = now().toISOString()
      const m: NoteMeta = {
        id: newId(),
        fileName,
        title: titleFromFileName(fileName),
        space: 'notes',
        position: findFreeSpot(inboxAnchor(), occupied(next, 'notes')),
        categoryId: null,
        tags: [],
        createdAt: stamp,
        updatedAt: stamp
      }
      await meta.notes.write(m)
      next.notes.set(m.id, view(m, text, entry))
    }
    return next
  }

  return {
    async load() {
      state = await readAll()
      return snapshotOf(state)
    },

    snapshot: () => snapshotOf(loaded()),

    async reload() {
      const before = state ? fingerprint(snapshotOf(state)) : null
      state = await readAll()
      const snapshot = snapshotOf(state)
      return { changed: fingerprint(snapshot) !== before, snapshot }
    },

    async createNote({
      position,
      categoryIds = [],
      space: requestedSpace = 'notes',
      title: rawTitle = '',
      text: raw = ''
    }) {
      const s = loaded()
      const blocks = [...new Set(categoryIds)].map((categoryId) => {
        const block = s.blocks.get(categoryId)
        if (!block) throw new Error(`Categoria não encontrada: ${categoryId}`)
        return block
      })
      const first = blocks[0]
      const space = first ? (first.space ?? 'notes') : requestedSpace
      for (const b of blocks) checkSpace(b, space)
      const id = newId()
      const text = normalizeText(raw)
      const stamp = now().toISOString()
      const spot =
        position !== undefined
          ? findFreeSpot(position, occupied(s, space))
          : first
            ? slotNearBlock(first, occupied(s, space))
            : findFreeSpot({ x: 0, y: 0 }, occupied(s, space))
      const note = view(
        {
          id,
          fileName: appFileName(id, rawTitle.trim()),
          title: rawTitle.trim(),
          space,
          position: spot,
          ...categoryFields(blocks.map((b) => b.id)),
          tags: [],
          createdAt: stamp,
          updatedAt: stamp
        },
        text
      )
      await files.write({ fileName: note.fileName, text })
      return saveMeta(note)
    },

    async updateNoteText(id, raw) {
      const current = noteById(id)
      return writeText(current, raw, await files.read(current.fileName))
    },

    async setNoteTitle(id, rawTitle) {
      const current = noteById(id)
      const title = rawTitle.trim()
      const fileName = isAppFileName(id, current.fileName)
        ? appFileName(id, title)
        : current.fileName
      const updated: NoteView = { ...current, title, fileName, updatedAt: now().toISOString() }
      if (fileName === current.fileName) return saveMeta(updated)
      // Ordem segura: grava o novo, aponta o metadado, só então remove o antigo.
      const onDisk = await files.read(current.fileName)
      if (onDisk === null) throw new Error(`Arquivo da nota não encontrado: ${current.fileName}`)
      await files.write({ fileName, text: normalizeText(onDisk) })
      const note = await saveMeta(updated)
      await files.remove(current.fileName)
      return note
    },

    async readNote(id) {
      const current = noteById(id)
      const raw = await files.read(current.fileName)
      if (raw === null) throw new Error(`Arquivo da nota não encontrado: ${current.fileName}`)
      const text = normalizeText(raw)
      return { text, hash: contentHash(text) }
    },

    async saveNoteText(id, raw, baseHash) {
      const current = noteById(id)
      const onDisk = await files.read(current.fileName)
      if (baseHash !== null) {
        if (onDisk === null) return { ok: false, reason: 'conflict', disk: null }
        const text = normalizeText(onDisk)
        const hash = contentHash(text)
        if (hash !== baseHash) return { ok: false, reason: 'conflict', disk: { text, hash } }
      }
      return { ok: true, note: await writeText(current, raw, onDisk) }
    },

    async toggleNoteCheck(id, index, baseHash) {
      const current = noteById(id)
      const onDisk = await files.read(current.fileName)
      if (onDisk === null) return { ok: false, reason: 'conflict', disk: null }
      const text = normalizeText(onDisk)
      const hash = contentHash(text)
      if (baseHash !== null && hash !== baseHash) {
        return { ok: false, reason: 'conflict', disk: { text, hash } }
      }
      const toggled = toggleCheck(text, index)
      if (toggled === null) throw new Error('Essa tarefa não existe mais na nota')
      return { ok: true, note: await writeText(current, toggled, onDisk) }
    },

    listVersions: async (id) => meta.history.list(noteById(id).id),

    async readVersion(id, versionId) {
      const text = await meta.history.read(noteById(id).id, versionId)
      if (text === null) throw new Error('Versão não encontrada no histórico')
      return normalizeText(text)
    },

    async restoreVersion(id, versionId) {
      const current = noteById(id)
      const text = await meta.history.read(id, versionId)
      if (text === null) throw new Error('Versão não encontrada no histórico')
      // Forçado: restaurar sempre dá para desfazer, mesmo logo depois de outra versão.
      return writeText(current, text, await files.read(current.fileName), true)
    },

    async setNoteTags(id, tags) {
      if (!Array.isArray(tags) || !tags.every((t) => typeof t === 'string')) {
        throw new Error('As tags precisam ser uma lista de textos')
      }
      return saveMeta({ ...noteById(id), tags: normalizeTags(tags) })
    },

    async duplicateNote(id) {
      const s = loaded()
      const source = noteById(id)
      const onDisk = await files.read(source.fileName)
      if (onDisk === null) throw new Error(`Arquivo da nota não encontrado: ${source.fileName}`)
      const text = normalizeText(onDisk)
      const newNoteId = newId()
      const title = copyTitle(source.title)
      const stamp = now().toISOString()
      const beside = { x: source.position.x + NOTE_FOOTPRINT.w, y: source.position.y }
      const note = view(
        {
          id: newNoteId,
          fileName: appFileName(newNoteId, title),
          title,
          space: source.space,
          position: findFreeSpot(beside, occupied(s, source.space)),
          // Só os blocos que ainda existem: a cópia não herda um fio para o nada.
          ...categoryFields(blocksOf(source).map((b) => b.id)),
          tags: [...source.tags],
          createdAt: stamp,
          updatedAt: stamp,
          color: source.color,
          icon: source.icon
        },
        text
      )
      await files.write({ fileName: note.fileName, text })
      return saveMeta(note)
    },

    async setNoteStyle(id, patch) {
      if (patch.color != null && !isNoteColor(patch.color)) {
        throw new Error(`Cor inválida: ${String(patch.color)}`)
      }
      if (patch.icon != null && !isNoteIcon(patch.icon)) {
        throw new Error(`Ícone inválido: ${String(patch.icon)}`)
      }
      return saveMeta({ ...noteById(id), ...patch })
    },

    async setNoteHighlights(changes) {
      for (const { date } of changes) {
        if (date !== null && !isDay(date)) throw new Error(`Data inválida: ${String(date)}`)
      }
      const s = loaded()
      const updated: NoteView[] = []
      for (const { id, date } of changes) {
        const current = s.notes.get(id)
        if (current && current.highlightDate !== date) {
          updated.push(await saveMeta({ ...current, highlightDate: date }))
        }
      }
      return updated
    },

    async moveNote(id, position) {
      const s = loaded()
      const current = noteById(id)
      const spot = findFreeSpot(position, occupied(s, current.space, { note: id }))
      return saveMeta({ ...current, position: spot })
    },

    async arrangeBlock(blockId, mode = 'grid') {
      checkMode(mode)
      const s = loaded()
      const block = blockById(blockId)
      const space = block.space ?? 'notes'
      const members = arrangeOrder(
        [...s.notes.values()].filter((n) => n.space === space && n.categoryIds.includes(blockId)),
        mode
      )
      const memberIds = new Set(members.map((n) => n.id))
      const others = [...s.notes.values()]
        .filter((n) => n.space === space && !memberIds.has(n.id))
        .map((n) => rectAt(n.position, NOTE_FOOTPRINT))
      const spots = fillGrid(
        belowBlock(block),
        members.length,
        [...blockRects(space), ...others],
        ARRANGE_SPECS[mode].columns
      )
      return place(members.map((n, i) => ({ id: n.id, position: spots[i]! })))
    },

    async arrangeAll(space, mode = 'grid') {
      checkMode(mode)
      const blockColumns = ARRANGE_SPECS[mode].columns
      const s = loaded()
      const blocks = [...s.blocks.values()]
        .filter((b) => (b.space ?? 'notes') === space)
        .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
      const notes = arrangeOrder(
        [...s.notes.values()].filter((n) => n.space === space),
        mode
      )
      const taken = blockRects(space)
      const placed = new Set<Id>()
      const targets: NotePosition[] = []
      const put = (group: NoteView[], origin: Point, columns: number) => {
        const spots = fillGrid(origin, group.length, taken, columns)
        group.forEach((n, i) => {
          targets.push({ id: n.id, position: spots[i]! })
          taken.push(rectAt(spots[i]!, NOTE_FOOTPRINT))
          placed.add(n.id)
        })
      }
      // Cada nota vai para o primeiro dos seus blocos (de cima para baixo, da esquerda para a direita).
      for (const block of blocks) {
        const group = notes.filter((n) => !placed.has(n.id) && n.categoryIds.includes(block.id))
        put(group, belowBlock(block), blockColumns)
      }
      const loose = notes.filter((n) => !placed.has(n.id))
      // As sem categoria seguem o jeito: em coluna e em duas colunas ficam estreitas também.
      const columns =
        blockColumns < BLOCK_COLUMNS
          ? blockColumns
          : Math.max(BLOCK_COLUMNS, Math.ceil(Math.sqrt(loose.length)))
      const origin =
        blocks.length === 0
          ? { x: 0, y: 0 }
          : {
              x: Math.min(...blocks.map((b) => b.position.x)) - columns * NOTE_FOOTPRINT.w,
              y: Math.min(...blocks.map((b) => b.position.y))
            }
      put(loose, origin, columns)
      return place(targets)
    },

    async placeNotes(positions) {
      const s = loaded()
      const notes: NoteView[] = []
      for (const { id, position } of positions) {
        const current = s.notes.get(id)
        if (current) notes.push(await saveMeta({ ...current, position }))
      }
      return notes
    },

    async addNoteCategory(id, blockId) {
      const current = noteById(id)
      checkSpace(blockById(blockId), current.space)
      if (current.categoryIds.includes(blockId)) return current
      return saveCategories(current, [...current.categoryIds, blockId])
    },

    async removeNoteCategory(id, blockId) {
      const current = noteById(id)
      if (!current.categoryIds.includes(blockId)) return current
      return saveCategories(
        current,
        current.categoryIds.filter((c) => c !== blockId)
      )
    },

    async moveNoteCategory(id, fromBlockId, toBlockId) {
      const current = noteById(id)
      checkSpace(blockById(toBlockId), current.space)
      if (fromBlockId === toBlockId) return current
      const ids = current.categoryIds.includes(fromBlockId)
        ? current.categoryIds.map((c) => (c === fromBlockId ? toBlockId : c))
        : [...current.categoryIds, toBlockId]
      return saveCategories(current, ids)
    },

    async setNoteSpace(id, space) {
      const s = loaded()
      const current = noteById(id)
      if (current.space === space) return current
      for (const link of [...s.links.values()]) {
        if (link.fromNoteId === id || link.toNoteId === id) {
          await meta.links.remove(link.id)
          s.links.delete(link.id)
        }
      }
      const position = findFreeSpot(inboxAnchor(), occupied(s, space, { note: id }))
      return saveMeta({ ...current, space, categoryIds: [], position })
    },

    async createBlock({ name, position, space = 'notes' }) {
      const s = loaded()
      const block: Block = {
        id: newId(),
        name,
        space,
        position: findFreeSpot(position, occupied(s, space), BLOCK_FOOTPRINT),
        color: BLOCK_COLORS[s.blocks.size % BLOCK_COLORS.length]!
      }
      await meta.blocks.write(block)
      s.blocks.set(block.id, block)
      return block
    },

    async updateBlock(id, patch) {
      const block = { ...blockById(id), ...patch }
      await meta.blocks.write(block)
      loaded().blocks.set(id, block)
      return block
    },

    async moveBlock(id, position) {
      const s = loaded()
      const current = blockById(id)
      const dx = position.x - current.position.x
      const dy = position.y - current.position.y
      const block = { ...current, position }
      await meta.blocks.write(block)
      s.blocks.set(id, block)
      // Notas de vários blocos ficam: arrastá-las afastaria a nota dos outros.
      const members = [...s.notes.values()].filter((n) => {
        const blocks = blocksOf(n)
        return blocks.length === 1 && blocks[0]!.id === id
      })
      const notes = await Promise.all(
        members.map((n) =>
          saveMeta({ ...n, position: { x: n.position.x + dx, y: n.position.y + dy } })
        )
      )
      return { block, notes }
    },

    async createLink(fromNoteId, toNoteId) {
      const s = loaded()
      const from = noteById(fromNoteId)
      const to = noteById(toNoteId)
      if (fromNoteId === toNoteId) throw new Error('Uma nota não pode ser ligada a ela mesma')
      if (from.space !== to.space) throw new Error('Não dá para ligar notas de espaços diferentes')
      const existing = [...s.links.values()].find(
        (l) =>
          (l.fromNoteId === fromNoteId && l.toNoteId === toNoteId) ||
          (l.fromNoteId === toNoteId && l.toNoteId === fromNoteId)
      )
      if (existing) return existing
      const link: Link = { id: newId(), fromNoteId, toNoteId }
      await meta.links.write(link)
      s.links.set(link.id, link)
      return link
    },

    async removeLink(id) {
      const s = loaded()
      if (!s.links.has(id)) return
      await meta.links.remove(id)
      s.links.delete(id)
    },

    async createArea({ name, space = 'notes', color, rect, around }) {
      const s = loaded()
      if (color !== undefined) checkColor(color)
      let base: Bounds | null = null
      if (rect) base = rect
      else if (around) {
        const wanted = new Set(around)
        const rects = areaItems(space)
          .filter((i) => wanted.has(i.id) && i.kind !== 'area')
          .map((i) => i.rect)
        base = areaAround(rects)
      }
      if (!base) throw new Error('Diga onde fica a área ou o que ela envolve')
      const areaRects = [...s.areas.values()].filter((a) => spaceOf(a) === space).map((a) => a.rect)
      let bounds = clampAreaRect(base, [])
      if (!around) {
        // Vazia de verdade: a área vai para onde não cobre nenhum cartão nem outra área.
        const spot = findFreeSpot(bounds, [...occupied(s, space), ...areaRects], bounds)
        bounds = { ...bounds, ...spot }
      }
      const area = await saveArea({
        id: newId(),
        name: name?.trim() || 'Nova área',
        space,
        rect: bounds,
        color: color ?? AREA_COLORS[s.areas.size % AREA_COLORS.length]!.hex
      })
      const result: CreatedArea = { area, notes: [], blocks: [] }
      if (!around) return result
      // Só a seleção fica dentro: quem mais caiu ali vai para a vaga livre mais perto, fora dela.
      const chosen = new Set(around)
      const intruders = membersOf(area, areaItems(space)).filter((id) => !chosen.has(id))
      const taken: Rect[] = [...occupied(s, space), ...areaRects, area.rect]
      for (const id of intruders) {
        const note = s.notes.get(id)
        const block = s.blocks.get(id)
        if (note) {
          const others = taken.filter((r) => r.x !== note.position.x || r.y !== note.position.y)
          const position = findFreeSpot(note.position, others, NOTE_FOOTPRINT)
          taken.push(rectAt(position, NOTE_FOOTPRINT))
          result.notes.push(await saveMeta({ ...note, position }))
        } else if (block) {
          const others = taken.filter((r) => r.x !== block.position.x || r.y !== block.position.y)
          const position = findFreeSpot(block.position, others, BLOCK_FOOTPRINT)
          taken.push(rectAt(position, BLOCK_FOOTPRINT))
          const moved = { ...block, position }
          await meta.blocks.write(moved)
          s.blocks.set(moved.id, moved)
          result.blocks.push(moved)
        }
      }
      return result
    },

    async updateArea(id, patch) {
      const current = areaById(id)
      if (patch.color !== undefined) checkColor(patch.color)
      const next: Area = { ...current }
      const name = typeof patch.name === 'string' ? patch.name.trim() : ''
      if (name) next.name = name
      if (patch.color !== undefined) next.color = patch.color
      if (patch.collapsed !== undefined) next.collapsed = patch.collapsed === true
      if (patch.rect) {
        next.rect = clampAreaRect(
          patch.rect,
          deepMembers(current).map((m) => m.rect)
        )
      }
      return saveArea(next)
    },

    async moveArea(id, position) {
      const s = loaded()
      const current = areaById(id)
      const dx = position.x - current.rect.x
      const dy = position.y - current.rect.y
      const members = deepMembers(current)
      const shift = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy })
      const result: MovedArea = { areas: [], notes: [], blocks: [] }
      result.areas.push(
        await saveArea({ ...current, rect: { ...current.rect, ...shift(current.rect) } })
      )
      if (dx === 0 && dy === 0) return result
      for (const m of members) {
        if (m.kind === 'note') {
          const n = s.notes.get(m.id)!
          result.notes.push(await saveMeta({ ...n, position: shift(n.position) }))
        } else if (m.kind === 'block') {
          const b = { ...s.blocks.get(m.id)! }
          b.position = shift(b.position)
          await meta.blocks.write(b)
          s.blocks.set(b.id, b)
          result.blocks.push(b)
        } else {
          const a = s.areas.get(m.id)!
          result.areas.push(await saveArea({ ...a, rect: { ...a.rect, ...shift(a.rect) } }))
        }
      }
      return result
    },

    async growAreas(ids) {
      const s = loaded()
      const changed = new Map<Id, Area>()
      const bySpace = new Map<Space, Bounds[]>()
      for (const id of ids) {
        const note = s.notes.get(id)
        const block = s.blocks.get(id)
        const area = s.areas.get(id)
        const entry = note
          ? { space: note.space, rect: rectAt(note.position, NOTE_FOOTPRINT) }
          : block
            ? { space: spaceOf(block), rect: rectAt(block.position, BLOCK_FOOTPRINT) }
            : area
              ? { space: spaceOf(area), rect: area.rect }
              : null
        if (entry) bySpace.set(entry.space, [...(bySpace.get(entry.space) ?? []), entry.rect])
      }
      for (const [space, rects] of bySpace) {
        const areas = [...s.areas.values()].filter((a) => spaceOf(a) === space)
        for (const a of growAreas(areas, rects)) changed.set(a.id, await saveArea(a))
      }
      return [...changed.values()]
    },

    async arrangeArea(id, mode = 'grid') {
      checkMode(mode)
      const s = loaded()
      const area = areaById(id)
      const space = spaceOf(area)
      const areas = [...s.areas.values()].filter((a) => spaceOf(a) === space)
      // A área mais justa que contém o centro é a "dona" da nota: as de áreas menores ficam.
      const innermost = (p: Point) =>
        areas
          .filter((a) => containsPoint(a.rect, p))
          .sort((a, b) => a.rect.w * a.rect.h - b.rect.w * b.rect.h)[0]
      const own = (n: NoteView) =>
        n.space === space && innermost(centerOf(rectAt(n.position, NOTE_FOOTPRINT)))?.id === id
      const members = arrangeOrder([...s.notes.values()].filter(own), mode)
      const memberIds = new Set(members.map((n) => n.id))
      const nested = new Set(
        membersOf(
          area,
          areas.map((a): AreaItem => ({ id: a.id, kind: 'area', rect: a.rect }))
        )
      )
      const taken: Rect[] = [
        ...blockRects(space),
        // Notas não entram nas áreas menores: lá dentro quem organiza é a área de lá.
        ...areas.filter((a) => nested.has(a.id)).map((a) => a.rect),
        ...[...s.notes.values()]
          .filter((n) => n.space === space && !memberIds.has(n.id))
          .map((n) => rectAt(n.position, NOTE_FOOTPRINT))
      ]
      // Grade, por título e recentes usam a largura da área; coluna e duas colunas, o que pedem.
      const wanted = ARRANGE_SPECS[mode].columns
      const fits = areaColumns(area.rect)
      const columns = wanted < BLOCK_COLUMNS ? Math.min(wanted, fits) : fits
      const spots = fillGrid(areaGridOrigin(area.rect), members.length, taken, columns)
      const placed = await place(members.map((n, i) => ({ id: n.id, position: spots[i]! })))
      // As notas organizadas são da área por definição: ela cresce para todas, mesmo as que
      // passaram da borda de baixo. Depois, as áreas maiores em volta crescem para caber esta.
      const rect = spots.reduce<Bounds>(
        (r, p) => growToFit(r, rectAt(p, NOTE_FOOTPRINT)),
        area.rect
      )
      const grown: Area[] = []
      if (!sameRect(rect, area.rect)) {
        const resized = await saveArea({ ...area, rect })
        grown.push(resized)
        const others = areas.filter((a) => a.id !== id)
        for (const a of growAreas(others, [rect])) grown.push(await saveArea(a))
      }
      return { ...placed, areas: grown }
    },

    areaNoteIds(id) {
      return deepMembers(areaById(id))
        .filter((m) => m.kind === 'note')
        .map((m) => m.id)
    },

    async deleteArea(id) {
      const s = loaded()
      const area = areaById(id)
      const entry: TrashEntry = { id: newId(), deletedAt: now().toISOString(), kind: 'area', area }
      await meta.trash.put(entry)
      await meta.areas.remove(id)
      s.areas.delete(id)
      return { trashId: entry.id }
    },

    async deleteNote(id) {
      const s = loaded()
      const current = noteById(id)
      const links = [...s.links.values()].filter((l) => l.fromNoteId === id || l.toNoteId === id)
      const content = await files.read(current.fileName)
      const entry: TrashEntry = {
        id: newId(),
        deletedAt: now().toISOString(),
        kind: 'note',
        note: metaOf(current),
        links
      }
      // Ordem segura: copia para a lixeira, só então remove os originais.
      await meta.trash.put(entry, content === null ? '' : normalizeText(content))
      for (const l of links) {
        await meta.links.remove(l.id)
        s.links.delete(l.id)
      }
      await meta.notes.remove(id)
      await files.remove(current.fileName)
      s.notes.delete(id)
      cache.delete(current.fileName)
      return { trashId: entry.id }
    },

    async deleteBlock(id) {
      const s = loaded()
      const block = blockById(id)
      const members = [...s.notes.values()].filter((n) => n.categoryIds.includes(id))
      const entry: TrashEntry = {
        id: newId(),
        deletedAt: now().toISOString(),
        kind: 'block',
        block,
        noteIds: members.map((n) => n.id)
      }
      await meta.trash.put(entry)
      const notes = await Promise.all(
        members.map((n) => saveMeta({ ...n, categoryIds: n.categoryIds.filter((c) => c !== id) }))
      )
      await meta.blocks.remove(id)
      s.blocks.delete(id)
      return { trashId: entry.id, notes }
    },

    async restore(trashId) {
      const s = loaded()
      const item = await meta.trash.get(trashId)
      if (!item) throw new Error(`Item não encontrado na lixeira: ${trashId}`)
      const { entry } = item
      if (entry.kind === 'note') {
        const original = entry.note
        // Confere o disco, não só a memória: nunca sobrescrever um arquivo que apareceu por fora.
        const taken = (await files.read(original.fileName)) !== null
        const fileName = taken
          ? original.fileName.replace(/(\.txt)?$/i, '-restaurada.txt')
          : original.fileName
        const text = item.content ?? ''
        await files.write({ fileName, text })
        const note = await saveMeta(view({ ...original, fileName }, text))
        for (const l of entry.links) {
          const other = l.fromNoteId === note.id ? l.toNoteId : l.fromNoteId
          if (!s.notes.has(other)) continue
          await meta.links.write(l)
          s.links.set(l.id, l)
        }
      } else if (entry.kind === 'area') {
        await saveArea(entry.area)
      } else {
        await meta.blocks.write(entry.block)
        s.blocks.set(entry.block.id, entry.block)
        for (const noteId of entry.noteIds) {
          const n = s.notes.get(noteId)
          const { id: blockId, space = 'notes' } = entry.block
          if (n && n.space === space && !n.categoryIds.includes(blockId)) {
            await saveMeta({ ...n, categoryIds: [...n.categoryIds, blockId] })
          }
        }
      }
      await meta.trash.remove(trashId)
      return snapshotOf(s)
    },

    async listTrash() {
      return (await meta.trash.list()).map(trashItemOf)
    },

    async emptyTrash() {
      const entries = await meta.trash.list()
      for (const e of entries) {
        // Apagar de vez leva junto as versões antigas da nota: é o que o usuário pediu.
        if (e.kind === 'note') {
          await meta.history.removeAll(e.note.id)
          latestVersion.delete(e.note.id)
        }
        await meta.trash.remove(e.id)
      }
      return entries.length
    }
  }
}
