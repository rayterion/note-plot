// Único ponto do app que conhece o React Flow.

import {
  applyNodeChanges,
  Background,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Controls,
  Handle,
  MiniMap,
  NodeResizer,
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
import { AREA_MIN, deepMembersOf, type AreaItem } from '../../../core/areas'
import { BLOCK_FOOTPRINT, NOTE_FOOTPRINT } from '../../../core/layout'
import { badgeLabel } from '../study/badge'
import { COLOR_HEX, wordsLabel } from '../style'
import { AreaCard } from './AreaCard'
import { BlockCard } from './BlockCard'
import { hiddenLabels, type LabelCandidate } from './labels'
import { ViewMenu } from './ViewMenu'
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
  type AreaNode,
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
import { LABEL_SCREEN_PX, farTitlePx, isFarZoom, labelPx, zoomTier } from './farScale'
import { matchShortcut } from '../shortcuts'
import { curveMiddle, removeButtonSpot, type CurveMiddle } from './curve'
import type { Box, Side } from './sides'
import type { InkLevel } from '../../../core/ink'
import type { CanvasActions, CanvasNodeKind, CanvasProps, NoteCardData } from './types'

// Contextos com valor estável: mudar as props do canvas não re-renderiza milhares de nós.
const ActionsContext = createContext<CanvasActions | null>(null)
const OpenNoteContext = createContext<string | null>(null)
const MatchContext = createContext<MatchStore | null>(null)
const InkContext = createContext<InkStore | null>(null)
const HoverContext = createContext<EdgeHover | null>(null)
/** Rótulos de longe que somem para não cobrir outro mais importante (um store por id). */
const LabelContext = createContext<KeyedStore<true> | null>(null)
const RenamingContext = createContext<string | null>(null)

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

type FlowState = { transform: [number, number, number] }
const isFar = (s: FlowState) => isFarZoom(s.transform[2])
const farTitle = (s: FlowState) => (isFarZoom(s.transform[2]) ? farTitlePx(s.transform[2]) : null)
const tierOf = (s: FlowState) => zoomTier(s.transform[2])
const labelOf = (s: FlowState) => labelPx(s.transform[2])
/** Zoom em centésimos: recalcula os rótulos que se cobrem sem refazer a conta a cada quadro. */
const zoomStep = (s: FlowState) => Math.round(s.transform[2] * 100) / 100

/**
 * Põe o nível de zoom (data-tier), o tamanho do título de longe e o dos rótulos em atributos e
 * variáveis CSS do canvas: só eles mudam enquanto o zoom anda, em vez de re-renderizar milhares de
 * cartões. O CSS decide o que cada nível mostra.
 */
function ZoomStyle({ target }: { target: React.RefObject<HTMLDivElement | null> }): null {
  const px = useFlowStore(farTitle)
  const tier = useFlowStore(tierOf)
  const label = useFlowStore(labelOf)
  useLayoutEffect(() => {
    const el = target.current
    if (!el) return
    if (px === null) el.style.removeProperty('--far-title')
    else el.style.setProperty('--far-title', `${px}px`)
    el.style.setProperty('--np-label', `${label}px`)
    // Sem unidade: o quanto um elemento precisa crescer no canvas para manter o tamanho na tela.
    el.style.setProperty('--np-scale', String(label / LABEL_SCREEN_PX))
    el.setAttribute('data-tier', tier)
  }, [px, tier, label, target])
  return null
}

function useLabelHidden(id: string): boolean {
  const store = useContext(LabelContext)!
  return useSyncExternalStore(
    (listener) => store.subscribe(id, listener),
    () => store.get(id) === true
  )
}

/** Um valor só, com quem assina (a nota sob o mouse, para a espiada de longe). */
interface ValueStore<T> {
  get(): T
  set(value: T): void
  subscribe(listener: () => void): () => void
}

function createValueStore<T>(initial: T): ValueStore<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next) {
      if (next === value) return
      value = next
      listeners.forEach((l) => l())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}

