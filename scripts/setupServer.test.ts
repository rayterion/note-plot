import { describe, expect, it } from 'vitest'
import {
  PLACEHOLDER_ID,
  databaseIdFromConfig,
  findDatabaseId,
  generateToken,
  localConfig,
  parseDatabaseId,
  parseWorkerUrl,
  runSetup,
  setDatabaseId,
  type Run,
  type RunResult,
  type SetupDeps
} from './setupServer'

const ID = '0f8e7d6c-1a2b-4c3d-8e9f-a1b2c3d4e5f6'
const TOML = `name = "note-plot-sync"

[[d1_databases]]
binding = "DB"
database_name = "note-plot-sync"
database_id = "${PLACEHOLDER_ID}"
`

describe('wrangler.toml', () => {
  it('reads no id while the placeholder is still there', () => {
    expect(databaseIdFromConfig(TOML)).toBeNull()
  })

  it('reads the id once it is filled in', () => {
    expect(databaseIdFromConfig(setDatabaseId(TOML, ID))).toBe(ID)
  })

  it('writes the id in place and touches nothing else', () => {
    const out = setDatabaseId(TOML, ID)
    expect(out).toBe(TOML.replace(PLACEHOLDER_ID, ID))
  })

  it('can replace an id that was already there', () => {
    const other = '11111111-2222-4333-8444-555555555555'
    expect(databaseIdFromConfig(setDatabaseId(setDatabaseId(TOML, ID), other))).toBe(other)
  })

  it('refuses to guess when the file has no database_id line', () => {
    expect(() => setDatabaseId('name = "x"\n', ID)).toThrow(/database_id/)
  })
})

describe('localConfig (server/wrangler.local.toml)', () => {
  it('is the template as it is when there is no local file yet', () => {
    expect(localConfig(TOML, null)).toBe(TOML)
  })

  it('keeps the local id and takes everything else from the template', () => {
    const old = setDatabaseId(TOML, ID)
    const template = TOML.replace('name = "note-plot-sync"', 'name = "note-plot-sync"\nnovo = true')
    expect(localConfig(template, old)).toBe(setDatabaseId(template, ID))
  })

  it('a local file without an id counts as not set up', () => {
    expect(databaseIdFromConfig(localConfig(TOML, TOML))).toBeNull()
  })
})

describe('reading wrangler output', () => {
  it('finds the id in what `d1 create` prints', () => {
    const out = `✅ Successfully created DB 'note-plot-sync'\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "note-plot-sync"\ndatabase_id = "${ID}"\n`
    expect(parseDatabaseId(out)).toBe(ID)
  })

  it('finds the id in the JSON flavour of the same output', () => {
    expect(parseDatabaseId(`{ "database_id": "${ID}" }`)).toBe(ID)
  })

  it('returns null when there is no id', () => {
    expect(parseDatabaseId('Error: nope')).toBeNull()
  })

  it('finds an existing database by name in `d1 list --json`', () => {
    const list = JSON.stringify([
      { uuid: '99999999-2222-4333-8444-555555555555', name: 'other' },
      { uuid: ID, name: 'note-plot-sync' }
    ])
    expect(findDatabaseId(list, 'note-plot-sync')).toBe(ID)
    expect(findDatabaseId(list, 'missing')).toBeNull()
  })

  it('does not crash on a list that is not JSON', () => {
    expect(findDatabaseId('not json', 'note-plot-sync')).toBeNull()
  })

  it('finds the public address in what `deploy` prints', () => {
    const out =
      'Uploaded note-plot-sync\nDeployed note-plot-sync triggers\n  https://note-plot-sync.fulano.workers.dev\nCurrent Version ID: abc'
    expect(parseWorkerUrl(out)).toBe('https://note-plot-sync.fulano.workers.dev')
  })

  it('returns null when no address was printed', () => {
    expect(parseWorkerUrl('Deployed')).toBeNull()
  })
})

describe('generateToken', () => {
  it('is url-safe and long enough to be a password', () => {
    const token = generateToken()
    expect(token).toMatch(/^[A-Za-z0-9_-]{32,}$/)
  })

  it('is different every time', () => {
    expect(generateToken()).not.toBe(generateToken())
  })
})

// ---------- o roteiro completo, com um wrangler de mentira ----------

interface Call {
  args: string[]
  input?: string
}

