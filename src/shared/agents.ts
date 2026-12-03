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

export const agentInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  role: z.string().trim().max(120),
  color: agentColorSchema,
  systemPrompt: z.string().max(SYSTEM_PROMPT_MAX),
  model: z.string().min(1).max(100),
  effort: effortSchema,
  maxSteps: z.number().int().min(1).max(100),
  maxCostUsd: z.number().min(0.01).max(100)
})
export type AgentInput = z.infer<typeof agentInputSchema>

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

export function defaultAgentInput(model: string): AgentInput {
  return {
    name: '',
    role: '',
    color: 'violet',
    systemPrompt: '',
    model,
    effort: 'medium',
    maxSteps: 10,
    maxCostUsd: 1
  }
}

/** Fills `{{task}}` placeholders in a system prompt. */
export function renderSystemPrompt(prompt: string, vars: { task: string }): string {
  return prompt.replaceAll('{{task}}', vars.task)
}
