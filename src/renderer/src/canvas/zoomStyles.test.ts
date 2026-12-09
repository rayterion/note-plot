import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AREA_COLORS } from '../../../core/areas'
import { STACK_EM } from './labels'

// O que cada nível de zoom mostra é decidido pelo CSS (o canvas só troca data-tier): lê de lá.
const css = readFileSync(join(__dirname, '../styles.css'), 'utf8')

/** O CSS com os espaços normalizados: o prettier quebra seletores longos em várias linhas. */
const flat = css.replace(/\s+/g, ' ')

/** Corpo de uma regra cujo seletor é exatamente este. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const body = flat.match(new RegExp(`(?:^|[}/]\\s*|,\\s*)${escaped}\\s*(?:,[^{]*)?{([^}]*)}`))?.[1]
  if (body === undefined) throw new Error(`sem regra para ${selector}`)
  return body
}

const token = (name: string) => css.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))![1]!
const pct = (name: string) => Number(css.match(new RegExp(`${name}:\\s*([\\d.]+)%`))![1])
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const mix = (a: number[], b: number[], p: number) =>
  a.map((v, i) => v * (p / 100) + b[i]! * (1 - p / 100))

function luminance(c: number[]): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('areas let the canvas through', () => {
  it('the area node ignores the mouse, so panning and selecting work inside it', () => {
    expect(rule('.react-flow__node.np-area')).toMatch(/pointer-events:\s*none/)
  })

  it('but the tab, the big name and the resize handles take it', () => {
    for (const s of ['.area-tab', '.area-label', '.area-resize-handle', '.area-resize-line']) {
      expect(rule(s)).toMatch(/pointer-events:\s*all/)
    }
  })
})

describe('what each zoom tier shows', () => {
  it('map tier: the title gives way to the big glyph', () => {
    expect(rule(".canvas[data-tier='map'] .note-card.far .far-title")).toMatch(/display:\s*none/)
    expect(rule(".canvas[data-tier='map'] .note-card.far .far-glyph")).toMatch(/display:\s*flex/)
    expect(rule('.far-glyph')).toMatch(/display:\s*none/)
  })

  it('the big area name: inside the collapsed area up close; above the notes on the map tier', () => {
    expect(rule('.area-label')).toMatch(/display:\s*none/)
    expect(rule('.area-card.collapsed .area-label')).toMatch(/display:\s*flex/)
    // No mapa o nome sai do nó (que fica embaixo das notas) e vai para uma camada por cima.
    expect(rule(".canvas[data-tier='map'] .area-card .area-label")).toMatch(/display:\s*none/)
    expect(rule('.area-map-label')).toMatch(/pointer-events:\s*all/)
  })

  it('the area tabs live in a layer above the notes and wires, below the toolbar and controls', () => {
    const layer = rule('.area-overlay')
    // O React Flow desenha os nós em z-index 4 e os painéis (barra, controles, minimapa) em 5.
    expect(layer).toMatch(/z-index:\s*4\b/)
    expect(layer).toMatch(/pointer-events:\s*none/)
    expect(rule('.area-tab')).toMatch(/position:\s*absolute/)
    expect(css).not.toMatch(/\.area-tab\s*{[^}]*transform:\s*scale/)
  })

  it('block labels that would collide climb by --stack, one STACK_EM step each', () => {
    const body = rule('.np-far-label')
    expect(body).toMatch(new RegExp(`calc\\(var\\(--stack, 0\\) \\* -${STACK_EM}em\\)`))
  })

  it('block names float when far or map, and hide when culled', () => {
    expect(rule('.np-far-label')).toMatch(/display:\s*none/)
    expect(rule(".canvas[data-tier='far'] .np-far-label")).toMatch(/display:\s*block/)
    expect(rule('.np-far-label[data-hidden]')).toMatch(/display:\s*none/)
  })

  it('landmarks only on the map tier, for open, found or highlighted notes', () => {
    expect(rule('.np-landmark')).toMatch(/display:\s*none/)
    expect(css).toMatch(
      /\.canvas\[data-tier='map'\] \.np-node:is\(\.open, \[data-match\], \[data-highlighted\]\) \.np-landmark/
    )
  })

  it('map tier: notes in a block or an area hide, so only the names and loose notes remain', () => {
    const hide = rule(
      ".canvas[data-tier='map'] .react-flow__node.np-attached:not(:has(.np-node:is(.open, [data-match], [data-highlighted])))"
    )
    // visibility (não display): o nó mantém o tamanho medido e não pega o mouse.
    // !important: o React Flow põe visibility: visible inline em cada nó medido.
    expect(hide).toMatch(/visibility:\s*hidden\s*!important/)
    expect(
      rule(".canvas[data-tier='map'] .react-flow__edge.edge-note-block:not(.selected)")
    ).toMatch(/display:\s*none/)
  })

  it('only on the map tier: from a bit closer the attached notes are back', () => {
    expect(css).not.toMatch(/data-tier='far'\][^{]*np-attached/)
    expect(flat).not.toMatch(/(?<!data-tier='map'\] )\.react-flow__node\.np-attached/)
  })

  it('note-to-note wires disappear on the map tier unless selected', () => {
    expect(
      rule(".canvas[data-tier='map'] .react-flow__edge.edge-note-note:not(.selected)")
    ).toMatch(/display:\s*none/)
  })

  it('labels keep their size on screen through --np-label', () => {
    expect(rule('.np-far-label')).toMatch(/var\(--np-label/)
    expect(rule('.np-landmark')).toMatch(/var\(--np-label/)
    expect(rule('.area-label')).toMatch(/var\(--np-label/)
    // A camada dos nomes de área fica fora do canvas com zoom: tamanho em px de tela, sem --np-label.
    expect(rule('.area-map-label')).not.toMatch(/--np-label/)
    expect(rule('.area-map-label')).toMatch(/font-size:\s*28px/)
  })
})

describe('the block tint only shows when the preference is on', () => {
  it('is scoped to data-inherit-colors and never beats a note color', () => {
    expect(css).toMatch(
      /\.canvas\[data-inherit-colors\] \.note-card\.far\[data-tint\]:not\(\[data-color\]\)\s*{[^}]*var\(--note-tint\)/
    )
    expect(css).not.toMatch(/(?<!\[data-inherit-colors\] )\.note-card\.far\[data-tint\]\s*{/)
  })
})

describe('area colors stay readable', () => {
  const paper = rgb(token('--paper'))
  const bg = rgb(token('--bg'))
  const ink = rgb(token('--ink'))

  it('the tab text (ink) on every preset tab background', () => {
    const tab = pct('--area-tab-mix')
    for (const c of AREA_COLORS) {
      expect(contrast(ink, mix(rgb(c.hex), paper, tab)), c.name).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('the big name (large text) on every preset area fill', () => {
    const fill = pct('--area-fill')
    const label = pct('--area-label-mix')
    for (const c of AREA_COLORS) {
      const text = mix(rgb(c.hex), ink, label)
      const behind = mix(rgb(c.hex), bg, fill)
      expect(contrast(text, behind), c.name).toBeGreaterThanOrEqual(3)
    }
  })
})
