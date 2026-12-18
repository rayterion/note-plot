// Cifra de texto com uma frase-senha (WebCrypto: PBKDF2-SHA256 + AES-256-GCM).
//
// Serve para o servidor de sincronização do celular guardar só texto cifrado: as notas nunca saem do
// computador em claro. Roda igual no Node (app) e no Safari (celular), sem dependência externa.
//
// Formato, uma linha só: `np1$<iterações>$<sal>$<iv>$<cifrado>` (base64url). O cabeçalho entra como
// dado autenticado do GCM, então mexer nas iterações também é detectado.

const MAGIC = 'np1'
const ITERATIONS = 600_000
/** Teto aceito ao abrir: um texto adulterado não pode pedir uma derivação de horas. */
const MAX_ITERATIONS = 2_000_000
const SALT_BYTES = 16
const IV_BYTES = 12

export class SealError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SealError'
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new SealError('Texto cifrado inválido')
  const padded = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

// Sem anotar o retorno: o tipo CryptoKey só existe com a lib DOM, e este arquivo roda também no Node.
async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const subtle = globalThis.crypto.subtle
  const material = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

function header(iterations: number, salt: string, iv: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`${MAGIC}$${iterations}$${salt}$${iv}`)
}

export async function seal(text: string, passphrase: string): Promise<string> {
  if (passphrase === '') throw new SealError('A frase-senha não pode ser vazia')
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(SALT_BYTES)))
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(IV_BYTES)))
  const key = await deriveKey(passphrase, salt, ITERATIONS)
  const saltText = toBase64Url(salt)
  const ivText = toBase64Url(iv)
  const cipher = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: header(ITERATIONS, saltText, ivText) },
    key,
    new TextEncoder().encode(text)
  )
  return `${MAGIC}$${ITERATIONS}$${saltText}$${ivText}$${toBase64Url(new Uint8Array(cipher))}`
}

/** Abre um texto cifrado por `seal`. Frase errada ou texto alterado viram `SealError`. */
export async function open(sealed: string, passphrase: string): Promise<string> {
  const parts = sealed.split('$')
  const [magic, iterationsText, saltText, ivText, cipherText] = parts
  if (
    parts.length !== 5 ||
    magic !== MAGIC ||
    iterationsText === undefined ||
    saltText === undefined ||
    ivText === undefined ||
    cipherText === undefined
  ) {
    throw new SealError('Texto cifrado inválido')
  }
  const iterations = Number(iterationsText)
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) {
    throw new SealError('Texto cifrado inválido')
  }
  try {
    const salt = fromBase64Url(saltText)
    const iv = fromBase64Url(ivText)
    if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES) {
      throw new SealError('Texto cifrado inválido')
    }
    const key = await deriveKey(passphrase, salt, iterations)
    const plain = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: header(iterations, saltText, ivText) },
      key,
      fromBase64Url(cipherText)
    )
    return new TextDecoder().decode(plain)
  } catch (error) {
    if (error instanceof SealError) throw error
    throw new SealError('Frase-senha errada ou texto alterado')
  }
}
