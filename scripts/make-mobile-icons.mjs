// Gera os ícones do app do celular a partir de build/icon.png (rode de novo só se o ícone mudar).
// Saída: src/mobile/public/icons/. O iOS quer um quadrado sem transparência (ele mesmo arredonda).

import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

const SOURCE = 'build/icon.png'
const OUT = 'src/mobile/public/icons'
// Cor de fundo do próprio ícone: o quadrado "vaza" sem emenda nos cantos arredondados.
const BACKGROUND = '#f2efe7'
// Área do desenho dentro dos 1024 px do original (o resto é margem transparente).
const ART = { left: 40, top: 40, width: 945, height: 945 }

await mkdir(OUT, { recursive: true })

const art = () => sharp(SOURCE).extract(ART)
const square = (size, pad = 0) =>
  art()
    .resize(size - pad * 2, size - pad * 2)
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: BACKGROUND })
    .flatten({ background: BACKGROUND })

await sharp(SOURCE).resize(192, 192).toFile(`${OUT}/icon-192.png`)
await sharp(SOURCE).resize(512, 512).toFile(`${OUT}/icon-512.png`)
// "Maskable": o sistema recorta o ícone; o desenho fica na zona segura (80% central).
await square(512, 51).toFile(`${OUT}/icon-512-maskable.png`)
await square(180).toFile(`${OUT}/apple-touch-icon.png`)
console.log('Ícones gerados em', OUT)
