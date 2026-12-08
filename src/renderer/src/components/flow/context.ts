import { createContext, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from 'zustand'
import type { Agent } from '@shared/agents'
import { findNode, START_ID, type FlowGraph } from '@shared/flows'
import type { FlowState, FlowStore } from '@/lib/flow-store'

export interface FlowEditorContext {
  store: FlowStore
  agents: ReadonlyMap<string, Agent>
  agentIds: ReadonlySet<string>
}

export const FlowContext = createContext<FlowEditorContext | null>(null)

export function useFlowEditor(): FlowEditorContext {
  const context = useContext(FlowContext)
  if (!context) throw new Error('useFlowEditor needs a FlowContext')
  return context
}

export function useFlow<T>(selector: (state: FlowState) => T): T {
  return useStore(useFlowEditor().store, selector)
}

/** Names nodes by their agent. An agent used more than once gets a number. */
export function useNodeName(): (graph: FlowGraph, id: string) => string {
  const { t } = useTranslation()
  const { agents } = useFlowEditor()
  return (graph, id) => {
    if (id === START_ID) return t('canvas.start')
    const agentId = findNode(graph, id)?.agentId ?? ''
    const name = agents.get(agentId)?.name ?? t('canvas.missing')
    const same = graph.nodes.filter((node) => node.agentId === agentId)
    return same.length > 1 ? `${name} (${same.findIndex((node) => node.id === id) + 1})` : name
  }
}

/** Which panel is open on the right: a connection, one selected agent, or none. */
export function usePanel(): 'connection' | 'agent' | null {
  return useFlow(({ graph, connectionOf, selectedNodes }) => {
    if (connectionOf === START_ID || findNode(graph, connectionOf ?? '')) return 'connection'
    const [id, ...others] = selectedNodes
    return id && others.length === 0 && findNode(graph, id) ? 'agent' : null
  })
}
