// Validação dos metadados lidos do disco. Arquivo inválido é ignorado, nunca apagado.

import type { Block, Link, NoteMeta, Point } from './model'

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null
const isStr = (v: unknown): v is string => typeof v === 'string'
const isOptionalSpace = (v: unknown) => v === undefined || v === 'notes' || v === 'study'

const isPoint = (v: unknown): v is Point =>
  isObj(v) && typeof v.x === 'number' && typeof v.y === 'number'

export function isNoteMeta(v: unknown): v is NoteMeta {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.fileName) &&
    (v.title === undefined || isStr(v.title)) &&
    isPoint(v.position) &&
    (v.categoryId === null || isStr(v.categoryId)) &&
    Array.isArray(v.tags) &&
    v.tags.every(isStr) &&
    isStr(v.createdAt) &&
    isStr(v.updatedAt) &&
    (v.color === undefined || v.color === null || isStr(v.color)) &&
    (v.icon === undefined || v.icon === null || isStr(v.icon)) &&
    isOptionalSpace(v.space)
  )
}

export function isBlock(v: unknown): v is Block {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.name) &&
    isPoint(v.position) &&
    isStr(v.color) &&
    isOptionalSpace(v.space)
  )
}

export function isLink(v: unknown): v is Link {
  return isObj(v) && isStr(v.id) && isStr(v.fromNoteId) && isStr(v.toNoteId)
}
