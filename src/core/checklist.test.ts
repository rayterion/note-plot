import { describe, expect, it } from 'vitest'
import { checkProgress, checklistLines, parseChecklist, toggleCheck } from './checklist'

describe('parseChecklist', () => {
  it('finds tasks with and without a list dash, checked or not', () => {
    const text = ['[ ] leite', '- [x] pão', '* [X] café', '  + [ ] açúcar'].join('\n')
    expect(parseChecklist(text)).toEqual([
      { line: 0, checked: false, label: 'leite' },
      { line: 1, checked: true, label: 'pão' },
      { line: 2, checked: true, label: 'café' },
      { line: 3, checked: false, label: 'açúcar' }
    ])
  })

  it('ignores brackets that are not a task marker', () => {
    const text = [
      'veja [ ] no meio da linha',
      '[link] texto',
      '[]',
      '[  ] dois espaços',
      '[x]colado',
      '{{var}} [ ]',
      '- item comum'
    ].join('\n')
    expect(parseChecklist(text)).toEqual([])
  })

  it('accepts a task with no label', () => {
    expect(parseChecklist('[ ]\n- [x]')).toEqual([
      { line: 0, checked: false, label: '' },
      { line: 1, checked: true, label: '' }
    ])
  })

  it('remembers the line of each task among ordinary text', () => {
    expect(parseChecklist('Compras\n\n[ ] leite\nobs\n[x] pão').map((i) => i.line)).toEqual([2, 4])
  })

  it('empty text has no tasks', () => {
    expect(parseChecklist('')).toEqual([])
  })
})

describe('checklistLines', () => {
  it('numbers the tasks in order and keeps the other lines as text', () => {
    expect(checklistLines('Hoje\n[ ] a\n\n- [x] b')).toEqual([
      { kind: 'text', text: 'Hoje' },
      { kind: 'check', index: 0, checked: false, label: 'a' },
      { kind: 'text', text: '' },
      { kind: 'check', index: 1, checked: true, label: 'b' }
    ])
  })
})

describe('checkProgress', () => {
  it('counts done and total', () => {
    expect(checkProgress('[x] a\n[ ] b\n[x] c')).toEqual({ done: 2, total: 3 })
  })

  it('is null without tasks, so cards of ordinary notes show nothing', () => {
    expect(checkProgress('só texto')).toBeNull()
    expect(checkProgress('um [link] qualquer')).toBeNull()
    expect(checkProgress('')).toBeNull()
  })
})

describe('toggleCheck', () => {
  const text = 'Compras\n- [ ] leite\n  [x] pão\n[ ] café'

  it('checks an open task, changing only that character', () => {
    expect(toggleCheck(text, 0)).toBe('Compras\n- [x] leite\n  [x] pão\n[ ] café')
  })

  it('unchecks a done task, keeping the indentation', () => {
    expect(toggleCheck(text, 1)).toBe('Compras\n- [ ] leite\n  [ ] pão\n[ ] café')
  })

  it('an uppercase X is unchecked too', () => {
    expect(toggleCheck('[X] feito', 0)).toBe('[ ] feito')
  })

  it('toggling twice gives back the original text', () => {
    expect(toggleCheck(toggleCheck(text, 2)!, 2)).toBe(text)
  })

  it('is null for a task that does not exist (the text changed meanwhile)', () => {
    expect(toggleCheck(text, 3)).toBeNull()
    expect(toggleCheck(text, -1)).toBeNull()
    expect(toggleCheck(text, 1.5)).toBeNull()
    expect(toggleCheck('sem tarefas', 0)).toBeNull()
  })

  it('keeps trailing spaces and a task without label intact', () => {
    expect(toggleCheck('[ ]', 0)).toBe('[x]')
    expect(toggleCheck('[ ] a  ', 0)).toBe('[x] a  ')
  })

  it('leaves a final line break where it was', () => {
    expect(toggleCheck('[ ] a\n', 0)).toBe('[x] a\n')
  })
})
