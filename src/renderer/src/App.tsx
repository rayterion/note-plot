import { useEffect, useMemo } from 'react'
import { useStore } from 'zustand'
import { Canvas } from './canvas/Canvas'
import { toCanvas } from './canvas/mapping'
import { FolderScreen } from './components/FolderScreen'
import type { BoardStore } from './store/boardStore'

export function App({ store }: { store: BoardStore }): React.JSX.Element {
  const state = useStore(store)

  useEffect(() => {
    void store.getState().init()
  }, [store])

  const { nodes, edges } = useMemo(
    () => toCanvas(Object.values(state.notes), Object.values(state.blocks), state.links),
    [state.notes, state.blocks, state.links]
  )

  const { screen } = state

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Note Plot</span>
        {screen.kind === 'board' && (
          <span className="folder-path" data-testid="folder-path" title={screen.folder}>
            {screen.folder}
          </span>
        )}
      </header>
      {state.error && (
        <div className="error-banner" role="alert">
          <span>{state.error}</span>
          <button type="button" onClick={state.dismissError}>
            Fechar
          </button>
        </div>
      )}
      <main className="canvas-area">
        {screen.kind === 'loading' && <div className="loading">Abrindo…</div>}
        {screen.kind === 'choose' && (
          <FolderScreen
            reason={screen.reason}
            missingFolder={screen.reason === 'missing' ? screen.missingFolder : undefined}
            onChoose={state.chooseFolder}
            onRetry={state.init}
          />
        )}
        {screen.kind === 'board' && (
          <Canvas
            key={screen.folder}
            nodes={nodes}
            edges={edges}
            onNodeMoved={(id, kind, position) =>
              kind === 'note' ? state.moveNote(id, position) : state.moveBlock(id, position)
            }
            onNoteTextChange={state.editNoteText}
            onBlockRename={state.renameBlock}
            onCreateNote={state.createNote}
            onCreateBlock={state.createBlock}
            onAddNoteToBlock={state.addNoteToBlock}
            onNoteCategoryChange={state.changeNoteCategory}
            onLinkCreate={state.createLink}
            onLinkRemove={state.removeLink}
          />
        )}
      </main>
    </div>
  )
}
