import { QueryClient, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { AgentInput } from '@shared/agents'
import { emptyGraph, type FlowPatch } from '@shared/flows'
import type { Preferences } from '@shared/ipc'

export const api = window.agentloom

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false } }
})

export const queries = {
  agents: () => queryOptions({ queryKey: ['agents'], queryFn: () => api.agents.list() }),
  agent: (id: string) =>
    queryOptions({ queryKey: ['agents', id], queryFn: () => api.agents.get(id) }),
  flows: () => queryOptions({ queryKey: ['flows'], queryFn: () => api.flows.list() }),
  flow: (id: string) => queryOptions({ queryKey: ['flows', id], queryFn: () => api.flows.get(id) }),
  claudeStatus: () =>
    queryOptions({ queryKey: ['claude', 'status'], queryFn: () => api.claude.status() }),
  models: () =>
    queryOptions({
      queryKey: ['claude', 'models'],
      queryFn: () => api.claude.models(),
      staleTime: 10 * 60_000
    }),
  preferences: () =>
    queryOptions({ queryKey: ['preferences'], queryFn: () => api.preferences.get() }),
  ollamaUrl: () => queryOptions({ queryKey: ['ollama', 'url'], queryFn: () => api.ollama.url() }),
  connections: () =>
    queryOptions({ queryKey: ['connections'], queryFn: () => api.connections.status() }),
  ollamaModels: () =>
    queryOptions({ queryKey: ['ollama', 'models'], queryFn: () => api.ollama.models() })
}

export function useSetOllamaUrl() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (url: string) => api.ollama.setUrl(url),
    onSuccess: (url) => {
      client.setQueryData(queries.ollamaUrl().queryKey, url)
      void client.invalidateQueries({ queryKey: queries.ollamaModels().queryKey })
    }
  })
}

export function useSaveAgent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AgentInput }) =>
      id ? api.agents.update(id, input) : api.agents.create(input),
    onSuccess: (agent) => {
      client.setQueryData(queries.agent(agent.id).queryKey, agent)
      void client.invalidateQueries({ queryKey: queries.agents().queryKey, exact: true })
    }
  })
}

export function useDuplicateAgent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, suffix }: { id: string; suffix: string }) =>
      api.agents.duplicate(id, suffix),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.agents().queryKey })
  })
}

export function useDeleteAgent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.agents.remove(id),
    onSuccess: (_result, id) => {
      client.removeQueries({ queryKey: queries.agent(id).queryKey })
      void client.invalidateQueries({ queryKey: queries.agents().queryKey })
    }
  })
}

export function useCreateFlow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => api.flows.create({ name, description: '', graph: emptyGraph() }),
    onSuccess: (flow) => {
      client.setQueryData(queries.flow(flow.id).queryKey, flow)
      void client.invalidateQueries({ queryKey: queries.flows().queryKey, exact: true })
    }
  })
}

export function useUpdateFlow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: FlowPatch }) => api.flows.update(id, patch),
    onSuccess: (flow) => {
      client.setQueryData(queries.flow(flow.id).queryKey, flow)
      void client.invalidateQueries({ queryKey: queries.flows().queryKey, exact: true })
    }
  })
}

export function useDuplicateFlow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, suffix }: { id: string; suffix: string }) => api.flows.duplicate(id, suffix),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.flows().queryKey, exact: true })
  })
}

export function useDeleteFlow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.flows.remove(id),
    onSuccess: (_result, id) => {
      client.removeQueries({ queryKey: queries.flow(id).queryKey })
      void client.invalidateQueries({ queryKey: queries.flows().queryKey, exact: true })
    }
  })
}

export function useSetPreferences() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<Preferences>) => api.preferences.set(patch),
    onSuccess: (prefs) => client.setQueryData(queries.preferences().queryKey, prefs)
  })
}

export function useSetKey() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (key: string) => api.claude.setKey(key),
    onSuccess: (status) => {
      client.setQueryData(queries.claudeStatus().queryKey, status)
      void client.invalidateQueries({ queryKey: queries.models().queryKey })
    }
  })
}

export function useClearKey() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api.claude.clearKey(),
    onSuccess: (status) => client.setQueryData(queries.claudeStatus().queryKey, status)
  })
}
