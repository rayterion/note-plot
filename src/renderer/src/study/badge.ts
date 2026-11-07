import type { StudyBadge } from '../../../core/studyService'

const pad = (n: number) => String(n).padStart(2, '0')

/** Texto curto do selo de estudo no cartão. */
export function badgeLabel(badge: StudyBadge): string {
  const base = (() => {
    switch (badge.status) {
      case 'new':
        return badge.nextIn ? `Nova · revisar ${badge.nextIn}` : 'Nova'
      case 'due':
        return 'Para hoje'
      case 'overdue':
        return `Atrasada · ${badge.overdueDays} d`
      case 'suspended':
        return 'Pausada'
      case 'buried':
        return 'Adiada'
      default: {
        if (badge.nextIn) return `Próxima · em ${badge.nextIn}`
        const d = new Date(badge.due)
        return `Próxima · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
      }
    }
  })()
  return badge.changed ? `${base} · mudou` : base
}

/** Dica do selo: o card agendado mostra o tempo no selo e a data exata aqui. */
export function badgeTitle(badge: StudyBadge): string | undefined {
  if (badge.status !== 'scheduled') return undefined
  const d = new Date(badge.due)
  return `Próxima revisão: ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}
