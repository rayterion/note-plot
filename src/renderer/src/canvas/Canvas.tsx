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
  type EdgeChange,
  type NodeChange,
  type NodeProps
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { BlockCard } from './BlockCard'
import {
  findDropTarget,
  HANDLES,
  pointerOf,
  toFlowEdges,
  toFlowNodes,
  type BlockNode,
  type FlowEdge,
  type FlowNode,
  type NoteNode
} from './flow'
import { NoteCard } from './NoteCard'
import { matchShortcut } from '../shortcuts'
import type { CanvasActions, CanvasNodeKind, CanvasProps } from './types'

const ActionsContext = createContext<(CanvasActions & { editingNoteId: string | null }) | null>(
  null
)

function useActions() {
  const actions = useContext(ActionsContext)
  if (!actions) throw new Error('Canvas actions ausentes')
  return actions
}

function NoteNodeView({ id, data }: NodeProps<NoteNode>): React.JSX.Element {
  const { onNoteTextChange, editingNoteId } = useActions()
  return (
    <div data-note-id={id}>
      <Handle id={HANDLES.catIn} type="target" position={Position.Top} isConnectable={false} />
      <Handle id={HANDLES.linkIn} type="target" position={Position.Left} isConnectable={false} />
      <NoteCard
        title={data.title}
        text={data.text}
        onSave={(text) => onNoteTextChange(id, text)}
        startEditing={editingNoteId === id}
      />
      <Handle
        id={HANDLES.linkOut}
        type="source"
        position={Position.Right}
        className="link-handle"
        title="Arraste até outra nota para ligar"
      />
    </div>
  )
}

function BlockNodeView({ id, data }: NodeProps<BlockNode>): React.JSX.Element {
  const { onBlockRename, onAddNoteToBlock } = useActions()
  return (
    <div data-block-id={id}>
      <BlockCard
        name={data.name}
        color={data.color}
        onRename={(name) => onBlockRename(id, name)}
        onAddNote={() => onAddNoteToBlock(id)}
      />
      <Handle id={HANDLES.catOut} type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}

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
  editingNoteId,
  ...actions
}: CanvasProps): React.JSX.Element {
  const [flowNodes, setFlowNodes] = useState<FlowNode[]>(() => toFlowNodes(nodes, [], highlight))
  const [last, setLast] = useState({ nodes, highlight })
  if (nodes !== last.nodes || highlight !== last.highlight) {
    // Sincroniza com as props durante a renderização (padrão recomendado pelo React).
    setLast({ nodes, highlight })
    setFlowNodes((prev) => toFlowNodes(nodes, prev, highlight))
  }

  // Fios vêm das props; só a seleção (para apagar com Delete) é estado local.
  const [selectedEdges, setSelectedEdges] = useState<ReadonlySet<string>>(new Set())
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
    const node = getNode(focus.noteId)
    if (!node) return
    const w = node.measured?.width ?? 0
    const h = node.measured?.height ?? 0
    void setCenter(node.position.x + w / 2, node.position.y + h / 2, {
      zoom: Math.max(getZoom(), FOCUS_ZOOM),
      duration: FOCUS_MS
    })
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
    <ActionsContext.Provider value={{ ...actions, editingNoteId }}>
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
          onNodeDragStop={(_event, _node, dragged) => {
            for (const n of dragged) actions.onNodeMoved(n.id, n.type as CanvasNodeKind, n.position)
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
          minZoom={0.1}
          maxZoom={4}
          fitView
          fitViewOptions={{ maxZoom: 1 }}
          proOptions={{ hideAttribution: true }}
        >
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
