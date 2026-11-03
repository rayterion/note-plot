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
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { createContext, useContext, useMemo, useRef, useState } from 'react'
import { BlockCard } from './BlockCard'
import { NoteCard } from './NoteCard'
import type { CanvasActions, CanvasEdge, CanvasNode, CanvasNodeKind, CanvasProps } from './types'

type NoteNode = Node<{ title: string; text: string }, 'note'>
type BlockNode = Node<{ name: string; color: string }, 'block'>
type FlowNode = NoteNode | BlockNode

const ActionsContext = createContext<CanvasActions | null>(null)

function useActions(): CanvasActions {
  const actions = useContext(ActionsContext)
  if (!actions) throw new Error('Canvas actions ausentes')
  return actions
}

function NoteNodeView({ id, data }: NodeProps<NoteNode>): React.JSX.Element {
  const { onNoteTextChange } = useActions()
  return (
    <div data-note-id={id}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <NoteCard title={data.title} text={data.text} onSave={(text) => onNoteTextChange(id, text)} />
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
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}

const nodeTypes = { note: NoteNodeView, block: BlockNodeView }

/** Converte para nós do React Flow preservando o que só o React Flow conhece (medidas, seleção, arrasto). */
function toFlowNodes(nodes: CanvasNode[], previous: FlowNode[]): FlowNode[] {
  const prev = new Map(previous.map((n) => [n.id, n]))
  return nodes.map((n): FlowNode => {
    const old = prev.get(n.id)
    const keep = old
      ? {
          measured: old.measured,
          selected: old.selected,
          dragging: old.dragging,
          position: old.dragging ? old.position : n.position
        }
      : { position: n.position }
    return n.kind === 'note'
      ? { id: n.id, type: 'note', data: { title: n.title, text: n.text }, ...keep }
      : {
          id: n.id,
          type: 'block',
          data: { name: n.name, color: n.color },
          zIndex: -1,
          ...keep
        }
  })
}

function toFlowEdges(edges: CanvasEdge[]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    className: `edge-${e.kind}`,
    selectable: false
  }))
}

function CanvasInner({ nodes, edges, ...actions }: CanvasProps): React.JSX.Element {
  const [flowNodes, setFlowNodes] = useState<FlowNode[]>(() => toFlowNodes(nodes, []))
  const [lastNodes, setLastNodes] = useState(nodes)
  if (nodes !== lastNodes) {
    // Sincroniza com as props durante a renderização (padrão recomendado pelo React).
    setLastNodes(nodes)
    setFlowNodes((prev) => toFlowNodes(nodes, prev))
  }

  const flowEdges = useMemo(() => toFlowEdges(edges), [edges])
  const wrapper = useRef<HTMLDivElement>(null)
  const { screenToFlowPosition } = useReactFlow()

  function viewportCenter() {
    const rect = wrapper.current!.getBoundingClientRect()
    return screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }

  return (
    <ActionsContext.Provider value={actions}>
      <div
        className="canvas"
        data-testid="canvas"
        ref={wrapper}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).classList.contains('react-flow__pane')) {
            actions.onCreateNote(screenToFlowPosition({ x: e.clientX, y: e.clientY }))
          }
        }}
      >
        <ReactFlow<FlowNode>
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onNodesChange={(changes: NodeChange<FlowNode>[]) =>
            setFlowNodes((ns) => applyNodeChanges(changes, ns))
          }
          onNodeDragStop={(_event, _node, dragged) => {
            for (const n of dragged) actions.onNodeMoved(n.id, n.type as CanvasNodeKind, n.position)
          }}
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
