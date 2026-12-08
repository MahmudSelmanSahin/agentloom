import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { renderSystemPrompt, type Agent, type ToolId } from '@shared/agents'
import { agentSlug } from '@shared/claude-export'
import type { AgentsRepository } from '../agents'
import {
  listFiles,
  listFilesInput,
  readFileInput,
  readTextFile,
  writeFileInput,
  writeTextFile
} from '../tools/files'
import { ToolError, Workspace } from '../tools/workspace'

interface Options {
  agents: AgentsRepository
  version: string
}

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean }

const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] })
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true })

const agentParam = z
  .string()
  .min(1)
  .max(100)
  .describe('The agent, by the short name list_agents returns (e.g. "researcher") or its id.')

/** Finds an agent by slug, id or exact name. */
function findAgent(agents: Agent[], key: string): Agent | undefined {
  const lower = key.trim().toLowerCase()
  return agents.find(
    (a) => agentSlug(a) === lower || a.id.toLowerCase() === lower || a.name.toLowerCase() === lower
  )
}

function describeAgent(agent: Agent) {
  return {
    agent: agentSlug(agent),
    id: agent.id,
    name: agent.name,
    role: agent.role,
    fileTools: agent.tools.filter((tool) => tool === 'read_files' || tool === 'write_files'),
    hasWorkingFolder: agent.workspacePath !== null
  }
}

/** The agent's instructions as Claude should follow them. */
function instructions(agent: Agent, task: string): string {
  const prompt = renderSystemPrompt(agent.systemPrompt, {
    task: task.trim() || 'the task the user gives you'
  }).trim()
  const lines = [
    `You are acting as the Agentloom agent "${agent.name}"${agent.role ? ` (${agent.role})` : ''}.`,
    '',
    prompt || 'This agent has no written instructions; use its name and role as a guide.'
  ]
  const tools: string[] = []
  if (agent.tools.includes('read_files')) {
    tools.push('Use agent_list_files and agent_read_file to read its working folder.')
  }
  if (agent.tools.includes('write_files')) {
    tools.push(
      agent.confirmWrites
        ? 'Use agent_write_file to save files. Show the user what you will write and wait for a clear yes before every write.'
        : 'Use agent_write_file to save files in its working folder.'
    )
  }
  if (agent.tools.includes('web_search') || agent.tools.includes('web_fetch')) {
    tools.push('Use your own web search and fetch tools when the task needs the web.')
  }
  if (tools.length > 0)
    lines.push('', `Pass agent: "${agentSlug(agent)}" to the Agentloom tools.`, ...tools)
  lines.push('', `Stop after about ${agent.maxSteps} steps.`)
  return lines.join('\n')
}

/**
 * The Agentloom MCP server. Claude (Desktop or Code) is the model here: this
 * server hands it an agent's instructions and the agent's file tools, confined
 * to the agent's working folder exactly as in the app. Agents are read-only.
 */
