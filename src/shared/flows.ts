import { nanoid } from 'nanoid'
import { z } from 'zod'
import { agentIdSchema } from './agents'

/**
 * A flow passes a task from agent to agent. Its graph has one fixed start node
 * and any number of agent nodes. How an agent hands over its work belongs to
 * the node (its `mode`), not to the single connections leaving it.
 */
export const START_ID = 'start'
export const MAX_NODES = 50
export const MAX_EDGES = 200
export const CONDITION_MAX = 200

/**
 * - `sequential`: the output goes to one next agent.
 * - `parallel`: the same output goes to several agents at once.
 * - `router`: the agent picks one of the next agents, using each edge's condition.
 * - `manager`: the agent hands out work to its workers and collects the results.
 */
export const flowModes = ['sequential', 'parallel', 'router', 'manager'] as const
export const flowModeSchema = z.enum(flowModes)
export type FlowMode = z.infer<typeof flowModeSchema>

/** What the next agent receives: the output alone, or the first task as well. */
export const flowPasses = ['output', 'output_and_task'] as const
export const flowPassSchema = z.enum(flowPasses)
export type FlowPass = z.infer<typeof flowPassSchema>

const elementIdSchema = z.string().min(1).max(40)
const coordinateSchema = z.number().min(-1_000_000).max(1_000_000)
const positionSchema = z.object({ x: coordinateSchema, y: coordinateSchema })
export type Position = z.infer<typeof positionSchema>

export const flowNodeSchema = positionSchema.extend({
  id: elementIdSchema.refine((id) => id !== START_ID, 'reserved_id'),
  /** The agent this node uses. It may have been deleted since. */
  agentId: agentIdSchema,
  mode: flowModeSchema,
  pass: flowPassSchema,
  /** With several inputs: wait for all of them, or start with the first one. */
  waitForAll: z.boolean()
})
export type FlowNode = z.infer<typeof flowNodeSchema>

export const flowEdgeSchema = z.object({
  id: elementIdSchema,
  source: elementIdSchema,
  target: elementIdSchema,
  /** `worker` edges link a manager to its workers; everything else is `next`. */
  kind: z.enum(['next', 'worker']),
  /** When a router should choose this edge. Unused for the other modes. */
  condition: z.string().max(CONDITION_MAX)
})
export type FlowEdge = z.infer<typeof flowEdgeSchema>
export type EdgeKind = FlowEdge['kind']

export const flowGraphSchema = z
  .object({
    version: z.literal(1),
    start: positionSchema,
    nodes: z.array(flowNodeSchema).max(MAX_NODES),
    edges: z.array(flowEdgeSchema).max(MAX_EDGES)
  })
  .superRefine((graph, ctx) => {
    const nodeIds = new Set(graph.nodes.map((node) => node.id))
    const edgeIds = new Set(graph.edges.map((edge) => edge.id))
    if (nodeIds.size !== graph.nodes.length || edgeIds.size !== graph.edges.length) {
      ctx.addIssue({ code: 'custom', message: 'duplicate_id' })
    }
    if (
      graph.edges.some(
        (edge) =>
          !nodeIds.has(edge.target) || (edge.source !== START_ID && !nodeIds.has(edge.source))
      )
    ) {
      ctx.addIssue({ code: 'custom', path: ['edges'], message: 'unknown_node' })
    }
  })
export type FlowGraph = z.infer<typeof flowGraphSchema>

export const flowIdSchema = z.string().min(1).max(40)
export const FLOW_NAME_MAX = 60
export const FLOW_DESCRIPTION_MAX = 200

export const flowInputSchema = z.object({
  name: z.string().trim().min(1).max(FLOW_NAME_MAX),
  description: z.string().trim().max(FLOW_DESCRIPTION_MAX),
  graph: flowGraphSchema
})
export type FlowInput = z.infer<typeof flowInputSchema>

export const flowPatchSchema = flowInputSchema.partial()
export type FlowPatch = z.infer<typeof flowPatchSchema>

