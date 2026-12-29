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
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { AREA_MIN, deepMembersOf, type AreaItem } from '../../../core/areas'
import { BLOCK_FOOTPRINT, NOTE_FOOTPRINT } from '../../../core/layout'
import { badgeLabel } from '../study/badge'
import { NOTE_COLOR_CSS, wordsLabel } from '../style'
import { AreaBody, AreaTab } from './AreaCard'
import { createArrivals, type Arrivals } from './arrivals'
import { BlockCard } from './BlockCard'
import { STACK_EM, estimateWidth, stackLabels, type LabelCandidate, type Measure } from './labels'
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
import { Dock } from './Dock'
import { FarNoteCard, NoteCard } from './NoteCard'
import { LABEL_SCREEN_PX, farTitlePx, isFarZoom, labelPx, zoomTier } from './farScale'
import { matchShortcut } from '../shortcuts'
import { curveMiddle, removeButtonSpot, type CurveMiddle } from './curve'
import type { Box, Side } from './sides'
import type { InkLevel } from '../../../core/ink'
import type {
  CanvasActions,
  CanvasCommand,
  CanvasNodeKind,
  CanvasProps,
  NoteCardData
} from './types'

// Contextos com valor estável: mudar as props do canvas não re-renderiza milhares de nós.
const ActionsContext = createContext<CanvasActions | null>(null)
const OpenNoteContext = createContext<string | null>(null)
const MatchContext = createContext<MatchStore | null>(null)
const InkContext = createContext<InkStore | null>(null)
/** Notas, blocos e fios que acabaram de chegar (ver arrivals.ts). */
const ArrivalContext = createContext<{ nodes: Arrivals; edges: Arrivals } | null>(null)
const HoverContext = createContext<EdgeHover | null>(null)
/** Quantos degraus cada rótulo de longe sobe para não cobrir outro (-1 = some); um store por id. */
const LabelContext = createContext<KeyedStore<number> | null>(null)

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
    el.setAttribute('data-tier', tier)
  }, [px, tier, label, target])
  return null
}

function useLabelStack(id: string): number {
  const store = useContext(LabelContext)!
  return useSyncExternalStore(
    (listener) => store.subscribe(id, listener),
    () => store.get(id) ?? 0
  )
}

/** Fonte dos rótulos (a mesma do CSS), para medir o texto de verdade. */
const LABEL_FONT = '800 {px}px "Geist Variable", system-ui, sans-serif'
/** Nome do bloco de longe: 1,15 × o tamanho dos rótulos (ver .np-far-label). */
const BLOCK_LABEL_PX = LABEL_SCREEN_PX * 1.15
/** Nome da área no mapa, na camada de cima (ver .area-map-label). */
const AREA_LABEL_PX = 28

/** Mede com o canvas 2D do navegador; sem ele (testes), cai na estimativa. */
function createMeasure(): Measure {
  const ctx =
    typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!ctx) return estimateWidth
  const cache = new Map<string, number>()
  return (text, fontPx) => {
    const key = `${fontPx}|${text}`
    let w = cache.get(key)
    if (w === undefined) {
      ctx.font = LABEL_FONT.replace('{px}', String(fontPx))
      // + a folga lateral do rótulo (0,45em de cada lado no CSS).
      w = ctx.measureText(text).width + fontPx * 0.9
      cache.set(key, w)
    }
    return w
  }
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

