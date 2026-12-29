// Lê as cores direto das folhas de estilo, por tema e nível de conforto, para os testes de contraste.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8')

export const css = readdirSync(__dirname)
  .filter((f) => f.endsWith('.css') && f !== 'index.css')
  .map(read)
  .join('\n')

export const APPEARANCES = ['light', 'night soft', 'night medium', 'night strong'] as const
export type Appearance = (typeof APPEARANCES)[number]

type Vars = Record<string, string>

function varsOf(block: string): Vars {
  return Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()])
  )
}

const tokens = read('tokens.css')
const [lightPart = '', rest = ''] = tokens.split('@media (prefers-color-scheme: dark)')
const block = (source: string, selector: string) => {
  const at = source.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`sem ${selector} em tokens.css`)
  return varsOf(source.slice(at, source.indexOf('}', at)))
}
const light = block(lightPart, ':root')
const night = { ...light, ...block(rest, ':root') }

export const VARS: Record<Appearance, Vars> = {
  light,
  'night medium': night,
  'night soft': { ...night, ...block(rest, ":root[data-comfort='soft']") },
  'night strong': { ...night, ...block(rest, ":root[data-comfort='strong']") }
}

export type Rgb = number[]
export const rgb = (hex: string): Rgb => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`não é #rrggbb: ${hex}`)
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
}
export const color = (theme: Appearance, name: string): Rgb => rgb(VARS[theme][name] ?? '')
export const percent = (theme: Appearance, name: string): number => parseFloat(VARS[theme][name]!)

/** color-mix(in srgb, a pct%, b) */
export const mix = (a: Rgb, b: Rgb, pct: number): Rgb =>
  a.map((v, i) => v * (pct / 100) + b[i]! * (1 - pct / 100))

export function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}
