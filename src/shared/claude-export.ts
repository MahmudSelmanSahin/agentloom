import type { Agent } from './agents'

/**
 * A file- and command-friendly name for an agent: lowercase letters, digits
 * and dashes. Falls back to the agent id when the name has none of those.
 */
export function agentSlug(agent: Pick<Agent, 'id' | 'name'>): string {
  const slug = agent.name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || `agent-${agent.id.toLowerCase()}`
}

/** A prompt for a Claude Desktop scheduled task that runs this agent over MCP. */
export function schedulePrompt(agent: Pick<Agent, 'id' | 'name' | 'tools'>, task: string): string {
  const files = agent.tools.includes('write_files')
    ? ' Save results with agent_write_file.'
    : agent.tools.includes('read_files')
      ? ' Read local files with agent_read_file.'
      : ''
  const what = task.trim() || 'the task described in its instructions'
  return `Use the Agentloom MCP server. Call get_agent with "${agentSlug(agent)}" and follow its instructions for this task: ${what}.${files}`
}
