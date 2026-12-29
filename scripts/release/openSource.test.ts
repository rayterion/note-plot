// O repositório é público e único: código e releases em rayterion/note-plot. Estes testes seguram o
// que quebraria isso em silêncio (o app procurando atualizações no lugar errado, um segredo a mais no
// CI, um id pessoal versionado).

import yaml from 'js-yaml'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n')

interface Step {
  uses?: string
  with?: Record<string, unknown>
  env?: Record<string, string>
}
interface Job {
  permissions?: Record<string, string>
  env?: Record<string, string>
  steps: Step[]
}
interface Workflow {
  permissions: Record<string, string>
  env: Record<string, string>
  jobs: Record<string, Job>
}

const builder = yaml.load(read('electron-builder.yml')) as {
  publish: Record<string, string>
  files: string[]
  linux: { files: string[] }
  win: { files: string[] }
}
const pkg = JSON.parse(read('package.json')) as Record<string, unknown>
const release = yaml.load(read('.github/workflows/release.yml')) as Workflow

describe('where the installed app looks for updates', () => {
  it('is the releases of the source repository', () => {
    expect(builder.publish).toMatchObject({
      provider: 'github',
      owner: 'rayterion',
      repo: 'note-plot'
    })
  })

  it('is the same repository the package calls home', () => {
    expect(pkg['homepage']).toBe('https://github.com/rayterion/note-plot')
  })
})

describe('release workflow', () => {
  it('publishes in its own repository with the automatic token only', () => {
    expect(release.env['RELEASES_REPO']).toBe('${{ github.repository }}')
    const secrets = read('.github/workflows/release.yml').match(/secrets\.\w+/g) ?? []
    expect(secrets).toEqual([])
    for (const name of ['draft', 'publish']) {
      expect(release.jobs[name]!.env?.['GH_TOKEN']).toBe('${{ github.token }}')
    }
    for (const name of ['windows', 'linux']) {
      const tokens = release.jobs[name]!.steps.flatMap((s) => s.env?.['GH_TOKEN'] ?? [])
      expect(tokens).toEqual(['${{ github.token }}'])
    }
  })

  it('can write only in the jobs that touch the release', () => {
    expect(release.permissions).toEqual({ contents: 'read' })
    const writers = Object.entries(release.jobs)
      .filter(([, job]) => job.permissions?.['contents'] === 'write')
      .map(([name]) => name)
    expect(writers.sort()).toEqual(['draft', 'linux', 'publish', 'windows'])
  })

  it('never leaves a writing token on disk for the packages npm installs', () => {
    for (const job of Object.values(release.jobs)) {
      if (job.permissions?.['contents'] !== 'write') continue
      for (const step of job.steps.filter((s) => s.uses?.startsWith('actions/checkout'))) {
        expect(step.with?.['persist-credentials']).toBe(false)
      }
    }
  })
})

describe('licence', () => {
  it('is the AGPL 3.0, in the package and in the LICENSE file', () => {
    expect(pkg['license']).toBe('AGPL-3.0-only')
    expect(read('LICENSE')).toMatch(
      /GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3, 19 November 2007/
    )
  })

  it('travels inside the installers', () => {
    for (const files of [builder.files, builder.linux.files, builder.win.files]) {
      expect(files).toContain('LICENSE')
    }
  })
})

describe('personal server settings', () => {
  it('the versioned config has only the placeholder id', () => {
    expect(read('server/wrangler.toml')).toContain('database_id = "COLE-O-ID-AQUI"')
  })

  it('git ignores the config with the real id', () => {
    const out = execFileSync('git', ['check-ignore', 'server/wrangler.local.toml'], {
      cwd: root,
      encoding: 'utf8'
    })
    expect(out.trim()).toBe('server/wrangler.local.toml')
  })
})
