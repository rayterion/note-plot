// Único ponto do app que conhece o React Flow.

import {
  applyNodeChanges,
  Background,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Controls,
  Handle,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore as useFlowStore,
  type EdgeChange,
  type EdgeProps,
  type NodeChange,
  type NodeProps
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  createContext,
  useCallback,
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
  inkAttributes,
  HANDLES,
  REMOVABLE_EDGE,
  SIDES,
  createKeyedStore,
  createMatchStore,
  removalOf,
  type Removal,
  matchStates,
  pointerOf,
  sideHandle,
  toFlowEdges,
  toFlowNodes,
  type BlockNode,
  type FlowEdge,
  type FlowNode,
  type InkStore,
  type KeyedStore,
  type MatchState,
  type MatchStore,
  type NoteNode
} from './flow'
import { FarNoteCard, NoteCard } from './NoteCard'
import { farTitlePx, isFarZoom } from './farScale'
import { matchShortcut } from '../shortcuts'
import { curveMiddle, removeButtonSpot, type CurveMiddle } from './curve'
import type { Box, Side } from './sides'
import type { InkLevel } from '../../../core/ink'
import type { CanvasActions, CanvasNodeKind, CanvasProps } from './types'

// Contextos com valor estável: mudar as props do canvas não re-renderiza milhares de nós.
const ActionsContext = createContext<CanvasActions | null>(null)
const OpenNoteContext = createContext<string | null>(null)
const MatchContext = createContext<MatchStore | null>(null)
const InkContext = createContext<InkStore | null>(null)
const HoverContext = createContext<EdgeHover | null>(null)

const NO_INK: ReadonlyMap<string, InkLevel> = new Map()

/** Tempo para o mouse ir do fio até o botão × sem ele sumir. */
const HOVER_GRACE_MS = 300

/** Fio sob o mouse (no máximo um). Cada fio assina só o próprio id. */
interface EdgeHover {
  store: KeyedStore<true>
  enter(id: string): void
  leave(id: string): void
}

function createEdgeHover(): EdgeHover {
  const store = createKeyedStore<true>()
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    store,
    enter(id) {
      clearTimeout(timer)
      store.set(new Map([[id, true]]))
    },
    leave(id) {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (store.get(id)) store.set(new Map())
      }, HOVER_GRACE_MS)
    }
  }
}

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

function useInk(id: string): InkLevel | undefined {
  const store = useContext(InkContext)!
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

const POSITION: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left
}

/** Pontas invisíveis dos fios, em cada lado; `toFlowEdges` escolhe os lados que se olham. */
function SideHandles(): React.JSX.Element {
  return (
    <>
      {SIDES.map((side) => (
        <Handle
          key={`s-${side}`}
          id={sideHandle('source', side)}
          type="source"
          position={POSITION[side]}
          isConnectable={false}
        />
      ))}
      {SIDES.map((side) => (
        <Handle
          key={`t-${side}`}
          id={sideHandle('target', side)}
          type="target"
          position={POSITION[side]}
          isConnectable={false}
        />
      ))}
    </>
  )
}

/** Tamanho usado até o React Flow medir o cartão. */
const UNMEASURED = { note: { w: 220, h: 120 }, block: { w: 220, h: 60 } }

const NoteNodeView = memo(function NoteNodeView({
  id,
  data
}: NodeProps<NoteNode>): React.JSX.Element {
  const actions = useActions()
  const isOpen = useContext(OpenNoteContext) === id
  const match = useMatch(id)
  const ink = useInk(id)
  const far = useFlowStore(isFar)
  return (
    <div
      data-note-id={id}
      className={isOpen ? 'np-node open' : 'np-node'}
      data-match={match}
      {...inkAttributes(ink)}
    >
      <SideHandles />
      {far ? (
        <FarNoteCard
          title={data.title}
          color={data.color}
          icon={data.icon}
          highlighted={data.highlight !== null}
          onOpen={() => actions.onNoteEditRequest(id)}
        />
      ) : (
        <NoteCard
          {...data}
          onOpen={() => actions.onNoteOpen(id)}
          onCopy={() => actions.onNoteCopy(id)}
          onDismissHighlight={() => actions.onNoteHighlightDismiss(id)}
          onToggleCheck={(index) => actions.onNoteCheckToggle(id, index)}
          onTagClick={actions.onNoteTagClick}
        />
      )}
      <Handle
        id={HANDLES.linkOut}
        type="source"
        position={Position.Right}
        className="link-handle"
        title="Arraste até outra nota para ligar, ou até um bloco para pôr a nota nele"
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
        onArrange={() => actions.onBlockArrange(id)}
      />
      <SideHandles />
      <Handle
        id={HANDLES.catOut}
        type="source"
        position={Position.Bottom}
        className="cat-handle"
        title="Arraste até uma nota para pô-la nesta categoria"
      />
    </div>
  )
})

