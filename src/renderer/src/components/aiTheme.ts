// Cores do modo IA: cada assistente ganha as suas. O nome vem da própria IA, então é só uma pista;
// quem não está aqui fica com o tema padrão.

export interface AiTheme {
  id: string
  colors: readonly [string, string, string]
}

const THEMES: readonly (AiTheme & { match: RegExp })[] = [
  { id: 'claude', match: /claude|anthropic/i, colors: ['#d97757', '#f4b08f', '#b8502f'] },
  { id: 'gemini', match: /gemini|google/i, colors: ['#4285f4', '#9b72cb', '#d96570'] },
  { id: 'copilot', match: /copilot|microsoft/i, colors: ['#2870ea', '#7f5af0', '#18c5c5'] },
  { id: 'openai', match: /gpt|openai|codex/i, colors: ['#10a37f', '#6fe7c5', '#0b7a5f'] },
  { id: 'grok', match: /grok|xai/i, colors: ['#e7e9ee', '#9aa3b2', '#5f6b7a'] },
  { id: 'deepseek', match: /deepseek/i, colors: ['#4d6bfe', '#86a0ff', '#2f49c9'] },
  { id: 'mistral', match: /mistral/i, colors: ['#ff7000', '#ffb366', '#d13800'] },
  { id: 'meta', match: /llama|meta/i, colors: ['#0668e1', '#a033ff', '#ff5c87'] }
]

const DEFAULT_THEME: AiTheme = { id: 'default', colors: ['#22d3ee', '#818cf8', '#e879f9'] }

export function aiTheme(agent: string): AiTheme {
  return THEMES.find((t) => t.match.test(agent)) ?? DEFAULT_THEME
}
