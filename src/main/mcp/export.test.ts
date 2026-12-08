import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultAgentInput, type Agent } from '@shared/agents'
import { agentSlug, schedulePrompt } from '@shared/claude-export'
import { exportSubagent, renderSubagent } from './export'

const base = (overrides: Partial<Agent> = {}): Agent => ({
  ...defaultAgentInput('claude-sonnet-5-5'),
  id: 'abc123',
  createdAt: 1,
  updatedAt: 1,
  name: 'Haber Özeti',
  role: 'Summarizes news: daily',
  systemPrompt: 'Summarize {{task}}.',
  ...overrides
})

describe('Claude Code export', () => {
  it('makes file-friendly names', () => {
    expect(agentSlug(base())).toBe('haber-ozeti')
    expect(agentSlug(base({ name: 'Işık & Gölge!' }))).toBe('isik-golge')
    expect(agentSlug(base({ name: '***' }))).toBe('agent-abc123')
  })

  it('renders a subagent with mapped tools and the exact model', () => {
    const text = renderSubagent(base({ tools: ['read_files', 'web_search'], maxSteps: 7 }))
    expect(text).toContain('name: haber-ozeti\n')
    expect(text).toContain('description: "Summarizes news: daily"\n')
    expect(text).toContain('tools: Read, Glob, Grep, WebSearch\n')
    expect(text).toContain('model: claude-sonnet-5-5\n')
    expect(text).toContain('maxTurns: 7\n')
    expect(text.endsWith('Summarize the task you are given.\n')).toBe(true)
  })

  it('gives tool-less agents no tools and local agents the session model', () => {
    const text = renderSubagent(base({ provider: 'ollama', model: 'llama3.2' }))
    expect(text).toContain('tools: []\n')
    expect(text).toContain('model: inherit\n')
  })

  it('writes the file and asks before replacing one', async () => {
    const home = await mkdtemp(path.join(tmpdir(), 'agentloom-home-'))
    try {
      const agent = base()
      const first = await exportSubagent(agent, 'user', false, home)
      expect(first).toEqual({
        status: 'written',
        path: path.join(home, '.claude', 'agents', 'haber-ozeti.md')
      })
      expect(await exportSubagent(agent, 'user', false, home)).toMatchObject({
        status: 'exists',
        ours: true
      })
      expect(await exportSubagent(base({ id: 'other' }), 'user', false, home)).toMatchObject({
        status: 'exists',
        ours: false
      })
      expect(await exportSubagent(agent, 'workspace', false, home)).toEqual({
        status: 'no_workspace'
      })
      await exportSubagent(base({ systemPrompt: 'New.' }), 'user', true, home)
      expect(await readFile(first.status === 'written' ? first.path : '', 'utf8')).toContain('New.')
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it('builds a scheduled-task prompt', () => {
    expect(schedulePrompt(base({ tools: ['write_files'] }), 'the news')).toBe(
      'Use the Agentloom MCP server. Call get_agent with "haber-ozeti" and follow its instructions for this task: the news. Save results with agent_write_file.'
    )
  })
})
