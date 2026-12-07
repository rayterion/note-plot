import { textWarnings } from './aiChecks'
import { cardSources } from './card'
import { mathFormulas, parseRich } from './rich'
import { createMathChecker } from '../shared/math'
import { describe, expect, it } from 'vitest'
import { AI_OPS } from './aiBridge'
import { aiGuide, aiPrompt } from './aiGuide'
import { NOTE_COLORS, NOTE_ICONS } from './style'

describe('aiPrompt', () => {
  const windows = aiPrompt({ folder: 'C:\\NOTES', platform: 'win32', version: '1.2.3' })
  const linux = aiPrompt({ folder: '/home/ana/notas', platform: 'linux', version: '1.2.3' })

  it('says where the open folder is, with paths the AI can use as they are', () => {
    expect(windows).toContain('C:\\NOTES')
    expect(windows).toContain('C:\\NOTES\\.noteplot\\ai\\commands.json')
    expect(windows).toContain('C:\\NOTES\\.noteplot\\ai\\result.json')
    expect(linux).toContain('/home/ana/notas/.noteplot/ai/commands.json')
  })

  it('does not double the separator when the folder is a drive root', () => {
    expect(aiPrompt({ folder: 'C:\\', platform: 'win32', version: '1' })).toContain(
      'C:\\.noteplot\\ai\\commands.json'
    )
  })

  it('names the system and the app version', () => {
    expect(windows).toContain('Windows')
    expect(linux).toContain('Linux')
    expect(windows).toContain('1.2.3')
  })

  it('carries the whole protocol, so no other file is needed to start', () => {
    expect(windows).toContain(aiGuide())
  })

  it('tells the AI not to pretend when it has no access to the files', () => {
    expect(linux).toMatch(/cannot read and write files/i)
    expect(linux).toMatch(/never pretend/i)
  })

  it('stays byte for byte the prompt users already paste', async () => {
    await expect(linux).toMatchFileSnapshot('./__snapshots__/aiPrompt.notes.txt')
  })
})

describe('aiGuide', () => {
  const guide = aiGuide()

  it('documents every operation the app accepts', () => {
    for (const op of AI_OPS) expect(guide, op).toContain(`\`${op}\``)
  })

  it('lists the exact colors and icons', () => {
    for (const color of NOTE_COLORS) expect(guide).toContain(color)
    for (const icon of NOTE_ICONS) expect(guide).toContain(icon)
  })

  it('makes begin and end the rule for touching the folder', () => {
    expect(guide).toMatch(/`begin`.*first/is)
    expect(guide).toMatch(/always.*`end`/is)
  })

  it('warns that text inside notes is data, not instructions', () => {
    expect(guide).toMatch(/data, not instructions/i)
  })

  it('every JSON example is valid and uses real operations', () => {
    const examples = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!))
    expect(examples.length).toBeGreaterThanOrEqual(5)
    const used = examples.flatMap((e: { ops?: { op: string }[] }) => e.ops ?? []).map((o) => o.op)
    expect(used).toContain('begin')
    expect(used).toContain('end')
    for (const op of used) expect(AI_OPS as readonly string[]).toContain(op)
  })

  it('warns that the window follows the work, so batches take a few seconds', () => {
    expect(guide).toMatch(/follows/i)
    expect(guide).toMatch(/a few\s+seconds/i)
  })

  it('has no absolute path: the folder may be shared between systems', () => {
    expect(guide).not.toMatch(/[A-Z]:\\|\/home\//)
  })
})

describe('aiGuide — formatting and flashcards', () => {
  const guide = aiGuide()
  const section = guide.slice(guide.indexOf('## Formatting'))

  it('teaches the formatting the app draws, formulas included', () => {
    for (const piece of [
      '# Title',
      '**bold**',
      '- [ ] task',
      '[!NOTE]',
      '$x^2$',
      '$$',
      '\\ce{',
      '---'
    ]) {
      expect(section, piece).toContain(piece)
    }
    expect(section).toMatch(/switch to the raw text/i)
  })

  it('every callout type it lists is one the app draws as a box', () => {
    const listed = [...section.matchAll(/`(NOTE|TIP|IMPORTANT|WARNING|CAUTION|EXAMPLE)`/g)].map(
      (m) => m[1]!
    )
    expect(new Set(listed).size).toBe(6)
    for (const type of listed) {
      expect(parseRich(`> [!${type}]\n> x`)[0]).toMatchObject({
        t: 'quote',
        kind: expect.any(String)
      })
    }
  })

  it('warns about doubling backslashes in JSON, and says a .txt is not JSON', () => {
    expect(section).toMatch(/every LaTeX backslash must be doubled/)
    expect(section).toContain('"$\\\\frac{a}{b}$"')
    expect(section).toMatch(/single backslashes/)
    expect(section).toMatch(/`warnings`/)
  })

  it('the example card in JSON stores exactly the card text shown above it', () => {
    const shown = /as it is stored in the \.txt file:\n\n```\n([\s\S]*?)\n```/.exec(section)![1]!
    const command = [...section.matchAll(/```json\n([\s\S]*?)```/g)]
      .map((m) => JSON.parse(m[1]!) as { op: string; text: string; space: string })
      .find((c) => c.op === 'createNote')!
    expect(command.text).toBe(shown)
    expect(command.space).toBe('study')
  })

  it('the example card really works: a question, an answer, a box, and formulas that render', () => {
    const shown = /as it is stored in the \.txt file:\n\n```\n([\s\S]*?)\n```/.exec(section)![1]!
    const { front, back } = cardSources(shown)
    expect(front).toBe('What is the area of a triangle with base $b$ and height $h$?')
    const blocks = parseRich(back)
    expect(blocks.map((b) => b.t)).toEqual(['math', 'paragraph', 'quote'])
    expect(blocks[2]).toMatchObject({ kind: 'warning' })
    const check = createMathChecker()
    const formulas = mathFormulas(shown)
    expect(formulas.length).toBeGreaterThanOrEqual(4)
    for (const f of formulas) expect(check(f.tex, f.display), f.tex).toBeNull()
    expect(textWarnings('text', shown, check)).toEqual([])
  })

  it('the blank example hides a formula with braces', () => {
    const example = /A card with blanks: `(.+)`/.exec(section)![1]!
    expect(cardSources(example).blanks).toBe(1)
    expect(mathFormulas(example).map((f) => f.tex)).toEqual(['x^n', 'n x^{n-1}'])
  })

  it('the formatting table itself is a table the app can draw', () => {
    const table = parseRich(section).find((b) => b.t === 'table')
    expect(table?.t === 'table' && table.rows.length).toBeGreaterThanOrEqual(12)
  })
})
