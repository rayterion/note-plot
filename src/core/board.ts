// Serviço que junta os .txt (conteúdo) com os metadados (posição, categoria, fios).

import { inboxPosition, positionNearBlock } from './layout'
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
  position?: Point
}

export interface NoteBoard {
  load(): Promise<BoardSnapshot>
  createNote(input: CreateNoteInput): Promise<NoteView>
  updateNoteText(id: Id, text: string): Promise<NoteView>
  moveNote(id: Id, position: Point): Promise<NoteView>
  createBlock(input: CreateBlockInput): Promise<Block>
  updateBlock(id: Id, patch: BlockPatch): Promise<Block>
}

export interface BoardDeps {
  notes: NoteRepository
  meta: MetadataRepository
  newId: () => Id
  now: () => Date
}

const BLOCK_COLORS = ['#f6c344', '#7bc47f', '#6aa9e9', '#e98a6a', '#b38be0', '#e0679b']

export function createBoard({ notes: files, meta, newId, now }: BoardDeps): NoteBoard {
  let state: { notes: Map<Id, NoteView>; blocks: Map<Id, Block>; links: Link[] } | null = null

  function loaded() {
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

  return {
    async load() {
      const [contents, metas, blocks, links] = await Promise.all([
        files.list(),
        meta.notes.list(),
        meta.blocks.list(),
        meta.links.list()
      ])
      const metaByFile = new Map(metas.map((m) => [m.fileName, m]))
      const notes = new Map<Id, NoteView>()
      let orphans = 0
      for (const { fileName, text: raw } of contents) {
        const text = normalizeText(raw)
        let m = metaByFile.get(fileName)
        if (!m) {
          const stamp = now().toISOString()
          m = {
            id: newId(),
            fileName,
            position: inboxPosition(orphans++),
            categoryId: null,
            tags: [],
            createdAt: stamp,
            updatedAt: stamp
          }
          await meta.notes.write(m)
        }
        notes.set(m.id, view(m, text))
      }
      state = { notes, blocks: new Map(blocks.map((b) => [b.id, b])), links }
      return { notes: [...notes.values()], blocks, links }
    },

    async createNote({ position, categoryId = null, text: raw = '' }) {
      const s = loaded()
      if (categoryId !== null && !s.blocks.has(categoryId)) {
        throw new Error(`Categoria não encontrada: ${categoryId}`)
      }
      const id = newId()
      const text = normalizeText(raw)
      const siblings = [...s.notes.values()].filter((n) => n.categoryId === categoryId).length
      const stamp = now().toISOString()
      const note = view(
        {
          id,
          fileName: appFileName(id, text),
          position:
            position ??
            (categoryId ? positionNearBlock(blockById(categoryId), siblings) : { x: 0, y: 0 }),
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
      const current = noteById(id)
      return saveMeta({ ...current, position })
    },

    async createBlock({ name, position }) {
      const s = loaded()
      const block: Block = {
        id: newId(),
        name,
        position,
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
    }
  }
}
