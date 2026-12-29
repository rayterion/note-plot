import { countFading, FADING_QUERY } from '../../core/ink'
import { useEffect, useMemo, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useStore } from 'zustand'
import { Canvas } from './canvas/Canvas'
import { toCanvas } from './canvas/mapping'
import { highlightedNotes } from '../../core/highlight'
import { tagsInUse } from '../../core/tags'
import type { CanvasCommand } from './canvas/types'
import { paletteActions } from './paletteActions'
import { AiOverlay } from './components/AiOverlay'
import { BrandMark } from './components/BrandMark'
import { FolderMenu } from './components/FolderMenu'
import { FolderScreen } from './components/FolderScreen'
import { HighlightTray } from './components/HighlightTray'
import { HistoryDialog } from './components/HistoryDialog'
import { SelectionBar } from './components/SelectionBar'
import { ShortcutHelp } from './components/ShortcutHelp'
import { matchShortcut } from './shortcuts'
import { NoteContextMenu } from './components/ContextMenu'
import { SearchBar } from './components/SearchBar'
import { TabBar } from './components/TabBar'
import { TemplateDialog } from './components/TemplateDialog'
import { ThemeMenu } from './components/ThemeMenu'
import { Toast } from './components/Toast'
import { TrashDialog } from './components/TrashDialog'
import { UpdateBadge } from './components/UpdateBadge'
import { ReviewSession } from './study/ReviewSession'
import { SectionPicker, sectionOptions } from './study/SectionPicker'
import { SelectionReviewBar } from './study/SelectionReviewBar'
import { StudyDashboard } from './study/StudyDashboard'
import { StudySettingsDialog } from './study/StudySettingsDialog'
import { SidePanel } from './panel/SidePanel'
import { TextEditor, TextReader } from './panel/TextEditor'
import { Workspace } from './panel/Workspace'
import type { BoardStore } from './store/boardStore'

/** O destaque começa à meia-noite: com o app aberto, é aqui que a janela percebe o dia novo. */
const CHECK_DAY_MS = 60_000