function harness(
  options: {
    toml?: string
    loggedIn?: boolean
    secrets?: string[]
    existingDb?: boolean
    failOn?: string
    newToken?: boolean
    noSubdomain?: boolean
    subdomainStaysMissing?: boolean
  } = {}
) {
  const calls: Call[] = []
  const logs: string[] = []
  const state = {
    toml: options.toml ?? TOML,
    loggedIn: options.loggedIn ?? true,
    subdomain: !options.noSubdomain
  }

  const run: Run = async (args, io): Promise<RunResult> => {
    calls.push({ args, input: io?.input })
    const key = args.slice(0, 2).join(' ')
    if (options.failOn && key.startsWith(options.failOn)) return { code: 1, stdout: 'boom' }
    switch (args[0]) {
      case 'whoami':
        return state.loggedIn
          ? { code: 0, stdout: 'You are logged in with an OAuth Token' }
          : { code: 0, stdout: 'You are not authenticated. Please run `wrangler login`.' }
      case 'login':
        state.loggedIn = true
        return { code: 0, stdout: '' }
      case 'd1':
        if (args[1] === 'create') {
          return options.existingDb
            ? { code: 1, stdout: 'A database with that name already exists [code: 7502]' }
            : { code: 0, stdout: `database_id = "${ID}"` }
        }
        if (args[1] === 'list')
          return { code: 0, stdout: JSON.stringify([{ uuid: ID, name: 'note-plot-sync' }]) }
        return { code: 0, stdout: 'ok' }
      case 'deploy':
        if (io?.interactive) {
          // O próprio wrangler pergunta e registra o endereço, se o usuário aceitar.
          state.subdomain = state.subdomain || !options.subdomainStaysMissing
          return { code: state.subdomain ? 0 : 1, stdout: '' }
        }
        return state.subdomain
          ? { code: 0, stdout: 'https://note-plot-sync.fulano.workers.dev' }
          : {
              code: 1,
              stdout:
                '✘ [ERROR] You can either deploy your worker to one or more routes by specifying them in your wrangler.toml file, or register a workers.dev subdomain here:\n https://dash.cloudflare.com/abc/workers/onboarding'
            }
      case 'secret':
        if (args[1] === 'list') {
          return {
            code: 0,
            stdout: JSON.stringify(
              (options.secrets ?? []).map((name) => ({ name, type: 'secret_text' }))
            )
          }
        }
        return { code: 0, stdout: 'Success' }
      default:
        return { code: 0, stdout: '' }
    }
  }

  const deps: SetupDeps = {
    run,
    readConfig: async () => state.toml,
    writeConfig: async (text) => {
      state.toml = text
    },
    token: () => 'TOKEN-ABC-123',
    log: (line) => logs.push(line),
    newToken: options.newToken ?? false
  }
  return { deps, calls, logs, state }
}

const names = (calls: Call[]) =>
  calls.map((c) =>
    ['d1', 'secret'].includes(c.args[0]!) ? c.args.slice(0, 2).join(' ') : c.args[0]
  )

describe('runSetup from scratch', () => {
  it('does every step in order and hands back the address and the token', async () => {
    const h = harness()

    const result = await runSetup(h.deps)

    expect(result).toEqual({
      url: 'https://note-plot-sync.fulano.workers.dev',
      token: 'TOKEN-ABC-123',
      tokenIsNew: true
    })
    expect(names(h.calls)).toEqual([
      'whoami',
      'd1 create',
      'd1 execute',
      'deploy',
      'secret list',
      'secret put'
    ])
  })

  it('saves the new database id in the config file', async () => {
    const h = harness()
    await runSetup(h.deps)
    expect(databaseIdFromConfig(h.state.toml)).toBe(ID)
  })

  it('applies the schema to the remote database', async () => {
    const h = harness()
    await runSetup(h.deps)
    const execute = h.calls.find((c) => c.args[1] === 'execute')!
    expect(execute.args).toEqual(
      expect.arrayContaining(['note-plot-sync', '--remote', '--file', 'server/schema.sql'])
    )
  })

  it('uses the local config, not the versioned one, whenever it names a config', async () => {
    const h = harness()
    await runSetup(h.deps)
    const configs = h.calls.flatMap((c) => {
      const i = c.args.indexOf('--config')
      return i < 0 ? [] : [c.args[i + 1]]
    })
    expect(configs.length).toBeGreaterThan(0)
    expect(new Set(configs)).toEqual(new Set(['server/wrangler.local.toml']))
  })

  it('gives the token to wrangler on stdin, never on the command line', async () => {
    const h = harness()
    await runSetup(h.deps)
    const put = h.calls.find((c) => c.args[1] === 'put')!
    expect(put.args).toEqual(expect.arrayContaining(['secret', 'put', 'TOKEN']))
    expect(put.input).toBe('TOKEN-ABC-123')
    expect(h.calls.flatMap((c) => c.args).join(' ')).not.toContain('TOKEN-ABC-123')
  })

  it('never writes the token in the log', async () => {
    const h = harness()
    await runSetup(h.deps)
    expect(h.logs.join('\n')).not.toContain('TOKEN-ABC-123')
  })

  it('logs in first when the terminal is not logged in yet', async () => {
    const h = harness({ loggedIn: false })
    await runSetup(h.deps)
    expect(names(h.calls).slice(0, 3)).toEqual(['whoami', 'login', 'd1 create'])
  })
})

