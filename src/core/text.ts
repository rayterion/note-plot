// Regras de texto e nome de arquivo das notas.

import type { Id } from './model'

const SLUG_MAX = 40
const SLUG_FALLBACK = 'nota'

/** Lê qualquer quebra de linha (CRLF, CR, LF) e devolve só LF, sem BOM. */
export function normalizeText(raw: string): string {
  return raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
}

export function titleFromText(text: string): string {
  const line = normalizeText(text)
    .split('\n')
    .find((l) => l.trim() !== '')
  return line?.trim() ?? ''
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

export function appFileName(id: Id, text: string): string {
  return `${id}-${slugify(titleFromText(text))}.txt`
}

/** Indica se o arquivo segue o padrão `<id>-<slug>.txt` do app (e pode ser renomeado por ele). */
export function isAppFileName(id: Id, fileName: string): boolean {
  return fileName.startsWith(`${id}-`) && fileName.endsWith('.txt')
}
