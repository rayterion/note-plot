// Texto de erro para a janela: o Electron embrulha as falhas do processo principal em inglês técnico.

const ELECTRON_PREFIX = /^Error invoking remote method '[^']+': (?:\w*Error: )?/

const READ_ONLY =
  'A pasta de notas está somente leitura neste sistema, então a mudança não foi salva. ' +
  'Em disco NTFS usado também pelo Windows, isso costuma acontecer quando o Windows não foi ' +
  'desligado por completo (Inicialização Rápida): desligue-o por completo e reinicie o Linux.'

export function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (/\bEROFS\b/.test(text)) return READ_ONLY
  return text.replace(ELECTRON_PREFIX, '')
}
