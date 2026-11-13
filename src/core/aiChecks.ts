// Avisos para a IA sobre o texto que ela acabou de gravar: fórmulas que não renderizam e caracteres
// de controle no lugar de comandos LaTeX. A gravação nunca é recusada: o aviso vai na resposta, e a
// IA corrige sozinha.

import { mathFormulas } from './rich'

/** Diz por que uma fórmula não renderiza; null = renderiza. */
export type MathChecker = (tex: string, display: boolean) => string | null

const MAX_WARNINGS = 6

/** Escapes do JSON que engolem o começo de um comando LaTeX: "\theta" vira TAB + "heta". */
const CONTROLS: { char: string; name: string; escape: string }[] = [
  { char: '\b', name: 'backspace', escape: '\\b' },
  { char: '\f', name: 'form feed', escape: '\\f' },
  { char: '\t', name: 'TAB', escape: '\\t' },
  { char: '\r', name: 'carriage return', escape: '\\r' }
]

/** Depois de uma quebra de linha dentro de uma fórmula, isto é o resto de \neq, \nabla, \nu… */
const AFTER_NEWLINE = /^(eq|abla|u|ot|otin|eg|i|ewline|mid|parallel|leq|geq|subseteq)(?![a-z])/

/** As letras logo depois do caractere: o resto do comando ("heta" de \theta). */
const commandRest = (text: string, at: number) => /^[A-Za-z]{0,12}/.exec(text.slice(at + 1))![0]

/** Avisos de caracteres de controle que quase sempre são uma barra de LaTeX não duplicada no JSON. */
export function controlCharWarnings(where: string, text: string): string[] {
  const warnings: string[] = []
  const add = (name: string, escape: string, at: number) => {
    const rest = commandRest(text, at)
    warnings.push(
      `${where}: found a ${name} character before "${rest}". In JSON a LaTeX backslash must be ` +
        `doubled: write "\\${escape}${rest}" to get ${escape}${rest}. Send the text again.`
    )
  }
  // Dentro de uma fórmula: `$` aberto, ou entre \( \) e \[ \].
  let dollars = 0
  let brackets = 0
  for (let i = 0; i < text.length && warnings.length < MAX_WARNINGS; i++) {
    const ch = text[i]!
    if (ch === '\\') {
      const next = text[i + 1]
      if (next === '(' || next === '[') brackets++
      else if ((next === ')' || next === ']') && brackets > 0) brackets--
      i++
      continue
    }
    if (ch === '$') {
      // "R$ 5" e "US$10" são dinheiro: colado numa letra ou número, o `$` não abre fórmula
      // (a mesma regra de rich.ts). Fechar, qualquer `$` fecha.
      const opening = dollars % 2 === 0
      if (!(opening && /[\p{L}\p{N}]/u.test(text[i - 1] ?? ''))) dollars++
      continue
    }
    const inMath = dollars % 2 === 1 || brackets > 0
    const control = CONTROLS.find((c) => c.char === ch)
    if (control) {
      // Backspace e form feed não aparecem em texto de verdade. TAB e CR aparecem (tabelas, arquivos
      // do Windows): só contam dentro de uma fórmula e colados numa letra.
      const always = control.char === '\b' || control.char === '\f'
      if (always || (inMath && /[A-Za-z]/.test(text[i + 1] ?? '')))
        add(control.name, control.escape, i)
    } else if (ch === '\n' && inMath && AFTER_NEWLINE.test(text.slice(i + 1))) {
      add('line break', '\\n', i)
    }
  }
  return warnings
}

/** Uma linha por fórmula que não renderiza, com o motivo. */
export function mathWarnings(where: string, text: string, check: MathChecker): string[] {
  const warnings: string[] = []
  const seen = new Set<string>()
  for (const { tex, display } of mathFormulas(text)) {
    if (seen.has(tex)) continue
    seen.add(tex)
    const error = check(tex, display)
    if (error === null) continue
    const shown = tex.length > 60 ? `${tex.slice(0, 60)}…` : tex
    warnings.push(
      `${where}: the formula "${shown}" does not render (${error}). Fix it and send again.`
    )
    if (warnings.length === MAX_WARNINGS) break
  }
  return warnings
}

export function textWarnings(where: string, text: string, check?: MathChecker): string[] {
  return [
    ...controlCharWarnings(where, text),
    ...(check ? mathWarnings(where, text, check) : [])
  ].slice(0, MAX_WARNINGS)
}
