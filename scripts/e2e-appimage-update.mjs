// Atualização do AppImage de ponta a ponta, na máquina Linux (sem GitHub):
// 1. gera um AppImage "antigo" (versão do package.json) cujo app-update.yml aponta para um servidor local;
// 2. gera um "novo" (patch + 1), com o latest-linux.yml que o electron-builder produz;
// 3. roda e2e/appimage-update.spec.ts, que serve o novo e confere que o antigo se troca por ele.
// Tudo fica em dist/e2e-appimage (fora do git). Uso: npm run test:e2e:appimage-update

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import yaml from 'js-yaml'

const PORT = '47613'
const outDir = resolve('dist/e2e-appimage')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const [major, minor, patch] = version.split('-')[0].split('.').map(Number)
const newer = `${major}.${minor}.${patch + 1}`

const run = (cmd, args, env = {}) =>
  execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } })

function buildAppImage(appVersion, dir) {
  const base = yaml.load(readFileSync('electron-builder.yml', 'utf8'))
  const config = {
    ...base,
    extraMetadata: { version: appVersion },
    directories: { ...base.directories, output: dir },
    // O app-update.yml passa a apontar para o servidor local, em vez do GitHub. Intervalos pedidos um
    // a um, como o provedor do GitHub faz no download diferencial.
    publish: {
      provider: 'generic',
      url: `http://127.0.0.1:${PORT}/`,
      useMultipleRangeRequest: false
    }
  }
  mkdirSync(dir, { recursive: true })
  const configPath = join(dir, 'electron-builder.json')
  writeFileSync(configPath, JSON.stringify(config, null, 2))
  run('npx', [
    'electron-builder',
    '--linux',
    'AppImage',
    '--publish',
    'never',
    '--config',
    configPath
  ])
}

rmSync(outDir, { recursive: true, force: true })
run('npm', ['run', 'build'])
buildAppImage(version, join(outDir, 'old'))
buildAppImage(newer, join(outDir, 'new'))

const env = { ...process.env }
delete env['ELECTRON_RUN_AS_NODE']
// Sem libfuse2 (Ubuntu 22.04+ sem o pacote), o AppImage se extrai e roda (o APPIMAGE continua definido).
const hasFuse2 = execFileSync('ldconfig', ['-p'], { encoding: 'utf8' }).includes('libfuse.so.2')
if (!hasFuse2) env['APPIMAGE_EXTRACT_AND_RUN'] = '1'
run('npx', ['playwright', 'test', 'e2e/appimage-update.spec.ts'], {
  ...env,
  NOTE_PLOT_E2E_APPIMAGE_DIR: outDir,
  NOTE_PLOT_E2E_APPIMAGE_OLD: version,
  NOTE_PLOT_E2E_APPIMAGE_NEW: newer,
  NOTE_PLOT_E2E_APPIMAGE_PORT: PORT
})
