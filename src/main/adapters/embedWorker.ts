// Roda o modelo de embeddings fora do processo principal, para não travar o IPC.
// Só depende de node:worker_threads e do transformers.js.

import { parentPort, workerData } from 'node:worker_threads'
import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers'

interface Config {
  modelsDir: string
  model: string
  dtype: 'q8' | 'fp32'
  allowRemote: boolean
}

type Request = { id: number; op: 'prepare' } | { id: number; op: 'embed'; texts: string[] }

const config = workerData as Config
env.cacheDir = config.modelsDir
env.allowRemoteModels = config.allowRemote

const files = new Map<string, { loaded: number; total: number }>()
let extractor: Promise<FeatureExtractionPipeline> | null = null

function load(): Promise<FeatureExtractionPipeline> {
  extractor ??= pipeline('feature-extraction', config.model, {
    dtype: config.dtype,
    progress_callback: (info: {
      status: string
      file?: string
      loaded?: number
      total?: number
    }) => {
      if (info.status !== 'progress' || !info.file || !info.total) return
      files.set(info.file, { loaded: info.loaded ?? 0, total: info.total })
      let loaded = 0
      let total = 0
      for (const f of files.values()) {
        loaded += f.loaded
        total += f.total
      }
      parentPort!.postMessage({ op: 'progress', progress: total ? loaded / total : 0 })
    }
  }).catch((error: unknown) => {
    extractor = null
    throw error
  }) as Promise<FeatureExtractionPipeline>
  return extractor
}

parentPort!.on('message', async (req: Request) => {
  try {
    const ex = await load()
    if (req.op === 'prepare') {
      parentPort!.postMessage({ id: req.id, ok: true })
      return
    }
    const output = await ex(req.texts, { pooling: 'mean', normalize: true })
    parentPort!.postMessage({ id: req.id, ok: true, vectors: output.tolist() })
  } catch (error) {
    parentPort!.postMessage({
      id: req.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    })
  }
})
