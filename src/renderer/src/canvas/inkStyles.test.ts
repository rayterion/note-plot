import { describe, expect, it } from 'vitest'
import { APPEARANCES, color, contrast, css, mix } from '../styles/testing'

// O contraste da tinta é uma regra do plano, e quem manda nas cores é o CSS: lê de lá.

function level(n: number) {
  const block = css.match(new RegExp(`\\.np-node\\[data-ink='${n}'\\]\\s*{([^}]*)}`))?.[1]
  if (!block) throw new Error(`nível ${n} sem regra no CSS`)
  const num = (name: string) => Number(block.match(new RegExp(`${name}:\\s*([\\d.]+)`))![1])
  return { fade: num('--fade'), soft: num('--fade-soft') }
}

describe.each(APPEARANCES)('ink colors: %s', (theme) => {
  const paper = color(theme, '--paper')
  const ink = color(theme, '--ink')
  const body = color(theme, '--soft')

  it.each([0, 1, 2, 3])('level %i keeps at least 3:1 on paper', (n) => {
    const { fade, soft } = level(n)
    expect(contrast(mix(ink, paper, fade), paper)).toBeGreaterThanOrEqual(3)
    expect(contrast(mix(body, paper, soft), paper)).toBeGreaterThanOrEqual(3)
  })

  it('each level is visibly lighter than the one above', () => {
    for (const n of [0, 1, 2]) {
      expect(level(n).fade).toBeLessThan(level(n + 1).fade)
      expect(level(n).soft).toBeLessThan(level(n + 1).soft)
    }
  })

  it('secondary text never stands out more than the title at the same level', () => {
    for (const n of [0, 1, 2, 3]) {
      const title = contrast(mix(ink, paper, level(n).fade), paper)
      expect(contrast(mix(body, paper, level(n).soft), paper)).toBeLessThanOrEqual(title)
    }
  })

  it('does not fade with opacity or filter: threads would show through the paper', () => {
    const rules = css.match(/\.np-node\[data-ink[^{]*{[^}]*}/g) ?? []
    expect(rules.length).toBeGreaterThan(0)
    for (const rule of rules) expect(rule).not.toMatch(/\b(opacity|filter):/)
  })
})
