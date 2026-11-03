// Único ponto do app que conhece o React Flow.

import { Background, Controls, ReactFlow, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { CanvasProps } from './types'

export function Canvas({ nodes, edges, onNodeMoved }: CanvasProps): React.JSX.Element {
  const flowNodes: Node[] = nodes.map((n) => ({
    id: n.id,
    type: 'default',
    position: n.position,
    data: { label: n.label }
  }))
  const flowEdges: Edge[] = edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    animated: e.kind === 'note-note'
  }))

  return (
    <div className="canvas" data-testid="canvas">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        onNodeDragStop={(_event, node) => onNodeMoved?.(node.id, node.position)}
        fitView
      >
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  )
}
