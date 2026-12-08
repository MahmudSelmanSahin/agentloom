import { Graph, layout } from '@dagrejs/dagre'
import {
  edgesFrom,
  isWorker,
  moveNodes,
  START_ID,
  type FlowGraph,
  type Position
} from '@shared/flows'

export const NODE_WIDTH = 248
export const NODE_HEIGHT = 90
export const START_WIDTH = 120
/** Distance from the top of a node to its left and right ports. */
export const PORT_Y = 27

const GAP = 40
/** Room between a manager and its workers for the type label. */
const WORKER_GAP = 110

/** Room on a connection for its label, so labels don't touch the agents. */
const labelWidth = { sequential: 0, parallel: 60, router: 190, manager: 90 }

/**
 * Arranges a flow from left to right. A manager keeps its workers in a row
 * below it, and ports on the same row line up. The start node stays in place.
 */
export function tidyUp(graph: FlowGraph): FlowGraph {
  const g = new Graph()
  g.setGraph({ rankdir: 'LR', nodesep: GAP, ranksep: 90 })
  g.setDefaultEdgeLabel(() => ({}))

  // Every box is symmetric around the port line, because dagre lines up centers.
  const box = (width: number, below: number) => ({ width, height: 2 * below })
  const below = NODE_HEIGHT - PORT_Y
  g.setNode(START_ID, box(START_WIDTH, PORT_Y))
  for (const node of graph.nodes) {
    if (isWorker(graph, node.id)) continue
    const workers = edgesFrom(graph, node.id, 'worker').length
    g.setNode(
      node.id,
      workers ? box(rowWidth(workers), below + WORKER_GAP + NODE_HEIGHT) : box(NODE_WIDTH, below)
    )
  }
  for (const edge of graph.edges) {
    if (edge.kind === 'worker') continue
    const mode = graph.nodes.find((n) => n.id === edge.source)?.mode ?? 'sequential'
    g.setEdge(edge.source, edge.target, { width: labelWidth[mode], height: 24, labelpos: 'c' })
  }
  layout(g)

  const at = (id: string) => g.node(id) as unknown as Position
  const start = at(START_ID)
  const dx = graph.start.x - (start.x - START_WIDTH / 2)
  const dy = graph.start.y - (start.y - PORT_Y)
  const positions: Record<string, Position> = {}
  for (const node of graph.nodes) {
    if (isWorker(graph, node.id)) continue
    const center = at(node.id)
    const x = Math.round(center.x + dx - NODE_WIDTH / 2)
    const y = Math.round(center.y + dy - PORT_Y)
    positions[node.id] = { x, y }
    const workers = edgesFrom(graph, node.id, 'worker')
    const left = center.x + dx - rowWidth(workers.length) / 2
    workers.forEach((edge, index) => {
      positions[edge.target] = {
        x: Math.round(left + index * (NODE_WIDTH + GAP)),
        y: y + NODE_HEIGHT + WORKER_GAP
      }
    })
  }
  return moveNodes(graph, positions)
}

const rowWidth = (count: number) => Math.max(1, count) * (NODE_WIDTH + GAP) - GAP
