// Tipos de domínio. Sem dependência de Electron, Node ou React.

import type { NoteColor, NoteIcon } from './style'
import type { Theme } from './theme'

export type Id = string

/** Aba a que a nota/bloco pertence (Fase 7). Ausente em metadados antigos = 'notes'. */
export type Space = 'notes' | 'study'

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
  /** Primeira categoria (ou null). Mantida para versões antigas do app; ver `categories.ts`. */
  categoryId: Id | null
  /** Todas as categorias (blocos) da nota. Ausente em metadados antigos (= só `categoryId`). */
  categoryIds?: Id[]
  tags: string[]
  createdAt: string
  updatedAt: string
  /** Fase 6. Ausente em metadados antigos (= nenhuma). */
  color?: NoteColor | null
  icon?: NoteIcon | null
  space?: Space
  /**
   * Dia (AAAA-MM-DD) a partir do qual a nota fica em destaque, até ser dispensada (a data sai daqui).
   * Opcional: só existe enquanto há destaque. Um valor ilegível conta como sem data (ver board.ts).
   */
  highlightDate?: string | null
}

/** Bloco de categoria (.noteplot/blocks/<id>.json). */
export interface Block {
  id: Id
  name: string
  position: Point
  color: string
  space?: Space
}

/** Retângulo no canvas (posição do canto de cima à esquerda e tamanho). */
export interface Bounds {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Área (.noteplot/areas/<id>.json): região colorida do canvas que agrupa notas e blocos. Quem está
 * dentro não fica gravado: é quem tem o centro dentro do retângulo (ver areas.ts).
 */
export interface Area {
  id: Id
  name: string
  rect: Bounds
  /** #rrggbb escolhido pelo usuário; o fundo é uma mistura suave dele com o papel. */
  color: string
  space?: Space
  /** Recolhida: as notas de dentro somem e a área mostra só o nome e quantas são. */
  collapsed?: boolean
}

/** Fio nota↔nota (.noteplot/links/<id>.json). Os fios nota→bloco vêm de NoteMeta.categoryIds. */
export interface Link {
  id: Id
  fromNoteId: Id
  toNoteId: Id
}

/** Config local da máquina (AppData / ~/.config). Nunca dentro da pasta de notas. */
export interface LocalConfig {
  lastFolder: string | null
  recentFolders: string[]
  /** Identifica esta máquina nas revisões (Fase 7). */
  installId?: string
  /** Sincronização com o celular. Só nesta máquina: o token nunca vai para a pasta de notas. */
  phoneSync?: PhoneSyncConfig
  /** Tema da janela; ausente = o do sistema. */
  theme?: Theme
}

/** Como falar com o servidor de sincronização do celular (server/). */
export interface PhoneSyncConfig {
  serverUrl: string
  token: string
  /** Cifra o baralho: o servidor só guarda texto ilegível. */
  passphrase: string
}

// ---- Revisão espaçada (Fase 7) ----

/** 1 Errei · 2 Difícil · 3 Bom · 4 Fácil */
export type Rating = 1 | 2 | 3 | 4

/** O nome de cada botão da revisão. O guia de flashcards da IA usa os mesmos nomes. */
export const RATING_LABELS: Readonly<Record<Rating, string>> = {
  1: 'Errei',
  2: 'Difícil',
  3: 'Bom',
  4: 'Fácil'
}

export type CardPhase = 'new' | 'learning' | 'review' | 'relearning'

/** Estado de agendamento de um card; sempre recalculável a partir do histórico de revisões. */
export interface CardState {
  due: string
  stability: number
  difficulty: number
  scheduledDays: number
  learningSteps: number
  reps: number
  lapses: number
  phase: CardPhase
  lastReview: string | null
}

/** Uma revisão (.noteplot/reviews/<noteId>/<id>.json). Criada uma vez, nunca editada. */
export interface Review {
  id: Id
  noteId: Id
  at: string
  rating: Rating
  durationMs: number
  /** Hash do conteúdo revisado: detecta "mudou desde a última revisão". */
  contentHash: string
  /** Instalação que revisou (para depurar revisões vindas de duas máquinas). */
  installId: string
}

/** Configurações do card (.noteplot/study/<noteId>.json). `id` = id da nota. */
export interface StudyCardMeta {
  id: Id
  addedAt: string
  suspended: boolean
  /** Adiado até esta data (fim do dia de estudo); null = não adiado. */
  buriedUntil: string | null
}

/** Configurações de estudo da pasta (.noteplot/settings/study.json), iguais nas duas máquinas. */
export interface StudySettings {
  /** Retenção desejada (0–1). */
  retention: number
  /** Hora local em que o dia de estudo vira. */
  dayStartHour: number
  /** null = sem limite (padrão: mostrar tudo o que venceu e todas as novas). */
  newPerDay: number | null
  reviewsPerDay: number | null
}
