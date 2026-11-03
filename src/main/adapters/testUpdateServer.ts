// Servidor de atualizações de mentira (testes de integração e e2e): publica um latest.yml e o
// instalador, como faria uma release no GitHub, mas em 127.0.0.1.

import { createHash } from 'node:crypto'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface TestRelease {
  version: string
  /** Conteúdo do "instalador". */
  installer: Buffer
  /** Hash anunciado no latest.yml; por padrão, o do instalador (troque para simular arquivo corrompido). */
  sha512?: string
  /** Nome publicado; por padrão, um instalador NSIS (`Note-Plot-Setup-<versão>.exe`). */
  fileName?: string
  /** latest*.yml pronto (ex.: o gerado pelo electron-builder); por padrão, montado a partir dos campos. */
  yml?: string
}

export interface TestUpdateServer {
  url: string
  /** Caminhos pedidos, na ordem. */
  requests: string[]
  /** Pedidos com intervalo (`Range`) atendidos com 206: o download diferencial. */
  rangeRequests: number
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

/** Responde a um intervalo único (`bytes=a-b`), como o GitHub; é o que o download diferencial pede. */
function sendFile(data: Buffer, range: string | undefined, res: ServerResponse): boolean {
  const match = range ? /^bytes=(\d+)-(\d*)$/.exec(range) : null
  if (!match) {
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': data.length,
      'accept-ranges': 'bytes'
    })
    res.end(data)
    return false
  }
  const start = Number(match[1])
  const end = match[2] ? Math.min(Number(match[2]), data.length - 1) : data.length - 1
  if (start >= data.length || start > end) {
    res.writeHead(416, { 'content-range': `bytes */${data.length}` })
    res.end()
    return false
  }
  res.writeHead(206, {
    'content-type': 'application/octet-stream',
    'content-length': end - start + 1,
    'content-range': `bytes ${start}-${end}/${data.length}`,
    'accept-ranges': 'bytes'
  })
  res.end(data.subarray(start, end + 1))
  return true
}

/** Sem `release`, o servidor responde 404 a tudo (release ainda não publicada). Porta 0 = qualquer livre. */
export async function startUpdateServer(
  release: TestRelease | null,
  port = 0
): Promise<TestUpdateServer> {
  const fileName = release ? (release.fileName ?? `Note-Plot-Setup-${release.version}.exe`) : ''
  const requests: string[] = []
  const result: TestUpdateServer = {
    url: '',
    requests,
    rangeRequests: 0,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      })
  }
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!)
    requests.push(path)
    // latest.yml no Windows; latest-linux.yml quando o teste roda no Linux.
    if (release && /^\/latest(-linux)?\.yml$/.test(path)) {
      res.writeHead(200, { 'content-type': 'text/yaml' })
      res.end(release.yml ?? latestYml(release, fileName))
    } else if (release && path === `/${fileName}`) {
      if (sendFile(release.installer, req.headers.range, res)) result.rangeRequests++
    } else {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  result.url = `http://127.0.0.1:${address.port}/`
  return result
}