const nodeTypes = { note: NoteNodeView, block: BlockNodeView }

/** Fio com um botão × no meio, visível ao passar o mouse ou com o fio selecionado. */
const RemovableEdge = memo(function RemovableEdge({
  id,
  source,
  target,
  data,
  selected,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  interactionWidth
}: EdgeProps<FlowEdge>): React.JSX.Element {
  const hover = useContext(HoverContext)!
  const hovered = useSyncExternalStore(
    (listener) => hover.store.subscribe(id, listener),
    () => hover.store.get(id) === true
  )
  const [path] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition
  })
  const removal = removalOf({ source, target, data })
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={style}
        markerEnd={markerEnd}
        interactionWidth={interactionWidth}
      />
      {removal && (selected || hovered) && (
        <RemoveButton
          edgeId={id}
          removal={removal}
          middle={curveMiddle(
            { x: sourceX, y: sourceY },
            sourcePosition,
            { x: targetX, y: targetY },
            targetPosition
          )}
        />
      )}
    </>
  )
})

const zoomOf = (s: { transform: [number, number, number] }) => s.transform[2]

/** O × ao lado do fio, sempre do mesmo tamanho na tela (só ele acompanha o zoom). */
function RemoveButton({
  edgeId,
  removal,
  middle
}: {
  edgeId: string
  removal: Removal
  middle: CurveMiddle
}): React.JSX.Element {
  const actions = useActions()
  const hover = useContext(HoverContext)!
  const zoom = useFlowStore(zoomOf)
  const spot = removeButtonSpot(middle, zoom)
  return (
    <EdgeLabelRenderer>
      <button
        type="button"
        className="edge-remove nodrag nopan"
        data-edge-id={edgeId}
        aria-label={removal.label}
        title={removal.label}
        style={{
          transform: `translate(${spot.x}px, ${spot.y}px) scale(${spot.scale}) translate(-50%, -50%)`
        }}
        onMouseEnter={() => hover.enter(edgeId)}
        onMouseLeave={() => hover.leave(edgeId)}
        onClick={() => {
          hover.leave(edgeId)
          if (removal.kind === 'category') {
            actions.onNoteCategoryRemove(removal.noteId, removal.blockId)
          } else {
            actions.onLinkRemove(removal.linkId)
          }
        }}
      >
        ×
      </button>
    </EdgeLabelRenderer>
  )
}

const edgeTypes = { [REMOVABLE_EDGE]: RemovableEdge }

function targetUnderPointer(event: MouseEvent | TouchEvent) {
  const p = pointerOf(event)
  return p ? findDropTarget(document.elementsFromPoint(p.x, p.y)) : null
}

const FOCUS_ZOOM = 1
const FOCUS_MS = 400
/** Seguir a IA: devagar, e sem aproximar além do necessário para ler os cartões. */
const FOLLOW_MS = 600
const FOLLOW_MIN_ZOOM = 0.6
const MAX_WAIT_FRAMES = 30

