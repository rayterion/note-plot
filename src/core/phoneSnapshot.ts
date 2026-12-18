// O "baralho" que vai do computador para o celular: os cards da aba Estudos, os blocos que viram
// seções, as configurações de estudo e o histórico de revisões.
//
// O celular não tem pasta de notas: recebe isto (cifrado, ver shared/seal.ts), recria as notas na
// memória e roda o mesmo serviço de estudo do computador. O que volta do celular são só revisões,
// que nunca são editadas: juntar as duas pontas é uma união por id, sem conflito possível.

import type { NoteView } from './board'
import { contentHash } from './hash'
import { isReview, isStudySettings } from './guards'
import type { Block, Id, Review, StudyCardMeta, StudySettings } from './model'
import { sortReviews } from './study'

export const SNAPSHOT_VERSION = 1

export interface PhoneBlock {
  id: Id
  name: string
}

export interface PhoneCard {
  /** Id da nota. */
  id: Id
  title: string
  text: string
  /** Hash do texto: o mesmo das revisões ("mudou desde a última revisão"). */
  hash: string
  blockIds: Id[]
  addedAt: string
  suspended: boolean
  buriedUntil: string | null
}

export interface PhoneSnapshot {
  version: typeof SNAPSHOT_VERSION
  createdAt: string
  blocks: PhoneBlock[]
  cards: PhoneCard[]
  reviews: Review[]
  settings: StudySettings
}

export interface SnapshotSource {
  notes: NoteView[]
  blocks: Block[]
  cards: StudyCardMeta[]
  reviews: Review[]
  settings: StudySettings
  now: Date
}

const byId = (a: { id: Id }, b: { id: Id }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export function buildSnapshot({
  notes,
  blocks,
  cards,
  reviews,
  settings,
  now
}: SnapshotSource): PhoneSnapshot {
  const metaById = new Map(cards.map((c) => [c.id, c]))
  const phoneCards: PhoneCard[] = notes
    .filter((n) => n.space === 'study')
    .map((n) => {
      const meta = metaById.get(n.id)
      return {
        id: n.id,
        title: n.title,
        text: n.text,
        hash: n.hash,
        blockIds: [...n.categoryIds],
        addedAt: meta?.addedAt ?? n.createdAt,
        suspended: meta?.suspended ?? false,
        buriedUntil: meta?.buriedUntil ?? null
      }
    })
    .sort(byId)
  const cardIds = new Set(phoneCards.map((c) => c.id))
  const usedBlocks = new Set(phoneCards.flatMap((c) => c.blockIds))
  return {
    version: SNAPSHOT_VERSION,
    createdAt: now.toISOString(),
    blocks: blocks
      .filter((b) => usedBlocks.has(b.id))
      .map((b) => ({ id: b.id, name: b.name }))
      .sort(byId),
    cards: phoneCards,
    reviews: sortReviews(reviews.filter((r) => cardIds.has(r.noteId))),
    settings: { ...settings }
  }
}

/**
 * Identifica o conteúdo do baralho (sem a hora em que foi montado): o computador só envia de novo
 * quando isto muda.
 */
export function snapshotFingerprint(snapshot: PhoneSnapshot): string {
  const { blocks, cards, reviews, settings } = snapshot
  return contentHash(
    JSON.stringify({
      blocks: [...blocks].sort(byId),
      cards: [...cards].sort(byId),
      reviews: sortReviews(reviews),
      settings
    })
  )
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null
const isStr = (v: unknown): v is string => typeof v === 'string'

const isPhoneBlock = (v: unknown): v is PhoneBlock => isObj(v) && isStr(v.id) && isStr(v.name)

const isPhoneCard = (v: unknown): v is PhoneCard =>
  isObj(v) &&
  isStr(v.id) &&
  isStr(v.title) &&
  isStr(v.text) &&
  isStr(v.hash) &&
  Array.isArray(v.blockIds) &&
  v.blockIds.every(isStr) &&
  isStr(v.addedAt) &&
  typeof v.suspended === 'boolean' &&
  (v.buriedUntil === null || isStr(v.buriedUntil))

export function isPhoneSnapshot(v: unknown): v is PhoneSnapshot {
  return (
    isObj(v) &&
    v.version === SNAPSHOT_VERSION &&
    isStr(v.createdAt) &&
    Array.isArray(v.blocks) &&
    v.blocks.every(isPhoneBlock) &&
    Array.isArray(v.cards) &&
    v.cards.every(isPhoneCard) &&
    Array.isArray(v.reviews) &&
    v.reviews.every(isReview) &&
    isStudySettings(v.settings)
  )
}

/** Lê um baralho; null se o texto não é JSON ou não tem a forma esperada. Nunca lança. */
export function parseSnapshot(json: string): PhoneSnapshot | null {
  try {
    const value: unknown = JSON.parse(json)
    return isPhoneSnapshot(value) ? value : null
  } catch {
    return null
  }
}

/** As notas de Estudos do baralho, no formato que o serviço de estudo do núcleo espera. */
export function snapshotNotes(snapshot: PhoneSnapshot): NoteView[] {
  return snapshot.cards.map((c) => ({
    id: c.id,
    fileName: `${c.id}.txt`,
    title: c.title,
    text: c.text,
    hash: c.hash,
    words: c.text.split(/\s+/).filter(Boolean).length,
    checks: null,
    position: { x: 0, y: 0 },
    categoryIds: [...c.blockIds],
    tags: [],
    createdAt: c.addedAt,
    updatedAt: c.addedAt,
    color: null,
    icon: null,
    highlightDate: null,
    space: 'study'
  }))
}

export function snapshotCardMetas(snapshot: PhoneSnapshot): StudyCardMeta[] {
  return snapshot.cards.map((c) => ({
    id: c.id,
    addedAt: c.addedAt,
    suspended: c.suspended,
    buriedUntil: c.buriedUntil
  }))
}

/**
 * União de duas listas de revisões por id, na ordem do histórico. Revisões nunca são editadas, então
 * duas cópias de um id são iguais; fica a de `a`.
 */
export function mergeReviews(a: Review[], b: Review[]): Review[] {
  // sortReviews guarda a última cópia de cada id: `a` vai por último.
  return sortReviews([...b, ...a])
}
