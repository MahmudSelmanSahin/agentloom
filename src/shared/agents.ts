import { z } from 'zod'

export const agentColors = ['violet', 'sky', 'emerald', 'amber', 'rose', 'orange'] as const
export const agentColorSchema = z.enum(agentColors)
export type AgentColor = z.infer<typeof agentColorSchema>

/**
 * How much the model thinks before answering. Current Claude models reject
 * `temperature`, so effort is the control we expose instead.
 */
export const efforts = ['low', 'medium', 'high'] as const
export const effortSchema = z.enum(efforts)
export type Effort = z.infer<typeof effortSchema>

export const SYSTEM_PROMPT_MAX = 8000

/** Where an agent's model runs: Anthropic's API or a local Ollama server. */
export const providerIds = ['anthropic', 'ollama'] as const
export const providerIdSchema = z.enum(providerIds)
export type ProviderId = z.infer<typeof providerIdSchema>

/**
 * Tools an agent can be given. `read_files` covers listing and reading,
 * `write_files` covers creating and overwriting. Both need a working folder.
 */
export const toolIds = ['web_search', 'web_fetch', 'read_files', 'write_files'] as const
export const toolIdSchema = z.enum(toolIds)
export type ToolId = z.infer<typeof toolIdSchema>

export const fileToolIds: readonly ToolId[] = ['read_files', 'write_files']

export function needsWorkspace(tools: readonly ToolId[]): boolean {
  return tools.some((tool) => fileToolIds.includes(tool))
}

/** Web search and fetch run on Anthropic's servers, so only Claude agents get them. */
export const webToolIds: readonly ToolId[] = ['web_search', 'web_fetch']

export function toolAvailable(tool: ToolId, provider: ProviderId): boolean {
  return provider === 'anthropic' || !webToolIds.includes(tool)
}

export const agentInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  role: z.string().trim().max(120),
  color: agentColorSchema,
  systemPrompt: z.string().max(SYSTEM_PROMPT_MAX),
  provider: providerIdSchema,
  model: z.string().min(1).max(100),
  effort: effortSchema,
  maxSteps: z.number().int().min(1).max(100),
  maxCostUsd: z.number().min(0.01).max(100),
  tools: z.array(toolIdSchema).max(toolIds.length),
  workspacePath: z.string().min(1).max(1024).nullable(),
  confirmWrites: z.boolean()
})
export type AgentInput = z.infer<typeof agentInputSchema>

/**
 * The editor's rules on top of the stored shape: file tools need a folder and
 * local models can't use the web tools.
 */
export const agentFormSchema = agentInputSchema.superRefine((input, ctx) => {
  if (needsWorkspace(input.tools) && !input.workspacePath) {
    ctx.addIssue({ code: 'custom', path: ['workspacePath'], message: 'workspace_required' })
  }
  if (input.tools.some((tool) => !toolAvailable(tool, input.provider))) {
    ctx.addIssue({ code: 'custom', path: ['tools'], message: 'tool_unavailable' })
  }
})

export const agentIdSchema = z.string().min(1).max(40)

export const agentSchema = agentInputSchema.extend({
  id: agentIdSchema,
  createdAt: z.number(),
  updatedAt: z.number()
})
export type Agent = z.infer<typeof agentSchema>

export const agentUpdateSchema = z.object({ id: agentIdSchema, input: agentInputSchema })

/** The editable fields of a stored agent. */
export function toAgentInput(agent: Agent): AgentInput {
  return agentInputSchema.parse(agent)
}

export function defaultAgentInput(model: string, provider: ProviderId = 'anthropic'): AgentInput {
  return {
    name: '',
    role: '',
    color: 'violet',
    systemPrompt: '',
    provider,
    model,
    effort: 'medium',
    maxSteps: 10,
    maxCostUsd: 1,
    tools: [],
    workspacePath: null,
    confirmWrites: true
  }
}

/** Fills `{{task}}` placeholders in a system prompt. */
export function renderSystemPrompt(prompt: string, vars: { task: string }): string {
  return prompt.replaceAll('{{task}}', vars.task)
}
