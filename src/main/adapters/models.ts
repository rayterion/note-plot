// Perfis de modelo de embeddings. Trocar de modelo = trocar o perfil (o cache se invalida sozinho).

export interface ModelProfile {
  model: string
  dtype: 'q8' | 'fp32'
  queryPrefix: string
  passagePrefix: string
  /** Calibrados com notas reais em português; ver docs/PROJETO.md. */
  minScore: number
  margin: number
  limit: number
}

export const MULTILINGUAL_E5_SMALL: ModelProfile = {
  model: 'Xenova/multilingual-e5-small',
  dtype: 'q8',
  queryPrefix: 'query: ',
  passagePrefix: 'passage: ',
  minScore: 0.84,
  margin: 0.02,
  limit: 5
}
