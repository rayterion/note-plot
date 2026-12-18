import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { precacheList, stampServiceWorker } from './mobileServiceWorker'

const TEMPLATE = readFileSync(new URL('../src/mobile/public/sw.js', import.meta.url), 'utf8')

describe('stampServiceWorker', () => {
  it('puts the build id and the file list into the worker', () => {
    const out = stampServiceWorker("const CACHE = 'np-__BUILD_ID__'\nconst FILES = __PRECACHE__", {
      buildId: 'abc123',
      files: ['./', 'assets/app-1.js']
    })

    expect(out).toBe(`const CACHE = 'np-abc123'\nconst FILES = ["./","assets/app-1.js"]`)
  })

  it('fails loudly when a placeholder is missing, so an unstamped worker is never shipped', () => {
    expect(() => stampServiceWorker("const CACHE = 'x'", { buildId: 'a', files: [] })).toThrow(
      /__BUILD_ID__/
    )
    expect(() =>
      stampServiceWorker("const C = '__BUILD_ID__'", { buildId: 'a', files: [] })
    ).toThrow(/__PRECACHE__/)
  })

  it('the real worker has both placeholders exactly once', () => {
    expect(TEMPLATE.split('__BUILD_ID__')).toHaveLength(2)
    expect(TEMPLATE.split('__PRECACHE__')).toHaveLength(2)
  })

  it('a stamped real worker is valid JavaScript', () => {
    const out = stampServiceWorker(TEMPLATE, { buildId: 'abc', files: ['./', 'assets/a.js'] })

    expect(() => new Function(out)).not.toThrow()
  })
})

describe('precacheList', () => {
  it('lists the app shell and every emitted asset, but never the worker itself or source maps', () => {
    const files = precacheList([
      'index.html',
      'assets/index-abc.js',
      'assets/index-abc.css',
      'assets/KaTeX_Main-Regular-xyz.woff2',
      'assets/index-abc.js.map',
      'sw.js',
      'manifest.webmanifest',
      'icons/icon-192.png'
    ])

    expect(files).toEqual([
      './',
      'index.html',
      'assets/index-abc.js',
      'assets/index-abc.css',
      'assets/KaTeX_Main-Regular-xyz.woff2',
      'manifest.webmanifest',
      'icons/icon-192.png'
    ])
  })

  it('keeps only the modern font format: every browser that runs the app reads woff2', () => {
    const files = precacheList([
      'assets/KaTeX_Main-Regular-a.woff2',
      'assets/KaTeX_Main-Regular-b.woff',
      'assets/KaTeX_Main-Regular-c.ttf'
    ])

    expect(files).toEqual(['./', 'assets/KaTeX_Main-Regular-a.woff2'])
  })

  it('has the root once even when index.html is listed', () => {
    expect(precacheList(['index.html']).filter((f) => f === './')).toHaveLength(1)
  })
})
