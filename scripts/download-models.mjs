// Baixa o modelo de embeddings para .models/ (usado pelos testes de integração e e2e da busca semântica).
import { env, pipeline } from '@huggingface/transformers'

env.cacheDir = new URL('../.models/', import.meta.url).pathname
await pipeline('feature-extraction', 'Xenova/multilingual-e5-small', { dtype: 'q8' })
console.log(`Modelo pronto em ${env.cacheDir}`)
