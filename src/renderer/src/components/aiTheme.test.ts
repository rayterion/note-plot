import { describe, expect, it } from 'vitest'
import { aiTheme } from './aiTheme'

describe('aiTheme', () => {
  it.each([
    ['Claude', 'claude'],
    ['claude-opus-4', 'claude'],
    ['Claude Code', 'claude'],
    ['ChatGPT', 'openai'],
    ['GPT-5', 'openai'],
    ['Codex', 'openai'],
    ['Gemini 2.5', 'gemini'],
    ['Google Gemini', 'gemini'],
    ['GitHub Copilot', 'copilot'],
    ['Grok', 'grok'],
    ['DeepSeek', 'deepseek'],
    ['Mistral', 'mistral'],
    ['Llama 4', 'meta']
  ])('%s has its own colors', (agent, id) => {
    expect(aiTheme(agent).id).toBe(id)
  })

  it('an unknown AI still gets a full theme', () => {
    const theme = aiTheme('Assistente do Fulano')
    expect(theme.id).toBe('default')
    expect(theme.colors).toHaveLength(3)
  })

  it('every theme has three valid colors', () => {
    for (const agent of ['Claude', 'ChatGPT', 'Gemini', 'Copilot', 'Grok', 'x']) {
      for (const color of aiTheme(agent).colors) expect(color).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })
})
