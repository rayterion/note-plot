// Prepara o service worker do celular no build: um id por versão (cache novo a cada publicação) e a
// lista de arquivos a guardar na instalação (o app abre sem internet já na primeira vez).

export interface StampOptions {
  buildId: string
  files: string[]
}

export function stampServiceWorker(source: string, { buildId, files }: StampOptions): string {
  for (const placeholder of ['__BUILD_ID__', '__PRECACHE__']) {
    if (!source.includes(placeholder)) {
      throw new Error(`O service worker não tem o marcador ${placeholder}`)
    }
  }
  return source.replace('__BUILD_ID__', buildId).replace('__PRECACHE__', JSON.stringify(files))
}

/**
 * O que guardar: a raiz e tudo o que o build emitiu, menos o próprio worker, os mapas de código e as
 * fontes em formatos antigos (o KaTeX traz woff2, woff e ttf; o Safari e o Chrome só leem o woff2).
 */
export function precacheList(emitted: string[]): string[] {
  const skip = (file: string) => file === 'sw.js' || /\.(map|woff|ttf)$/.test(file)
  return ['./', ...emitted.filter((file) => !skip(file))]
}
