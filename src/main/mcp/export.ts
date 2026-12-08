import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Agent, ToolId } from '@shared/agents'
import { agentSlug } from '@shared/claude-export'

/** Claude Code's built-in tools for each Agentloom tool. */
const toolMap: Record<ToolId, string[]> = {
  read_files: ['Read', 'Glob', 'Grep'],
  write_files: ['Write', 'Edit'],
  web_search: ['WebSearch'],
  web_fetch: ['WebFetch']
}

const MARKER = '# Exported from Agentloom'

const yamlString = (value: string) => JSON.stringify(value)

/** The agent as a Claude Code subagent file (YAML frontmatter + instructions). */
export function renderSubagent(agent: Agent): string {
  const tools = [...new Set(agent.tools.flatMap((tool) => toolMap[tool]))]
  // Claude models keep their exact id; local models use the session's model.
  const model = agent.provider === 'anthropic' ? agent.model : 'inherit'
  const description = agent.role.trim() || `Acts as the Agentloom agent "${agent.name}".`
  const prompt = agent.systemPrompt.replaceAll('{{task}}', 'the task you are given').trim()
  const lines = [
    '---',
    `${MARKER} (agent ${agent.id}). Exporting again replaces this file.`,
    `name: ${agentSlug(agent)}`,
    `description: ${yamlString(description)}`,
    // An empty list gives the subagent no tools; leaving `tools` out would give it all of them.
    `tools: ${tools.length > 0 ? tools.join(', ') : '[]'}`,
    `model: ${model}`,
    `effort: ${agent.effort}`,
    `maxTurns: ${agent.maxSteps}`,
    '---',
    '',
    prompt || `You are ${agent.name}. ${description}`,
    ''
  ]
  return lines.join('\n')
}

export type ExportTarget = 'workspace' | 'user'

export type ExportResult =
  | { status: 'written'; path: string }
  /** A file is already there; `ours` is true when an earlier export of this agent wrote it. */
  | { status: 'exists'; path: string; ours: boolean }
  | { status: 'no_workspace' }

export function subagentPath(agent: Agent, target: ExportTarget, home = homedir()): string | null {
  const base = target === 'user' ? home : agent.workspacePath
  if (!base) return null
  return join(base, '.claude', 'agents', `${agentSlug(agent)}.md`)
}

/** Writes the subagent file. An existing file is only replaced when `overwrite` is set. */
export async function exportSubagent(
  agent: Agent,
  target: ExportTarget,
  overwrite: boolean,
  home = homedir()
): Promise<ExportResult> {
  const path = subagentPath(agent, target, home)
  if (!path) return { status: 'no_workspace' }
  const existing = await readFile(path, 'utf8').catch(() => null)
  if (existing !== null && !overwrite) {
    return { status: 'exists', path, ours: existing.includes(`${MARKER} (agent ${agent.id})`) }
  }
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, renderSubagent(agent), 'utf8')
  return { status: 'written', path }
}
