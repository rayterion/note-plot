// Servidor de atualizações de mentira (testes de integração e e2e): publica um latest.yml e o
// instalador, como faria uma release no GitHub, mas em 127.0.0.1.

import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface TestRelease {
  version: string
  /** Conteúdo do "instalador". */
  installer: Buffer
  /** Hash anunciado no latest.yml; por padrão, o do instalador (troque para simular arquivo corrompido). */
  sha512?: string
  /** Nome publicado; por padrão, um instalador NSIS (`Note-Plot-Setup-<versão>.exe`). */
  fileName?: string
}

export interface TestUpdateServer {
  url: string
  /** Caminhos pedidos, na ordem. */
  requests: string[]
  close(): Promise<void>
}

export const sha512 = (data: Buffer): string => createHash('sha512').update(data).digest('base64')

export function latestYml(release: TestRelease, fileName: string): string {
  const hash = release.sha512 ?? sha512(release.installer)
  return [
    `version: ${release.version}`,
    'files:',
    `  - url: ${fileName}`,
    `    sha512: ${hash}`,
    `    size: ${release.installer.length}`,
    `path: ${fileName}`,
    `sha512: ${hash}`,
    `releaseDate: '2026-11-03T12:00:00.000Z'`,
    ''
  ].join('\n')
}

/** Sem `release`, o servidor responde 404 a tudo (release ainda não publicada). Porta 0 = qualquer livre. */
export async function startUpdateServer(
  release: TestRelease | null,
  port = 0
): Promise<TestUpdateServer> {
  const fileName = release ? (release.fileName ?? `Note-Plot-Setup-${release.version}.exe`) : ''
  const requests: string[] = []
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!)
    requests.push(path)
    // latest.yml no Windows; latest-linux.yml quando o teste roda no Linux.
    if (release && /^\/latest(-linux)?\.yml$/.test(path)) {
      res.writeHead(200, { 'content-type': 'text/yaml' })
      res.end(latestYml(release, fileName))
    } else if (release && path === `/${fileName}`) {
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': release.installer.length
      })
      res.end(release.installer)
    } else {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${address.port}/`,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      })
  }
}