export function App({ store }: { store: BoardStore }): React.JSX.Element {
  const state = useStore(store)

  const [helpOpen, setHelpOpen] = useState(false)
  const [menu, setMenu] = useState<{ noteId: string; x: number; y: number } | null>(null)
  const [maximized, setMaximized] = useState(false)
  const [command, setCommand] = useState<CanvasCommand | null>(null)

  useEffect(() => {
    void store.getState().init()
  }, [store])

  useEffect(() => {
    const check = () => {
      void store.getState().refreshToday()
      // Tinta e selos mudam com o tempo sem nada mudar na pasta; fora da aba Estudos não pedem nada.
      void store.getState().refreshMemory()
      void store.getState().refreshBadges()
    }
    const timer = setInterval(check, CHECK_DAY_MS)
    // Timers param com o computador dormindo: ao voltar, a janela recebe o foco.
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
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
      } else if (action === 'groupArea') {
        const s = store.getState()
        if (!s.review && !s.trash && !s.history && !s.template) {
          e.preventDefault()
          void s.groupSelection()
        }
      } else if (action === 'duplicateNote') {
        const s = store.getState()
        const target = s.selectedNoteId ?? s.panel?.noteId
        // Só com o canvas à vista: numa revisão ou com uma caixa aberta, o atalho não faz nada.
        if (target && s.notes[target] && !s.review && !s.trash && !s.history && !s.template) {
          e.preventDefault()
          void s.duplicateNote(target)
        }
      } else if (
        action === 'closePanel' &&
        !helpOpen &&
        !menu &&
        !store.getState().review &&
        !store.getState().trash &&
        !store.getState().studySettings &&
        !store.getState().template &&
        !store.getState().history
      ) {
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

  // Cada aba tem o seu canvas: só as notas e blocos do espaço aberto (e os fios entre elas).
  const { nodes, edges } = useMemo(() => {
    const notes = Object.values(state.notes).filter((n) => n.space === state.tab)
    const visible = new Set(notes.map((n) => n.id))
    return toCanvas(
      notes,
      Object.values(state.blocks).filter((b) => (b.space ?? 'notes') === state.tab),
      state.links.filter((l) => visible.has(l.fromNoteId) && visible.has(l.toNoteId)),
      state.today,
      Object.values(state.areas).filter((a) => (a.space ?? 'notes') === state.tab)
    )
  }, [state.notes, state.blocks, state.links, state.areas, state.tab, state.today])

  const highlighted = useMemo(() => {
    const notes = Object.values(state.notes)
    return {
      notes: highlightedNotes(notes, 'notes', state.today),
      study: highlightedNotes(notes, 'study', state.today)
    }
  }, [state.notes, state.today])

  // Tinta só na aba Estudos e ligada; o mapa vira Map uma vez por resposta do processo principal.
  const ink = useMemo(
    () =>
      state.tab === 'study' && state.inkEnabled
        ? new Map(Object.entries(state.memory).map(([id, level]) => [id, level] as const))
        : null,
    [state.tab, state.inkEnabled, state.memory]
  )

  const highlight = useMemo(
    () =>
      state.search.results
        ? new Map(state.search.matches.map((m) => [m.noteId, m.match] as const))
        : null,
    [state.search.results, state.search.matches]
  )

  // Tags em uso na pasta (das duas abas), para sugerir no campo de tags.
  const knownTags = useMemo(() => tagsInUse(Object.values(state.notes)), [state.notes])
  const selected = useMemo(
    () => state.selection.filter((id) => state.notes[id]?.space === state.tab),
    [state.selection, state.notes, state.tab]
  )
  const tabBlocks = useMemo(
    () =>
      Object.values(state.blocks)
        .filter((b) => (b.space ?? 'notes') === state.tab)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [state.blocks, state.tab]
  )

  const { screen, panel } = state
  const panelNote = panel ? state.notes[panel.noteId] : undefined
  const menuNote = menu ? state.notes[menu.noteId] : undefined
  const menuBlocks = useMemo(
    () =>
      menuNote
        ? Object.values(state.blocks)
            .filter((b) => (b.space ?? 'notes') === menuNote.space)
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [state.blocks, menuNote]
  )
  const stats = state.studyStats
  const pending = stats?.today ?? 0
  const reviewNote = state.review?.current ? state.notes[state.review.current.noteId] : undefined
  const actions =
    screen.kind === 'board'
      ? paletteActions({
          tab: state.tab,
          theme: state.theme,
          showMinimap: state.showMinimap,
          setShowMinimap: state.setShowMinimap,
          reviewing: state.review !== null,
          pending,
          canvas: (action) => {
            // Com o painel cobrindo tudo, o canvas não tem tamanho: volta a mostrá-lo antes.
            setMaximized(false)
            setCommand((last) => ({ action, seq: (last?.seq ?? 0) + 1 }))
          },
          arrangeAll: () => void state.arrangeAll(),
          copyAiPrompt: () => void state.copyAiPrompt(),
          setTab: state.setTab,
          startReview: () => void state.startReview(),
          setTheme: (theme) => void state.setTheme(theme),
          chooseFolder: () => void state.chooseFolder(),
          openTrash: () => void state.openTrash(),
          showHelp: () => setHelpOpen(true)
        })
      : []
  const aiPrompt = {
    label: state.tab === 'study' ? 'Prompt de flashcards' : 'Prompt para IA',
    title:
      state.tab === 'study'
        ? 'Copia um prompt para uma IA criar e revisar flashcards nesta pasta, no padrão do app. Cole na sua IA e diga a disciplina e o capítulo.'
        : 'Copia um prompt com tudo o que uma IA precisa saber para mexer nesta pasta. Cole na sua IA e diga o que você quer.',
    onCopy: () => void state.copyAiPrompt()
  }
  const sectionPicker = (
    <SectionPicker
      options={sectionOptions(state.blocks, state.sectionCounts, state.reviewSections)}
      selected={state.reviewSections}
      onChange={(ids) => void state.setReviewSections(ids)}
    />
  )

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-start">
          <span className="brand">
            <BrandMark />
            Note Plot
          </span>
          {screen.kind === 'board' && (
            <TabBar
              tab={state.tab}
              pending={pending}
              highlighted={{ notes: highlighted.notes.length, study: highlighted.study.length }}
              onChange={state.setTab}
            />
          )}
        </div>
        {screen.kind === 'board' && (
          <SearchBar
            query={state.search.query}
            results={state.search.results}
            total={state.search.total}
            warnings={state.search.warnings}
            semantic={state.semantic}
            actions={actions}
            onQueryChange={state.setSearchQuery}
            onPick={(noteId) => {
              state.focusNote(noteId)
              void state.openNote(noteId)
            }}
            onCopy={(noteId) => void state.copyNote(noteId)}
            onClear={state.clearSearch}
          />
        )}
        <div className="topbar-end">
          <UpdateBadge status={state.update} onInstall={() => void state.installUpdate()} />
          {screen.kind === 'board' && (
            <FolderMenu
              current={screen.folder}
              recent={state.recentFolders}
              onOpen={state.openFolder}
              onChoose={state.chooseFolder}
              onOpenTrash={() => void state.openTrash()}
            />
          )}
          <ThemeMenu
            theme={state.theme}
            comfort={state.comfort}
            onTheme={(theme) => void state.setTheme(theme)}
            onComfort={state.setComfort}
          />
          <button
            type="button"
            className="icon-button"
            aria-label="Atalhos"
            title="Atalhos (F1)"
            onClick={() => setHelpOpen(true)}
          >
            <CircleHelp size={16} aria-hidden />
          </button>
        </div>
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
              <div className="canvas-slot">
                <Canvas
                  key={`${screen.folder}:${state.tab}`}
                  nodes={nodes}
                  edges={edges}
                  highlight={highlight}
                  ink={ink}
                  focus={state.focus}
                  openNoteId={panel?.noteId ?? null}
                  onNodeMoved={(id, kind, position) =>
                    kind === 'note'
                      ? state.moveNote(id, position)
                      : kind === 'block'
                        ? state.moveBlock(id, position)
                        : state.moveArea(id, position)
                  }
                  onNoteOpen={(id) => void state.openNote(id)}
                  onNoteCopy={(id) => void state.copyNote(id)}
                  onNoteContextMenu={(noteId, x, y) => setMenu({ noteId, x, y })}
                  onNoteSelect={state.selectNote}
                  onSelectionChange={(noteIds, blockIds) => {
                    state.setSelection(noteIds)
                    state.setSelectedBlocks(blockIds)
                  }}
                  onNoteHighlightDismiss={(id) => void state.dismissHighlight(id)}
                  onNoteCheckToggle={(id, index) => void state.toggleCheck(id, index)}
                  onNoteTagClick={(tag) => void state.setSearchQuery(`tag:${tag}`)}
                  onBlockRename={state.renameBlock}
                  onCreateNote={state.createNote}
                  onCreateBlock={state.createBlock}
                  onAddNoteToBlock={state.addNoteToBlock}
                  onNoteCategoryAdd={state.addNoteCategory}
                  onNoteCategoryRemove={state.removeNoteCategory}
                  onNoteCategoryMove={state.moveNoteCategory}
                  onLinkCreate={state.createLink}
                  onLinkRemove={state.removeLink}
                  onNoteEditRequest={(id) => void state.requestEdit(id)}
                  onBlockReview={(blockId) => void state.startReview(blockId)}
                  onBlockDelete={(blockId) => void state.deleteBlock(blockId)}
                  onBlockArrange={(blockId) => void state.arrangeBlock(blockId)}
                  onArrangeAll={() => void state.arrangeAll()}
                  onUserNavigating={state.setUserNavigating}
                  renamingAreaId={state.renamingAreaId}
                  inheritColors={state.inheritColors}
                  showMinimap={state.showMinimap}
                  dockHidden={selected.length >= 2}
                  aiPrompt={aiPrompt}
                  command={command}
                  onCreateArea={(position) => void state.createArea(position)}
                  onAreaRename={(id, name) => void state.renameArea(id, name)}
                  onAreaRenameCancel={state.cancelAreaRename}
                  onAreaRecolor={(id, color) => void state.recolorArea(id, color)}
                  onAreaToggleCollapse={(id) => void state.toggleAreaCollapsed(id)}
                  onAreaResize={(id, rect) => void state.resizeArea(id, rect)}
                  onAreaArrange={(id) => void state.arrangeArea(id)}
                  onAreaDelete={(id) => void state.deleteArea(id)}
                  onAreaReview={(id) => void state.reviewArea(id)}
                  onAreaFocus={state.focusArea}
                  onInheritColors={state.setInheritColors}
                  onShowMinimap={state.setShowMinimap}
                />
                {!state.review && (
                  <HighlightTray
                    notes={highlighted[state.tab]}
                    onPick={(noteId) => {
                      state.focusNote(noteId)
                      void state.openNote(noteId)
                    }}
                    onDismiss={(noteId) => void state.dismissHighlight(noteId)}
                    onDismissAll={() => void state.dismissAllHighlights()}
                  />
                )}
                {!state.review && selected.length >= 2 && (
                  <SelectionBar
                    count={selected.length}
                    space={state.tab}
                    blocks={tabBlocks}
                    onColor={(color) => void state.bulkSetColor(color)}
                    onCategory={(blockId) => void state.bulkAddCategory(blockId)}
                    onTag={(tag) => void state.bulkAddTag(tag)}
                    onMove={(space) => void state.bulkMoveToSpace(space)}
                    onDelete={() => void state.bulkDelete()}
                    onGroup={() => void state.groupSelection()}
                  >
                    {state.tab === 'study' && state.selectionDue !== null && (
                      <SelectionReviewBar
                        total={state.selection.length}
                        due={state.selectionDue}
                        onReview={() => void state.startSelectionReview()}
                      />
                    )}
                  </SelectionBar>
                )}
                {state.tab === 'study' && stats && !state.review && (
                  <StudyDashboard
                    stats={stats}
                    banner={state.awayBanner}
                    onReview={() => void state.startReview()}
                    onDismissBanner={state.dismissBanner}
                    onSettings={() => void state.openStudySettings()}
                    inkEnabled={state.inkEnabled}
                    onToggleInk={state.setInkEnabled}
                    timer={state.reviewTimer}
                    onTimerChange={state.setReviewTimer}
                    fading={countFading(state.memory)}
                    onShowFading={() => void state.setSearchQuery(FADING_QUERY)}
                    sections={sectionPicker}
                    sectionPending={state.sectionPending}
                  />
                )}
                {state.review && (
                  <ReviewSession
                    review={state.review}
                    title={reviewNote?.title ?? ''}
                    Reader={TextReader}
                    onReveal={state.reveal}
                    onAnswer={(rating) => void state.answer(rating)}
                    onUndo={() => void state.undoAnswer()}
                    onBury={() => void state.buryCurrent()}
                    onSuspend={() => void state.suspendCurrent()}
                    onEdit={() =>
                      state.review?.current && void state.openNote(state.review.current.noteId)
                    }
                    onCopy={() =>
                      state.review?.current && void state.copyNote(state.review.current.noteId)
                    }
                    onClose={state.endReview}
                    sections={state.review.noteIds ? undefined : sectionPicker}
                    timer={state.reviewTimer}
                  />
                )}
              </div>
            }
            panel={
              panel && (
                <SidePanel
                  key={panel.noteId}
                  panel={panel}
                  title={panelNote?.title ?? ''}
                  icon={panelNote?.icon ?? null}
                  color={panelNote?.color ?? null}
                  highlightDate={panelNote?.highlightDate ?? null}
                  today={state.today}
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
                  onDelete={() => {
                    setMaximized(false)
                    void state.deleteNote(panel.noteId)
                  }}
                  onHighlightChange={(date) => void state.setNoteHighlight(panel.noteId, date)}
                  onHighlightDismiss={() => void state.dismissHighlight(panel.noteId)}
                  tags={panelNote?.tags ?? []}
                  knownTags={knownTags}
                  onTagsChange={(tags) => void state.setNoteTags(panel.noteId, tags)}
                  onHistory={() => void state.openHistory(panel.noteId)}
                  onDuplicate={() => void state.duplicateNote(panel.noteId)}
                  onToggleTask={(index) => void state.toggleCheck(panel.noteId, index)}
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
          space={menuNote.space}
          blocks={menuBlocks}
          categoryIds={menuNote.categoryIds}
          highlightDate={menuNote.highlightDate}
          onHighlightChange={(date) => void state.setNoteHighlight(menu.noteId, date)}
          onToggleCategory={(blockId, checked) =>
            void (checked
              ? state.addNoteCategory(menu.noteId, blockId)
              : state.removeNoteCategory(menu.noteId, blockId))
          }
          onMove={(space) => void state.moveToSpace(menu.noteId, space)}
          onDelete={() => void state.deleteNote(menu.noteId)}
          onOpen={() => void state.openNote(menu.noteId)}
          onCopy={() => void state.copyNote(menu.noteId)}
          onCopyWithTitle={() => void state.copyNote(menu.noteId, { withTitle: true })}
          onCopyTemplate={() => void state.startTemplateCopy(menu.noteId)}
          onColor={(color) => void state.setNoteStyle(menu.noteId, { color })}
          onIcon={(icon) => void state.setNoteStyle(menu.noteId, { icon })}
          onDuplicate={() => void state.duplicateNote(menu.noteId)}
          onHistory={() => void state.openHistory(menu.noteId)}
          tags={menuNote.tags}
          knownTags={knownTags}
          onTagsChange={(tags) => void state.setNoteTags(menu.noteId, tags)}
          onClose={() => setMenu(null)}
        />
      )}
      <AiOverlay
        status={state.ai}
        touched={state.aiTouched}
        onStop={() => void state.stopAiMode()}
        following={state.aiFollow}
        onToggleFollow={state.toggleAiFollow}
      />
      <Toast toast={state.toast} onUndo={(undo) => void state.undo(undo)} />
      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
      {state.template && (
        <TemplateDialog
          key={state.template.noteId}
          title={state.notes[state.template.noteId]?.title ?? ''}
          vars={state.template.vars}
          onCopy={(vars, withTitle) =>
            state.template && void state.copyNote(state.template.noteId, { vars, withTitle })
          }
          onClose={state.closeTemplate}
        />
      )}
      {state.studySettings && (
        <StudySettingsDialog
          settings={state.studySettings}
          onSave={(patch) => void state.saveStudySettings(patch)}
          onClose={state.closeStudySettings}
          phone={state.phoneSync}
        />
      )}
      {state.history && (
        <HistoryDialog
          history={state.history}
          title={state.notes[state.history.noteId]?.title ?? ''}
          onPick={(versionId) => void state.pickVersion(versionId)}
          onRestore={() => void state.restoreVersion()}
          onClose={state.closeHistory}
        />
      )}
      {state.trash && (
        <TrashDialog
          items={state.trash}
          onRestore={(trashId) => void state.restoreTrashItem(trashId)}
          onEmpty={() => void state.emptyTrash()}
          onClose={state.closeTrash}
        />
      )}
    </div>
  )
}
