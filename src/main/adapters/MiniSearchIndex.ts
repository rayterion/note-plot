import MiniSearch from 'minisearch'
import { fold } from '../../core/fold'
import type { Id } from '../../core/model'
import type { IndexedDoc, TextHit, TextIndex } from '../../core/ports'

/** Índice em memória: sem acento/caixa, prefixo (busca a cada tecla), fuzzy e título com peso maior. */
export class MiniSearchIndex implements TextIndex {
  private readonly mini = new MiniSearch<IndexedDoc>({
    fields: ['title', 'body'],
    processTerm: (term) => fold(term) || null,
    searchOptions: {
      boost: { title: 2 },
      prefix: true,
      fuzzy: 0.2,
      combineWith: 'AND'
    }
  })

  upsert(doc: IndexedDoc): void {
    if (this.mini.has(doc.id)) this.mini.replace(doc)
    else this.mini.add(doc)
  }

  remove(id: Id): void {
    if (this.mini.has(id)) this.mini.discard(id)
  }

  search(text: string): TextHit[] {
    return this.mini.search(text).map((r) => ({ id: r.id as Id, score: r.score, terms: r.terms }))
  }
}
