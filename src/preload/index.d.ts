import type { AgentloomApi } from '../shared/ipc'

declare global {
  interface Window {
    agentloom: AgentloomApi
  }
}

export {}
