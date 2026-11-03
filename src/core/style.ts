// Cor e ícone por nota (Fase 6): conjuntos fixos, para parecerem iguais no Windows e no Ubuntu.

export const NOTE_COLORS = [
  'vermelho',
  'laranja',
  'amarelo',
  'verde',
  'azul',
  'roxo',
  'rosa',
  'cinza'
] as const

export const NOTE_ICONS = [
  'nota',
  'prompt',
  'template',
  'livro',
  'lista',
  'tarefa',
  'ideia',
  'codigo',
  'alerta',
  'link',
  'pergunta',
  'estrela',
  'bandeira',
  'calendario',
  'pessoa',
  'casa',
  'trabalho',
  'dinheiro',
  'chave',
  'email',
  'arquivo',
  'imagem',
  'mapa',
  'musica',
  'cerebro',
  'ferramenta',
  'coracao',
  'raio'
] as const

export type NoteColor = (typeof NOTE_COLORS)[number]
export type NoteIcon = (typeof NOTE_ICONS)[number]

export const isNoteColor = (v: unknown): v is NoteColor =>
  typeof v === 'string' && (NOTE_COLORS as readonly string[]).includes(v)

export const isNoteIcon = (v: unknown): v is NoteIcon =>
  typeof v === 'string' && (NOTE_ICONS as readonly string[]).includes(v)
