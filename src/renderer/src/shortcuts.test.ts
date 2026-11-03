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
    ['?', { shift: true }, 'help']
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
