// Fórmulas LaTeX: o único arquivo do app que conhece o KaTeX. A janela usa para desenhar; o processo
// principal, para dizer à IA quais fórmulas não renderizam.

import katex from 'katex'
// Química: \ce{H2O} e \pu{…}.
import 'katex/contrib/mhchem'

export type MathResult = { ok: true; html: string } | { ok: false; error: string }

export interface MathRenderer {
  render(tex: string, display: boolean): MathResult
}

const CACHE_MAX = 800

/**
 * Renderiza com travas: sem `\href`/`\includegraphics` (trust), sem expansão infinita de macros e sem
 * tamanhos absurdos. Uma fórmula inválida vira erro com a mensagem, nunca uma exceção.
 */
export function createKatexRenderer(): MathRenderer {
  // As mesmas fórmulas se repetem (cartão, painel, revisão): cada uma é montada uma vez.
  const cache = new Map<string, MathResult>()
  return {
    render(tex, display) {
      const key = `${display ? 'D' : 'I'}${tex}`
      const cached = cache.get(key)
      if (cached) return cached
      let result: MathResult
      try {
        const html = katex.renderToString(tex, {
          displayMode: display,
          throwOnError: true,
          trust: false,
          strict: 'ignore',
          maxSize: 20,
          maxExpand: 500,
          output: 'htmlAndMathml'
        })
        result = { ok: true, html }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        result = { ok: false, error: message.replace(/^KaTeX parse error:\s*/, '') }
      }
      if (cache.size >= CACHE_MAX) cache.clear()
      cache.set(key, result)
      return result
    }
  }
}

/** Mensagem de erro de uma fórmula; null se ela renderiza. */
export function createMathChecker(renderer: MathRenderer = createKatexRenderer()) {
  return (tex: string, display: boolean): string | null => {
    const result = renderer.render(tex, display)
    return result.ok ? null : result.error
  }
}
