import { useEffect, useMemo } from 'react'
import { useStore } from 'zustand'
import { Canvas } from './canvas/Canvas'
import { toCanvas } from './canvas/mapping'
import { FolderScreen } from './components/FolderScreen'
import { SearchBar } from './components/SearchBar'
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

  const highlight = useMemo(
    () =>
      state.search.results
        ? new Map(state.search.results.map((r) => [r.noteId, r.match] as const))
        : null,
    [state.search.results]
  )

  const { screen } = state

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Note Plot</span>
        {screen.kind === 'board' && (
          <>
            <SearchBar
              query={state.search.query}
              results={state.search.results}
              warnings={state.search.warnings}
              semantic={state.semantic}
              onQueryChange={state.setSearchQuery}
              onPick={state.focusNote}
              onClear={state.clearSearch}
            />
            <span className="folder-path" data-testid="folder-path" title={screen.folder}>
              {screen.folder}
            </span>
          </>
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
            highlight={highlight}
            focus={state.focus}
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