export const flowUpdateSchema = z.object({ id: flowIdSchema, patch: flowPatchSchema })

export const flowSchema = flowInputSchema.extend({
  id: flowIdSchema,
  createdAt: z.number(),
  updatedAt: z.number()
})
export type Flow = z.infer<typeof flowSchema>

export function emptyGraph(): FlowGraph {
  return { version: 1, start: { x: 0, y: 0 }, nodes: [], edges: [] }
}

// Reading the graph ---------------------------------------------------------

export const findNode = (graph: FlowGraph, id: string) => graph.nodes.find((n) => n.id === id)

export const edgesFrom = (graph: FlowGraph, id: string, kind?: EdgeKind) =>
  graph.edges.filter((e) => e.source === id && (!kind || e.kind === kind))

export const edgesTo = (graph: FlowGraph, id: string) => graph.edges.filter((e) => e.target === id)

export const isWorker = (graph: FlowGraph, id: string) =>
  graph.edges.some((e) => e.target === id && e.kind === 'worker')

/** Every node that can be reached from `id`, including `id` itself. */
function reachable(graph: FlowGraph, id: string): Set<string> {
  const seen = new Set([id])
  for (const current of seen) for (const edge of edgesFrom(graph, current)) seen.add(edge.target)
  return seen
}

/** Flows that use an agent, e.g. to warn before deleting it. */
export function flowsUsing<F extends { graph: FlowGraph }>(
  flows: readonly F[],
  agentId: string
): F[] {
  return flows.filter((flow) => flow.graph.nodes.some((node) => node.agentId === agentId))
}

// Changing the graph. Every function returns a new graph. -------------------

export interface NewEdge {
  source: string
  target: string
  kind: EdgeKind
}

export type ConnectError =
  | 'not_allowed'
  | 'duplicate'
  | 'cycle'
  | 'source_is_worker'
  | 'target_is_worker'
  | 'worker_in_use'
  | 'manager_has_next'
  | 'too_many_edges'

/** Why a connection can't be made, or null when it can. */
export function connectError(
  graph: FlowGraph,
  { source, target, kind }: NewEdge
): ConnectError | null {
  const from = findNode(graph, source)
  if ((!from && source !== START_ID) || !findNode(graph, target)) return 'not_allowed'
  if (kind === 'worker' && from?.mode !== 'manager') return 'not_allowed'
  if (graph.edges.some((e) => e.source === source && e.target === target)) return 'duplicate'
  if (reachable(graph, target).has(source)) return 'cycle'
  if (isWorker(graph, source)) return 'source_is_worker'
  if (isWorker(graph, target)) return 'target_is_worker'
  if (kind === 'worker' && (edgesTo(graph, target).length || edgesFrom(graph, target).length)) {
    return 'worker_in_use'
  }
  if (kind === 'next' && from?.mode === 'manager' && edgesFrom(graph, source, 'next').length) {
    return 'manager_has_next'
  }
  if (graph.edges.length >= MAX_EDGES) return 'too_many_edges'
  return null
}

const updateNode = (graph: FlowGraph, id: string, patch: Partial<FlowNode>): FlowGraph => ({
  ...graph,
  nodes: graph.nodes.map((node) => (node.id === id ? { ...node, ...patch, id } : node))
})

/** Adds a connection. A second one from a sequential agent makes it parallel. */
export function connect(graph: FlowGraph, edge: NewEdge): FlowGraph {
  if (connectError(graph, edge)) return graph
  const next = { ...graph, edges: [...graph.edges, { ...edge, id: nanoid(10), condition: '' }] }
  const from = findNode(graph, edge.source)
  return from?.mode === 'sequential' && edgesFrom(next, from.id).length > 1
    ? updateNode(next, from.id, { mode: 'parallel' })
    : next
}

export function addNode(
  graph: FlowGraph,
  agentId: string,
  { x, y }: Position,
  id: string = nanoid(10)
): FlowGraph {
  if (graph.nodes.length >= MAX_NODES) return graph
  const node: FlowNode = {
    id,
    agentId,
    x,
    y,
    mode: 'sequential',
    pass: 'output',
    waitForAll: true
  }
  return { ...graph, nodes: [...graph.nodes, node] }
}

