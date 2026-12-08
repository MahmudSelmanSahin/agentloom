import { describe, expect, it } from 'vitest'
import {
  addNode,
  canSetMode,
  connect,
  connectError,
  copyNodes,
  edgesFrom,
  emptyGraph,
  findNode,
  flowGraphSchema,
  flowPatchSchema,
  flowsUsing,
  MAX_NODES,
  moveNodes,
  pasteNodes,
  removeElements,
  setCondition,
  setMode,
  START_ID,
  validateFlow,
  type EdgeKind,
  type FlowGraph
} from './flows'

/** Nodes named after their agent: `graph('a', 'b')` uses agents a and b. */
const graph = (...ids: string[]) =>
  ids.reduce((g, id, i) => addNode(g, id, { x: i * 300, y: 0 }, id), emptyGraph())

/** Connects "a>b" (next) and "a=b" (worker) pairs in order. */
const link = (g: FlowGraph, ...pairs: string[]) =>
  pairs.reduce((current, pair) => {
    const kind: EdgeKind = pair.includes('=') ? 'worker' : 'next'
    const [source, target] = pair.split(/[>=]/) as [string, string]
    expect(connectError(current, { source, target, kind })).toBeNull()
    return connect(current, { source, target, kind })
  }, g)

const next = (source: string, target: string) => ({ source, target, kind: 'next' as const })
const worker = (source: string, target: string) => ({ source, target, kind: 'worker' as const })
const mode = (g: FlowGraph, id: string) => findNode(g, id)?.mode
const agents = new Set(['a', 'b', 'c', 'd'])
const codes = (g: FlowGraph) => validateFlow(g, agents).map((i) => `${i.code}:${i.nodeId ?? ''}`)

describe('connecting agents', () => {
  it('makes an agent parallel with its second connection and sequential again with one', () => {
    const one = link(graph('a', 'b', 'c'), 'a>b')
    expect(mode(one, 'a')).toBe('sequential')
    const two = link(one, 'a>c')
    expect(mode(two, 'a')).toBe('parallel')
    expect(mode(removeElements(two, ['c']), 'a')).toBe('sequential')
    expect(mode(removeElements(two, [], [two.edges[0]!.id]), 'a')).toBe('sequential')
  })

  it('refuses loops, duplicates and unknown ends', () => {
    const g = link(graph('a', 'b', 'c'), 'start>a', 'a>b', 'b>c')
    expect(connectError(g, next('c', 'a'))).toBe('cycle')
    expect(connectError(g, next('a', 'a'))).toBe('cycle')
    expect(connectError(g, next('a', 'b'))).toBe('duplicate')
    expect(connectError(g, next('a', START_ID))).toBe('not_allowed')
    expect(connectError(g, next('a', 'gone'))).toBe('not_allowed')
    expect(connectError(g, worker(START_ID, 'b'))).toBe('not_allowed')
    expect(connectError(g, worker('a', 'c'))).toBe('not_allowed')
    expect(connect(g, next('c', 'a'))).toBe(g)
  })

  it('keeps workers with one manager and without a next agent', () => {
    const g = link(setMode(graph('a', 'b', 'c', 'd'), 'a', 'manager'), 'a=b', 'a>c')
    expect(connectError(g, next('b', 'd'))).toBe('source_is_worker')
    expect(connectError(g, next('d', 'b'))).toBe('target_is_worker')
    expect(connectError(g, next('a', 'd'))).toBe('manager_has_next')
    expect(connectError(link(g, 'c>d'), worker('a', 'd'))).toBe('worker_in_use')
    expect(connectError(g, worker('a', 'd'))).toBeNull()
  })
})

describe('switching the mode', () => {
  it('turns targets into workers and back', () => {
    const g = link(graph('a', 'b', 'c', 'd'), 'a>b', 'a>c', 'c>d')
    const managed = setMode(g, 'a', 'manager')
    // c has a next agent itself, so it gets the final result instead.
    expect(edgesFrom(managed, 'a', 'worker').map((e) => e.target)).toEqual(['b'])
    expect(edgesFrom(managed, 'a', 'next').map((e) => e.target)).toEqual(['c'])
    expect(edgesFrom(setMode(managed, 'a', 'router'), 'a', 'next')).toHaveLength(2)
  })

  it('refuses modes that would drop connections', () => {
    const g = link(graph('a', 'b', 'c', 'd'), 'a>b', 'a>c', 'b>d', 'c>d')
    expect(canSetMode(g, 'a', 'manager')).toBe(false)
    expect(canSetMode(g, 'a', 'sequential')).toBe(false)
    expect(setMode(g, 'a', 'sequential')).toBe(g)
    expect(canSetMode(g, 'a', 'router')).toBe(true)
  })

  it('does not let a worker hand over work', () => {
    const g = link(setMode(graph('a', 'b'), 'a', 'manager'), 'a=b')
    expect(canSetMode(g, 'b', 'parallel')).toBe(false)
  })
})

