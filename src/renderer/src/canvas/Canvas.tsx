// Único ponto do app que conhece o React Flow.

import {
  applyNodeChanges,
  Background,
  Controls,
  Handle,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore as useFlowStore,
  type EdgeChange,
  type NodeChange,
  type NodeProps
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { BlockCard } from './BlockCard'
import {
  findDropTarget,
  HANDLES,
  createMatchStore,
  matchStates,
  pointerOf,
  toFlowEdges,
  toFlowNodes,
  type BlockNode,
  type FlowEdge,
  type FlowNode,
  type MatchState,
  type MatchStore,
  type NoteNode
} from './flow'
import { FarNoteCard, NoteCard } from './NoteCard'
import { farTitlePx, isFarZoom } from './farScale'
import { matchShortcut } from '../shortcuts'
import type { CanvasActions, CanvasNodeKind, CanvasProps } from './types'

// Contextos com valor estável: mudar as props do canvas não re-renderiza milhares de nós.
const ActionsContext = createContext<CanvasActions | null>(null)
const OpenNoteContext = createContext<string | null>(null)
const MatchContext = createContext<MatchStore | null>(null)

const isFar = (s: { transform: [number, number, number] }) => isFarZoom(s.transform[2])
const farTitle = (s: { transform: [number, number, number] }) =>
  isFarZoom(s.transform[2]) ? farTitlePx(s.transform[2]) : null

/**
 * Põe o tamanho do título de longe numa variável CSS do canvas: um só estilo muda enquanto o zoom
 * anda, em vez de re-renderizar milhares de cartões.
 */
function FarTitleScale({ target }: { target: React.RefObject<HTMLDivElement | null> }): null {
  const px = useFlowStore(farTitle)
  useLayoutEffect(() => {
    const el = target.current
    if (!el) return
    if (px === null) el.style.removeProperty('--far-title')
    else el.style.setProperty('--far-title', `${px}px`)
  }, [px, target])
  return null
}

function useMatch(id: string): MatchState | undefined {
  const store = useContext(MatchContext)!
  return useSyncExternalStore(
    (listener) => store.subscribe(id, listener),
    () => store.get(id)
  )
}

function useActions(): CanvasActions {
  const actions = useContext(ActionsContext)
  if (!actions) throw new Error('Canvas actions ausentes')
  return actions
}

const NoteNodeView = memo(function NoteNodeView({
  id,
  data
}: NodeProps<NoteNode>): React.JSX.Element {
  const actions = useActions()
  const isOpen = useContext(OpenNoteContext) === id
  const match = useMatch(id)
  const far = useFlowStore(isFar)
  return (
    <div data-note-id={id} className={isOpen ? 'np-node open' : 'np-node'} data-match={match}>
      <Handle id={HANDLES.catIn} type="target" position={Position.Top} isConnectable={false} />
      <Handle id={HANDLES.linkIn} type="target" position={Position.Left} isConnectable={false} />
      {far ? (
        <FarNoteCard
          title={data.title}
          color={data.color}
          icon={data.icon}
          onOpen={() => actions.onNoteEditRequest(id)}
        />
      ) : (
        <NoteCard
          {...data}
          onOpen={() => actions.onNoteOpen(id)}
          onCopy={() => actions.onNoteCopy(id)}
        />
      )}
      <Handle
        id={HANDLES.linkOut}
        type="source"
        position={Position.Right}
        className="link-handle"
        title="Arraste até outra nota para ligar"
      />
    </div>
  )
})

const BlockNodeView = memo(function BlockNodeView({
  id,
  data
}: NodeProps<BlockNode>): React.JSX.Element {
  const actions = useActions()
  const match = useMatch(id)
  return (
    <div data-block-id={id} className="np-node" data-match={match}>
      <BlockCard
        name={data.name}
        color={data.color}
        onRename={(name) => actions.onBlockRename(id, name)}
        onAddNote={() => actions.onAddNoteToBlock(id)}
        onReview={data.reviewable ? () => actions.onBlockReview(id) : undefined}
        onDelete={() => actions.onBlockDelete(id)}
      />
      <Handle id={HANDLES.catOut} type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
})

const nodeTypes = { note: NoteNodeView, block: BlockNodeView }

function targetUnderPointer(event: MouseEvent | TouchEvent) {
  const p = pointerOf(event)
  return p ? findDropTarget(document.elementsFromPoint(p.x, p.y)) : null
}

const FOCUS_ZOOM = 1
const FOCUS_MS = 400

function CanvasInner({
  nodes,
  edges,
  highlight,
  focus,
  openNoteId,
  ...actions
}: CanvasProps): React.JSX.Element {
  const [flowNodes, setFlowNodes] = useState<FlowNode[]>(() => toFlowNodes(nodes, []))
  const [lastNodes, setLastNodes] = useState(nodes)
  if (nodes !== lastNodes) {
    // Sincroniza com as props durante a renderização (padrão recomendado pelo React).
    setLastNodes(nodes)
    setFlowNodes((prev) => toFlowNodes(nodes, prev))
  }
  const [matchStore] = useState(createMatchStore)
  useLayoutEffect(() => {
    matchStore.set(matchStates(nodes, highlight))
  }, [matchStore, nodes, highlight])

  // Fios vêm das props; só a seleção (para apagar com Delete) é estado local.
  const [selectedEdges, setSelectedEdges] = useState<ReadonlySet<string>>(new Set())
  // As props mudam a cada render do App; os nós recebem funções estáveis que leem a versão atual.
  const actionsRef = useRef(actions)
  useLayoutEffect(() => {
    actionsRef.current = actions
  })
  const stableActions = useMemo<CanvasActions>(
    () => ({
      onNodeMoved: (...a) => actionsRef.current.onNodeMoved(...a),
      onNoteOpen: (...a) => actionsRef.current.onNoteOpen(...a),
      onNoteCopy: (...a) => actionsRef.current.onNoteCopy(...a),
      onNoteContextMenu: (...a) => actionsRef.current.onNoteContextMenu(...a),
      onNoteSelect: (...a) => actionsRef.current.onNoteSelect(...a),
      onBlockReview: (...a) => actionsRef.current.onBlockReview(...a),
      onBlockDelete: (...a) => actionsRef.current.onBlockDelete(...a),
      onBlockRename: (...a) => actionsRef.current.onBlockRename(...a),
      onCreateNote: (...a) => actionsRef.current.onCreateNote(...a),
      onCreateBlock: (...a) => actionsRef.current.onCreateBlock(...a),
      onAddNoteToBlock: (...a) => actionsRef.current.onAddNoteToBlock(...a),
      onNoteCategoryChange: (...a) => actionsRef.current.onNoteCategoryChange(...a),
      onLinkCreate: (...a) => actionsRef.current.onLinkCreate(...a),
      onLinkRemove: (...a) => actionsRef.current.onLinkRemove(...a),
      onNoteEditRequest: (...a) => actionsRef.current.onNoteEditRequest(...a)
    }),
    []
  )

  const flowEdges = useMemo(
    () => toFlowEdges(edges).map((e) => ({ ...e, selected: selectedEdges.has(e.id) })),
    [edges, selectedEdges]
  )
  function onEdgesChange(changes: EdgeChange<FlowEdge>[]) {
    const selects = changes.filter((c) => c.type === 'select')
    if (selects.length === 0) return
    setSelectedEdges((prev) => {
      const next = new Set(prev)
      for (const c of selects) {
        if (c.selected) next.add(c.id)
        else next.delete(c.id)
      }
      return next
    })
  }
  const wrapper = useRef<HTMLDivElement>(null)
  const { screenToFlowPosition, setCenter, getNode, getZoom, fitView } = useReactFlow()

  // Clique num resultado da busca: leva o canvas até a nota.
  useEffect(() => {
    if (!focus) return
    const center = (duration: number) => {
      const node = getNode(focus.noteId)
      if (!node) return
      const w = node.measured?.width ?? 0
      const h = node.measured?.height ?? 0
      return setCenter(node.position.x + w / 2, node.position.y + h / 2, {
        zoom: Math.max(getZoom(), FOCUS_ZOOM),
        duration
      })
    }
    // De longe o cartão tem outro tamanho (só o título); depois de aproximar, centraliza de novo
    // com a medida do cartão completo.
    let cancelled = false
    void center(FOCUS_MS)?.then(() => {
      requestAnimationFrame(() => {
        if (!cancelled) void center(FOCUS_MS / 2)
      })
    })
    return () => {
      cancelled = true
    }
  }, [focus, getNode, getZoom, setCenter])

  function viewportCenter() {
    const rect = wrapper.current!.getBoundingClientRect()
    return screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }

  const { onCreateNote, onCreateBlock } = actions
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = matchShortcut(e)
      if (action !== 'newNote' && action !== 'newBlock' && action !== 'fitView') return
      e.preventDefault()
      if (action === 'fitView') {
        void fitView({ maxZoom: 1, duration: 300 })
        return
      }
      const rect = wrapper.current!.getBoundingClientRect()
      const center = screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      })
      if (action === 'newNote') onCreateNote(center)
      else onCreateBlock(center)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fitView, screenToFlowPosition, onCreateNote, onCreateBlock])

  return (
    <ActionsContext.Provider value={stableActions}>
      <MatchContext.Provider value={matchStore}>
        <OpenNoteContext.Provider value={openNoteId}>
          <div
            className={highlight ? 'canvas searching' : 'canvas'}
            data-testid="canvas"
            ref={wrapper}
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).classList.contains('react-flow__pane')) {
                actions.onCreateNote(screenToFlowPosition({ x: e.clientX, y: e.clientY }))
              }
            }}
          >
            <ReactFlow<FlowNode, FlowEdge>
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              onNodesChange={(changes: NodeChange<FlowNode>[]) =>
                setFlowNodes((ns) => applyNodeChanges(changes, ns))
              }
              onNodeClick={(_event, node) => {
                if (node.type === 'note') actions.onNoteSelect(node.id)
              }}
              onNodeContextMenu={(event, node) => {
                if (node.type !== 'note') return
                event.preventDefault()
                actions.onNoteContextMenu(node.id, event.clientX, event.clientY)
              }}
              onNodeDragStop={(_event, _node, dragged) => {
                for (const n of dragged)
                  actions.onNodeMoved(n.id, n.type as CanvasNodeKind, n.position)
              }}
              // Fio de categoria: soltar a ponta do bloco sobre outro bloco muda a categoria.
              onReconnect={() => {}}
              onReconnectEnd={(event, edge) => {
                const target = targetUnderPointer(event)
                if (target?.kind === 'block' && target.id !== edge.source) {
                  actions.onNoteCategoryChange(edge.target, target.id)
                }
              }}
              // Fio nota↔nota: arrastar do ponto à direita da nota e soltar sobre outra nota.
              onConnectEnd={(event, state) => {
                const from = state.fromNode?.id
                const target = targetUnderPointer(event)
                if (from && target?.kind === 'note' && target.id !== from) {
                  actions.onLinkCreate(from, target.id)
                }
              }}
              onEdgesChange={onEdgesChange}
              onEdgesDelete={(deleted) => {
                for (const e of deleted) if (e.data?.linkId) actions.onLinkRemove(e.data.linkId)
              }}
              deleteKeyCode={['Delete', 'Backspace']}
              zoomOnDoubleClick={false}
              minZoom={0.05}
              maxZoom={4}
              fitView
              fitViewOptions={{ maxZoom: 1 }}
              onlyRenderVisibleElements
              proOptions={{ hideAttribution: true }}
            >
              <FarTitleScale target={wrapper} />
              <Background />
              <Controls showInteractive={false} />
              <Panel position="top-left" className="canvas-toolbar">
                <button type="button" onClick={() => actions.onCreateNote(viewportCenter())}>
                  Nova nota
                </button>
                <button type="button" onClick={() => actions.onCreateBlock(viewportCenter())}>
                  Novo bloco
                </button>
              </Panel>
            </ReactFlow>
          </div>
        </OpenNoteContext.Provider>
      </MatchContext.Provider>
    </ActionsContext.Provider>
  )
}

export function Canvas(props: CanvasProps): React.JSX.Element {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  )
}
