// Monta o servidor de sincronização do celular num comando: npm run setup:server
// Faz os passos de docs/PLANO-CELULAR.md (login, banco, tabelas, publicar, token) e pode ser
// repetido sem estragar nada: reaproveita o banco e mantém o token que o celular já tem.
//
// Tudo que fala com o mundo (wrangler, arquivo, relógio aleatório) entra por `SetupDeps`,
// então o roteiro inteiro é testado sem conta nenhuma. Só `main()` toca a Cloudflare de verdade.

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export const PLACEHOLDER_ID = 'COLE-O-ID-AQUI'
const DB_NAME = 'note-plot-sync'
/** O modelo versionado (sem id) e a cópia local, fora do git, com o id do seu banco. */
const TEMPLATE = 'server/wrangler.toml'
const CONFIG = 'server/wrangler.local.toml'
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'

// ---------- texto do wrangler.toml e da saída do wrangler ----------

const ID_LINE = /^(\s*database_id\s*=\s*)"([^"]*)"/m

export function databaseIdFromConfig(toml: string): string | null {
  const id = ID_LINE.exec(toml)?.[2]
  return id && id !== PLACEHOLDER_ID ? id : null
}

export function setDatabaseId(toml: string, id: string): string {
  if (!ID_LINE.test(toml)) throw new Error('Não achei a linha database_id em server/wrangler.toml')
  return toml.replace(ID_LINE, (_all, head: string) => `${head}"${id}"`)
}

/** A config local: tudo do modelo versionado, com o id que a cópia local já tinha. */
export function localConfig(template: string, local: string | null): string {
  const id = local === null ? null : databaseIdFromConfig(local)
  return id ? setDatabaseId(template, id) : template
}

/** O id que `wrangler d1 create` imprime, em TOML ou em JSON. */
export function parseDatabaseId(output: string): string | null {
  return new RegExp(`database_id"?\\s*[=:]\\s*"(${UUID})"`).exec(output)?.[1] ?? null
}

/** O id de um banco que já existe, procurado pelo nome em `d1 list --json`. */
export function findDatabaseId(listJson: string, name: string): string | null {
  try {
    const list = JSON.parse(listJson) as { uuid?: string; name?: string }[]
    return list.find((db) => db.name === name)?.uuid ?? null
  } catch {
    return null
  }
}

export function parseWorkerUrl(output: string): string | null {
  return /https:\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.workers\.dev/.exec(output)?.[0] ?? null
}

export function generateToken(): string {
  return randomBytes(24).toString('base64url')
}

// ---------- o roteiro ----------

export interface RunResult {
  code: number
  stdout: string
}
/** Roda `wrangler <args>`. `input` vai pela entrada padrão; `interactive` deixa o usuário ver e digitar. */
export type Run = (
  args: string[],
  io?: { input?: string; interactive?: boolean }
) => Promise<RunResult>

export interface SetupDeps {
  run: Run
  readConfig: () => Promise<string>
  writeConfig: (text: string) => Promise<void>
  token: () => string
  log: (line: string) => void
  /** Troca o token mesmo que já exista um (o celular precisará do novo). */
  newToken: boolean
}

export interface SetupResult {
  url: string
  /** null quando o token que já existia foi mantido. */
  token: string | null
  tokenIsNew: boolean
}

const NO_SUBDOMAIN = /register a workers\.dev subdomain/i

function fail(step: string, result: RunResult): never {
  const tail = result.stdout.trim().split('\n').slice(-6).join('\n')
  throw new Error(`Falhou em "${step}".${tail ? `\n${tail}` : ''}`)
}

