import { checkProgress } from './checklist'
import { contentHash } from './hash'
import { beforeEach, describe, expect, it } from 'vitest'
import type { BoardSnapshot, NoteView } from './board'
import type { Area, Block, Link } from './model'
import { createSearch } from './search'
import type { InkLevel } from './ink'
import type { StudyBadge } from './studyService'
import { NaiveTextIndex } from './testing/memory'

const now = new Date(2026, 10, 3, 12)

function note(id: string, text: string, over: Partial<NoteView> = {}): NoteView {
  return {
    id,
    fileName: `${id}.txt`,
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: new Date(2026, 0, 1).toISOString(),
    updatedAt: new Date(2026, 10, 1).toISOString(),
    text,
    title: text.split('\n')[0]!,
    hash: contentHash(text),
    words: text.split(/\s+/).filter(Boolean).length,
    checks: checkProgress(text),
    color: null,
    icon: null,
    highlightDate: null,
    space: 'notes',
    ...over
  }
}

const casa: Block = { id: 'BCASA', name: 'Casa', position: { x: 0, y: 0 }, color: '#000' }
const trabalho: Block = { id: 'BTRAB', name: 'Trabalho', position: { x: 0, y: 0 }, color: '#000' }

let index: NaiveTextIndex
let snapshot: BoardSnapshot

beforeEach(() => {
  index = new NaiveTextIndex()
  snapshot = {
    blocks: [casa, trabalho],
    links: [{ id: 'L1', fromNoteId: 'N1', toNoteId: 'N3' } satisfies Link],
    areas: [],
    notes: [
      note('N1', 'Trocar lâmpada\nda cozinha #urgente', { categoryIds: ['BCASA'] }),
      note('N2', 'Relatório mensal\nentregar sexta', {
        categoryIds: ['BTRAB'],
        tags: ['urgente'],
        updatedAt: new Date(2026, 10, 3, 9).toISOString()
      }),
      note('N3', 'Conta de luz\npagar até dia 10 #casa', {
        updatedAt: new Date(2026, 9, 15).toISOString()
      })
    ]
  }
})

const ids = (input: string) =>
  createSearch(index)
    .query(input, snapshot, now)
    .results.map((r) => r.noteId)

describe('text search', () => {
  it('returns nothing for an empty query', () => {
    expect(createSearch(index).query('  ', snapshot, now)).toEqual({
      results: [],
      matches: [],
      total: 0,
      warnings: []
    })
  })

  it('finds notes by title or body, best first', () => {
    snapshot.notes.push(note('N4', 'Outra coisa\nfalar da lampada'))
    expect(ids('lampada')).toEqual(['N1', 'N4'])
  })

  it('returns title, snippet with highlight and category name', () => {
    const [r] = createSearch(index).query('cozinha', snapshot, now).results
    expect(r).toMatchObject({ noteId: 'N1', title: 'Trocar lâmpada', categoryName: 'Casa' })
    const [s, e] = r!.snippetHighlights[0]!
    expect(r!.snippet.slice(s, e)).toBe('cozinha')
  })

  it('highlights the match in the title too', () => {
    const [r] = createSearch(index).query('lampada', snapshot, now).results
    const [s, e] = r!.titleHighlights[0]!
    expect(r!.title.slice(s, e)).toBe('lâmpada')
  })

  it('a note in two blocks shows both names', () => {
    snapshot.notes[0] = { ...snapshot.notes[0]!, categoryIds: ['BCASA', 'BTRAB'] }
    const r = createSearch(index).query('lâmpada', snapshot, now).results[0]!
    expect(r.categoryName).toBe('Casa, Trabalho')
  })

  it('a note without category has a null category name', () => {
    expect(createSearch(index).query('luz', snapshot, now).results[0]!.categoryName).toBeNull()
  })
})

