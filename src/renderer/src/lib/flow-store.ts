import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand'
import type { FlowGraph } from '@shared/flows'

const HISTORY = 50

export interface FlowState {
  graph: FlowGraph
  past: FlowGraph[]
  future: FlowGraph[]
  /** The graph before the drag in progress, or null. */
  dragStart: FlowGraph | null
  /** Edits with the same group in a row (e.g. typing) are one undo step. */
  group: string | null

  selectedNodes: string[]
  selectedEdges: string[]
  /** The node whose outgoing connection is open in the panel. */
  connectionOf: string | null

  /** Applies an edit as one undo step. */
  commit: (graph: FlowGraph, group?: string) => void
  /** Shows a drag in progress without recording every frame. */
  preview: (graph: FlowGraph) => void
  /** Ends a drag and records it as one undo step. */
  settle: () => void
  undo: () => void
  redo: () => void
  select: (selection: { nodes?: string[]; edges?: string[]; connectionOf?: string | null }) => void
}

export type FlowStore = StoreApi<FlowState>

/** The state of one open flow: its graph, undo history and selection. */
export function createFlowStore(graph: FlowGraph): FlowStore {
  return createStore<FlowState>()((set, get) => ({
    graph,
    past: [],
    future: [],
    dragStart: null,
    group: null,
    selectedNodes: [],
    selectedEdges: [],
    connectionOf: null,

    commit: (next, group) => {
      const state = get()
      if (next === state.graph) return
      const sameStep = group !== undefined && group === state.group
      set({
        graph: next,
        past: sameStep ? state.past : [...state.past, state.graph].slice(-HISTORY),
        future: [],
        group: group ?? null
      })
    },

    preview: (next) => {
      const { dragStart, graph: current } = get()
      set({ graph: next, dragStart: dragStart ?? current })
    },

    settle: () => {
      const { dragStart, past } = get()
      if (!dragStart) return
      set({
        dragStart: null,
        past: [...past, dragStart].slice(-HISTORY),
        future: [],
        group: null
      })
    },

    undo: () => {
      const { past, future, graph: current, dragStart } = get()
      const previous = past.at(-1)
      if (!previous || dragStart) return
      set({ graph: previous, past: past.slice(0, -1), future: [current, ...future], group: null })
    },

    redo: () => {
      const { past, future, graph: current, dragStart } = get()
      const [next, ...rest] = future
      if (!next || dragStart) return
      set({ graph: next, past: [...past, current], future: rest, group: null })
    },

    select: ({ nodes = [], edges = [], connectionOf = null }) =>
      set({ selectedNodes: nodes, selectedEdges: edges, connectionOf, group: null })
  }))
}
