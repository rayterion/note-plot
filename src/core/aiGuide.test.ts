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