/** A parallel agent with at most one target left is sequential again. */
function relaxParallel(graph: FlowGraph, ids: ReadonlySet<string>): FlowGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      ids.has(node.id) && node.mode === 'parallel' && edgesFrom(graph, node.id).length < 2
        ? { ...node, mode: 'sequential' }
        : node
    )
  }
}

/** Removes nodes (with their connections) and single connections. */
export function removeElements(
  graph: FlowGraph,
  nodeIds: readonly string[],
  edgeIds: readonly string[] = []
): FlowGraph {
  const gone = (e: FlowEdge) =>
    edgeIds.includes(e.id) || nodeIds.includes(e.source) || nodeIds.includes(e.target)
  return relaxParallel(
    {
      ...graph,
      nodes: graph.nodes.filter((n) => !nodeIds.includes(n.id)),
      edges: graph.edges.filter((e) => !gone(e))
    },
    new Set(graph.edges.filter(gone).map((e) => e.source))
  )
}

/** Moves nodes; `START_ID` moves the start node. */
export function moveNodes(
  graph: FlowGraph,
  positions: Readonly<Record<string, Position>>
): FlowGraph {
  return {
    ...graph,
    start: positions[START_ID] ?? graph.start,
    nodes: graph.nodes.map((node) => {
      const to = positions[node.id]
      return to ? { ...node, x: to.x, y: to.y } : node
    })
  }
}

export const setAgent = (graph: FlowGraph, id: string, agentId: string) =>
  updateNode(graph, id, { agentId })

export const setPass = (graph: FlowGraph, id: string, pass: FlowPass) =>
  updateNode(graph, id, { pass })

export const setWaitForAll = (graph: FlowGraph, id: string, waitForAll: boolean) =>
  updateNode(graph, id, { waitForAll })

export const setCondition = (graph: FlowGraph, edgeId: string, condition: string): FlowGraph => ({
  ...graph,
  edges: graph.edges.map((e) =>
    e.id === edgeId ? { ...e, condition: condition.slice(0, CONDITION_MAX) } : e
  )
})

/** An agent can become a worker when only its manager gives it work and nobody follows it. */
const canWork = (graph: FlowGraph, id: string) =>
  edgesTo(graph, id).length === 1 && edgesFrom(graph, id).length === 0

/** Whether an agent can switch to a mode without losing connections. */
export function canSetMode(graph: FlowGraph, id: string, mode: FlowMode): boolean {
  const node = findNode(graph, id)
  if (!node) return false
  if (node.mode === mode) return true
  // A worker reports back to its manager, so it hands nothing over itself.
  if (isWorker(graph, id)) return false
  const targets = edgesFrom(graph, id)
  if (mode === 'sequential') return targets.length <= 1
  // At most one target can stay as the agent that gets the final result.
  if (mode === 'manager') return targets.filter((e) => !canWork(graph, e.target)).length <= 1
  return true
}

/**
 * Switches how an agent hands over its work. Becoming a manager turns its
 * targets into workers where possible; leaving it turns them back.
 */
export function setMode(graph: FlowGraph, id: string, mode: FlowMode): FlowGraph {
  if (!canSetMode(graph, id, mode) || findNode(graph, id)?.mode === mode) return graph
  const edges = graph.edges.map((edge): FlowEdge => {
    if (edge.source !== id) return edge
    return {
      ...edge,
      kind: mode === 'manager' && canWork(graph, edge.target) ? 'worker' : 'next'
    }
  })
  return updateNode({ ...graph, edges }, id, { mode })
}

// Copy and paste ------------------------------------------------------------

export interface FlowClip {
  nodes: FlowNode[]
  edges: FlowEdge[]
}

/** The chosen nodes and the connections between them. */
export function copyNodes(graph: FlowGraph, ids: readonly string[]): FlowClip {
  return {
    nodes: graph.nodes.filter((n) => ids.includes(n.id)),
    edges: graph.edges.filter((e) => ids.includes(e.source) && ids.includes(e.target))
  }
}

