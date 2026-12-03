import { describe, expect, it } from 'vitest'
import { agentInputSchema, defaultAgentInput, renderSystemPrompt } from './agents'
import { costUsd, totalTokens } from './models'

describe('agents', () => {
  it('accepts the defaults once a name is set', () => {
    const input = defaultAgentInput('claude-sonnet-5-5')
    expect(agentInputSchema.safeParse(input).success).toBe(false)
    expect(agentInputSchema.safeParse({ ...input, name: 'Writer' }).success).toBe(true)
  })

  it('rejects prompts over the limit and unknown colors', () => {
    const input = { ...defaultAgentInput('m'), name: 'A' }
    expect(agentInputSchema.safeParse({ ...input, systemPrompt: 'x'.repeat(8001) }).success).toBe(
      false
    )
    expect(agentInputSchema.safeParse({ ...input, color: 'black' }).success).toBe(false)
  })

  it('fills every {{task}} placeholder', () => {
    expect(renderSystemPrompt('A {{task}} B {{task}}', { task: 'T' })).toBe('A T B T')
  })
})

describe('pricing', () => {
  const usage = {
    inputTokens: 1_000_000,
    outputTokens: 100_000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0
  }

  it('prices known models', () => {
    expect(costUsd('claude-sonnet-5-5', usage)).toBeCloseTo(2 + 1)
    expect(costUsd('claude-opus-5-5', usage)).toBeCloseTo(4 + 2)
  })

  it('returns null for unknown models', () => {
    expect(costUsd('some-new-model', usage)).toBeNull()
  })

  it('counts all tokens', () => {
    expect(totalTokens({ ...usage, cacheReadTokens: 5, cacheWriteTokens: 5 })).toBe(1_100_010)
  })
})
