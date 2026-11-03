import { Worker } from 'node:worker_threads'
import type { Embedder } from '../../core/ports'
import type { ModelProfile } from './models'

export interface TransformersEmbedderOptions {
  /** Caminho do embedWorker compilado (no app vem de `?modulePath` do electron-vite). */
  workerPath: string | URL
  /** Onde o modelo é baixado e guardado (pasta local da máquina). */
  modelsDir: string
  profile: ModelProfile
  allowRemote: boolean
}

type Reply =
  { id: number; ok: true; vectors?: number[][] } | { id: number; ok: false; error: string }
type Message = Reply | { op: 'progress'; progress: number }

/** Embedder com o transformers.js rodando num worker thread. */
export class TransformersEmbedder implements Embedder {
  readonly modelId: string
  private worker: Worker | null = null
  private nextId = 0
  private readonly pending = new Map<
    number,
    { resolve: (r: Reply) => void; reject: (e: Error) => void }
  >()
  private onProgress: (progress: number) => void = () => {}

  constructor(private readonly options: TransformersEmbedderOptions) {
    this.modelId = `${options.profile.model}@${options.profile.dtype}`
  }

  async prepare(onProgress: (progress: number) => void): Promise<void> {
    this.onProgress = onProgress
    await this.call({ op: 'prepare' })
  }

  async embedPassages(texts: string[]): Promise<number[][]> {
    const prefix = this.options.profile.passagePrefix
    return this.embed(texts.map((t) => prefix + t))
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vector] = await this.embed([this.options.profile.queryPrefix + text])
    return vector!
  }

  async dispose(): Promise<void> {
    const worker = this.worker
    this.worker = null
    await worker?.terminate()
  }

  private async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return []
    const reply = await this.call({ op: 'embed', texts })
    return reply.ok ? (reply.vectors ?? []) : []
  }

  private call(request: { op: 'prepare' } | { op: 'embed'; texts: string[] }): Promise<Reply> {
    const worker = this.ensureWorker()
    const id = this.nextId++
    return new Promise<Reply>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (r) => (r.ok ? resolve(r) : reject(new Error(r.error))),
        reject
      })
      worker.postMessage({ id, ...request })
    })
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker
    const { modelsDir, profile, allowRemote } = this.options
    const worker = new Worker(this.options.workerPath, {
      workerData: { modelsDir, model: profile.model, dtype: profile.dtype, allowRemote }
    })
    worker.on('message', (m: Message) => {
      if ('op' in m) {
        this.onProgress(m.progress)
        return
      }
      const p = this.pending.get(m.id)
      this.pending.delete(m.id)
      p?.resolve(m)
    })
    const failAll = (error: Error) => {
      for (const p of this.pending.values()) p.reject(error)
      this.pending.clear()
      if (this.worker === worker) this.worker = null
    }
    worker.on('error', failAll)
    worker.on('exit', (code) => failAll(new Error(`Worker de embeddings saiu (código ${code})`)))
    this.worker = worker
    return worker
  }
}
