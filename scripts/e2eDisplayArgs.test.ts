import { describe, expect, it } from 'vitest'
import { e2eDisplayArgs } from './e2eDisplayArgs'

const flagOf = (args: string[], name: string) => args.find((a) => a.startsWith(`--${name}=`))

describe('e2eDisplayArgs', () => {
  it('esconde a janela no Linux por padrão', () => {
    const args = e2eDisplayArgs('linux', {})
    expect(flagOf(args, 'ozone-platform')).toBe('--ozone-platform=headless')
  })

  it('sempre define o tamanho da tela virtual: sem ele a janela nasce com 1×1 e nada recebe clique', () => {
    const size = flagOf(e2eDisplayArgs('linux', {}), 'ozone-override-screen-size')
    expect(size).toMatch(/^--ozone-override-screen-size=\d+,\d+$/)
    const [width, height] = size!.split('=')[1]!.split(',').map(Number)
    // O app abre em 1280×800; a tela precisa caber a janela inteira.
    expect(width).toBeGreaterThanOrEqual(1280)
    expect(height).toBeGreaterThanOrEqual(800)
  })

  it('NOTE_PLOT_E2E_HEADED=1 volta às janelas de verdade', () => {
    expect(e2eDisplayArgs('linux', { NOTE_PLOT_E2E_HEADED: '1' })).toEqual([])
  })

  it.each(['', '0', 'false'])('NOTE_PLOT_E2E_HEADED=%j não muda o padrão', (value) => {
    expect(e2eDisplayArgs('linux', { NOTE_PLOT_E2E_HEADED: value })).not.toEqual([])
  })

  it.each(['win32', 'darwin'] as const)('não passa as flags em %s, onde elas não existem', (os) => {
    expect(e2eDisplayArgs(os, {})).toEqual([])
  })
})
