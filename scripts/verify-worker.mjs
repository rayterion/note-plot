// Sobe o Worker de sincronização no runtime da Cloudflare (wrangler dev --local, sem conta e sem
// internet), roda server/workerRuntime.test.ts contra ele e desliga tudo no fim.
// Uso: npm run verify:worker   (precisa de `npm run build:mobile` antes, para o Worker servir o app)

import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PORT = 8799
const TOKEN = 'tok-verify-worker'
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }
const state = await mkdtemp(join(tmpdir(), 'np-wrangler-'))

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit', env, ...options })
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

async function waitForWorker() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/ping`)
      if (res.status === 401) return true
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  return false
}

let worker = null
let code = 1
try {
  const common = ['wrangler']
  const config = ['--config', 'server/wrangler.toml', '--persist-to', state]
  code = await run('npx', [
    ...common,
    'd1',
    'execute',
    'note-plot-sync',
    '--local',
    '--file',
    'server/schema.sql',
    ...config
  ])
  if (code !== 0) throw new Error('Não consegui criar as tabelas no D1 local')

  // Em grupo próprio: o wrangler abre outros processos (workerd) e todos precisam cair juntos.
  worker = spawn(
    'npx',
    [
      ...common,
      'dev',
      '--local',
      '--port',
      String(PORT),
      '--ip',
      '127.0.0.1',
      '--var',
      `TOKEN:${TOKEN}`,
      ...config
    ],
    { stdio: 'ignore', env, detached: true }
  )
  if (!(await waitForWorker())) throw new Error('O Worker não subiu a tempo')

  code = await run('npx', ['vitest', 'run', 'server/workerRuntime.test.ts'], {
    env: { ...env, NOTE_PLOT_WORKER_URL: `http://127.0.0.1:${PORT}`, NOTE_PLOT_WORKER_TOKEN: TOKEN }
  })
} catch (error) {
  console.error(String(error instanceof Error ? error.message : error))
} finally {
  if (worker?.pid) {
    try {
      process.kill(-worker.pid, 'SIGTERM')
    } catch {
      // já terminou
    }
  }
  await rm(state, { recursive: true, force: true })
}
process.exit(code)
