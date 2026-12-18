import type { EngineError } from '../engine/engine'

/** O que dizer ao usuário em cada falha, e o que ele pode fazer. */
export function explainError({ kind, message }: EngineError): string {
  switch (kind) {
    case 'auth':
      return 'O servidor recusou o token. Confira se é o mesmo do computador.'
    case 'network':
      return 'Sem conexão com o servidor. O que você estudar fica guardado e é enviado depois.'
    case 'server':
      return 'O servidor deu erro. Tente de novo daqui a pouco.'
    case 'passphrase':
      return 'A frase-senha não abre o baralho. Use a mesma que está no computador.'
    case 'bad-response':
      return 'Esse endereço não parece ser o servidor de sincronização.'
    default:
      return message
  }
}

export const plural = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`