describe('filters', () => {
  it('cat: matches the block name, ignoring case and accents', () => {
    expect(ids('cat:CASA')).toEqual(['N1'])
    expect(ids('cat:trab')).toEqual(['N2'])
  })

  it('cat:nenhuma finds notes without category', () => {
    expect(ids('cat:nenhuma')).toEqual(['N3'])
  })

  it('several cat: filters mean either category', () => {
    expect(ids('cat:casa cat:trabalho').sort()).toEqual(['N1', 'N2'])
  })

  it('a note in two blocks is found by either of them, and not as uncategorized', () => {
    snapshot.notes[0] = { ...snapshot.notes[0]!, categoryIds: ['BCASA', 'BTRAB'] }
    expect(ids('cat:casa')).toEqual(['N1'])
    expect(ids('cat:trab').sort()).toEqual(['N1', 'N2'])
    expect(ids('cat:nenhuma')).toEqual(['N3'])
  })

  it('a note whose only block is gone counts as uncategorized', () => {
    snapshot.notes[0] = { ...snapshot.notes[0]!, categoryIds: ['SUMIU'] }
    expect(ids('cat:nenhuma').sort()).toEqual(['N1', 'N3'])
  })

  it('tag: uses metadata tags and #hashtags in the text', () => {
    expect(ids('tag:urgente').sort()).toEqual(['N1', 'N2'])
    expect(ids('tag:casa')).toEqual(['N3'])
  })

  it('several tag: filters must all match', () => {
    snapshot.notes[1] = { ...snapshot.notes[1]!, tags: ['urgente', 'chefe'] }
    expect(ids('tag:urgente tag:chefe')).toEqual(['N2'])
  })

  it('tag: needs the whole tag, not a prefix', () => {
    expect(ids('tag:urg')).toEqual([])
  })

  it('ligada: finds notes linked to a note with that title', () => {
    expect(ids('ligada:conta')).toEqual(['N1'])
    expect(ids('ligada:lampada')).toEqual(['N3'])
  })

  it('ligada:sim and ligada:não', () => {
    expect(ids('ligada:sim').sort()).toEqual(['N1', 'N3'])
    expect(ids('ligada:não')).toEqual(['N2'])
    expect(ids('ligada:nao')).toEqual(['N2'])
  })

  it('data: filters by last modification', () => {
    expect(ids('data:hoje')).toEqual(['N2'])
    expect(ids('data:2026-10')).toEqual(['N3'])
    expect(ids('data:>=2026-11').sort()).toEqual(['N1', 'N2'])
  })

  it('filters only: newest first', () => {
    expect(ids('data:2026')).toEqual(['N2', 'N1', 'N3'])
  })

  it('text and filters together', () => {
    expect(ids('tag:urgente sexta')).toEqual(['N2'])
    expect(ids('cat:casa sexta')).toEqual([])
  })

  it('passes parser warnings along', () => {
    expect(createSearch(index).query('data:amanhã', snapshot, now).warnings).toHaveLength(1)
  })
})

describe('sync', () => {
  it('indexes every note once and skips unchanged ones', () => {
    const search = createSearch(index)
    search.query('x', snapshot, now)
    search.query('y', snapshot, now)
    expect(index.upserts.sort()).toEqual(['N1', 'N2', 'N3'])
  })

  it('reindexes an edited note', () => {
    const search = createSearch(index)
    search.query('x', snapshot, now)
    snapshot.notes[0] = { ...snapshot.notes[0]!, text: 'Agora fala de janelas', title: 'Agora' }

    expect(search.query('janelas', snapshot, now).results.map((r) => r.noteId)).toEqual(['N1'])
  })

  it('drops removed notes from the index', () => {
    const search = createSearch(index)
    search.query('x', snapshot, now)
    snapshot.notes = snapshot.notes.filter((n) => n.id !== 'N3')

    expect(search.query('luz', snapshot, now).results).toEqual([])
    expect(index.removals).toEqual(['N3'])
  })
})