describe('runSetup run again', () => {
  it('reuses the database id already in the config instead of creating another', async () => {
    const h = harness({ toml: setDatabaseId(TOML, ID) })
    await runSetup(h.deps)
    expect(names(h.calls)).not.toContain('d1 create')
  })

  it('writes the config again, so changes in the template reach the server', async () => {
    const toml = setDatabaseId(TOML, ID)
    const h = harness({ toml })
    const written: string[] = []
    h.deps.writeConfig = async (text) => void written.push(text)
    await runSetup(h.deps)
    expect(written).toEqual([toml])
  })

  it('keeps the token the phone already has', async () => {
    const h = harness({ secrets: ['TOKEN'] })

    const result = await runSetup(h.deps)

    expect(result.tokenIsNew).toBe(false)
    expect(result.token).toBeNull()
    expect(names(h.calls)).not.toContain('secret put')
  })

  it('makes a new token only when asked to', async () => {
    const h = harness({ secrets: ['TOKEN'], newToken: true })

    const result = await runSetup(h.deps)

    expect(result).toMatchObject({ token: 'TOKEN-ABC-123', tokenIsNew: true })
    expect(names(h.calls)).toContain('secret put')
  })

  it('finds the database by name when it exists but the config lost the id', async () => {
    const h = harness({ existingDb: true })
    await runSetup(h.deps)
    expect(databaseIdFromConfig(h.state.toml)).toBe(ID)
    expect(names(h.calls)).toContain('d1 list')
  })
})

describe('runSetup on an account with no workers.dev address yet', () => {
  it('lets wrangler ask for one in the terminal, then publishes and reads the address', async () => {
    const h = harness({ noSubdomain: true })

    const result = await runSetup(h.deps)

    expect(result.url).toBe('https://note-plot-sync.fulano.workers.dev')
    const deploys = h.calls.filter((c) => c.args[0] === 'deploy')
    expect(deploys).toHaveLength(3) // sem terminal (falha), com terminal (registra), sem terminal (lê o endereço)
    expect(names(h.calls)).toContain('secret put')
  })

  it('explains what is happening before it asks', async () => {
    const h = harness({ noSubdomain: true })
    await runSetup(h.deps)
    expect(h.logs.join('\n')).toMatch(/endereço .*workers\.dev/i)
  })

  it('points to the dashboard if the address still was not registered', async () => {
    const h = harness({ noSubdomain: true, subdomainStaysMissing: true })
    await expect(runSetup(h.deps)).rejects.toThrow(/dash\.cloudflare\.com\/.*onboarding/)
    expect(names(h.calls)).not.toContain('secret put')
  })

  it('does not bother the user when the address already exists', async () => {
    const h = harness()
    await runSetup(h.deps)
    expect(h.calls.filter((c) => c.args[0] === 'deploy')).toHaveLength(1)
  })
})

describe('runSetup when something goes wrong', () => {
  it('stops at the first failing step and says which one', async () => {
    const h = harness({ failOn: 'd1 execute' })

    await expect(runSetup(h.deps)).rejects.toThrow(/tabelas/i)

    expect(names(h.calls)).not.toContain('deploy')
  })

  it('does not set a token if the deploy failed', async () => {
    const h = harness({ failOn: 'deploy' })
    await expect(runSetup(h.deps)).rejects.toThrow(/publicar/i)
    expect(names(h.calls)).not.toContain('secret put')
  })

  it('does not call it a success when the address cannot be read', async () => {
    const h = harness()
    const run = h.deps.run
    h.deps.run = async (args, io) =>
      args[0] === 'deploy' ? { code: 0, stdout: 'Deployed' } : run(args, io)
    await expect(runSetup(h.deps)).rejects.toThrow(/endereço/i)
  })

  it('keeps the id it already got if a later step fails, so the next run resumes', async () => {
    const h = harness({ failOn: 'deploy' })
    await expect(runSetup(h.deps)).rejects.toThrow()
    expect(databaseIdFromConfig(h.state.toml)).toBe(ID)

    const again = harness({ toml: h.state.toml })
    await runSetup(again.deps)
    expect(names(again.calls)).not.toContain('d1 create')
  })
})
