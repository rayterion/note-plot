// Regras de texto e nome de arquivo das notas.

import type { Id } from './model'

const SLUG_MAX = 40
const SLUG_FALLBACK = 'nota'

/** Lê qualquer quebra de linha (CRLF, CR, LF) e devolve só LF, sem BOM. */
export function normalizeText(raw: string): string {
  return raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
}

/** Primeira linha não vazia. Só para migrar notas antigas, em que o título ficava no texto. */
export function titleFromText(text: string): string {
  const line = normalizeText(text)
    .split('\n')
    .find((l) => l.trim() !== '')
  return line?.trim() ?? ''
}

/** Texto depois da linha do título. */
export function bodyFromText(text: string): string {
  const lines = normalizeText(text).split('\n')
  const titleIndex = lines.findIndex((l) => l.trim() !== '')
  return titleIndex === -1 ? '' : lines.slice(titleIndex + 1).join('\n')
}

/** Slug seguro em Windows e Linux: só [a-z0-9-]. */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '')
  return slug || SLUG_FALLBACK
}

export function appFileName(id: Id, title: string): string {
  return `${id}-${slugify(title)}.txt`
}

const APP_PREFIX = /^[0-9A-HJKMNP-TV-Z]{26}-/

/** Título para um .txt que chegou sem metadado: o nome do arquivo, legível. */
export function titleFromFileName(fileName: string): string {
  return fileName
    .replace(/\.txt$/i, '')
    .replace(APP_PREFIX, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

/** Indica se o arquivo segue o padrão `<id>-<slug>.txt` do app (e pode ser renomeado por ele). */
export function isAppFileName(id: Id, fileName: string): boolean {
  return fileName.startsWith(`${id}-`) && fileName.endsWith('.txt')
}
