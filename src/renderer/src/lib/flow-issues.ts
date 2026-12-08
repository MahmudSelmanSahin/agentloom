import { validateFlow, type FlowGraph, type FlowIssue } from '@shared/flows'

const cache = new WeakMap<FlowGraph, { agentIds: ReadonlySet<string>; issues: FlowIssue[] }>()

/**
 * The problems to show for a graph. An empty flow is simply new, so it has
 * none here. Cached because every node on the canvas asks for them.
 */
export function issuesOf(graph: FlowGraph, agentIds: ReadonlySet<string>): FlowIssue[] {
  const cached = cache.get(graph)
  if (cached?.agentIds === agentIds) return cached.issues
  const issues = validateFlow(graph, agentIds).filter((issue) => issue.code !== 'empty')
  cache.set(graph, { agentIds, issues })
  return issues
}

/** The worst problem of a list, or of one node. */
export function severityOf(
  issues: readonly FlowIssue[],
  nodeId?: string
): FlowIssue['severity'] | null {
  const relevant = nodeId ? issues.filter((issue) => issue.nodeId === nodeId) : issues
  if (relevant.some((issue) => issue.severity === 'error')) return 'error'
  return relevant.length > 0 ? 'warning' : null
}
