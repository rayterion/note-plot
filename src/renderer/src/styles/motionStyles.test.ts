import { describe, expect, it } from 'vitest'
import { css } from './testing'

/** Corpo de todas as regras (e keyframes) cujo seletor contém `selector`. */
function rules(selector: string): string {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.includes(selector))
    .map((m) => m[2]!)
    .join('\n')
}
function keyframes(name: string): string {
  const at = css.indexOf(`@keyframes ${name} {`)
  expect(at, `sem @keyframes ${name}`).toBeGreaterThan(-1)
  return css.slice(at, css.indexOf('\n}', at))
}
const properties = (body: string) =>
  [...body.matchAll(/^\s+([\w-]+):/gm)].map((m) => m[1]).filter((p) => !p?.startsWith('--'))

describe('motion on the canvas stays cheap', () => {
  it('a new note blooms with transform and opacity only, on the inner card', () => {
    expect(rules('.np-node[data-new] .note-card')).toContain('np-bloom')
    for (const p of properties(keyframes('np-bloom'))) {
      expect(['transform', 'opacity', 'from', 'to']).toContain(p)
    }
  })

  it('never animates the React Flow node itself: it owns that transform', () => {
    expect(rules('.react-flow__node')).not.toMatch(/animation:/)
  })

  it('no blur on nodes', () => {
    for (const s of ['.note-card', '.block-card', '.area-card']) {
      expect(rules(s)).not.toMatch(/blur\(/)
    }
  })

  it('a new wire draws itself from end to end', () => {
    expect(rules('.np-draw')).toContain('np-draw')
    expect(keyframes('np-draw')).toContain('stroke-dashoffset')
  })
})

it('a selected wire between notes gets thicker, and nothing else', () => {
  const body = rules('.edge-note-note.selected')
  expect(body).toContain('stroke-width')
  expect(body).not.toMatch(/position|padding|background/)
})

it('wire rules never paint the wide invisible path that catches the mouse', () => {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const loose = [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
    (m) => /edge-note-(note|block)[^,]* path/.test(m[1]!) && /stroke/.test(m[2]!)
  )
  expect(loose.map((m) => m[1]!.trim())).toEqual([])
})