describe('moving, copying and pasting', () => {
  it('moves nodes and the start', () => {
    const g = moveNodes(graph('a', 'b'), { [START_ID]: { x: 5, y: 6 }, b: { x: 7, y: 8 } })
    expect(g.start).toEqual({ x: 5, y: 6 })
    expect(findNode(g, 'a')).toMatchObject({ x: 0, y: 0 })
    expect(findNode(g, 'b')).toMatchObject({ x: 7, y: 8 })
  })

  it('pastes under new ids and keeps only inner connections', () => {
    const g = link(graph('a', 'b', 'c'), 'a>b', 'a>c')
    const pasted = pasteNodes(g, copyNodes(g, ['a', 'b']), 40)!
    expect(flowGraphSchema.safeParse(pasted.graph).success).toBe(true)
    expect(pasted.graph.nodes).toHaveLength(5)
    expect(pasted.graph.edges).toHaveLength(3)
    const [copy] = pasted.ids
    expect(findNode(pasted.graph, copy!)).toMatchObject({ agentId: 'a', x: 40, mode: 'sequential' })
    expect(mode(pasted.graph, 'a')).toBe('parallel')
  })

  it('stops at the node limit', () => {
    const full = graph(...Array.from({ length: MAX_NODES }, (_, i) => `n${i}`))
    expect(addNode(full, 'a', { x: 0, y: 0 })).toBe(full)
    expect(pasteNodes(full, copyNodes(full, ['n1']), 40)).toBeNull()
    expect(flowGraphSchema.safeParse(full).success).toBe(true)
    const node = { ...full.nodes[0]!, id: 'extra' }
    expect(flowGraphSchema.safeParse({ ...full, nodes: [...full.nodes, node] }).success).toBe(false)
  })
})

describe('validateFlow', () => {
  it('accepts a complete flow', () => {
    expect(codes(link(graph('a', 'b', 'c', 'd'), 'start>a', 'a>b', 'a>c', 'b>d', 'c>d'))).toEqual(
      []
    )
  })

  it('finds missing starts, unreachable agents and deleted agents', () => {
    expect(codes(emptyGraph())).toEqual(['empty:'])
    expect(codes(link(graph('a', 'b'), 'a>b'))).toEqual(['start_unconnected:start'])
    expect(codes(link(graph('a', 'b'), 'start>a'))).toEqual(['unreachable:b'])
    expect(codes(link(graph('a', 'deleted'), 'start>a', 'a>deleted'))).toEqual([
      'agent_missing:deleted'
    ])
  })

  it('checks router and parallel targets', () => {
    const one = link(graph('a', 'b', 'c'), 'start>a', 'start>c', 'a>b')
    expect(codes(setMode(one, 'a', 'parallel'))).toEqual(['too_few_targets:a'])
    let router = setMode(link(one, 'a>c'), 'a', 'router')
    expect(codes(router)).toEqual(['condition_missing:a', 'condition_missing:a'])
    for (const edge of edgesFrom(router, 'a')) router = setCondition(router, edge.id, 'If needed')
    expect(codes(router)).toEqual([])
  })

  it('checks managers', () => {
    const g = setMode(link(graph('a', 'b'), 'start>a'), 'a', 'manager')
    expect(codes(g)).toEqual(['no_workers:a', 'unreachable:b'])
    expect(codes(link(g, 'a=b'))).toEqual([])
  })

  it('reports data that was changed by hand', () => {
    const edge = { kind: 'next' as const, condition: '' }
    const g = link(graph('a', 'b', 'c'), 'start>a', 'a>b')
    const loop = { ...g, edges: [...g.edges, { ...edge, id: 'x', source: 'b', target: 'a' }] }
    expect(codes(loop)).toContain('cycle:a')
    const two = { ...g, edges: [...g.edges, { ...edge, id: 'x', source: 'a', target: 'c' }] }
    expect(codes(two)).toContain('too_many_targets:a')
    const managed = link(setMode(graph('a', 'b', 'c'), 'a', 'manager'), 'start>a', 'a=b')
    const busy = {
      ...managed,
      edges: [...managed.edges, { ...edge, id: 'x', source: 'b', target: 'c' }]
    }
    expect(codes(busy)).toContain('worker_invalid:b')
    const unknown = { ...g, edges: [{ ...edge, id: 'x', source: 'a', target: 'gone' }] }
    expect(flowGraphSchema.safeParse(unknown).success).toBe(false)
  })
})

it('finds the flows that use an agent', () => {
  const flows = [{ graph: graph('a', 'b') }, { graph: graph('b') }]
  expect(flowsUsing(flows, 'a')).toEqual([flows[0]])
  expect(flowsUsing(flows, 'c')).toEqual([])
})

it('updates only the given fields', () => {
  expect(flowPatchSchema.parse({ name: ' News ' })).toEqual({ name: 'News' })
  expect(flowPatchSchema.safeParse({ name: ' ' }).success).toBe(false)
})
