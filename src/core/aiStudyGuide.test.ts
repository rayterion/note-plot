import { describe, expect, it } from 'vitest'
import { createMathChecker } from '../shared/math'
import { AI_OPS } from './aiBridge'
import { textWarnings } from './aiChecks'
import { aiGuide, aiPrompt, promptFor, studyPrompt } from './aiGuide'
import { CARD_TYPES, studyGuide } from './aiStudyGuide'
import { cardSources } from './card'
import { RATING_LABELS } from './model'
import { mathFormulas, parseRich } from './rich'
import { NOTE_COLORS, NOTE_ICONS } from './style'

const HASHTAG = /(?:^|\s)#([\p{L}\p{N}_-]+)/gu
const words = (text: string) => text.split(/\s+/).filter(Boolean).length

/** Os cards de exemplo do guia: título numa linha, texto no bloco de código logo abaixo. */
function exampleCards(guide: string) {
  const found = [
    ...guide.matchAll(/^### (\w+) \(`(\w+)`, `(\w+)`\)\n\nTitle: `(.+)`\n\n```\n([\s\S]*?)\n```/gm)
  ]
  return found.map(([, type, icon, color, title, text]) => ({
    type: type!,
    icon: icon!,
    color: color!,
    title: title!,
    text: text!
  }))
}

describe('studyPrompt', () => {
  const windows = studyPrompt({ folder: 'C:\\NOTES', platform: 'win32', version: '1.2.3' })
  const linux = studyPrompt({ folder: '/home/ana/notas', platform: 'linux', version: '1.2.3' })

  it('says where the open folder is, with paths the AI can use as they are', () => {
    expect(windows).toContain('C:\\NOTES\\.noteplot\\ai\\commands.json')
    expect(windows).toContain('C:\\NOTES\\.noteplot\\ai\\result.json')
    expect(windows).toContain('C:\\NOTES\\.noteplot\\ai\\board.json')
    expect(linux).toContain('/home/ana/notas/.noteplot/ai/commands.json')
    expect(studyPrompt({ folder: 'C:\\', platform: 'win32', version: '1' })).toContain(
      'C:\\.noteplot\\ai\\commands.json'
    )
  })

  it('names the system and the app version, like the notes prompt', () => {
    expect(windows).toContain('Windows')
    expect(linux).toContain('Linux')
    expect(windows).toContain('Note Plot 1.2.3')
  })

  it('makes the study tab and the decks the goal, not the notes', () => {
    expect(linux).toContain('`space: "study"`')
    expect(linux).toMatch(/flashcards/i)
    expect(linux).not.toContain('You are helping the user with their notes')
  })

  it('keeps the rules for starting: access check, no pretending, ask before begin', () => {
    expect(linux).toMatch(/cannot read and write files/i)
    expect(linux).toMatch(/never pretend/i)
    expect(linux).toMatch(/do not send `begin` until they answer/i)
  })

  it('carries the shared protocol once, and the flashcard guide after it', () => {
    const protocol = aiGuide()
    const at = linux.indexOf(protocol)
    expect(at).toBeGreaterThan(0)
    expect(linux.indexOf(protocol, at + 1)).toBe(-1)
    expect(linux.indexOf(studyGuide())).toBeGreaterThan(at)
    expect(linux.endsWith(studyGuide())).toBe(true)
  })

  it('shares the header lines with the notes prompt, word for word', () => {
    const notes = aiPrompt({ folder: '/home/ana/notas', platform: 'linux', version: '1.2.3' })
    const paths = notes.slice(notes.indexOf('Open notes folder:'), notes.indexOf('\n\n', 100))
    expect(linux).toContain(paths)
    const access = /Before anything else[\s\S]*?made\./.exec(notes)![0]
    expect(linux).toContain(access)
  })
})

describe('promptFor', () => {
  const input = { folder: '/n', platform: 'linux', version: '1' }

  it('picks the prompt of the tab', () => {
    expect(promptFor('notes', input)).toBe(aiPrompt(input))
    expect(promptFor('study', input)).toBe(studyPrompt(input))
  })
})

describe('studyGuide', () => {
  const guide = studyGuide()

  it('stays short: it is pasted in a chat every time', () => {
    expect(words(guide)).toBeGreaterThanOrEqual(1200)
    expect(words(guide)).toBeLessThanOrEqual(1800)
  })

  it('has the four card types with real icons and colors and fixed tags', () => {
    expect(CARD_TYPES.map((t) => t.tag)).toEqual(['mapa', 'diagnostico', 'porque', 'gerativo'])
    for (const type of CARD_TYPES) {
      expect(NOTE_ICONS as readonly string[]).toContain(type.icon)
      expect(NOTE_COLORS as readonly string[]).toContain(type.color)
      expect(guide).toContain(`| \`${type.icon}\` | \`${type.color}\` | \`#${type.tag}\` |`)
    }
  })

  it('the map rubric uses the names of the real review buttons', () => {
    expect(guide).toContain(
      `= ${RATING_LABELS[3]}; missed 1 = ${RATING_LABELS[2]}; missed 2 or more = ${RATING_LABELS[1]}.`
    )
    expect(guide).not.toMatch(/De novo|Again/)
  })

  it('teaches the formulas the app renders, not Unicode math', () => {
    expect(guide).toMatch(/KaTeX/)
    expect(guide).toMatch(/`\$\.\.\.\$`/)
    expect(guide).toMatch(/doubled/)
    expect(guide).not.toMatch(/[Σ∫√²ⁿ]/)
  })

  it('tells the AI what the title can hold: one line, short, a formula at most', () => {
    expect(guide).toMatch(/one line/i)
    expect(guide).toMatch(/no line breaks/i)
    expect(guide).toMatch(/120 characters/)
    expect(guide).toContain('`---`')
  })

  it('makes proposing before creating mandatory, and keeps deletion and reviews with the user', () => {
    expect(guide).toMatch(/propose before you create/i)
    expect(guide).toMatch(/never delete without explicit approval/i)
    expect(guide).toMatch(/never answer cards/i)
    expect(guide).toContain('`suspendCard`')
    expect(guide).toContain('`baseHash`')
  })

  it('marks generative cards for the feature to come', () => {
    expect(guide).toContain('#gerativo')
    expect(guide).toMatch(/future/i)
  })

  it('only mentions operations the app accepts', () => {
    const named = [...guide.matchAll(/`([a-z][A-Za-z]+)`/g)].map((m) => m[1]!)
    const ops = named.filter((n) =>
      /^(create|set|arrange|link|suspend|delete|search|begin|end)/.test(n)
    )
    expect(ops.length).toBeGreaterThan(5)
    for (const op of ops) expect(AI_OPS as readonly string[], op).toContain(op)
  })

  it('never asks the AI to write inside .noteplot, and has no absolute path', () => {
    expect(guide).not.toMatch(/\.noteplot/)
    expect(guide).not.toMatch(/[A-Z]:\\|\/home\//)
  })

  it('keeps the rule about the user language', () => {
    expect(guide).toMatch(/in the user's language/i)
  })
})

describe('studyGuide — the chapter 11 example', () => {
  const guide = studyGuide()
  const cards = exampleCards(guide)
  const check = createMathChecker()

  it('has one card of each type, styled as its type', () => {
    expect(cards.map((c) => c.type)).toEqual(['Map', 'Diagnostic', 'Why', 'Generative'])
    cards.forEach((card, i) => {
      expect(card.icon).toBe(CARD_TYPES[i]!.icon)
      expect(card.color).toBe(CARD_TYPES[i]!.color)
    })
  })

  it('every title is one short line', () => {
    for (const card of cards) {
      expect(card.title).not.toContain('\n')
      expect(card.title.length, card.title).toBeLessThanOrEqual(120)
    }
  })

  it('every formula renders, in the titles and in the texts', () => {
    for (const card of cards) {
      for (const source of [card.title, card.text]) {
        const formulas = mathFormulas(source)
        for (const f of formulas) expect(check(f.tex, f.display), f.tex).toBeNull()
        expect(textWarnings('text', source, check)).toEqual([])
      }
    }
    expect(cards.flatMap((c) => mathFormulas(c.text)).length).toBeGreaterThanOrEqual(10)
  })

  it('the text is all back: no --- split, the title is the front', () => {
    for (const card of cards) expect(cardSources(card.text).front).toBeNull()
  })

  it('the last line holds the type tag and the chapter tag, read as tags by the app', () => {
    cards.forEach((card, i) => {
      const last = card.text.split('\n').at(-1)!
      const tags = [...last.matchAll(HASHTAG)].map((m) => m[1])
      expect(tags).toEqual([CARD_TYPES[i]!.tag, 'cap11-series'])
      expect(parseRich(last)[0]).toMatchObject({ t: 'paragraph' })
    })
  })

  it('the steps of the map and the generative card are drawn as numbered lists', () => {
    for (const type of ['Map', 'Generative']) {
      const card = cards.find((c) => c.type === type)!
      const list = parseRich(card.text).find((b) => b.t === 'list')
      expect(list, type).toMatchObject({ ordered: true })
    }
  })

  it('the JSON batch creates the diagnostic card exactly as shown, wired to the map', () => {
    const batches = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map(
      (m) => JSON.parse(m[1]!) as { ops: Record<string, unknown>[] }
    )
    expect(batches.length).toBeGreaterThanOrEqual(1)
    const ops = batches.flatMap((b) => b.ops)
    for (const op of ops) expect(AI_OPS as readonly string[]).toContain(op['op'])
    const diagnostic = cards.find((c) => c.type === 'Diagnostic')!
    const create = ops.find((o) => o['op'] === 'createNote')!
    expect(create).toMatchObject({
      space: 'study',
      title: diagnostic.title,
      text: diagnostic.text,
      icon: diagnostic.icon,
      color: diagnostic.color
    })
    expect(ops.find((o) => o['op'] === 'createBlock')).toMatchObject({ space: 'study' })
    expect(ops.find((o) => o['op'] === 'link')).toMatchObject({ from: create['ref'] })
    expect(ops.map((o) => o['op'])).toContain('arrangeBlock')
  })
})