/** Adds copied nodes under new ids, or returns null when they don't fit. */
export function pasteNodes(
  graph: FlowGraph,
  clip: FlowClip,
  offset: number
): { graph: FlowGraph; ids: string[] } | null {
  if (
    graph.nodes.length + clip.nodes.length > MAX_NODES ||
    graph.edges.length + clip.edges.length > MAX_EDGES
  ) {
    return null
  }
  const ids = new Map(clip.nodes.map((node) => [node.id, nanoid(10)]))
  const nodes = clip.nodes.map((node) => ({
    ...node,
    id: ids.get(node.id)!,
    x: node.x + offset,
    y: node.y + offset
  }))
  const edges = clip.edges.map((edge) => ({
    ...edge,
    id: nanoid(10),
    source: ids.get(edge.source)!,
    target: ids.get(edge.target)!
  }))
  const created = new Set(ids.values())
  return {
    graph: relaxParallel(
      { ...graph, nodes: [...graph.nodes, ...nodes], edges: [...graph.edges, ...edges] },
      created
    ),
    ids: [...created]
  }
}

// Checking ------------------------------------------------------------------

export type FlowIssueCode =
  | 'empty'
  | 'start_unconnected'
  | 'unreachable'
  | 'agent_missing'
  | 'too_few_targets'
  | 'too_many_targets'
  | 'condition_missing'
  | 'no_workers'
  | 'worker_invalid'
  | 'cycle'

export interface FlowIssue {
  code: FlowIssueCode
  /** Warnings are unfinished work; errors are broken. Both keep a flow from running. */
  severity: 'error' | 'warning'
  nodeId?: string
  edgeId?: string
}

function cyclicNodes(graph: FlowGraph): string[] {
  return graph.nodes
    .filter((node) =>
      edgesFrom(graph, node.id).some((e) => reachable(graph, e.target).has(node.id))
    )
    .map((node) => node.id)
}

/**
 * Everything that has to be fixed before a flow can run. Problems never stop a
 * flow from being saved.
 */
export function validateFlow(graph: FlowGraph, agentIds: ReadonlySet<string>): FlowIssue[] {
  if (graph.nodes.length === 0) return [{ code: 'empty', severity: 'warning' }]

  const issues: FlowIssue[] = []
  const started = edgesFrom(graph, START_ID).length > 0
  if (!started) issues.push({ code: 'start_unconnected', severity: 'warning', nodeId: START_ID })
  const reached = reachable(graph, START_ID)

  for (const node of graph.nodes) {
    const nodeId = node.id
    const error = (code: FlowIssueCode, edgeId?: string) =>
      issues.push({ code, severity: 'error', nodeId, ...(edgeId ? { edgeId } : {}) })

    if (!agentIds.has(node.agentId)) error('agent_missing')
    // While nothing starts, every agent is unreachable; one message is enough.
    if (started && !reached.has(nodeId)) {
      issues.push({ code: 'unreachable', severity: 'warning', nodeId })
    }

    const next = edgesFrom(graph, nodeId, 'next')
    const workers = edgesFrom(graph, nodeId, 'worker')
    if (isWorker(graph, nodeId)) {
      if (next.length || workers.length || edgesTo(graph, nodeId).length > 1) {
        error('worker_invalid')
      }
      continue
    }
    if (node.mode === 'manager') {
      if (workers.length === 0) error('no_workers')
      if (next.length > 1) error('too_many_targets')
      continue
    }
    if (workers.length) error('worker_invalid')
    if (node.mode === 'sequential') {
      if (next.length > 1) error('too_many_targets')
      continue
    }
    if (next.length < 2) error('too_few_targets')
    if (node.mode === 'router') {
      for (const edge of next) if (!edge.condition.trim()) error('condition_missing', edge.id)
    }
  }

  for (const nodeId of cyclicNodes(graph)) issues.push({ code: 'cycle', severity: 'error', nodeId })
  return issues
}
