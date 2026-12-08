import { expect, it } from 'vitest'
import {
  addNode,
  connect,
  emptyGraph,
  findNode,
  setMode,
  START_ID,
  type FlowGraph
} from '@shared/flows'
import { NODE_HEIGHT, NODE_WIDTH, tidyUp } from './flow-layout'

const nodes = (...ids: string[]) =>
  ids.reduce((g, id) => addNode(g, id, { x: 0, y: 0 }, id), emptyGraph())
const next = (g: FlowGraph, source: string, target: string) =>
  connect(g, { source, target, kind: 'next' })

function expectNoOverlap(graph: FlowGraph) {
  for (const a of graph.nodes)
    for (const b of graph.nodes)
      if (a !== b)
        expect(Math.abs(a.x - b.x) >= NODE_WIDTH || Math.abs(a.y - b.y) >= NODE_HEIGHT).toBe(true)
}

it('lays branches out from left to right', () => {
  let g = next(nodes('a', 'b', 'c', 'd', 'alone'), START_ID, 'a')
  g = next(next(next(next(g, 'a', 'b'), 'a', 'c'), 'b', 'd'), 'c', 'd')
  const tidy = tidyUp({ ...g, start: { x: 50, y: 60 } })
  expect(tidy.start).toEqual({ x: 50, y: 60 })
  const at = (id: string) => findNode(tidy, id)!
  expect(at('a').x).toBeGreaterThan(50)
  expect(at('b').x).toBe(at('c').x)
  expect(at('d').x).toBeGreaterThan(at('b').x)
  expectNoOverlap(tidy)
})

it('puts workers in a row below their manager', () => {
  let g = setMode(next(nodes('lead', 'w1', 'w2', 'w3', 'end'), START_ID, 'lead'), 'lead', 'manager')
  for (const target of ['w1', 'w2', 'w3'])
    g = connect(g, { source: 'lead', target, kind: 'worker' })
  const tidy = tidyUp(next(g, 'lead', 'end'))
  const at = (id: string) => findNode(tidy, id)!
  expect(at('w1').y).toBeGreaterThan(at('lead').y + NODE_HEIGHT)
  expect(at('w2')).toMatchObject({ x: at('lead').x, y: at('w1').y })
  expect(at('end').y).toBe(at('lead').y)
  expectNoOverlap(tidy)
})
