interface FolderScreenProps {
  reason: 'first-run' | 'missing'
  missingFolder?: string
  onChoose: () => void
  onRetry: () => void
}

export function FolderScreen({
  reason,
  missingFolder,
  onChoose,
  onRetry
}: FolderScreenProps): React.JSX.Element {
  return (
    <div className="folder-screen" data-testid="folder-screen">
      {reason === 'first-run' ? (
        <>
          <h1>Bem-vindo ao Note Plot</h1>
          <p>Escolha a pasta onde ficarão suas notas. Ela pode estar num drive compartilhado.</p>
        </>
      ) : (
        <>
          <h1>Pasta não encontrada</h1>
          <p>
            A pasta <code>{missingFolder}</code> não está acessível (o drive pode estar desmontado).
          </p>
          <p>Nada foi apagado. Conecte o drive e tente de novo, ou escolha outra pasta.</p>
        </>
      )}
      <div className="folder-actions">
        <button type="button" onClick={onChoose}>
          {reason === 'first-run' ? 'Escolher pasta' : 'Escolher outra pasta'}
        </button>
        {reason === 'missing' && (
          <button type="button" onClick={onRetry}>
            Tentar de novo
          </button>
        )}
      </div>
    </div>
  )
}