describe('semantic hits', () => {
  const search = (input: string, hits: { id: string; score: number }[]) =>
    createSearch(index).query(input, snapshot, now, hits)

  it('come after the text matches, marked as semantic', () => {
    const { results } = search('cozinha', [{ id: 'N3', score: 0.9 }])
    expect(results.map((r) => [r.noteId, r.match])).toEqual([
      ['N1', 'text'],
      ['N3', 'semantic']
    ])
  })

  it('a note found by both appears once, as a text match', () => {
    const { results } = search('cozinha', [{ id: 'N1', score: 0.9 }])
    expect(results.map((r) => [r.noteId, r.match])).toEqual([['N1', 'text']])
  })

  it('show the start of the note as snippet', () => {
    const [r] = search('iluminação', [{ id: 'N3', score: 0.9 }]).results
    expect(r).toMatchObject({
      noteId: 'N3',
      snippet: 'Conta de luz pagar até dia 10 #casa',
      snippetHighlights: []
    })
  })

  it('are filtered like any result', () => {
    const { results } = search('cat:trabalho iluminação', [
      { id: 'N1', score: 0.9 },
      { id: 'N2', score: 0.8 }
    ])
    expect(results.map((r) => r.noteId)).toEqual(['N2'])
  })

  it('are ignored for notes that no longer exist', () => {
    expect(search('iluminação', [{ id: 'SUMIU', score: 0.9 }]).results).toEqual([])
  })

  it('are not used when there is no free text', () => {
    const { results } = search('cat:casa', [{ id: 'N2', score: 0.9 }])
    expect(results.map((r) => r.noteId)).toEqual(['N1'])
  })
})

describe('large result sets', () => {
  it('details only the top results but reports every match for the canvas', () => {
    snapshot.notes = Array.from({ length: 120 }, (_, i) => note(`M${i}`, `Lâmpada ${i}\ncorpo`))

    const response = createSearch(index).query('lampada', snapshot, now)

    expect(response.results).toHaveLength(50)
    expect(response.total).toBe(120)
    expect(response.matches).toHaveLength(120)
    expect(response.matches[0]).toEqual({ noteId: response.results[0]!.noteId, match: 'text' })
  })

  it('matches carry the match kind, including meaning-only ones', () => {
    const response = createSearch(index).query('cozinha', snapshot, now, [{ id: 'N3', score: 0.9 }])
    expect(response.matches).toEqual([
      { noteId: 'N1', match: 'text' },
      { noteId: 'N3', match: 'semantic' }
    ])
  })
})

describe('filters cor: and icone:', () => {
  beforeEach(() => {
    snapshot.notes[0] = { ...snapshot.notes[0]!, color: 'azul', icon: 'prompt' }
    snapshot.notes[1] = { ...snapshot.notes[1]!, color: 'verde', icon: null }
  })

  it('cor: matches the color name', () => {
    expect(ids('cor:azul')).toEqual(['N1'])
    expect(ids('cor:verde')).toEqual(['N2'])
  })

  it('icone: matches the icon name, also written with accent', () => {
    expect(ids('icone:prompt')).toEqual(['N1'])
    expect(ids('ícone:prompt')).toEqual(['N1'])
  })

  it('cor:nenhuma finds notes without color', () => {
    expect(ids('cor:nenhuma')).toEqual(['N3'])
  })
})

describe('title lives in the metadata', () => {
  it('finds a note by a title that is not in its text', () => {
    snapshot.notes.push(note('N9', 'só o corpo', { title: 'Agenda do dentista' }))
    expect(ids('dentista')).toEqual(['N9'])
  })

  it('renaming a note (title only) is picked up by the index', () => {
    const search = createSearch(index)
    snapshot.notes.push(note('N9', 'corpo', { title: 'Antigo' }))
    search.query('x', snapshot, now)
    snapshot.notes[3] = { ...snapshot.notes[3]!, title: 'Renomeado' }

    expect(search.query('renomeado', snapshot, now).results.map((r) => r.noteId)).toEqual(['N9'])
  })
})