function useArrival(kind: 'nodes' | 'edges', id: string): boolean {
  const store = useContext(ArrivalContext)![kind]
  return useSyncExternalStore(
    (listener) => store.subscribe(id, listener),
    () => store.get(id) === true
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
  const isNew = useArrival('nodes', id)
  const far = useFlowStore(isFar)
  return (
    <div
      data-note-id={id}
      className={isOpen ? 'np-node open' : 'np-node'}
      data-match={match}
      data-new={isNew ? '' : undefined}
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
  const stack = useLabelStack(id)
  const isNew = useArrival('nodes', id)
  const far = useFlowStore(isFar)
  return (
    <div
      data-block-id={id}
      className="np-node"
      data-match={match}
      data-new={isNew ? '' : undefined}
    >
      {/* De longe, o nome flutua em tamanho fixo na tela; se cobriria outro, sobe em degraus
          (--stack). Só existe de longe: de perto o nome já está no cartão. */}
      {far && (
        <span
          className="np-far-label"
          aria-hidden="true"
          data-testid="block-far-label"
          data-hidden={stack < 0 ? '' : undefined}
          style={
            { '--block-color': data.color, '--stack': Math.max(0, stack) } as React.CSSProperties
          }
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
  return (
    <div
      data-area-id={id}
      className="np-area-node"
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
      <AreaBody
        {...data}
        onToggleCollapse={() => actions.onAreaToggleCollapse(id)}
        onFocus={() => actions.onAreaFocus(id)}
      />
    </div>
  )
})

const nodeTypes = { note: NoteNodeView, block: BlockNodeView, area: AreaNodeView }

/**
 * Camada por cima das notas e dos fios (dentro do React Flow, sob a barra e os controles): a aba de
 * cada área, em qualquer zoom e sempre do mesmo tamanho na tela, e, no zoom de mapa, o nome grande.
 * No nó da área (que fica sob tudo) as notas e os fios pegariam o clique antes da aba.
 */
function AreaOverlay({
  areas,
  renamingId,
  onGrab
}: {
  areas: AreaNode[]
  renamingId: string | null
  onGrab: (id: string, event: React.PointerEvent<HTMLElement>, onTap?: () => void) => void
}): React.JSX.Element | null {
  const actions = useActions()
  const [tx, ty, zoom] = useFlowStore((s) => s.transform)
  const tier = zoomTier(zoom)
  const labels = useContext(LabelContext)!
  // Assina os degraus dos nomes de todas as áreas: muda quando um deles sobe, desce ou some.
  const stacks = useSyncExternalStore(
    (listener) => {
      const stops = areas.map((a) => labels.subscribe(a.id, listener))
      return () => stops.forEach((stop) => stop())
    },
    () => areas.map((a) => labels.get(a.id) ?? 0).join(' ')
  )
  const stackOf = new Map(stacks.split(' ').map((v, i) => [areas[i]?.id, Number(v)]))
  const visible = areas.filter((a) => !a.hidden)
  if (visible.length === 0) return null
  const place = (a: AreaNode) => ({
    left: a.position.x * zoom + tx,
    top: a.position.y * zoom + ty,
    w: (a.width ?? 0) * zoom,
    h: (a.height ?? 0) * zoom
  })
  return (
    <div className="area-overlay">
      {/* Os nomes grandes primeiro: assim a aba de uma área pequena fica por cima do nome dela. */}
      {tier === 'map' &&
        visible.map((a) => {
          const { left, top, w, h } = place(a)
          const step = stackOf.get(a.id) ?? 0
          if (step < 0) return null
          return (
            <button
              key={`label-${a.id}`}
              type="button"
              className="area-map-label"
              data-testid="area-map-label"
              title="Arraste para mover a área; clique para ir até ela"
              style={
                {
                  left: left + w / 2,
                  top: top + h / 2 - step * STACK_EM * AREA_LABEL_PX,
                  '--area-color': a.data.color
                } as React.CSSProperties
              }
              // No mapa o nome grande é a alça da área: arrastar move, um toque aproxima.
              onPointerDown={(e) => {
                if (e.button === 0) onGrab(a.id, e, () => actions.onAreaFocus(a.id))
              }}
              // Só pelo teclado (Enter/Espaço): o toque com o mouse já é tratado ao soltar.
              onClick={(e) => {
                if (e.detail === 0) actions.onAreaFocus(a.id)
              }}
            >
              <span className="area-label-name">{a.data.name}</span>
              <span className="area-label-count">
                {a.data.noteCount === 1 ? '1 nota' : `${a.data.noteCount} notas`}
                {a.data.reviewable && a.data.dueCount > 0 && ` · ${a.data.dueCount} para revisar`}
              </span>
            </button>
          )
        })}
      {/* No mapa a aba sairia por cima do nome grande, que faz o papel dela. */}
      {tier !== 'map' &&
        visible.map((a) => {
          const { left, top } = place(a)
          return (
            <AreaTab
              key={a.id}
              {...a.data}
              style={{ left: left + 10, top: top + 8 }}
              renaming={renamingId === a.id}
              onRename={(name) => actions.onAreaRename(a.id, name)}
              onRenameCancel={actions.onAreaRenameCancel}
              onRecolor={(color) => actions.onAreaRecolor(a.id, color)}
              onToggleCollapse={() => actions.onAreaToggleCollapse(a.id)}
              onArrange={() => actions.onAreaArrange(a.id)}
              onDelete={() => actions.onAreaDelete(a.id)}
              onReview={() => actions.onAreaReview(a.id)}
              onGrab={(e) => onGrab(a.id, e)}
            />
          )
        })}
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
  return n.data.color ? NOTE_COLOR_CSS[n.data.color] : (n.data.tint ?? 'var(--wire)')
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
  const isNew = useArrival('edges', id)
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
        // pathLength 1: o traço se desenha de ponta a ponta sem medir o fio.
        {...(isNew ? { className: 'np-draw', pathLength: 1 } : {})}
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

/** Enquadrar tudo: a folga de baixo deixa os cartões acima da doca. */
const FIT_ALL = {
  maxZoom: 1,
  padding: { top: '24px', right: '40px', bottom: '96px', left: '40px' }
} as const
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
  dockHidden = false,
  aiPrompt,
  command = null,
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
  const [arrived] = useState(() => ({ nodes: createArrivals(nodes), edges: createArrivals(edges) }))
  useLayoutEffect(() => {
    arrived.nodes.update(nodes)
    arrived.edges.update(edges)
  }, [arrived, nodes, edges])
  const [labelStore] = useState(() => createKeyedStore<number>())
  const [measure] = useState(createMeasure)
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
  // Rótulos de longe: os que se cobririam na tela sobem em degraus, empilhados acima do seu bloco.
  // Fica no lugar o bloco com mais notas; os nomes das áreas (só no mapa) nunca saem do lugar.
  // Usa os nós do React Flow: posição de agora (também durante um arrasto) e largura medida.
  const tier = useFlowStore(tierOf)
  const zoom = useFlowStore(zoomStep)
  useLayoutEffect(() => {
    if (tier === 'detail') {
      labelStore.set(new Map())
      return
    }
    const candidates: LabelCandidate[] = []
    for (const n of flowNodes) {
      if (n.hidden) continue
      if (n.type === 'block') {
        const w = n.measured?.width ?? BLOCK_FOOTPRINT.w
        candidates.push({
          id: n.id,
          anchor: { x: n.position.x + w / 2, y: n.position.y },
          text: n.data.name,
          priority: n.data.noteCount,
          font: BLOCK_LABEL_PX,
          // A base do rótulo fica 0,25em acima do bloco; o centro, mais meia altura (0,7em).
          lift: BLOCK_LABEL_PX * 0.95
        })
      } else if (n.type === 'area' && tier === 'map') {
        candidates.push({
          id: n.id,
          anchor: {
            x: n.position.x + (n.width ?? 0) / 2,
            y: n.position.y + (n.height ?? 0) / 2
          },
          text: n.data.name,
          priority: 1e9 + (n.width ?? 0) * (n.height ?? 0),
          font: AREA_LABEL_PX,
          // Maiúsculas com 0,04em entre as letras, e 0,5em de folga de cada lado.
          width: measure(n.data.name.toUpperCase(), AREA_LABEL_PX) * 1.04 + AREA_LABEL_PX * 0.1,
          // Nome + linha da contagem + folga.
          height: AREA_LABEL_PX * 1.9
        })
      }
    }
    labelStore.set(stackLabels(candidates, zoom, measure))
  }, [labelStore, flowNodes, tier, zoom, measure])

  // Arrastar uma área (pela aba) leva junto, na tela, tudo o que está dentro dela; ao soltar, a
  // pasta faz o mesmo. Quem arrasta é a aba, na camada de cima, então o arrasto é feito aqui.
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
  /** A área e o que está dentro dela, já deslocados para a área ficar em `position`. */
  function followAreaDrag(position: XY): void {
    const drag = areaDrag.current
    if (!drag) return
    const dx = position.x - drag.start.x
    const dy = position.y - drag.start.y
    setFlowNodes((ns) =>
      ns.map((n) => {
        if (n.id === drag.id) return { ...n, position }
        const from = drag.members.get(n.id)
        return from ? { ...n, position: { x: from.x + dx, y: from.y + dy } } : n
      })
    )
  }

  /**
   * Botão apertado na aba (ou, no mapa, no nome grande) de uma área: segue o ponteiro até soltar,
   * 3 px antes de valer. Soltar sem ter arrastado é um toque (`onTap`).
   */
  function grabArea(id: string, event: React.PointerEvent<HTMLElement>, onTap?: () => void): void {
    const node = flowNodes.find((n) => n.id === id)
    if (!node) return
    event.preventDefault()
    const scale = getZoom()
    const from = { x: event.clientX, y: event.clientY }
    let moved = false
    let last = node.position
    startAreaDrag(node)
    peek.set(null)
    const onMove = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 3) return
      if (!moved) actions.onUserNavigating?.(true)
      moved = true
      last = {
        x: node.position.x + (e.clientX - from.x) / scale,
        y: node.position.y + (e.clientY - from.y) / scale
      }
      followAreaDrag(last)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      areaDrag.current = null
      if (!moved) {
        onTap?.()
        return
      }
      actions.onUserNavigating?.(false)
      actions.onNodeMoved(id, 'area', last)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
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
      void fitView({ ...FIT_ALL, duration })
      return
    }
    if (focus.fit) {
      // Uma área que acabou de nascer chega alguns quadros depois: espera ela existir.
      let cancelled = false
      let frames = 0
      const fit = () => {
        if (cancelled) return
        if (!getNode(nodeId) && frames++ < MAX_WAIT_FRAMES) {
          requestAnimationFrame(fit)
          return
        }
        void fitView({ nodes: [{ id: nodeId }], maxZoom: 1, padding: 0.12, duration })
      }
      fit()
      return () => {
        cancelled = true
      }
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

  const areaList = useMemo(
    () =>
      nodes.flatMap((n) => (n.kind === 'area' ? [{ id: n.id, name: n.name, color: n.color }] : [])),
    [nodes]
  )
  // As abas seguem os nós do React Flow (a posição de agora, também durante o arrasto).
  const flowAreas = useMemo(
    () => flowNodes.filter((n): n is AreaNode => n.type === 'area'),
    [flowNodes]
  )

  function viewportCenter() {
    const rect = wrapper.current!.getBoundingClientRect()
    return screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }

  const { onCreateNote, onCreateBlock, onCreateArea } = actions
  const run = useEffectEvent((action: CanvasCommand['action']) => {
    if (action === 'fitView') void fitView({ ...FIT_ALL, duration: 300 })
    else if (action === 'newNote') onCreateNote(viewportCenter())
    else if (action === 'newBlock') onCreateBlock(viewportCenter())
    else onCreateArea(viewportCenter())
  })

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = matchShortcut(e)
      if (action !== 'newNote' && action !== 'newBlock' && action !== 'fitView') return
      e.preventDefault()
      run(action)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Pedidos da busca (Ctrl+K). Um canvas novo (outra aba, outra pasta) não repete o último.
  const lastCommand = useRef(command?.seq)
  useEffect(() => {
    if (!command || command.seq === lastCommand.current) return
    lastCommand.current = command.seq
    run(command.action)
  }, [command])

  return (
    <ActionsContext.Provider value={stableActions}>
      <MatchContext.Provider value={matchStore}>
        <InkContext.Provider value={inkStore}>
          <OpenNoteContext.Provider value={openNoteId}>
            <ArrivalContext.Provider value={arrived}>
              <HoverContext.Provider value={edgeHover}>
                <LabelContext.Provider value={labelStore}>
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
                      onNodeDragStart={() => {
                        actions.onUserNavigating?.(true)
                        peek.set(null)
                      }}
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
                      fitViewOptions={FIT_ALL}
                      // Com evento = foi a mão do usuário; sem evento = a própria câmera.
                      onMoveStart={(event) => event && actions.onUserNavigating?.(true)}
                      onMoveEnd={(event) => event && actions.onUserNavigating?.(false)}
                      onlyRenderVisibleElements
                      proOptions={{ hideAttribution: true }}
                    >
                      <ZoomStyle target={wrapper} />
                      <AreaOverlay
                        areas={flowAreas}
                        renamingId={renamingAreaId}
                        onGrab={grabArea}
                      />
                      <Background gap={24} size={1.6} color="var(--grid)" />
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
                      <Panel position="bottom-center" className="dock-slot">
                        <Dock
                          hidden={dockHidden}
                          onNewNote={() => actions.onCreateNote(viewportCenter())}
                          onNewBlock={() => actions.onCreateBlock(viewportCenter())}
                          onNewArea={() => actions.onCreateArea(viewportCenter())}
                          onArrange={actions.onArrangeAll}
                          aiPrompt={aiPrompt}
                        >
                          <ViewMenu
                            inheritColors={inheritColors}
                            onInheritColors={actions.onInheritColors}
                            showMinimap={showMinimap}
                            onShowMinimap={actions.onShowMinimap}
                            areas={areaList}
                            onGoToArea={actions.onAreaFocus}
                          />
                        </Dock>
                      </Panel>
                    </ReactFlow>
                    <Peek store={peek} />
                  </div>
                </LabelContext.Provider>
              </HoverContext.Provider>
            </ArrivalContext.Provider>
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