function CanvasInner({
  nodes,
  edges,
  highlight,
  ink,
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
  const [inkStore] = useState(() => createKeyedStore<InkLevel>())
  const [edgeHover] = useState(createEdgeHover)
  useLayoutEffect(() => {
    matchStore.set(matchStates(nodes, highlight))
  }, [matchStore, nodes, highlight])
  useLayoutEffect(() => {
    inkStore.set(ink ?? NO_INK)
  }, [inkStore, ink])

  // Fios vêm das props; só a seleção (para apagar com Delete) é estado local.
  const [selectedEdges, setSelectedEdges] = useState<ReadonlySet<string>>(new Set())
  // As props mudam a cada render do App; os nós recebem funções estáveis que leem a versão atual.
  const actionsRef = useRef(actions)
  useLayoutEffect(() => {
    actionsRef.current = actions
  })
  // O React Flow pede uma função estável aqui (senão entra em laço); lê sempre a versão atual.
  const onSelectionChange = useCallback(
    ({ nodes: selected }: { nodes: FlowNode[] }) =>
      actionsRef.current.onSelectionChange?.(
        selected.filter((n) => n.type === 'note').map((n) => n.id)
      ),
    []
  )

  const stableActions = useMemo<CanvasActions>(
    () => ({
      onNodeMoved: (...a) => actionsRef.current.onNodeMoved(...a),
      onNoteOpen: (...a) => actionsRef.current.onNoteOpen(...a),
      onNoteCopy: (...a) => actionsRef.current.onNoteCopy(...a),
      onNoteContextMenu: (...a) => actionsRef.current.onNoteContextMenu(...a),
      onNoteSelect: (...a) => actionsRef.current.onNoteSelect(...a),
      onNoteHighlightDismiss: (...a) => actionsRef.current.onNoteHighlightDismiss(...a),
      onNoteCheckToggle: (...a) => actionsRef.current.onNoteCheckToggle(...a),
      onNoteTagClick: (...a) => actionsRef.current.onNoteTagClick(...a),
      onBlockReview: (...a) => actionsRef.current.onBlockReview(...a),
      onBlockDelete: (...a) => actionsRef.current.onBlockDelete(...a),
      onBlockArrange: (...a) => actionsRef.current.onBlockArrange(...a),
      onArrangeAll: (...a) => actionsRef.current.onArrangeAll(...a),
      onBlockRename: (...a) => actionsRef.current.onBlockRename(...a),
      onCreateNote: (...a) => actionsRef.current.onCreateNote(...a),
      onCreateBlock: (...a) => actionsRef.current.onCreateBlock(...a),
      onAddNoteToBlock: (...a) => actionsRef.current.onAddNoteToBlock(...a),
      onNoteCategoryAdd: (...a) => actionsRef.current.onNoteCategoryAdd(...a),
      onNoteCategoryRemove: (...a) => actionsRef.current.onNoteCategoryRemove(...a),
      onNoteCategoryMove: (...a) => actionsRef.current.onNoteCategoryMove(...a),
      onLinkCreate: (...a) => actionsRef.current.onLinkCreate(...a),
      onLinkRemove: (...a) => actionsRef.current.onLinkRemove(...a),
      onNoteEditRequest: (...a) => actionsRef.current.onNoteEditRequest(...a)
    }),
    []
  )

  // Os lados de cada fio seguem os cartões (também durante o arrasto); fios que não mudaram
  // continuam os mesmos objetos e não re-renderizam.
  const [flowEdges, setFlowEdges] = useState<FlowEdge[]>([])
  const [edgeInputs, setEdgeInputs] = useState<unknown[]>([])
  if (edgeInputs[0] !== edges || edgeInputs[1] !== flowNodes || edgeInputs[2] !== selectedEdges) {
    setEdgeInputs([edges, flowNodes, selectedEdges])
    const boxes = new Map<string, Box>(
      flowNodes.map((n) => {
        const fallback = UNMEASURED[n.type]
        const box = {
          x: n.position.x,
          y: n.position.y,
          w: n.measured?.width ?? fallback.w,
          h: n.measured?.height ?? fallback.h
        }
        return [n.id, box]
      })
    )
    setFlowEdges((previous) =>
      toFlowEdges(edges, { boxOf: (id) => boxes.get(id), selected: selectedEdges, previous })
    )
  }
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

  // Aberto já seguindo a IA (ela trocou de aba): o enquadramento inicial brigaria com a câmera.
  const [opensOnNode] = useState(() => focus?.follow === true && focus.nodeId !== null)

  // Clique num resultado da busca ou IA trabalhando: leva o canvas até lá.
  useEffect(() => {
    if (!focus) return
    const { nodeId, follow } = focus
    const duration = follow ? FOLLOW_MS : FOCUS_MS
    if (nodeId === null) {
      void fitView({ maxZoom: 1, duration })
      return
    }
    const center = (ms: number) => {
      const node = getNode(nodeId)
      if (!node) return
      const w = node.measured?.width ?? 0
      const h = node.measured?.height ?? 0
      return setCenter(node.position.x + w / 2, node.position.y + h / 2, {
        zoom: Math.max(getZoom(), follow ? FOLLOW_MIN_ZOOM : FOCUS_ZOOM),
        duration: ms
      })
    }
    // De longe o cartão tem outro tamanho (só o título); depois de aproximar, centraliza de novo
    // com a medida do cartão completo.
    let cancelled = false
    let frames = 0
    const start = () => {
      if (cancelled) return
      // Um nó que acabou de nascer (ou de uma aba recém-aberta) chega alguns quadros depois.
      if (!getNode(nodeId) && frames++ < MAX_WAIT_FRAMES) {
        requestAnimationFrame(start)
        return
      }
      void center(duration)?.then(() => {
        requestAnimationFrame(() => {
          if (!cancelled) void center(duration / 2)
        })
      })
    }
    start()
    return () => {
      cancelled = true
    }
  }, [focus, getNode, getZoom, setCenter, fitView])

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
        <InkContext.Provider value={inkStore}>
          <OpenNoteContext.Provider value={openNoteId}>
            <HoverContext.Provider value={edgeHover}>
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
                  edgeTypes={edgeTypes}
                  onSelectionChange={onSelectionChange}
                  onEdgeMouseEnter={(_event, edge) => edgeHover.enter(edge.id)}
                  onEdgeMouseLeave={(_event, edge) => edgeHover.leave(edge.id)}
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
                  onNodeDragStart={() => actions.onUserNavigating?.(true)}
                  onNodeDragStop={(_event, _node, dragged) => {
                    actions.onUserNavigating?.(false)
                    for (const n of dragged)
                      actions.onNodeMoved(n.id, n.type as CanvasNodeKind, n.position)
                  }}
                  // Fio de categoria: soltar a ponta do bloco sobre outro bloco troca aquela categoria.
                  onReconnect={() => {}}
                  onReconnectEnd={(event, edge) => {
                    const target = targetUnderPointer(event)
                    if (target?.kind === 'block' && target.id !== edge.source) {
                      actions.onNoteCategoryMove(edge.target, edge.source, target.id)
                    }
                  }}
                  // Ponto à direita da nota: sobre outra nota liga as duas; sobre um bloco, põe a
                  // nota nele. Ponto embaixo do bloco: sobre uma nota, põe a nota no bloco.
                  onConnectEnd={(event, state) => {
                    const from = state.fromNode
                    // Também dispara ao arrastar a ponta de um fio existente (onReconnectEnd cuida).
                    const handle = state.fromHandle?.id
                    if (handle !== HANDLES.linkOut && handle !== HANDLES.catOut) return
                    const target = targetUnderPointer(event)
                    if (!from || !target || target.id === from.id) return
                    if (from.type === 'note' && target.kind === 'note') {
                      actions.onLinkCreate(from.id, target.id)
                    } else if (from.type === 'note' && target.kind === 'block') {
                      actions.onNoteCategoryAdd(from.id, target.id)
                    } else if (from.type === 'block' && target.kind === 'note') {
                      actions.onNoteCategoryAdd(target.id, from.id)
                    }
                  }}
                  onEdgesChange={onEdgesChange}
                  // Fio selecionado + Delete: desfaz a ligação ou tira a nota daquele bloco.
                  onEdgesDelete={(deleted) => {
                    for (const e of deleted) {
                      if (e.data?.kind === 'note-block')
                        actions.onNoteCategoryRemove(e.target, e.source)
                      else if (e.data?.linkId) actions.onLinkRemove(e.data.linkId)
                    }
                  }}
                  deleteKeyCode={['Delete', 'Backspace']}
                  zoomOnDoubleClick={false}
                  minZoom={0.05}
                  maxZoom={4}
                  fitView={!opensOnNode}
                  fitViewOptions={{ maxZoom: 1 }}
                  // Com evento = foi a mão do usuário; sem evento = a própria câmera.
                  onMoveStart={(event) => event && actions.onUserNavigating?.(true)}
                  onMoveEnd={(event) => event && actions.onUserNavigating?.(false)}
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
                    <button
                      type="button"
                      title="Cada nota embaixo do seu bloco; as sem categoria, à esquerda. Cada clique organiza de um jeito: grade, coluna, duas colunas, por título, mais recentes"
                      onClick={actions.onArrangeAll}
                    >
                      Organizar tudo
                    </button>
                  </Panel>
                </ReactFlow>
              </div>
            </HoverContext.Provider>
          </OpenNoteContext.Provider>
        </InkContext.Provider>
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
