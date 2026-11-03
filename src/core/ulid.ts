// ULID: 48 bits de tempo + 80 bits aleatórios em base32 de Crockford. Ordenável e seguro em nome de arquivo.

import type { Id } from './model'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function createUlid(
  now: () => number = Date.now,
  random: () => number = Math.random
): () => Id {
  return () => {
    let time = now()
    let timePart = ''
    for (let i = 0; i < 10; i++) {
      timePart = ALPHABET[time % 32] + timePart
      time = Math.floor(time / 32)
    }
    let randomPart = ''
    for (let i = 0; i < 16; i++) {
      randomPart += ALPHABET[Math.floor(random() * 32)]
    }
    return timePart + randomPart
  }
}
