import { z } from 'zod'

export const DEFAULT_MODEL = 'claude-sonnet-5-5'

export const modelInfoSchema = z.object({ id: z.string(), name: z.string() })
export type ModelInfo = z.infer<typeof modelInfoSchema>

/** Used when the model list can't be fetched (no key yet, offline). */
export const knownModels: ModelInfo[] = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2' }
]

interface Price {
  /** USD per million input tokens */
  input: number
  /** USD per million output tokens */
  output: number
  /** USD per million cached input tokens read */
  cacheRead: number
}

/** Anthropic API list prices. Update when prices change. */
const prices: Record<string, Price> = {
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'claude-fable-5-1': { input: 10, output: 50, cacheRead: 1 },
  'claude-fable-5': { input: 10, output: 50, cacheRead: 1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-opus-4-7': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-opus-4-6': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'claude-sonnet-4-6': { input: 3, output: 15, cacheRead: 0.3 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
  'claude-haiku-4-5': { input: 1, output: 5, cacheRead: 0.1 }
}

export const usageSchema = z.object({
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheWriteTokens: z.number()
})
export type Usage = z.infer<typeof usageSchema>

/** Cost in USD, or null when the model has no known price. */
export function costUsd(model: string, usage: Usage): number | null {
  const price = prices[model]
  if (!price) return null
  const perToken = (perMillion: number) => perMillion / 1_000_000
  return (
    usage.inputTokens * perToken(price.input) +
    usage.cacheWriteTokens * perToken(price.input * 1.25) +
    usage.cacheReadTokens * perToken(price.cacheRead) +
    usage.outputTokens * perToken(price.output)
  )
}

export function totalTokens(usage: Usage): number {
  return usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
}

/** Claude's web search is billed per search on top of tokens ($10 per 1,000). */
export const WEB_SEARCH_USD = 0.01

/** Tokens plus web searches, or null when the model has no known price. */
export function runCostUsd(model: string, usage: Usage, webSearches: number): number | null {
  const tokens = costUsd(model, usage)
  return tokens === null ? null : tokens + webSearches * WEB_SEARCH_USD
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens
  }
}

export const emptyUsage: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0
}
