import { describe, expect, it } from 'vitest'
import { fillTemplate, findTemplateVars } from './template'

describe('findTemplateVars', () => {
  it('finds each {{name}} once, in order of appearance', () => {
    expect(findTemplateVars('Olá {{nome}}, revise {{arquivo}}. Obrigado, {{nome}}!')).toEqual([
      'nome',
      'arquivo'
    ])
  })

  it('ignores spaces inside the braces', () => {
    expect(findTemplateVars('{{ linguagem }} e {{linguagem}}')).toEqual(['linguagem'])
  })

  it('accepts accents, digits, spaces, dots, dashes and underscores in names', () => {
    expect(findTemplateVars('{{código fonte}} {{v2}} {{a.b}} {{x-y}} {{snake_case}}')).toEqual([
      'código fonte',
      'v2',
      'a.b',
      'x-y',
      'snake_case'
    ])
  })

  it('no variables in plain text, empty braces or broken braces', () => {
    expect(findTemplateVars('texto comum')).toEqual([])
    expect(findTemplateVars('{{}} {{   }} {nome} {{nome} {{ a\nb }}')).toEqual([])
  })

  it('code with braces (JSON, templates of other tools) is not mistaken for variables', () => {
    expect(findTemplateVars('{"a": {"b": 1}}')).toEqual([])
    expect(findTemplateVars('{{{triplo}}}')).toEqual(['triplo'])
  })

  it('stays bounded on huge texts', () => {
    const text = 'palavra {{x}} '.repeat(50_000)
    const t0 = performance.now()
    expect(findTemplateVars(text)).toEqual(['x'])
    expect(performance.now() - t0).toBeLessThan(500)
  })
})

describe('fillTemplate', () => {
  it('replaces every occurrence, with or without spaces', () => {
    expect(fillTemplate('Olá {{nome}} / {{ nome }}', { nome: 'Ana' })).toBe('Olá Ana / Ana')
  })

  it('a variable without a value stays as it was', () => {
    expect(fillTemplate('{{a}} {{b}}', { a: '1' })).toBe('1 {{b}}')
  })

  it('values are inserted literally ($ and braces are not special)', () => {
    expect(fillTemplate('{{v}}', { v: '$& $1 {{v}}' })).toBe('$& $1 {{v}}')
  })

  it('multi-line values keep their line breaks', () => {
    expect(fillTemplate('Código:\n{{código}}\nfim', { código: 'a\nb' })).toBe('Código:\na\nb\nfim')
  })

  it('an empty value is allowed (removes the placeholder)', () => {
    expect(fillTemplate('[{{x}}]', { x: '' })).toBe('[]')
  })
})
