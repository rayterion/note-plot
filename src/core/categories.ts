// Categorias de uma nota no disco. Uma nota pode estar em vários blocos (`categoryIds`);
// `categoryId` continua gravado com a primeira, para versões antigas do app lerem a pasta.

import type { Id } from './model'

export interface CategoryFields {
  categoryId: Id | null
  categoryIds?: Id[]
}

/** Categorias da nota, sem repetição, na ordem em que foram dadas. */
export function categoryIdsOf({ categoryId, categoryIds }: CategoryFields): Id[] {
  // Só versões novas gravam a lista, sempre com categoryId = a primeira. Se não bate, uma versão
  // antiga mexeu só em categoryId depois: ela vale.
  if (categoryIds && (categoryIds[0] ?? null) === categoryId) return [...new Set(categoryIds)]
  return categoryId === null ? [] : [categoryId]
}

/** O que se grava no metadado para estas categorias. */
export function categoryFields(ids: readonly Id[]): Required<CategoryFields> {
  return { categoryId: ids[0] ?? null, categoryIds: [...ids] }
}
