import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AREA_COLORS } from '../../../core/areas'
import { NOTE_COLORS } from '../../../core/style'
import { WINDOW_BACKGROUND } from '../../../core/theme'
import { NOTE_COLOR_CSS } from '../style'
import { APPEARANCES, VARS, color, contrast, mix, percent, rgb } from './testing'

const NIGHTS = APPEARANCES.filter((a) => a !== 'light')
/** Cores que core/board.ts dá aos blocos novos. */
const BLOCK_COLORS = ['#f6c344', '#7bc47f', '#6aa9e9', '#e98a6a', '#b38be0', '#e0679b']

describe.each(APPEARANCES)('readable text: %s', (theme) => {
  const paper = color(theme, '--paper')
  const ink = color(theme, '--ink')

  it('body, secondary and muted text on every surface', () => {
    for (const surface of ['--bg', '--paper', '--raised', '--sunken']) {
      const behind = color(theme, surface)
      expect(contrast(ink, behind), surface).toBeGreaterThanOrEqual(6)
      for (const text of ['--soft', '--muted']) {
        expect(contrast(color(theme, text), behind), `${text} ${surface}`).toBeGreaterThanOrEqual(
          4.4
        )
      }
    }
    expect(contrast(ink, paper)).toBeGreaterThanOrEqual(7)
  })

  it('colored text on cards, and text on the main button', () => {
    for (const name of ['--accent', '--accent-ink', '--danger', '--warn', '--ok', '--accent-2']) {
      expect(contrast(color(theme, name), paper), name).toBeGreaterThanOrEqual(4.5)
    }
    for (const name of ['--accent', '--accent-2', '--danger']) {
      const text = color(theme, '--on-accent')
      expect(contrast(text, color(theme, name)), name).toBeGreaterThanOrEqual(4.5)
    }
    expect(
      contrast(color(theme, '--highlight-ink'), color(theme, '--highlight-soft'))
    ).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color(theme, '--toast-ink'), color(theme, '--toast'))).toBeGreaterThanOrEqual(
      4.5
    )
  })

  it('the title on every note and block color, close up and from afar', () => {
    for (const c of NOTE_COLORS) {
      for (const fill of ['--fill-card', '--fill-far', '--fill-map']) {
        const behind = mix(color(theme, `--c-${c}`), paper, percent(theme, fill))
        expect(contrast(ink, behind), `${c} ${fill}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    for (const hex of [...BLOCK_COLORS, ...AREA_COLORS.map((a) => a.hex)]) {
      const behind = mix(rgb(hex), paper, percent(theme, '--fill-block'))
      expect(contrast(ink, behind), hex).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('the review answers and the chosen section, also under the mouse', () => {
    const raised = color(theme, '--raised')
    for (const c of ['vermelho', 'laranja', 'verde', 'azul']) {
      for (const tint of [13, 18]) {
        const behind = mix(color(theme, `--c-${c}`), raised, tint)
        expect(contrast(ink, behind), `${c} ${tint}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    const chip = mix(color(theme, '--accent'), paper, 14)
    expect(contrast(color(theme, '--accent-ink'), chip)).toBeGreaterThanOrEqual(4.5)
  })

  it('has every note color', () => {
    for (const c of NOTE_COLORS) {
      expect(NOTE_COLOR_CSS[c]).toBe(`var(--c-${c})`)
      expect(VARS[theme][`--c-${c}`]).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})

describe('night: easy on the eyes', () => {
  it.each(NIGHTS)('text on cards never gets harsh: %s', (theme) => {
    expect(contrast(color(theme, '--ink'), color(theme, '--paper'))).toBeLessThanOrEqual(10)
  })

  it.each(NIGHTS)('nothing is pure black or pure white: %s', (theme) => {
    const hexes = Object.values(VARS[theme]).filter((v) => /^#[0-9a-f]{6}$/.test(v))
    expect(hexes).not.toContain('#000000')
    expect(hexes).not.toContain('#ffffff')
  })

  it.each(NIGHTS)('the text is warm (less blue than red): %s', (theme) => {
    for (const name of ['--ink', '--soft', '--muted']) {
      const [r, , b] = color(theme, name)
      expect(r!, name).toBeGreaterThan(b!)
    }
  })

  it('each comfort step is brighter than the one before', () => {
    const [soft, medium, strong] = NIGHTS.map((t) =>
      contrast(color(t, '--ink'), color(t, '--paper'))
    )
    expect(soft).toBeLessThan(medium!)
    expect(medium).toBeLessThan(strong!)
  })
})

it('the window opens in the background color of the theme', () => {
  expect(VARS.light['--bg']).toBe(WINDOW_BACKGROUND.light)
  expect(VARS['night medium']['--bg']).toBe(WINDOW_BACKGROUND.dark)
})

it('colors live in tokens.css: the other sheets only use them', () => {
  for (const file of readdirSync(__dirname).filter((f) => f.endsWith('.css'))) {
    if (file === 'tokens.css') continue
    const source = readFileSync(join(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    // Máscaras usam preto só como "opaco".
    const loose = (source.match(/#[0-9a-f]{3,8}\b/gi) ?? []).filter((h) => h !== '#000')
    expect(loose, file).toEqual([])
  }
})
