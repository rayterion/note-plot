// Confere o desenho da release (.github/workflows/release.yml) com o publicador de verdade do
// electron-builder, contra uma API do GitHub de mentira em HTTPS local:
// - os jobs de Windows e Linux enviam ao mesmo tempo sem trocar nem apagar arquivos um do outro;
// - por que o rascunho é criado antes (sem ele, os dois jobs disputam a criação da release).

import { CancellationToken } from 'builder-util-runtime'
import { GitHubPublisher } from 'electron-publish/out/gitHubPublisher'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { globalAgent, createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const OWNER = 'rayterion'
const REPO = 'note-plot-releases'
const VERSION = '0.1.1'

// No Windows o git entrega o arquivo com CRLF: normaliza antes de procurar.
const builderConfig = readFileSync(join(__dirname, '../../electron-builder.yml'), 'utf8').replace(
  /\r\n/g,
  '\n'
)
/** O `artifactName` de cada alvo, com a versão aplicada (a mesma regra do electron-builder). */
function artifactName(target: 'nsis' | 'appImage', ext: string): string {
  const block = builderConfig.split(`\n${target}:\n`)[1]
  const pattern = block && /^\s+artifactName: (.+)$/m.exec(block)?.[1]?.trim()
  if (!pattern) throw new Error(`electron-builder.yml sem ${target}.artifactName`)
  return pattern
    .replace('${name}', 'note-plot')
    .replace('${version}', VERSION)
    .replace('${ext}', ext)
}

/** O que cada job envia (o .deb usa o nome padrão do electron-builder: nome_versão_arquitetura). */
const WINDOWS = [
  artifactName('nsis', 'exe'),
  `${artifactName('nsis', 'exe')}.blockmap`,
  'latest.yml'
]
const LINUX = [
  artifactName('appImage', 'AppImage'),
  `note-plot_${VERSION}_amd64.deb`,
  'latest-linux.yml'
]

interface Release {
  id: number
  tag_name: string
  draft: boolean
  published_at: string | null
  upload_url: string
  assets: { id: number; name: string; body: string }[]
}

/** API do GitHub de mentira: só o que o publicador do electron-builder usa. */
class FakeGitHub {
  releases: Release[] = []
  /** Arquivos substituídos (apagados para reenviar) e criações de release recusadas. */
  deleted: string[] = []
  refusedCreates = 0
  /** Atraso das respostas: deixa as corridas entre os dois jobs acontecerem como na vida real. */
  latencyMs = 30
  private server: Server | null = null
  private nextId = 1
  url = ''

  async start(cert: { key: string; cert: string }): Promise<void> {
    this.server = createServer(cert, (req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => chunks.push(c))
      req.on('end', () =>
        setTimeout(
          () => this.handle(req.method!, req.url!, Buffer.concat(chunks), res),
          this.latencyMs
        )
      )
    })
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r))
    this.url = `127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections()
    await new Promise((r) => this.server?.close(r))
  }

  /** O que o passo final do workflow faz com o `gh release create --draft`/`gh release edit --draft=false`. */
  createDraft(): Release {
    const release = this.newRelease(true)
    this.releases.push(release)
    return release
  }

  publish(release: Release, hoursAgo = 0): void {
    release.draft = false
    release.published_at = new Date(Date.now() - hoursAgo * 3600_000).toISOString()
  }

  assetNames(): string[] {
    return this.releases.flatMap((r) => r.assets.map((a) => a.name)).sort()
  }

  private newRelease(draft: boolean): Release {
    const id = this.nextId++
    return {
      id,
      tag_name: `v${VERSION}`,
      draft,
      published_at: draft ? null : new Date().toISOString(),
      upload_url: `https://${this.url}/uploads/${id}/assets{?name,label}`,
      assets: []
    }
  }

  private handle(
    method: string,
    url: string,
    body: Buffer,
    res: import('node:http').ServerResponse
  ) {
    const json = (status: number, data: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    const api = `/api/v3/repos/${OWNER}/${REPO}`
    const path = url.split('?')[0]!
    if (method === 'GET' && path === `${api}/releases`) return json(200, this.releases)
    if (method === 'POST' && path === `${api}/releases`) {
      const { tag_name, draft } = JSON.parse(body.toString()) as {
        tag_name: string
        draft: boolean
      }
      // O GitHub recusa uma segunda release com a mesma tag.
      if (this.releases.some((r) => r.tag_name === tag_name)) {
        this.refusedCreates++
        return json(422, { message: 'Validation Failed', errors: [{ code: 'already_exists' }] })
      }
      const release = this.newRelease(draft)
      this.releases.push(release)
      return json(201, release)
    }
    const upload = /^\/uploads\/(\d+)\/assets$/.exec(path)
    if (method === 'POST' && upload) {
      const release = this.releases.find((r) => r.id === Number(upload[1]))!
      const name = new URL(url, 'https://x').searchParams.get('name')!
      if (release.assets.some((a) => a.name === name)) {
        return json(422, { message: 'Validation Failed', errors: [{ code: 'already_exists' }] })
      }
      const asset = { id: this.nextId++, name, body: body.toString() }
      release.assets.push(asset)
      return json(201, { id: asset.id, name })
    }
    const list = new RegExp(`^${api}/releases/(\\d+)/assets$`).exec(path)
    if (method === 'GET' && list) {
      const release = this.releases.find((r) => r.id === Number(list[1]))!
      return json(
        200,
        release.assets.map(({ id, name }) => ({ id, name }))
      )
    }
    const remove = new RegExp(`^${api}/releases/assets/(\\d+)$`).exec(path)
    if (method === 'DELETE' && remove) {
      for (const r of this.releases) {
        const i = r.assets.findIndex((a) => a.id === Number(remove[1]))
        if (i >= 0) this.deleted.push(...r.assets.splice(i, 1).map((a) => a.name))
      }
      res.writeHead(204)
      return res.end()
    }
    json(404, { message: `não simulado: ${method} ${path}` })
  }
}

