// Build do app do celular (PWA): `npm run build:mobile` gera dist-mobile/, que o servidor de
// sincronização entrega (server/wrangler.toml). Separado do build do Electron.

import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { precacheList, stampServiceWorker } from './scripts/mobileServiceWorker'

const OUT_DIR = 'dist-mobile'

/** Depois do build: dá ao service worker um id por versão e a lista do que guardar na instalação. */
function stampWorker(): Plugin {
  return {
    name: 'note-plot-stamp-service-worker',
    apply: 'build',
    closeBundle() {
      const emitted = (readdirSync(OUT_DIR, { recursive: true }) as string[])
        .map((file) => file.split('\\').join('/'))
        .filter((file) => statSync(join(OUT_DIR, file)).isFile())
        .sort()
      const files = precacheList(emitted)
      const buildId = createHash('sha1')
        .update(emitted.map((f) => `${f}:${statSync(join(OUT_DIR, f)).size}`).join('\n'))
        .digest('hex')
        .slice(0, 10)
      const worker = join(OUT_DIR, 'sw.js')
      writeFileSync(worker, stampServiceWorker(readFileSync(worker, 'utf8'), { buildId, files }))
      console.log(`service worker ${buildId}: ${files.length} arquivos guardados na instalação`)
    }
  }
}

export default defineConfig({
  root: 'src/mobile',
  publicDir: 'public',
  base: './',
  plugins: [react(), stampWorker()],
  build: {
    outDir: `../../${OUT_DIR}`,
    emptyOutDir: true,
    target: 'es2022'
  }
})
