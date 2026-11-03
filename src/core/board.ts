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
import type { Block, Id, Link, NoteMeta, Point } from './model'
import type { MetadataRepository, NoteRepository } from './ports'
import { appFileName, isAppFileName, normalizeText, titleFromText } from './text'

export interface NoteView extends NoteMeta {
  text: string
  title: string
}

export interface BoardSnapshot {
  notes: NoteView[]
  blocks: Block[]
  links: Link[]
}

export interface CreateNoteInput {
  position?: Point
  categoryId?: Id | null
  text?: string
}

export interface CreateBlockInput {
  name: string
  position: Point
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
  /** Aplica as regras físicas: não sobrepor e não se afastar demais do bloco. */
  moveNote(id: Id, position: Point): Promise<NoteView>
  setNoteCategory(id: Id, categoryId: Id | null): Promise<NoteView>
  createBlock(input: CreateBlockInput): Promise<Block>
  updateBlock(id: Id, patch: BlockPatch): Promise<Block>
  /** Move o bloco e arrasta junto as notas da categoria. */
  moveBlock(id: Id, position: Point): Promise<MovedBlock>
  createLink(fromNoteId: Id, toNoteId: Id): Promise<Link>
  removeLink(id: Id): Promise<void>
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
  return JSON.stringify([byId(s.notes), byId(s.blocks), byId(s.links)])
}

export function createBoard({ notes: files, meta, newId, now }: BoardDeps): NoteBoard {
  let state: State | null = null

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

  function view(m: NoteMeta, text: string): NoteView {
    return { ...m, text, title: titleFromText(text) }
  }

  function metaOf({ text: _text, title: _title, ...m }: NoteView): NoteMeta {
    return m
  }

  async function saveMeta(note: NoteView): Promise<NoteView> {
    await meta.notes.write(metaOf(note))
    loaded().notes.set(note.id, note)
    return note
  }

  function occupied(s: State, except?: { note?: Id; block?: Id }): Rect[] {
    const rects: Rect[] = []
    for (const n of s.notes.values()) {
      if (n.id !== except?.note) rects.push(rectAt(n.position, NOTE_FOOTPRINT))
    }
    for (const b of s.blocks.values()) {
      if (b.id !== except?.block) rects.push(rectAt(b.position, BLOCK_FOOTPRINT))
    }
    return rects
  }

  async function readAll(): Promise<State> {
    const [contents, metas, blocks, links] = await Promise.all([
      files.list(),
      meta.notes.list(),
      meta.blocks.list(),
      meta.links.list()
    ])
    const metaByFile = new Map(metas.map((m) => [m.fileName, m]))
    const next: State = {
      notes: new Map(),
      blocks: new Map(blocks.map((b) => [b.id, b])),
      links: new Map(links.map((l) => [l.id, l]))
    }
    const orphans: { fileName: string; text: string }[] = []
    for (const { fileName, text: raw } of contents) {
      const text = normalizeText(raw)
      const m = metaByFile.get(fileName)
      if (m) next.notes.set(m.id, view(m, text))
      else orphans.push({ fileName, text })
    }
    for (const { fileName, text } of orphans) {
      const stamp = now().toISOString()
      const m: NoteMeta = {
        id: newId(),
        fileName,
        position: findFreeSpot(inboxAnchor(), occupied(next)),
        categoryId: null,
        tags: [],
        createdAt: stamp,
        updatedAt: stamp
      }
      await meta.notes.write(m)
      next.notes.set(m.id, view(m, text))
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

    async createNote({ position, categoryId = null, text: raw = '' }) {
      const s = loaded()
      if (categoryId !== null && !s.blocks.has(categoryId)) {
        throw new Error(`Categoria não encontrada: ${categoryId}`)
      }
      const id = newId()
      const text = normalizeText(raw)
      const stamp = now().toISOString()
      const spot =
        position !== undefined
          ? findFreeSpot(position, occupied(s))
          : categoryId !== null
            ? slotNearBlock(blockById(categoryId), occupied(s))
            : findFreeSpot({ x: 0, y: 0 }, occupied(s))
      const note = view(
        {
          id,
          fileName: appFileName(id, text),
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
      const fileName = isAppFileName(id, current.fileName)
        ? appFileName(id, text)
        : current.fileName
      // Ordem segura: grava o novo, aponta o metadado, só então remove o antigo.
      await files.write({ fileName, text })
      const note = await saveMeta(
        view({ ...metaOf(current), fileName, updatedAt: now().toISOString() }, text)
      )
      if (fileName !== current.fileName) await files.remove(current.fileName)
      return note
    },

    async moveNote(id, position) {
      const s = loaded()
      const current = noteById(id)
      const others = occupied(s, { note: id })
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
      const position =
        categoryId === null
          ? current.position
          : slotNearBlock(blockById(categoryId), occupied(s, { note: id }))
      return saveMeta({ ...current, categoryId, position })
    },

    async createBlock({ name, position }) {
      const s = loaded()
      const block: Block = {
        id: newId(),
        name,
        position: findFreeSpot(position, occupied(s), BLOCK_FOOTPRINT),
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
      noteById(fromNoteId)
      noteById(toNoteId)
      if (fromNoteId === toNoteId) throw new Error('Uma nota não pode ser ligada a ela mesma')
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
    }
  }
}
