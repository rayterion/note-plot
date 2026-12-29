// Tema da janela (decisão 72): claro, escuro ("noite") ou o do sistema. Preferência desta máquina.

export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

export const isTheme = (v: unknown): v is Theme =>
  typeof v === 'string' && (THEMES as readonly string[]).includes(v)

export const themeOf = (v: unknown): Theme => (isTheme(v) ? v : 'system')

export const nextTheme = (theme: Theme): Theme =>
  THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!

/**
 * Cor da janela antes da primeira pintura: sem ela, abrir o app no escuro piscaria em branco.
 * Iguais ao --bg de styles/tokens.css (conferido em themeStyles.test.ts).
 */
export const WINDOW_BACKGROUND = { light: '#f5f5fa', dark: '#1c1a20' } as const