export async function createMcpServer({ agents, version }: Options): Promise<McpServer> {
  const server = new McpServer(
    { name: 'agentloom', title: 'Agentloom', version },
    {
      instructions:
        'Agentloom stores AI agents the user built. Call list_agents to see them and get_agent for one agent’s instructions, then act as that agent. File tools only work inside the agent’s working folder.'
    }
  )

  const load = async (key: string): Promise<Agent | ToolResult> => {
    const agent = findAgent(await agents.list(), key)
    return agent ?? fail(`No agent called "${key}". Call list_agents to see the agents.`)
  }

  /** Opens the agent's folder if it has the tool and a folder. */
  const workspaceFor = async (agent: Agent, tool: ToolId): Promise<Workspace | ToolResult> => {
    if (!agent.tools.includes(tool)) {
      return fail(
        tool === 'write_files'
          ? `Writing files is turned off for "${agent.name}" in Agentloom.`
          : `File tools are turned off for "${agent.name}" in Agentloom.`
      )
    }
    if (!agent.workspacePath) return fail(`"${agent.name}" has no working folder.`)
    return Workspace.open(agent.workspacePath)
  }

  /** Runs a file tool and reports file errors to Claude instead of throwing. */
  const guarded = async (run: () => Promise<ToolResult>): Promise<ToolResult> => {
    try {
      return await run()
    } catch (error) {
      if (error instanceof ToolError) return fail(error.message)
      const code = (error as NodeJS.ErrnoException)?.code
      return fail(code ? `The file system refused this (${code}).` : 'The tool failed.')
    }
  }

  server.registerTool(
    'list_agents',
    {
      title: 'List agents',
      description: 'List the agents saved in Agentloom with their short names and file tools.',
      annotations: { readOnlyHint: true }
    },
    async () => {
      const list = await agents.list()
      if (list.length === 0) return ok('There are no agents yet. Create one in Agentloom first.')
      return ok(JSON.stringify(list.map(describeAgent), null, 2))
    }
  )

  server.registerTool(
    'get_agent',
    {
      title: 'Get agent',
      description:
        'Get one agent’s instructions. Follow them as that agent for the user’s task, using the tools they mention.',
      inputSchema: { agent: agentParam, task: z.string().max(4000).optional() },
      annotations: { readOnlyHint: true }
    },
    async ({ agent: key, task }) => {
      const agent = await load(key)
      if ('content' in agent) return agent
      return ok(instructions(agent, task ?? ''))
    }
  )

  server.registerTool(
    'agent_list_files',
    {
      title: 'List an agent’s files',
      description: 'List files in an agent’s working folder.',
      inputSchema: { agent: agentParam, ...listFilesInput.shape },
      annotations: { readOnlyHint: true }
    },
    ({ agent: key, ...input }) =>
      guarded(async () => {
        const agent = await load(key)
        if ('content' in agent) return agent
        const workspace = await workspaceFor(agent, 'read_files')
        if (!(workspace instanceof Workspace)) {
          // Writing agents may list their folder too.
          const write = await workspaceFor(agent, 'write_files')
          if (!(write instanceof Workspace)) return workspace
          return ok(await listFiles(write, listFilesInput.parse(input)))
        }
        return ok(await listFiles(workspace, listFilesInput.parse(input)))
      })
  )

  server.registerTool(
    'agent_read_file',
    {
      title: 'Read an agent’s file',
      description: 'Read a text file from an agent’s working folder (up to 256 KB).',
      inputSchema: { agent: agentParam, ...readFileInput.shape },
      annotations: { readOnlyHint: true }
    },
    ({ agent: key, ...input }) =>
      guarded(async () => {
        const agent = await load(key)
        if ('content' in agent) return agent
        const workspace = await workspaceFor(agent, 'read_files')
        if (!(workspace instanceof Workspace)) return workspace
        return ok(await readTextFile(workspace, readFileInput.parse(input)))
      })
  )

  server.registerTool(
    'agent_write_file',
    {
      title: 'Write an agent’s file',
      description:
        'Create or replace a text file in an agent’s working folder. Send the complete content. If the agent’s instructions say to ask first, get the user’s yes before calling this.',
      inputSchema: { agent: agentParam, ...writeFileInput.shape },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
    },
    ({ agent: key, ...input }) =>
      guarded(async () => {
        const agent = await load(key)
        if ('content' in agent) return agent
        const workspace = await workspaceFor(agent, 'write_files')
        if (!(workspace instanceof Workspace)) return workspace
        return ok(await writeTextFile(workspace, writeFileInput.parse(input)))
      })
  )

  // Each agent is also a prompt, for clients that show MCP prompts. The list
  // is read once at start; restart the client to see new agents there.
  const seen = new Set<string>()
  for (const agent of await agents.list()) {
    const slug = agentSlug(agent)
    if (seen.has(slug)) continue
    seen.add(slug)
    server.registerPrompt(
      slug,
      {
        title: agent.name,
        description: agent.role || `Act as the Agentloom agent "${agent.name}".`,
        argsSchema: { task: z.string().optional().describe('What the agent should do.') }
      },
      async ({ task }) => {
        const fresh = findAgent(await agents.list(), agent.id) ?? agent
        return {
          messages: [
            { role: 'user', content: { type: 'text', text: instructions(fresh, task ?? '') } }
          ]
        }
      }
    )
  }

  return server
}
