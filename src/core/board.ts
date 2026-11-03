// Serviço que junta os .txt (conteúdo) com os metadados (posição, categoria, fios).

import {
  ATTRACTION_RADIUS,
  BLOCK_FOOTPRINT,
  NOTE_FOOTPRINT,
  distance,
  findFreeSpot,
  inboxAnchor,
  rectAt,
  slotNearBlock,
  type Rect
} from './layout'
import type { Block, Id, Link, NoteMeta, Point, Space } from './model'
import { contentHash } from './hash'
import { isNoteColor, isNoteIcon, type NoteColor, type NoteIcon } from './style'
import type { StudyBadge } from './studyService'
import type { MetadataRepository, NoteRepository, TrashEntry } from './ports'
import { appFileName, isAppFileName, normalizeText, titleFromFileName, titleFromText } from './text'

export interface NoteStylePatch {
  color?: NoteColor | null
  icon?: NoteIcon | null
}

export interface NoteView extends NoteMeta {
  space: Space
  color: NoteColor | null
  icon: NoteIcon | null
  text: string
  /** Do metadado; o .txt guarda só o conteúdo. */
  title: string
  /** Hash do texto: identifica a versão (conflitos, cache de vetores, revisões). */
  hash: string
  words: number
}

/** O que a janela recebe de cada nota: nunca o texto completo (pode ter milhares de palavras). */
export interface NoteSummary extends NoteMeta {
  space: Space
  color: NoteColor | null
  icon: NoteIcon | null
  title: string
  hash: string
  words: number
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
  return { notes: s.notes.map(summarizeNote), blocks: s.blocks, links: s.links }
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
}

export interface CreateNoteInput {
  position?: Point
  categoryId?: Id | null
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

export interface MovedBlock {
  block: Block
  notes: NoteView[]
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
  /** Aplica as regras físicas: não sobrepor e não se afastar demais do bloco. */
  moveNote(id: Id, position: Point): Promise<NoteView>
  setNoteStyle(id: Id, patch: NoteStylePatch): Promise<NoteView>
  /** Muda o título (no metadado) e renomeia o .txt se o nome é do app; o conteúdo não muda. */
  setNoteTitle(id: Id, title: string): Promise<NoteView>
  setNoteCategory(id: Id, categoryId: Id | null): Promise<NoteView>
  /** Move a nota para a outra aba: sem categoria, na coluna de entrada, sem fios. */
  setNoteSpace(id: Id, space: Space): Promise<NoteView>
  createBlock(input: CreateBlockInput): Promise<Block>
  updateBlock(id: Id, patch: BlockPatch): Promise<Block>
  /** Move o bloco e arrasta junto as notas da categoria. */
  moveBlock(id: Id, position: Point): Promise<MovedBlock>
  createLink(fromNoteId: Id, toNoteId: Id): Promise<Link>
  removeLink(id: Id): Promise<void>
  /** Move a nota (texto, metadado e fios) para a lixeira da pasta. */
  deleteNote(id: Id): Promise<{ trashId: Id }>
  /** Remove o bloco; as notas dele ficam, sem categoria, no mesmo lugar. */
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
  kind: 'note' | 'block'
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
}

const BLOCK_COLORS = ['#f6c344', '#7bc47f', '#6aa9e9', '#e98a6a', '#b38be0', '#e0679b']

function snapshotOf(s: State): BoardSnapshot {
  return {
    notes: [...s.notes.values()],
    blocks: [...s.blocks.values()],
    links: [...s.links.values()]
  }
}

/** Forma canônica para comparar snapshots independentemente da ordem de leitura do disco. */
function fingerprint(s: BoardSnapshot): string {
  const byId = <T extends { id: Id }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id))
  // O hash representa o texto: não serializa megabytes de conteúdo a cada releitura.
  const notes = byId(s.notes).map(({ text: _text, ...rest }) => rest)
  return JSON.stringify([notes, byId(s.blocks), byId(s.links)])
}

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length

interface CachedFile {
  mtimeMs: number
  size: number
  text: string
  title: string
  hash: string
  words: number
}

