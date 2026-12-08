// Validação dos metadados lidos do disco. Arquivo inválido é ignorado, nunca apagado.

import { isHexColor } from './areas'
import type {
  Area,
  Block,
  Link,
  NoteMeta,
  Point,
  Review,
  StudyCardMeta,
  StudySettings
} from './model'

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
    (v.categoryIds === undefined || (Array.isArray(v.categoryIds) && v.categoryIds.every(isStr))) &&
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

const isSize = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0
const isCoord = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

export function isArea(v: unknown): v is Area {
  if (!isObj(v) || !isObj(v.rect)) return false
  const r = v.rect
  return (
    isStr(v.id) &&
    isStr(v.name) &&
    isCoord(r.x) &&
    isCoord(r.y) &&
    isSize(r.w) &&
    isSize(r.h) &&
    isHexColor(v.color) &&
    isOptionalSpace(v.space) &&
    (v.collapsed === undefined || typeof v.collapsed === 'boolean')
  )
}

export function isLink(v: unknown): v is Link {
  return isObj(v) && isStr(v.id) && isStr(v.fromNoteId) && isStr(v.toNoteId)
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isLimit = (v: unknown) => v === null || (isNum(v) && v >= 0)

export function isReview(v: unknown): v is Review {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.noteId) &&
    isStr(v.at) &&
    (v.rating === 1 || v.rating === 2 || v.rating === 3 || v.rating === 4) &&
    isNum(v.durationMs) &&
    isStr(v.contentHash) &&
    isStr(v.installId)
  )
}

export function isStudyCardMeta(v: unknown): v is StudyCardMeta {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.addedAt) &&
    typeof v.suspended === 'boolean' &&
    (v.buriedUntil === null || isStr(v.buriedUntil))
  )
}

export function isStudySettings(v: unknown): v is StudySettings {
  return (
    isObj(v) &&
    isNum(v.retention) &&
    isNum(v.dayStartHour) &&
    isLimit(v.newPerDay) &&
    isLimit(v.reviewsPerDay)
  )
}
