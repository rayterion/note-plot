import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// O contraste da tinta é uma regra do plano, e quem manda nas cores é o CSS: lê de lá.
const css = readFileSync(join(__dirname, '../styles.css'), 'utf8')

const token = (name: string) => css.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))![1]!
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const mix = (a: number[], b: number[], pct: number) =>
  a.map((v, i) => v * (pct / 100) + b[i]! * (1 - pct / 100))

function luminance(c: number[]): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

function level(n: number) {
  const block = css.match(new RegExp(`\\.np-node\\[data-ink='${n}'\\]\\s*{([^}]*)}`))?.[1]
  if (!block) throw new Error(`nível ${n} sem regra no CSS`)
  const num = (name: string) => Number(block.match(new RegExp(`${name}:\\s*([\\d.]+)`))![1])
  return { fade: num('--fade'), soft: num('--fade-soft') }
}

const paper = rgb(token('--paper'))
const ink = rgb(token('--ink'))
const body = rgb('#555555')

describe('ink colors', () => {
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

  it('secondary text never gets darker than the title at the same level', () => {
    for (const n of [0, 1, 2, 3]) {
      const title = luminance(mix(ink, paper, level(n).fade))
      expect(luminance(mix(body, paper, level(n).soft))).toBeGreaterThanOrEqual(title)
    }
  })

  it('does not fade with opacity or filter: threads would show through the paper', () => {
    const rules = css.match(/\.np-node\[data-ink[^{]*{[^}]*}/g) ?? []
    expect(rules.length).toBeGreaterThan(0)
    for (const rule of rules) expect(rule).not.toMatch(/\b(opacity|filter):/)
  })
})