describe('spaces and study filters', () => {
  const badge = (status: StudyBadge['status'], over: Partial<StudyBadge> = {}): StudyBadge => ({
    status,
    phase: status === 'new' ? 'new' : 'review',
    due: now.toISOString(),
    overdueDays: 0,
    changed: false,
    nextIn: null,
    ...over
  })

  beforeEach(() => {
    snapshot.notes.push(
      note('S1', 'Mitose\nfases da divisão', { title: 'Mitose', space: 'study' }),
      note('S2', 'Meiose\ndivisão reducional', { title: 'Meiose', space: 'study' }),
      note('S3', 'Ciclo de Krebs\nmitocôndria', { title: 'Ciclo de Krebs', space: 'study' })
    )
  })

  const badges: Record<string, StudyBadge> = {}
  const inks: Record<string, InkLevel> = {}
  const query = (input: string, space?: 'notes' | 'study') =>
    createSearch(index)
      .query(input, snapshot, now, [], {
        space,
        studyOf: (id) => badges[id] ?? null,
        inkOf: (id) => inks[id] ?? null
      })
      .results.map((r) => r.noteId)

  it('searches only the given space', () => {
    expect(query('divisao', 'study').sort()).toEqual(['S1', 'S2'])
    expect(query('divisao', 'notes')).toEqual([])
  })

  it('espaço:todos searches both spaces; espaço:notas/estudos picks one', () => {
    expect(query('espaço:todos', 'notes')).toHaveLength(6)
    expect(query('espaco:estudos', 'notes').sort()).toEqual(['S1', 'S2', 'S3'])
    expect(query('espaço:notas', 'study')).toHaveLength(3)
  })

  it('estado: filters by the card state', () => {
    badges.S1 = badge('new')
    badges.S2 = badge('suspended')
    badges.S3 = badge('due', { phase: 'learning' })
    expect(query('estado:novo', 'study')).toEqual(['S1'])
    expect(query('estado:pausado', 'study')).toEqual(['S2'])
    expect(query('estado:aprendendo', 'study')).toEqual(['S3'])
  })

  describe('memoria:', () => {
    beforeEach(() => {
      inks.S1 = 0
      inks.S2 = 1
      inks.S3 = 4
    })

    it('finds the cards at that level', () => {
      expect(query('memoria:apagada', 'study')).toEqual(['S1'])
      expect(query('memoria:firme', 'study')).toEqual(['S3'])
    })

    it('several levels mean any of them', () => {
      expect(query('memoria:apagada memoria:fraca', 'study').sort()).toEqual(['S1', 'S2'])
    })

    it('combines with text', () => {
      expect(query('memoria:fraca memoria:apagada mitose', 'study')).toEqual(['S1'])
    })

    it('notes without ink (Notas, new, paused) never match', () => {
      expect(
        query(
          'espaço:todos memoria:apagada memoria:fraca memoria:desbotando memoria:boa memoria:firme',
          'notes'
        ).sort()
      ).toEqual(['S1', 'S2', 'S3'])
    })

    it('without the ink function nothing matches, and nothing breaks', () => {
      const results = createSearch(index)
        .query('memoria:fraca', snapshot, now, [], { space: 'study' })
        .results.map((r) => r.noteId)
      expect(results).toEqual([])
    })
  })

  it('vence: hoje (includes overdue), atrasada, 7d', () => {
    const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString()
    badges.S1 = badge('overdue', { due: inDays(-3), overdueDays: 3 })
    badges.S2 = badge('due', { due: inDays(0) })
    badges.S3 = badge('scheduled', { due: inDays(5) })
    expect(query('vence:hoje', 'study').sort()).toEqual(['S1', 'S2'])
    expect(query('vence:atrasada', 'study')).toEqual(['S1'])
    expect(query('vence:7d', 'study').sort()).toEqual(['S1', 'S2', 'S3'])
  })
})

