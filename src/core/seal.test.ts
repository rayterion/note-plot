import { describe, expect, it } from 'vitest'
import { SealError, open, seal } from './seal'

const SECRET = 'cérebro de elefante'

describe('seal / open', () => {
  it('round-trips text, including accents, emoji, formulas and long bodies', async () => {
    for (const text of [
      '',
      'olá',
      'Pergunta?\n---\nResposta com $\\frac{a}{b}$ e {{c1::lacuna}} 🧠',
      'x'.repeat(200_000)
    ]) {
      const sealed = await seal(text, SECRET)
      expect(await open(sealed, SECRET)).toBe(text)
    }
  })

  it('never contains the plaintext and is a single line safe for JSON and headers', async () => {
    const sealed = await seal('segredo do João', SECRET)

    expect(sealed).not.toContain('segredo')
    expect(sealed).toMatch(/^[A-Za-z0-9_$.-]+$/)
  })

  it('uses a fresh salt and iv each time: the same text seals to different outputs', async () => {
    const a = await seal('igual', SECRET)
    const b = await seal('igual', SECRET)

    expect(a).not.toBe(b)
    expect(await open(a, SECRET)).toBe('igual')
    expect(await open(b, SECRET)).toBe('igual')
  })

  it('a wrong passphrase fails with SealError, never with garbage text', async () => {
    const sealed = await seal('privado', SECRET)

    await expect(open(sealed, 'outra frase')).rejects.toBeInstanceOf(SealError)
    await expect(open(sealed, '')).rejects.toBeInstanceOf(SealError)
  })

  it('detects tampering with the ciphertext', async () => {
    const sealed = await seal('privado', SECRET)
    const parts = sealed.split('$')
    const last = parts[parts.length - 1] as string
    parts[parts.length - 1] = (last[0] === 'A' ? 'B' : 'A') + last.slice(1)

    await expect(open(parts.join('$'), SECRET)).rejects.toBeInstanceOf(SealError)
  })

  it('detects tampering with the header (the iteration count is authenticated)', async () => {
    const sealed = await seal('privado', SECRET)
    const parts = sealed.split('$')
    parts[1] = String(Number(parts[1]) + 1)

    await expect(open(parts.join('$'), SECRET)).rejects.toBeInstanceOf(SealError)
  })

  it('rejects malformed input and absurd iteration counts without hanging', async () => {
    for (const bad of ['', 'abc', 'np1$1$a$b', 'zz1$600000$AA$AA$AA', 'np1$999999999$AA$AA$AA']) {
      await expect(open(bad, SECRET)).rejects.toBeInstanceOf(SealError)
    }
  })

  it('an empty passphrase cannot seal', async () => {
    await expect(seal('x', '')).rejects.toBeInstanceOf(SealError)
  })
})
