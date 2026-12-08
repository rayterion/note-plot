// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { SHORTCUTS, matchShortcut } from './shortcuts'

function key(
  k: string,
  mods: { ctrl?: boolean; shift?: boolean; meta?: boolean } = {},
  target?: Element
) {
  const event = new KeyboardEvent('keydown', {
    key: k,
    ctrlKey: mods.ctrl,
    shiftKey: mods.shift,
    metaKey: mods.meta
  })
  Object.defineProperty(event, 'target', { value: target ?? document.body })
  return event
}

describe('matchShortcut', () => {
  it.each([
    ['n', { ctrl: true }, 'newNote'],
    ['b', { ctrl: true }, 'newBlock'],
    ['0', { ctrl: true }, 'fitView'],
    ['o', { ctrl: true }, 'openFolder'],
    ['F1', {}, 'help'],
    ['?', { shift: true }, 'help'],
    ['C', { ctrl: true, shift: true }, 'copyNote'],
    ['Escape', {}, 'closePanel']
  ] as const)('%s → %s', (k, mods, action) => {
    expect(matchShortcut(key(k, mods))).toBe(action)
  })

  it('accepts Cmd on macOS-style keyboards', () => {
    expect(matchShortcut(key('n', { meta: true }))).toBe('newNote')
  })

  it('ignores upper-case letters from Caps Lock', () => {
    expect(matchShortcut(key('N', { ctrl: true }))).toBe('newNote')
  })

  it('does not fire while typing in a field, except to open a folder', () => {
    const textarea = document.createElement('textarea')
    expect(matchShortcut(key('n', { ctrl: true }, textarea))).toBeNull()
    expect(matchShortcut(key('?', { shift: true }, textarea))).toBeNull()
    expect(matchShortcut(key('o', { ctrl: true }, textarea))).toBe('openFolder')
  })

  it('Ctrl+Shift+C also works while typing in the editor', () => {
    const textarea = document.createElement('textarea')
    expect(matchShortcut(key('C', { ctrl: true, shift: true }, textarea))).toBe('copyNote')
  })

  it('Escape does not close the panel while typing (it leaves the field instead)', () => {
    const input = document.createElement('input')
    expect(matchShortcut(key('Escape', {}, input))).toBeNull()
  })

  it('Escape inside the CodeMirror editor is left to the editor', () => {
    // Estrutura real do CodeMirror: .cm-editor > .cm-content (contenteditable)
    const editor = document.createElement('div')
    editor.className = 'cm-editor'
    const content = document.createElement('div')
    content.className = 'cm-content'
    editor.append(content)
    document.body.append(editor)
    expect(matchShortcut(key('Escape', {}, content))).toBeNull()
    editor.remove()
  })

  it('ignores plain keys', () => {
    expect(matchShortcut(key('n'))).toBeNull()
  })
})

describe('SHORTCUTS', () => {
  it('documents every action, including the search shortcut', () => {
    const actions = SHORTCUTS.map((s) => s.description)
    expect(actions.length).toBeGreaterThanOrEqual(8)
    expect(SHORTCUTS.map((s) => s.keys).join(' ')).toMatch(/Ctrl\+K/)
  })
})

describe('SHORTCUTS — tinta da memória', () => {
  it('documents the box selection, which also reviews the due cards in Estudos', () => {
    const entry = SHORTCUTS.find((s) => s.keys === 'Shift+arrastar')
    expect(entry?.description).toMatch(/selecionar/i)
    expect(entry?.description).toMatch(/vencidos/i)
  })
})

describe('Ctrl+D duplicates', () => {
  it('matches outside the text', () => {
    expect(matchShortcut(key('d', { ctrl: true }))).toBe('duplicateNote')
    expect(matchShortcut(key('D', { meta: true }))).toBe('duplicateNote')
  })

  it('is left to the editor while typing (there it selects the next occurrence)', () => {
    const input = document.createElement('input')
    expect(matchShortcut(key('d', { ctrl: true }, input))).toBeNull()
    const editor = document.createElement('div')
    editor.className = 'cm-editor'
    const line = editor.appendChild(document.createElement('div'))
    expect(matchShortcut(key('d', { ctrl: true }, line))).toBeNull()
  })

  it('does not fire with Shift or without Ctrl', () => {
    expect(matchShortcut(key('d', { ctrl: true, shift: true }))).toBeNull()
    expect(matchShortcut(key('d'))).toBeNull()
  })

  it('is in the help, with the other new gestures', () => {
    const keys = SHORTCUTS.map((s) => s.keys)
    expect(keys).toContain('Ctrl+D')
    expect(keys).toContain('Clique na caixinha do cartão')
    expect(keys).toContain('Organizar (várias vezes)')
    expect(SHORTCUTS.find((s) => s.keys === 'Shift+arrastar')?.description).toMatch(/excluir/)
  })
})

describe('Ctrl+G groups the selection into an area', () => {
  it('matches outside the text', () => {
    expect(matchShortcut(key('g', { ctrl: true }))).toBe('groupArea')
    expect(matchShortcut(key('G', { meta: true }))).toBe('groupArea')
  })

  it('is left alone while typing, and needs Ctrl without Shift', () => {
    expect(matchShortcut(key('g', { ctrl: true }, document.createElement('input')))).toBeNull()
    expect(matchShortcut(key('g', { ctrl: true, shift: true }))).toBeNull()
    expect(matchShortcut(key('g'))).toBeNull()
  })

  it('is in the help, with how areas work', () => {
    expect(SHORTCUTS.find((s) => s.action === 'groupArea')?.keys).toBe('Ctrl+G')
    expect(SHORTCUTS.some((s) => /aba da área/i.test(s.keys) && /Mover/.test(s.description))).toBe(
      true
    )
  })
})
