import { describe, expect, it } from 'vitest'
import { addNode, emptyGraph, moveNodes } from '@shared/flows'
import { createFlowStore } from './flow-store'

const at = (x: number) => ({ x, y: 0 })
const one = addNode(emptyGraph(), 'a', at(0), 'n1')
const two = addNode(one, 'b', at(300), 'n2')

describe('flow store', () => {
  it('undoes and redoes edits, and forgets redo after a new edit', () => {
    const store = createFlowStore(emptyGraph())
    const { commit, undo, redo } = store.getState()
    commit(one)
    commit(two)
    undo()
    expect(store.getState().graph).toBe(one)
    redo()
    expect(store.getState().graph).toBe(two)
    undo()
    undo()
    undo()
    expect(store.getState().graph).toEqual(emptyGraph())
    commit(one)
    expect(store.getState().future).toEqual([])
  })

  it('records typing as one step until something else happens', () => {
    const store = createFlowStore(one)
    const { commit, select, undo } = store.getState()
    commit(moveNodes(one, { n1: at(1) }), 'text')
    commit(moveNodes(one, { n1: at(2) }), 'text')
    expect(store.getState().past).toHaveLength(1)
    select({})
    commit(moveNodes(one, { n1: at(3) }), 'text')
    expect(store.getState().past).toHaveLength(2)
    undo()
    undo()
    expect(store.getState().graph).toBe(one)
  })

  it('records a drag as one step and ignores undo while dragging', () => {
    const store = createFlowStore(one)
    const { preview, settle, undo } = store.getState()
    preview(moveNodes(one, { n1: at(10) }))
    preview(moveNodes(one, { n1: at(20) }))
    undo()
    expect(store.getState().graph.nodes[0]?.x).toBe(20)
    settle()
    expect(store.getState().past).toEqual([one])
    undo()
    expect(store.getState().graph).toBe(one)
  })

  it('keeps the last 50 steps and skips edits without a change', () => {
    const store = createFlowStore(one)
    const { commit } = store.getState()
    commit(one)
    expect(store.getState().past).toEqual([])
    for (let i = 1; i <= 60; i++) commit(moveNodes(one, { n1: at(i) }))
    expect(store.getState().past).toHaveLength(50)
  })
})
