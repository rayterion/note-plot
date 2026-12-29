// Aparência das cores e ícones de nota. Os nomes (e a validação) ficam no núcleo: core/style.ts.

import {
  Bot,
  BookOpen,
  Brain,
  Briefcase,
  Calendar,
  CircleHelp,
  Code,
  DollarSign,
  File,
  Flag,
  Heart,
  House,
  Image,
  Key,
  LayoutTemplate,
  Lightbulb,
  Link,
  List,
  Mail,
  Map,
  Music,
  SquareCheck,
  Star,
  StickyNote,
  TriangleAlert,
  User,
  Wrench,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { NOTE_COLORS, type NoteColor, type NoteIcon } from '../../core/style'

/** Cor de cada nota: muda com o tema, então aponta para a variável (styles/tokens.css). */
export const NOTE_COLOR_CSS = Object.fromEntries(
  NOTE_COLORS.map((c) => [c, `var(--c-${c})`])
) as Record<NoteColor, string>

export const ICON_COMPONENTS: Record<NoteIcon, LucideIcon> = {
  nota: StickyNote,
  prompt: Bot,
  template: LayoutTemplate,
  livro: BookOpen,
  lista: List,
  tarefa: SquareCheck,
  ideia: Lightbulb,
  codigo: Code,
  alerta: TriangleAlert,
  link: Link,
  pergunta: CircleHelp,
  estrela: Star,
  bandeira: Flag,
  calendario: Calendar,
  pessoa: User,
  casa: House,
  trabalho: Briefcase,
  dinheiro: DollarSign,
  chave: Key,
  email: Mail,
  arquivo: File,
  imagem: Image,
  mapa: Map,
  musica: Music,
  cerebro: Brain,
  ferramenta: Wrench,
  coracao: Heart,
  raio: Zap
}

export const ICON_LABELS: Record<NoteIcon, string> = {
  nota: 'Nota',
  prompt: 'Prompt',
  template: 'Template',
  livro: 'Livro',
  lista: 'Lista',
  tarefa: 'Tarefa',
  ideia: 'Ideia',
  codigo: 'Código',
  alerta: 'Alerta',
  link: 'Link',
  pergunta: 'Pergunta',
  estrela: 'Estrela',
  bandeira: 'Bandeira',
  calendario: 'Calendário',
  pessoa: 'Pessoa',
  casa: 'Casa',
  trabalho: 'Trabalho',
  dinheiro: 'Dinheiro',
  chave: 'Chave',
  email: 'E-mail',
  arquivo: 'Arquivo',
  imagem: 'Imagem',
  mapa: 'Mapa',
  musica: 'Música',
  cerebro: 'Cérebro',
  ferramenta: 'Ferramenta',
  coracao: 'Coração',
  raio: 'Raio'
}

export function NoteIconView({
  icon,
  size = 14
}: {
  icon: NoteIcon
  size?: number
}): React.JSX.Element {
  const Icon = ICON_COMPONENTS[icon]
  return <Icon size={size} data-icon={icon} aria-label={ICON_LABELS[icon]} />
}

export const wordsLabel = (n: number): string =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? 'palavra' : 'palavras'}`
