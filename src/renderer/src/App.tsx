import { useEffect, useMemo, useState } from 'react'
import { useStore } from 'zustand'
import { Canvas } from './canvas/Canvas'
import { toCanvas } from './canvas/mapping'
import { FolderMenu } from './components/FolderMenu'
import { FolderScreen } from './components/FolderScreen'
import { ShortcutHelp } from './components/ShortcutHelp'
import { matchShortcut } from './shortcuts'
import { NoteContextMenu } from './components/ContextMenu'
import { SearchBar } from './components/SearchBar'
import { Toast } from './components/Toast'
import { SidePanel } from './panel/SidePanel'
import { TextEditor } from './panel/TextEditor'
import { Workspace } from './panel/Workspace'
import type { BoardStore } from './store/boardStore'

export function App({ store }: { store: BoardStore }): React.JSX.Element {
  const state = useStore(store)

  const [helpOpen, setHelpOpen] = useState(false)
  const [menu, setMenu] = useState<{ noteId: string; x: number; y: number } | null>(null)
  const [maximized, setMaximized] = useState(false)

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
      } else if (action === 'copyNote') {
        // Com o foco no painel, copia a nota aberta; senão, a selecionada no canvas.
        const { panel, selectedNoteId } = store.getState()
        const inPanel = document.activeElement?.closest('.side-panel') !== null
        const target = (inPanel ? panel?.noteId : selectedNoteId) ?? panel?.noteId
        if (target) {
          e.preventDefault()
          void store.getState().copyNote(target)
        }
      } else if (action === 'closePanel' && !helpOpen && !menu) {
        if (store.getState().panel) {
          e.preventDefault()
          setMaximized(false)
          void store.getState().closePanel()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store, helpOpen, menu])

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

  const { screen, panel } = state
  const panelNote = panel ? state.notes[panel.noteId] : undefined
  const menuNote = menu ? state.notes[menu.noteId] : undefined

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
              onPick={(noteId) => {
                state.focusNote(noteId)
                void state.openNote(noteId)
              }}
              onCopy={(noteId) => void state.copyNote(noteId)}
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
          <Workspace
            maximized={maximized}
            canvas={
              <Canvas
                key={screen.folder}
                nodes={nodes}
                edges={edges}
                highlight={highlight}
                focus={state.focus}
                openNoteId={panel?.noteId ?? null}
                onNodeMoved={(id, kind, position) =>
                  kind === 'note' ? state.moveNote(id, position) : state.moveBlock(id, position)
                }
                onNoteOpen={(id) => void state.openNote(id)}
                onNoteCopy={(id) => void state.copyNote(id)}
                onNoteContextMenu={(noteId, x, y) => setMenu({ noteId, x, y })}
                onNoteSelect={state.selectNote}
                onBlockRename={state.renameBlock}
                onCreateNote={state.createNote}
                onCreateBlock={state.createBlock}
                onAddNoteToBlock={state.addNoteToBlock}
                onNoteCategoryChange={state.changeNoteCategory}
                onLinkCreate={state.createLink}
                onLinkRemove={state.removeLink}
                onNoteEditRequest={(id) => void state.requestEdit(id)}
              />
            }
            panel={
              panel && (
                <SidePanel
                  key={panel.noteId}
                  panel={panel}
                  title={panelNote?.title ?? ''}
                  icon={panelNote?.icon ?? null}
                  color={panelNote?.color ?? null}
                  maximized={maximized}
                  Editor={TextEditor}
                  onChange={state.editPanel}
                  onSave={() => void state.savePanel()}
                  onClose={() => {
                    setMaximized(false)
                    void state.closePanel()
                  }}
                  onCopy={() => void state.copyNote(panel.noteId)}
                  onResolve={(choice) => void state.resolveConflict(choice)}
                  onToggleMaximize={() => setMaximized((m) => !m)}
                  onRename={(title) => void state.renameNote(panel.noteId, title)}
                />
              )
            }
          />
        )}
      </main>
      {menu && menuNote && (
        <NoteContextMenu
          x={menu.x}
          y={menu.y}
          color={menuNote.color}
          icon={menuNote.icon}
          onOpen={() => void state.openNote(menu.noteId)}
          onCopy={() => void state.copyNote(menu.noteId)}
          onCopyWithTitle={() => void state.copyNote(menu.noteId, { withTitle: true })}
          onColor={(color) => void state.setNoteStyle(menu.noteId, { color })}
          onIcon={(icon) => void state.setNoteStyle(menu.noteId, { icon })}
          onClose={() => setMenu(null)}
        />
      )}
      <Toast toast={state.toast} />
      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
    </div>
  )
}