export async function runSetup(deps: SetupDeps): Promise<SetupResult> {
  const { run, log } = deps

  log('1/5 Conferindo o login na Cloudflare…')
  const who = await run(['whoami'])
  if (who.code !== 0 || /not authenticated/i.test(who.stdout)) {
    log('    Abrindo o navegador para entrar…')
    const login = await run(['login'], { interactive: true })
    if (login.code !== 0) fail('entrar na Cloudflare', login)
  }

  log('2/5 Banco de dados…')
  let toml = await deps.readConfig()
  let id = databaseIdFromConfig(toml)
  if (id) {
    // Grava mesmo assim: o modelo versionado pode ter mudado desde a última vez.
    await deps.writeConfig(toml)
    log('    Já configurado, reaproveitando.')
  } else {
    const created = await run(['d1', 'create', DB_NAME])
    id = created.code === 0 ? parseDatabaseId(created.stdout) : null
    if (!id) {
      // Pode já existir (uma tentativa anterior que parou no meio): procura pelo nome.
      const list = await run(['d1', 'list', '--json'])
      id = list.code === 0 ? findDatabaseId(list.stdout, DB_NAME) : null
    }
    if (!id) fail('criar o banco', created)
    toml = setDatabaseId(toml, id)
    // Grava já: se um passo seguinte falhar, a próxima execução continua daqui.
    await deps.writeConfig(toml)
    log(`    Criado e salvo em ${CONFIG} (fora do git).`)
  }

  log('3/5 Criando as tabelas…')
  const schema = await run([
    'd1',
    'execute',
    DB_NAME,
    '--remote',
    '--file',
    'server/schema.sql',
    '--config',
    CONFIG
  ])
  if (schema.code !== 0) fail('criar as tabelas', schema)

  log('4/5 Publicando o servidor e a página do celular…')
  const deployArgs = ['deploy', '--config', CONFIG]
  let deploy = await run(deployArgs)
  if (deploy.code !== 0 && NO_SUBDOMAIN.test(deploy.stdout)) {
    // Conta nova: ainda não tem o endereço <nome>.workers.dev. Só o wrangler, com o terminal na mão, sabe perguntar e registrar.
    log('    Sua conta ainda não tem um endereço workers.dev. O wrangler vai perguntar agora:')
    log('    responda "y" e escolha um nome (ele vira parte do endereço do servidor).')
    const registered = await run(deployArgs, { interactive: true })
    if (registered.code !== 0) {
      const link = /https:\/\/dash\.cloudflare\.com\/\S*onboarding/.exec(deploy.stdout)?.[0]
      throw new Error(
        `Falhou em "registrar o endereço workers.dev".\nRegistre em ${link ?? 'https://dash.cloudflare.com (Workers & Pages)'} e rode de novo.`
      )
    }
    deploy = await run(deployArgs)
  }
  if (deploy.code !== 0) fail('publicar o servidor', deploy)
  const url = parseWorkerUrl(deploy.stdout)
  if (!url) {
    throw new Error(
      'Publicou, mas não consegui ler o endereço na saída. Veja o painel da Cloudflare.'
    )
  }

  log('5/5 Token de acesso…')
  const secrets = await run(['secret', 'list', '--config', CONFIG])
  const hasToken = secrets.code === 0 && /"name"\s*:\s*"TOKEN"/.test(secrets.stdout)
  if (hasToken && !deps.newToken) {
    log('    Já existe, mantido (o celular continua funcionando).')
    return { url, token: null, tokenIsNew: false }
  }
  const token = deps.token()
  const put = await run(['secret', 'put', 'TOKEN', '--config', CONFIG], { input: token })
  if (put.code !== 0) fail('guardar o token no servidor', put)
  log('    Criado.')
  return { url, token, tokenIsNew: true }
}

// ---------- a parte que fala com a Cloudflare de verdade ----------

function npx(
  args: string[],
  io: { input?: string; interactive?: boolean } = {}
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn('npx', ['wrangler', ...args], {
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
      // Interativo = o terminal inteiro: o wrangler só pergunta se a saída também for um terminal.
      stdio: io.interactive ? 'inherit' : ['pipe', 'pipe', 'pipe']
    })
    let stdout = ''
    const collect = (chunk: Buffer) => {
      const text = chunk.toString()
      stdout += text
      // O deploy mostra o andamento; o resto fica quieto para não vazar nada.
      if (args[0] === 'deploy') process.stdout.write(text)
    }
    child.stdout?.on('data', collect)
    child.stderr?.on('data', collect)
    if (!io.interactive) child.stdin?.end(io.input)
    child.on('error', (error) => resolve({ code: 1, stdout: String(error) }))
    child.on('exit', (code) => resolve({ code: code ?? 1, stdout }))
  })
}

/** A config local de agora; sem cópia local, o modelo sem id. */
async function readConfig(): Promise<string> {
  const local = await readFile(CONFIG, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  return localConfig(await readFile(TEMPLATE, 'utf8'), local)
}

/** Para o deploy:server: refaz a config local a partir do modelo, sem falar com a Cloudflare. */
async function refreshConfig(): Promise<void> {
  const toml = await readConfig()
  if (!databaseIdFromConfig(toml)) {
    console.error('O servidor ainda não foi montado aqui. Rode antes: npm run setup:server')
    process.exit(1)
  }
  await writeFile(CONFIG, toml)
}

function build(): Promise<number> {
  return new Promise((resolve) => {
    spawn('npm', ['run', 'build:mobile'], { stdio: 'inherit' }).on('exit', (code) =>
      resolve(code ?? 1)
    )
  })
}

async function main(): Promise<void> {
  if (process.argv.includes('--config-only')) return refreshConfig()
  const newToken = process.argv.includes('--new-token')
  console.log('Servidor de sincronização do celular (Cloudflare, plano gratuito)\n')
  if ((await build()) !== 0) {
    console.error('\nFalhou ao montar a página do celular (npm run build:mobile).')
    process.exit(1)
  }
  try {
    const result = await runSetup({
      run: npx,
      readConfig,
      writeConfig: (text) => writeFile(CONFIG, text),
      token: generateToken,
      log: (line) => console.log(line),
      newToken
    })
    console.log('\n──────────────────────────────────────────────')
    console.log('Pronto. Guarde estes dados num gerenciador de senhas:\n')
    console.log(`  Endereço: ${result.url}`)
    console.log(
      result.token
        ? `  Token:    ${result.token}`
        : '  Token:    (o mesmo de antes; para trocar: npm run setup:server -- --new-token)'
    )
    console.log(
      '\nPróximo passo: Note Plot → Estudos → Configurações de estudo → Sincronizar com o celular.'
    )
    console.log('Depois, no iPhone (Safari): abra o endereço e use "Adicionar à Tela de Início".')
  } catch (error) {
    console.error(`\n${(error as Error).message}`)
    console.error('\nPode rodar de novo: o que já foi feito é reaproveitado.')
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main()
