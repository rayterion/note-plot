import { useEffect, useMemo, useState } from 'react'
import { useStore } from 'zustand'
import { Canvas } from './canvas/Canvas'
import { toCanvas } from './canvas/mapping'
import { FolderMenu } from './components/FolderMenu'
import { FolderScreen } from './components/FolderScreen'
import { ShortcutHelp } from './components/ShortcutHelp'
import { matchShortcut } from './shortcuts'
import { SearchBar } from './components/SearchBar'
import type { BoardStore } from './store/boardStore'

export function App({ store }: { store: BoardStore }): React.JSX.Element {
  const state = useStore(store)

  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    void store.getState().init()
  }, [store])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = matchShortcut(e)
      if (action === 'openFolder') {
        e.preventDefault()
        void store.getState().chooseFolder()
      } else if (action === 'help') {
        e.preventDefault()
        setHelpOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store])

  const { nodes, edges } = useMemo(
    () => toCanvas(Object.values(state.notes), Object.values(state.blocks), state.links),
    [state.notes, state.blocks, state.links]
  )

  const highlight = useMemo(
    () =>
      state.search.results
        ? new Map(state.search.matches.map((m) => [m.noteId, m.match] as const))
        : null,
    [state.search.results, state.search.matches]
  )

  const { screen } = state

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Note Plot</span>
        <button
          type="button"
          className="help-button"
          title="Atalhos (F1)"
          onClick={() => setHelpOpen(true)}
        >
          ?
        </button>
        {screen.kind === 'board' && (
          <>
            <SearchBar
              query={state.search.query}
              results={state.search.results}
              total={state.search.total}
              warnings={state.search.warnings}
              semantic={state.semantic}
              onQueryChange={state.setSearchQuery}
              onPick={state.focusNote}
              onClear={state.clearSearch}
            />
            <FolderMenu
              current={screen.folder}
              recent={state.recentFolders}
              onOpen={state.openFolder}
              onChoose={state.chooseFolder}
            />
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
            recent={state.recentFolders}
            onChoose={state.chooseFolder}
            onRetry={state.init}
            onOpen={state.openFolder}
          />
        )}
        {screen.kind === 'board' && (
          <Canvas
            key={screen.folder}
            nodes={nodes}
            edges={edges}
            highlight={highlight}
            focus={state.focus}
            editingNoteId={state.editingNoteId}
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
            onNoteEditRequest={state.requestEdit}
          />
        )}
      </main>
      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
    </div>
  )
}
