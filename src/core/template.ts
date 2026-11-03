// Variáveis em templates de prompt: `{{nome}}` no texto, preenchidas numa caixa antes de copiar.
// O .txt nunca muda: o texto preenchido vai só para a área de transferência.

// Nome: letras, números, espaço, ponto, hífen e sublinhado (sem quebra de linha), com espaços em volta.
const VAR = /\{\{[ \t]*([\p{L}\p{N}_.-](?:[\p{L}\p{N}_. -]*[\p{L}\p{N}_.-])?)[ \t]*\}\}/gu

export function findTemplateVars(text: string): string[] {
  const names = new Set<string>()
  for (const m of text.matchAll(VAR)) names.add(m[1]!)
  return [...names]
}

export function fillTemplate(text: string, values: Record<string, string>): string {
  return text.replace(VAR, (whole, name: string) =>
    Object.hasOwn(values, name) ? values[name]! : whole
  )
}