/** Começo do texto sem marcação, para a espiada. */
const plainPreview = (text: string) =>
  text
    .replace(/[#>*_`$[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)

/**
 * Espiada de longe: com o mouse sobre um cartão que não dá para ler, mostra título, tags, selo e o
 * começo do texto em letra normal, ao lado dele. Um só elemento para o canvas inteiro.
 */
function Peek({ store }: { store: ValueStore<string | null> }): React.JSX.Element | null {
  const id = useSyncExternalStore(store.subscribe, store.get)
  const tier = useFlowStore(tierOf)
  if (id === null || tier === 'detail') return null
  return <PeekCard id={id} />
}

function PeekCard({ id }: { id: string }): React.JSX.Element | null {
  const [tx, ty, zoom] = useFlowStore((s) => s.transform)
  const node = useFlowStore((s) => s.nodeLookup.get(id))
  if (!node || node.type !== 'note') return null
  const data = node.data as NoteCardData
  const { x, y } = node.internals.positionAbsolute
  const w = node.measured.width ?? NOTE_FOOTPRINT.w
  return (
    <div
      className="np-peek"
      data-testid="note-peek"
      style={{ left: (x + w) * zoom + tx + 10, top: y * zoom + ty }}
    >
      <strong className="np-peek-title">{data.title || 'Sem título'}</strong>
      {data.tags.length > 0 && (
        <div className="np-peek-tags">{data.tags.map((t) => `#${t}`).join(' ')}</div>
      )}
      {data.study && <div className="np-peek-badge">{badgeLabel(data.study)}</div>}
      <p className="np-peek-text">
        {data.long ? wordsLabel(data.words) : plainPreview(data.preview)}
      </p>
    </div>
  )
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
const UNMEASURED = { note: { w: 220, h: 120 }, block: { w: 220, h: 60 }, area: { w: 0, h: 0 } }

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
      data-highlighted={data.highlight !== null ? '' : undefined}
      {...inkAttributes(ink)}
    >
      <SideHandles />
      {far && (
        // No zoom de mapa só aparece nas notas que importam agora (aberta, em destaque, achadas).
        <span className="np-landmark" aria-hidden="true">
          {data.title || 'Sem título'}
        </span>
      )}
      {far ? (
        <FarNoteCard
          title={data.title}
          color={data.color}
          icon={data.icon}
          highlighted={data.highlight !== null}
          tint={data.tint}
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
  const labelHidden = useLabelHidden(id)
  const far = useFlowStore(isFar)
  return (
    <div data-block-id={id} className="np-node" data-match={match}>
      {/* De longe, o nome flutua em tamanho fixo na tela; some se cobrir um rótulo mais importante.
          Só existe de longe: de perto o nome já está no cartão. */}
      {far && (
        <span
          className="np-far-label"
          aria-hidden="true"
          data-hidden={labelHidden ? '' : undefined}
          style={{ '--block-color': data.color } as React.CSSProperties}
        >
          {data.name}
        </span>
      )}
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

const AreaNodeView = memo(function AreaNodeView({
  id,
  data
}: NodeProps<AreaNode>): React.JSX.Element {
  const actions = useActions()
  const renaming = useContext(RenamingContext) === id
  const labelHidden = useLabelHidden(id)
  return (
    <div
      data-area-id={id}
      className="np-area-node"
      data-label-hidden={labelHidden ? '' : undefined}
      style={{ '--area-color': data.color } as React.CSSProperties}
    >
      <NodeResizer
        minWidth={AREA_MIN.w}
        minHeight={AREA_MIN.h}
        isVisible
        lineClassName="area-resize-line"
        handleClassName="area-resize-handle"
        onResizeEnd={(_event, p) =>
          actions.onAreaResize(id, { x: p.x, y: p.y, w: p.width, h: p.height })
        }
      />
      <AreaCard
        {...data}
        renaming={renaming}
        onRename={(name) => actions.onAreaRename(id, name)}
        onRenameCancel={actions.onAreaRenameCancel}
        onRecolor={(color) => actions.onAreaRecolor(id, color)}
        onToggleCollapse={() => actions.onAreaToggleCollapse(id)}
        onArrange={() => actions.onAreaArrange(id)}
        onDelete={() => actions.onAreaDelete(id)}
        onReview={() => actions.onAreaReview(id)}
        onFocus={() => actions.onAreaFocus(id)}
      />
    </div>
  )
})

const nodeTypes = { note: NoteNodeView, block: BlockNodeView, area: AreaNodeView }

type AreaLabelNode = Extract<CanvasProps['nodes'][number], { kind: 'area' }>

/**
 * Nomes das áreas no zoom de mapa, numa camada por cima do canvas: dentro do nó da área eles
 * ficariam embaixo das notas (a área fica sob tudo). Só existe no zoom de mapa.
 */
function AreaMapLabels({
  areas,
  onFocus
}: {
  areas: AreaLabelNode[]
  onFocus: (id: string) => void
}): React.JSX.Element | null {
  const tier = useFlowStore(tierOf)
  if (tier !== 'map' || areas.length === 0) return null
  return <AreaMapLabelLayer areas={areas} onFocus={onFocus} />
}

function AreaMapLabelLayer({
  areas,
  onFocus
}: {
  areas: AreaLabelNode[]
  onFocus: (id: string) => void
}): React.JSX.Element {
  const [tx, ty, zoom] = useFlowStore((s) => s.transform)
  const labels = useContext(LabelContext)!
  // Assina os rótulos de todas as áreas: muda quando um deles some ou volta.
  const hidden = useSyncExternalStore(
    (listener) => {
      const stops = areas.map((a) => labels.subscribe(a.id, listener))
      return () => stops.forEach((stop) => stop())
    },
    () =>
      areas
        .filter((a) => labels.get(a.id))
        .map((a) => a.id)
        .join(' ')
  )
  const gone = new Set(hidden.split(' '))
  return (
    <div className="area-map-labels">
      {areas
        .filter((a) => !a.hidden && !gone.has(a.id))
        .map((a) => (
          <button
            key={a.id}
            type="button"
            className="area-map-label"
            data-testid="area-map-label"
            title="Ir para esta área"
            style={
              {
                left: (a.position.x + a.size.w / 2) * zoom + tx,
                top: (a.position.y + a.size.h / 2) * zoom + ty,
                '--area-color': a.color
              } as React.CSSProperties
            }
            onClick={() => onFocus(a.id)}
          >
            <span className="area-label-name">{a.name}</span>
            <span className="area-label-count">
              {a.noteCount === 1 ? '1 nota' : `${a.noteCount} notas`}
              {a.reviewable && a.dueCount > 0 && ` · ${a.dueCount} para revisar`}
            </span>
          </button>
        ))}
    </div>
  )
}

/** Onde está cada nó, como item de área (para saber quem vai junto quando uma área se move). */
function areaItemOf(n: FlowNode): AreaItem {
  if (n.type === 'area') {
    return { id: n.id, kind: 'area', rect: { ...n.position, w: n.width ?? 0, h: n.height ?? 0 } }
  }
  const size = n.type === 'note' ? NOTE_FOOTPRINT : BLOCK_FOOTPRINT
  return { id: n.id, kind: n.type, rect: { ...n.position, ...size } }
}

/** Cor de cada nó no minimapa: a da área, a da nota (ou do bloco dela) e a do bloco. */
function minimapColor(n: FlowNode): string {
  if (n.type === 'area') return `color-mix(in srgb, ${n.data.color} 35%, transparent)`
  if (n.type === 'block') return n.data.color
  return n.data.color ? COLOR_HEX[n.data.color] : (n.data.tint ?? '#c9c4b8')
}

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

type XY = { x: number; y: number }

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
  renamingAreaId,
  inheritColors,
  showMinimap,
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
  const [labelStore] = useState(() => createKeyedStore<true>())
  const [peek] = useState(() => createValueStore<string | null>(null))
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
        selected.filter((n) => n.type === 'note').map((n) => n.id),
        selected.filter((n) => n.type === 'block').map((n) => n.id)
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
      onNoteEditRequest: (...a) => actionsRef.current.onNoteEditRequest(...a),
      onCreateArea: (...a) => actionsRef.current.onCreateArea(...a),
      onAreaRename: (...a) => actionsRef.current.onAreaRename(...a),
      onAreaRenameCancel: (...a) => actionsRef.current.onAreaRenameCancel(...a),
      onAreaRecolor: (...a) => actionsRef.current.onAreaRecolor(...a),
      onAreaToggleCollapse: (...a) => actionsRef.current.onAreaToggleCollapse(...a),
      onAreaResize: (...a) => actionsRef.current.onAreaResize(...a),
      onAreaArrange: (...a) => actionsRef.current.onAreaArrange(...a),
      onAreaDelete: (...a) => actionsRef.current.onAreaDelete(...a),
      onAreaReview: (...a) => actionsRef.current.onAreaReview(...a),
      onAreaFocus: (...a) => actionsRef.current.onAreaFocus(...a),
      onInheritColors: (...a) => actionsRef.current.onInheritColors(...a),
      onShowMinimap: (...a) => actionsRef.current.onShowMinimap(...a)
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
  // Rótulos de longe: entre os que se cobrem na tela, fica o bloco com mais notas; as áreas (só
  // no zoom de mapa) ganham de todos.
  const tier = useFlowStore(tierOf)
  const zoom = useFlowStore(zoomStep)
  useLayoutEffect(() => {
    if (tier === 'detail') {
      labelStore.set(new Map())
      return
    }
    const lift = labelPx(zoom) * 0.9
    const candidates: LabelCandidate[] = []
    for (const n of nodes) {
      if (n.hidden) continue
      if (n.kind === 'block') {
        candidates.push({
          id: n.id,
          anchor: { x: n.position.x + BLOCK_FOOTPRINT.w / 2, y: n.position.y - lift },
          text: n.name,
          priority: n.noteCount
        })
      } else if (n.kind === 'area' && tier === 'map') {
        candidates.push({
          id: n.id,
          anchor: { x: n.position.x + n.size.w / 2, y: n.position.y + n.size.h / 2 },
          text: n.name,
          priority: 1e9 + n.size.w * n.size.h,
          scale: 2
        })
      }
    }
    labelStore.set(new Map([...hiddenLabels(candidates, zoom)].map((id) => [id, true] as const)))
  }, [labelStore, nodes, tier, zoom])

  // Arrastar uma área leva junto, na tela, tudo o que está dentro dela (a pasta faz o mesmo ao soltar).
  const areaDrag = useRef<{ id: string; start: XY; members: Map<string, XY> } | null>(null)
  function startAreaDrag(node: FlowNode): void {
    if (node.type !== 'area') return
    const items = flowNodes.map(areaItemOf)
    const self = areaItemOf(node)
    const members = new Map(
      deepMembersOf({ id: node.id, rect: self.rect }, items).map((m) => {
        const n = flowNodes.find((f) => f.id === m.id)!
        return [m.id, n.position] as const
      })
    )
    areaDrag.current = { id: node.id, start: node.position, members }
  }
  function followAreaDrag(node: FlowNode): void {
    const drag = areaDrag.current
    if (!drag || drag.id !== node.id || drag.members.size === 0) return
    const dx = node.position.x - drag.start.x
    const dy = node.position.y - drag.start.y
    setFlowNodes((ns) =>
      ns.map((n) => {
        const from = drag.members.get(n.id)
        return from ? { ...n, position: { x: from.x + dx, y: from.y + dy } } : n
      })
    )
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
    if (focus.fit) {
      void fitView({ nodes: [{ id: nodeId }], maxZoom: 1, padding: 0.12, duration })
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

  const areaNodes = useMemo(
    () => nodes.filter((n): n is AreaLabelNode => n.kind === 'area'),
    [nodes]
  )
  const areaList = useMemo(
    () => areaNodes.map((n) => ({ id: n.id, name: n.name, color: n.color })),
    [areaNodes]
  )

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
              <LabelContext.Provider value={labelStore}>
                <RenamingContext.Provider value={renamingAreaId}>
                  <div
                    className={highlight ? 'canvas searching' : 'canvas'}
                    data-testid="canvas"
                    data-inherit-colors={inheritColors ? '' : undefined}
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
                      onNodeMouseEnter={(_event, node) => {
                        if (node.type === 'note') peek.set(node.id)
                      }}
                      onNodeMouseLeave={() => peek.set(null)}
                      onNodeDragStart={(_event, node) => {
                        actions.onUserNavigating?.(true)
                        peek.set(null)
                        startAreaDrag(node)
                      }}
                      onNodeDrag={(_event, node) => followAreaDrag(node)}
                      onNodeDragStop={(_event, _node, dragged) => {
                        areaDrag.current = null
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
                      <ZoomStyle target={wrapper} />
                      <Background />
                      <Controls showInteractive={false} />
                      {showMinimap && (
                        <MiniMap<FlowNode>
                          nodeColor={minimapColor}
                          nodeStrokeWidth={0}
                          pannable
                          zoomable
                          ariaLabel="Minimapa"
                        />
                      )}
                      <Panel position="top-left" className="canvas-toolbar">
                        <button
                          type="button"
                          onClick={() => actions.onCreateNote(viewportCenter())}
                        >
                          Nova nota
                        </button>
                        <button
                          type="button"
                          onClick={() => actions.onCreateBlock(viewportCenter())}
                        >
                          Novo bloco
                        </button>
                        <button
                          type="button"
                          title="Uma região colorida que agrupa notas e blocos; arraste cartões para dentro. Para envolver a seleção: Ctrl+G"
                          onClick={() => actions.onCreateArea(viewportCenter())}
                        >
                          Nova área
                        </button>
                        <button
                          type="button"
                          title="Cada nota embaixo do seu bloco; as sem categoria, à esquerda. Cada clique organiza de um jeito: grade, coluna, duas colunas, por título, mais recentes"
                          onClick={actions.onArrangeAll}
                        >
                          Organizar tudo
                        </button>
                        <ViewMenu
                          inheritColors={inheritColors}
                          onInheritColors={actions.onInheritColors}
                          showMinimap={showMinimap}
                          onShowMinimap={actions.onShowMinimap}
                          areas={areaList}
                          onGoToArea={actions.onAreaFocus}
                        />
                      </Panel>
                    </ReactFlow>
                    <AreaMapLabels areas={areaNodes} onFocus={actions.onAreaFocus} />
                    <Peek store={peek} />
                  </div>
                </RenamingContext.Provider>
              </LabelContext.Provider>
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
