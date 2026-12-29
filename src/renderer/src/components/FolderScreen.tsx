import { FolderOpen } from 'lucide-react'
import type { RecentFolder } from '../../../shared/ipc'
import { BrandMark } from './BrandMark'

interface FolderScreenProps {
  reason: 'first-run' | 'missing'
  missingFolder?: string
  recent?: RecentFolder[]
  onChoose: () => void
  onRetry: () => void
  onOpen?: (folder: string) => void
}

export function FolderScreen({
  reason,
  missingFolder,
  recent = [],
  onChoose,
  onRetry,
  onOpen
}: FolderScreenProps): React.JSX.Element {
  const available = recent.filter((r) => r.exists && r.folder !== missingFolder)
  return (
    <div className="folder-screen" data-testid="folder-screen">
      <div className="aurora" aria-hidden="true" />
      <div className="folder-welcome">
        <BrandMark size={64} />
        {reason === 'first-run' ? (
          <>
            <h1>Bem-vindo ao Note Plot</h1>
            <p>Escolha a pasta onde ficarão suas notas. Ela pode estar num drive compartilhado.</p>
          </>
        ) : (
          <>
            <h1>Pasta não encontrada</h1>
            <p>
              A pasta <code>{missingFolder}</code> não está acessível (o drive pode estar
              desmontado).
            </p>
            <p>Nada foi apagado. Conecte o drive e tente de novo, ou escolha outra pasta.</p>
          </>
        )}
        <div className="folder-actions">
          <button type="button" className="aurora-button" onClick={onChoose}>
            {reason === 'first-run' ? 'Escolher pasta' : 'Escolher outra pasta'}
          </button>
          {reason === 'missing' && (
            <button type="button" onClick={onRetry}>
              Tentar de novo
            </button>
          )}
        </div>
        {onOpen && available.length > 0 && (
          <div className="folder-recents">
            <h2>Pastas recentes</h2>
            {available.map((r) => (
              <button
                key={r.folder}
                type="button"
                title={r.folder}
                onClick={() => onOpen(r.folder)}
              >
                <FolderOpen size={16} aria-hidden />
                <span>{r.folder}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
