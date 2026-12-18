// Sincronização com o celular: o que o computador e o celular fazem com o servidor, em funções
// puras sobre a interface SyncRemote. Nada aqui sabe de HTTP, disco ou tela.
//
// - O baralho (cards, blocos, configurações) desce cifrado; só o computador o envia.
// - As revisões andam nos dois sentidos, só acrescentam e se juntam por id (mergeReviews).

import type { Review } from './model'
import { parseSnapshot, snapshotFingerprint, type PhoneSnapshot } from './phoneSnapshot'
import type { SyncRemote } from './ports'
import { SealError, open, seal } from './seal'

export type SyncErrorKind =
  /** Token recusado pelo servidor. */
  | 'auth'
  /** Sem rede, servidor fora do ar ou tempo esgotado: tente de novo depois. */
  | 'network'
  /** O servidor respondeu com erro. */
  | 'server'
  /** A resposta não tem a forma esperada. */
  | 'bad-response'
  /** A frase-senha não abre o baralho. */
  | 'passphrase'

export class SyncError extends Error {
  constructor(
    readonly kind: SyncErrorKind,
    message: string
  ) {
    super(message)
    this.name = 'SyncError'
  }
}

/** Cabe com folga no limite do servidor (1000 por envio). */
export const REVIEW_BATCH = 500

export interface UploadResult {
  uploaded: boolean
  fingerprint: string
}

/**
 * Envia o baralho cifrado, a não ser que seja igual ao último enviado (`lastFingerprint`).
 * Devolve a impressão do baralho para guardar como "último enviado".
 */
export async function uploadDeck(
  remote: SyncRemote,
  snapshot: PhoneSnapshot,
  passphrase: string,
  lastFingerprint: string | null
): Promise<UploadResult> {
  const fingerprint = snapshotFingerprint(snapshot)
  if (fingerprint === lastFingerprint) return { uploaded: false, fingerprint }
  await remote.putDeck(await seal(JSON.stringify(snapshot), passphrase), fingerprint)
  return { uploaded: true, fingerprint }
}

/**
 * Baixa e abre o baralho. null = o computador ainda não enviou; 'unchanged' = o celular já tem esta
 * versão (`knownFingerprint`).
 */
export async function downloadDeck(
  remote: SyncRemote,
  passphrase: string,
  knownFingerprint: string | null
): Promise<{ snapshot: PhoneSnapshot; fingerprint: string } | 'unchanged' | null> {
  const deck = await remote.getDeck(knownFingerprint ?? undefined)
  if (deck === null || deck === 'unchanged') return deck
  let text: string
  try {
    text = await open(deck.sealed, passphrase)
  } catch (error) {
    if (error instanceof SealError) {
      throw new SyncError('passphrase', 'A frase-senha não abre o baralho do servidor')
    }
    throw error
  }
  const snapshot = parseSnapshot(text)
  if (!snapshot)
    throw new SyncError('bad-response', 'O baralho do servidor não tem a forma esperada')
  return { snapshot, fingerprint: deck.fingerprint }
}

/** Todas as revisões depois de `cursor`, seguindo as páginas até o fim. */
export async function pullAllReviews(
  remote: SyncRemote,
  cursor: number,
  pageSize?: number
): Promise<{ reviews: Review[]; cursor: number }> {
  const reviews: Review[] = []
  let at = cursor
  for (;;) {
    const page = await remote.pullReviews(at, pageSize)
    reviews.push(...page.reviews)
    // Um servidor que diz "tem mais" sem avançar o cursor travaria o laço para sempre.
    if (!page.more || page.cursor <= at) return { reviews, cursor: Math.max(at, page.cursor) }
    at = page.cursor
  }
}

export async function pushReviewsInBatches(
  remote: SyncRemote,
  reviews: Review[],
  batch = REVIEW_BATCH
): Promise<void> {
  for (let at = 0; at < reviews.length; at += batch) {
    await remote.pushReviews(reviews.slice(at, at + batch))
  }
}

/**
 * Um ciclo de revisões: envia as pendentes e traz tudo o que chegou depois de `cursor` (inclusive o
 * eco das próprias; quem chama junta por id). Se algo falhar, nada foi perdido: a mesma lista
 * pendente e o mesmo cursor servem na próxima tentativa, porque o servidor ignora repetidas.
 */
export async function syncReviews(
  remote: SyncRemote,
  { cursor, pending }: { cursor: number; pending: Review[] }
): Promise<{ incoming: Review[]; cursor: number }> {
  await pushReviewsInBatches(remote, pending)
  const pulled = await pullAllReviews(remote, cursor)
  return { incoming: pulled.reviews, cursor: pulled.cursor }
}
