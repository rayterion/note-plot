// Tipos de domínio. Sem dependência de Electron, Node ou React.

import type { NoteColor, NoteIcon } from './style'

export type Id = string

export interface Point {
  x: number
  y: number
}

/** Conteúdo de uma nota: o .txt em si. O título exibido é a primeira linha não vazia. */
export interface NoteContent {
  fileName: string
  text: string
}

/** Metadados de uma nota (.noteplot/notes/<id>.json). Nunca ficam dentro do .txt. */
export interface NoteMeta {
  id: Id
  /** Nome do .txt na pasta. Notas criadas pelo app usam `<id>-<slug do título>.txt`. */
  fileName: string
  /** Título da nota. Fica só aqui, nunca dentro do .txt. Ausente em metadados antigos (migrado ao abrir). */
  title?: string
  position: Point
  categoryId: Id | null
  tags: string[]
  createdAt: string
  updatedAt: string
  /** Fase 6. Ausente em metadados antigos (= nenhuma). */
  color?: NoteColor | null
  icon?: NoteIcon | null
}

/** Bloco de categoria (.noteplot/blocks/<id>.json). */
export interface Block {
  id: Id
  name: string
  position: Point
  color: string
}

/** Fio nota↔nota (.noteplot/links/<id>.json). O fio nota→bloco vem de NoteMeta.categoryId. */
export interface Link {
  id: Id
  fromNoteId: Id
  toNoteId: Id
}

/** Config local da máquina (AppData / ~/.config). Nunca dentro da pasta de notas. */
export interface LocalConfig {
  lastFolder: string | null
  recentFolders: string[]
}