describe('filter tarefas: (checklists)', () => {
  const all: BoardSnapshot = {
    notes: [
      note('aberta', 'Compras\n[ ] leite\n[x] pão'),
      note('feita', 'Mala\n[x] passaporte'),
      note('comum', 'Sem lista nenhuma'),
      note('tag', 'Outra\n[ ] pendente', { tags: ['casa'] })
    ],
    blocks: [],
    links: [],
    areas: []
  }
  const ids = (query: string) =>
    createSearch(new NaiveTextIndex())
      .query(query, all, now)
      .matches.map((m) => m.noteId)
      .sort()

  it('abertas: notes with at least one task still to do', () => {
    expect(ids('tarefas:abertas')).toEqual(['aberta', 'tag'])
  })

  it('feitas: notes whose tasks are all done', () => {
    expect(ids('tarefas:feitas')).toEqual(['feita'])
  })

  it('sim and não: has a checklist or not', () => {
    expect(ids('tarefas:sim')).toEqual(['aberta', 'feita', 'tag'])
    expect(ids('tarefas:não')).toEqual(['comum'])
  })

  it('combines with text and with other filters', () => {
    expect(ids('tarefas:abertas compras')).toEqual(['aberta'])
    expect(ids('tarefas:abertas tag:casa')).toEqual(['tag'])
  })

  it('several values mean any of them', () => {
    expect(ids('tarefas:feitas tarefas:nao')).toEqual(['comum', 'feita'])
  })
})

describe('filter tag: with tags from the metadata', () => {
  const all: BoardSnapshot = {
    notes: [
      note('meta', 'Sem hashtag no texto', { tags: ['Revisão', 'casa'] }),
      note('texto', 'Com #revisao no texto'),
      note('nada', 'Nenhuma')
    ],
    blocks: [],
    links: [],
    areas: []
  }
  const ids = (query: string) =>
    createSearch(new NaiveTextIndex())
      .query(query, all, now)
      .matches.map((m) => m.noteId)
      .sort()

  it('finds a tag set in the panel and a hashtag in the text alike, ignoring accents', () => {
    expect(ids('tag:revisao')).toEqual(['meta', 'texto'])
    expect(ids('tag:REVISÃO')).toEqual(['meta', 'texto'])
  })

  it('several tag: filters must all match', () => {
    expect(ids('tag:revisao tag:casa')).toEqual(['meta'])
  })
})

describe('filter area: (where the note is on the canvas)', () => {
  const area = (id: string, name: string, x: number, y: number, w: number, h: number): Area => ({
    id,
    name,
    rect: { x, y, w, h },
    color: '#7fb4ec',
    space: 'notes'
  })
  const board: BoardSnapshot = {
    notes: [
      note('dentro', 'Mitose', { position: { x: 100, y: 100 } }),
      note('aninhada', 'Meiose', { position: { x: 1300, y: 1300 } }),
      note('fora', 'Receita', { position: { x: 9000, y: 9000 } }),
      note('estudos', 'Card', { position: { x: 100, y: 100 }, space: 'study' })
    ],
    blocks: [],
    links: [],
    areas: [
      area('A', 'Biologia', 0, 0, 2000, 2000),
      area('B', 'Genética Básica', 1000, 1000, 800, 800)
    ]
  }
  const ids = (query: string) =>
    createSearch(new NaiveTextIndex())
      .query(query, board, now, [], { space: 'notes' })
      .matches.map((m) => m.noteId)
      .sort()

  it('finds the notes inside an area, including the ones in areas inside it', () => {
    expect(ids('area:biologia')).toEqual(['aninhada', 'dentro'])
  })

  it('matches part of the name, ignoring case and accents', () => {
    expect(ids('area:genetica')).toEqual(['aninhada'])
    expect(ids('area:"genética bás"')).toEqual(['aninhada'])
  })

  it('area:nenhuma finds notes outside every area', () => {
    expect(ids('area:nenhuma')).toEqual(['fora'])
  })

  it('several area: filters mean either area', () => {
    expect(ids('area:genetica area:nenhuma')).toEqual(['aninhada', 'fora'])
  })

  it('an area of the other tab never matches', () => {
    expect(ids('area:biologia espaco:estudos')).toEqual([])
  })

  it('combines with text', () => {
    expect(ids('area:biologia meiose')).toEqual(['aninhada'])
  })
})
