import { basename } from 'node:path'

/** Garante que o nome é um arquivo direto da pasta, sem subir ou descer diretórios. */
export function assertPlainFileName(name: string): void {
  if (!name || name === '.' || name === '..' || basename(name) !== name || name.includes('\\')) {
    throw new Error(`Nome de arquivo inválido: ${name}`)
  }
}