function cacheEntry(mtimeMs: number, size: number, text: string): CachedFile {
  return {
    mtimeMs,
    size,
    text,
    title: titleFromText(text),
    hash: contentHash(text),
    words: countWords(text)
  }
}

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

  function view(m: NoteMeta, text: string, entry?: CachedFile): NoteView {
    const e = entry ?? cacheEntry(0, 0, text)
    return {
      color: null,
      icon: null,
      ...m,
      space: m.space ?? 'notes',
      title: m.title ?? '',
      text,
      hash: e.hash,
      words: e.words
    }
  }

  // O título é do metadado (é gravado); texto, hash e palavras vêm do .txt.
  function metaOf({ text: _t, hash: _h, words: _w, ...m }: NoteView): NoteMeta {
    return m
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

  async function readAll(): Promise<State> {
    const [stats, metas, blocks, links] = await Promise.all([
      files.stats(),
      meta.notes.list(),
      meta.blocks.list(),
      meta.links.list()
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
      links: new Map(links.map((l) => [l.id, l]))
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
      categoryId = null,
      space: requestedSpace = 'notes',
      title: rawTitle = '',
      text: raw = ''
    }) {
      const s = loaded()
      if (categoryId !== null && !s.blocks.has(categoryId)) {
        throw new Error(`Categoria não encontrada: ${categoryId}`)
      }
      const space = categoryId !== null ? (blockById(categoryId).space ?? 'notes') : requestedSpace
      const id = newId()
      const text = normalizeText(raw)
      const stamp = now().toISOString()
      const spot =
        position !== undefined
          ? findFreeSpot(position, occupied(s, space))
          : categoryId !== null
            ? slotNearBlock(blockById(categoryId), occupied(s, space))
            : findFreeSpot({ x: 0, y: 0 }, occupied(s, space))
      const note = view(
        {
          id,
          fileName: appFileName(id, rawTitle.trim()),
          title: rawTitle.trim(),
          space,
          position: spot,
          categoryId,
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
      const text = normalizeText(raw)
      await files.write({ fileName: current.fileName, text })
      return saveMeta(view({ ...metaOf(current), updatedAt: now().toISOString() }, text))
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
      if (baseHash !== null) {
        const onDisk = await files.read(current.fileName)
        if (onDisk === null) return { ok: false, reason: 'conflict', disk: null }
        const text = normalizeText(onDisk)
        const hash = contentHash(text)
        if (hash !== baseHash) return { ok: false, reason: 'conflict', disk: { text, hash } }
      }
      return { ok: true, note: await this.updateNoteText(id, raw) }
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

    async moveNote(id, position) {
      const s = loaded()
      const current = noteById(id)
      const others = occupied(s, current.space, { note: id })
      const block = current.categoryId ? s.blocks.get(current.categoryId) : undefined
      const spot =
        block && distance(position, block.position) > ATTRACTION_RADIUS
          ? slotNearBlock(block, others)
          : findFreeSpot(position, others)
      return saveMeta({ ...current, position: spot })
    },

    async setNoteCategory(id, categoryId) {
      const s = loaded()
      const current = noteById(id)
      if (current.categoryId === categoryId) return current
      if (categoryId !== null && (blockById(categoryId).space ?? 'notes') !== current.space) {
        throw new Error('O bloco é de outro espaço (Notas/Estudos)')
      }
      const position =
        categoryId === null
          ? current.position
          : slotNearBlock(blockById(categoryId), occupied(s, current.space, { note: id }))
      return saveMeta({ ...current, categoryId, position })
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
      return saveMeta({ ...current, space, categoryId: null, position })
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
      const members = [...s.notes.values()].filter((n) => n.categoryId === id)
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
      const members = [...s.notes.values()].filter((n) => n.categoryId === id)
      const entry: TrashEntry = {
        id: newId(),
        deletedAt: now().toISOString(),
        kind: 'block',
        block,
        noteIds: members.map((n) => n.id)
      }
      await meta.trash.put(entry)
      const notes = await Promise.all(members.map((n) => saveMeta({ ...n, categoryId: null })))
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
      } else {
        await meta.blocks.write(entry.block)
        s.blocks.set(entry.block.id, entry.block)
        for (const noteId of entry.noteIds) {
          const n = s.notes.get(noteId)
          if (n && n.categoryId === null && n.space === (entry.block.space ?? 'notes')) {
            await saveMeta({ ...n, categoryId: entry.block.id })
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
      for (const e of entries) await meta.trash.remove(e.id)
      return entries.length
    }
  }
}