let dir = ''
let cert = { key: '', cert: '' }
let github: FakeGitHub
let mockPort = 0
const createConnection = globalAgent.createConnection

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'note-plot-release-'))
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
      '-keyout',
      join(dir, 'key.pem'),
      '-out',
      join(dir, 'cert.pem')
    ],
    { stdio: 'ignore' }
  )
  cert = {
    key: readFileSync(join(dir, 'key.pem'), 'utf8'),
    cert: readFileSync(join(dir, 'cert.pem'), 'utf8')
  }
  // O publicador usa o agente HTTPS padrão: ele passa a confiar só neste certificado extra.
  globalAgent.options.ca = cert.cert
  // O envio de arquivos vai para o host do upload_url sem porta (443, como uploads.github.com):
  // aqui, a porta 443 de 127.0.0.1 leva para o servidor de mentira.
  globalAgent.createConnection = function (this: typeof globalAgent, options, callback) {
    const target = options as { host?: string; port?: number | string }
    if (target.host === '127.0.0.1' && Number(target.port ?? 443) === 443) target.port = mockPort
    return createConnection.call(this, options, callback)
  } as typeof createConnection
  for (const name of [...WINDOWS, ...LINUX]) writeFileSync(join(dir, name), `conteúdo de ${name}`)
})

afterAll(() => {
  delete globalAgent.options.ca
  globalAgent.createConnection = createConnection
  rmSync(dir, { recursive: true, force: true })
})

afterEach(async () => {
  await github?.stop()
  vi.unstubAllEnvs()
})

async function startGitHub(): Promise<FakeGitHub> {
  github = new FakeGitHub()
  await github.start(cert)
  mockPort = Number(github.url.split(':')[1])
  return github
}

/** Um job do workflow: o publicador do electron-builder com a config `publish` do projeto. */
function job(files: string[]): Promise<void[]> {
  vi.stubEnv('GH_TOKEN', 'token-de-teste')
  const publisher = new GitHubPublisher(
    { cancellationToken: new CancellationToken(), progress: null },
    { provider: 'github', owner: OWNER, repo: REPO, releaseType: 'draft', host: github.url },
    VERSION,
    { publish: 'always' }
  )
  return Promise.all(files.map((name) => publisher.upload({ file: join(dir, name), arch: null })))
}

describe.skipIf(process.platform === 'win32')('release: Windows and Linux jobs publishing', () => {
  it('the two platforms never publish a file with the same name', () => {
    expect(WINDOWS).toEqual([
      'note-plot-setup-0.1.1.exe',
      'note-plot-setup-0.1.1.exe.blockmap',
      'latest.yml'
    ])
    expect(LINUX).toEqual([
      'note-plot-0.1.1.AppImage',
      'note-plot_0.1.1_amd64.deb',
      'latest-linux.yml'
    ])
    expect(WINDOWS.filter((n) => LINUX.includes(n))).toEqual([])
  })

  it('with the draft created first: both jobs upload at the same time, nothing replaced', async () => {
    await startGitHub()
    const draft = github.createDraft()

    await Promise.all([job(WINDOWS), job(LINUX)])

    expect(github.releases).toHaveLength(1)
    expect(github.assetNames()).toEqual([...WINDOWS, ...LINUX].sort())
    expect(github.deleted).toEqual([])
    expect(github.refusedCreates).toBe(0)
    // Cada arquivo tem o conteúdo do job que o gerou.
    for (const asset of draft.assets) expect(asset.body).toBe(`conteúdo de ${asset.name}`)
    // Ninguém vê nada até o passo final publicar o rascunho.
    expect(draft.draft).toBe(true)
  })

  it('re-running one job (e.g. Linux failed) replaces only its own files', async () => {
    await startGitHub()
    github.createDraft()
    await Promise.all([job(WINDOWS), job(LINUX)])

    await job(LINUX)

    expect(github.deleted.sort()).toEqual([...LINUX].sort())
    expect(github.assetNames()).toEqual([...WINDOWS, ...LINUX].sort())
  })

  it('without the draft created first, the two jobs race to create the release and one fails', async () => {
    await startGitHub()

    const results = await Promise.allSettled([job(WINDOWS), job(LINUX)])

    // Os dois veem "não existe" e tentam criar; o GitHub recusa a segunda (422).
    expect(github.refusedCreates).toBe(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
  })

  it('a release published more than 2 hours ago is left alone (uploads are skipped)', async () => {
    await startGitHub()
    const release = github.createDraft()
    await job(WINDOWS)
    github.publish(release, 3)

    await job(LINUX)

    expect(github.assetNames()).toEqual([...WINDOWS].sort())
  })
})
