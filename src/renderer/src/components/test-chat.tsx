import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowUp,
  Check,
  Clock,
  File,
  FilePen,
  FolderOpen,
  Globe,
  LoaderCircle,
  Sparkles,
  Square,
  X
} from 'lucide-react'
import { nanoid } from 'nanoid'
import Markdown from 'react-markdown'
import { useTranslation } from 'react-i18next'
import type { AgentColor } from '@shared/agents'
import type { ChatAgent, ChatEvent, ChatMessage, ErrorCode, Source, ToolName } from '@shared/ipc'
import { totalTokens, type Usage } from '@shared/models'
import { AgentAvatar } from '@/components/agent-avatar'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { api, queries } from '@/lib/api'
import { formatDuration, formatNumber, formatUsd } from '@/lib/format'
import { cn } from '@/lib/utils'

type ToolStatus = 'running' | 'waiting' | 'ok' | 'error'

type Part =
  | { kind: 'text'; text: string }
  | {
      kind: 'tool'
      callId: string
      tool: ToolName
      input: string
      status: ToolStatus
      result?: string
    }
  | {
      kind: 'approval'
      callId: string
      path: string
      preview: string
      lines: number
      answered: boolean
    }

interface Stats {
  usage: Usage
  durationMs: number
  steps: number
  webSearches: number
  costUsd: number | null
  sources: Source[]
}

interface Turn {
  role: 'user' | 'assistant'
  /** User text, or the assistant's text parts joined (sent back as history). */
  content: string
  parts: Part[]
  stats?: Stats
  notice?: 'refusal' | 'truncated' | 'stopped' | 'max_steps' | 'max_cost'
  error?: ErrorCode
}

const noticeFor: Record<string, Turn['notice']> = {
  refusal: 'refusal',
  max_tokens: 'truncated',
  max_steps: 'max_steps',
  max_cost: 'max_cost'
}

/** Applies one streamed event to the assistant turn it belongs to. */
function applyEvent(turn: Turn, event: ChatEvent): Turn {
  const parts = [...turn.parts]
  const updateTool = (callId: string, patch: Partial<Extract<Part, { kind: 'tool' }>>) => {
    const index = parts.findIndex((p) => p.kind === 'tool' && p.callId === callId)
    const part = parts[index]
    if (part?.kind === 'tool') parts[index] = { ...part, ...patch }
  }

  switch (event.type) {
    case 'text': {
      const last = parts.at(-1)
      if (last?.kind === 'text') parts[parts.length - 1] = { ...last, text: last.text + event.text }
      else parts.push({ kind: 'text', text: event.text })
      return { ...turn, parts, content: turn.content + event.text }
    }
    case 'tool_call':
      parts.push({
        kind: 'tool',
        callId: event.callId,
        tool: event.tool,
        input: event.detail,
        status: 'running'
      })
      return { ...turn, parts }
    case 'tool_result':
      updateTool(event.callId, { status: event.ok ? 'ok' : 'error', result: event.detail })
      return { ...turn, parts }
    case 'approval':
      updateTool(event.callId, { status: 'waiting' })
      parts.push({
        kind: 'approval',
        callId: event.callId,
        path: event.path,
        preview: event.preview,
        lines: event.lines,
        answered: false
      })
      return { ...turn, parts }
    case 'done':
      return {
        ...turn,
        parts,
        stats: {
          usage: event.usage,
          durationMs: event.durationMs,
          steps: event.steps,
          webSearches: event.webSearches,
          costUsd: event.costUsd,
          sources: event.sources
        },
        notice: event.stopReason ? noticeFor[event.stopReason] : undefined
      }
    case 'error':
      return { ...turn, parts, error: event.code }
    case 'cancelled':
      return { ...turn, parts, notice: 'stopped' }
  }
}

const toolIcon: Record<ToolName, typeof Globe> = {
  web_search: Globe,
  web_fetch: File,
  list_files: FolderOpen,
  read_file: File,
  write_file: FilePen
}

function ToolLine({ part }: { part: Extract<Part, { kind: 'tool' }> }) {
  const { t } = useTranslation()
  const Icon = toolIcon[part.tool]

  const result = (() => {
    if (part.status === 'waiting') return t('chat.toolResult.waiting')
    if (part.status === 'running' || !part.result) return null
    if (part.status === 'error') {
      return part.result === 'declined' ? t('chat.toolResult.declined') : part.result
    }
    const count = Number(part.result)
    switch (part.tool) {
      case 'web_search':
        return t('chat.toolResult.results', { count })
      case 'list_files':
        return t('chat.toolResult.entries', { count })
      case 'read_file':
        return t('chat.toolResult.lines', { count })
      case 'write_file':
        return t(`chat.toolResult.${part.result === 'created' ? 'created' : 'replaced'}`)
      default:
        return null
    }
  })()

  return (
    <div
      className="flex items-center gap-2 rounded-md bg-muted px-2.5 py-1.5 text-small"
      data-testid="tool-call"
    >
      <Icon className="size-3.5 shrink-0 text-secondary" aria-hidden />
      <span className="shrink-0">{t(`chat.tool.${part.tool}`)}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground" title={part.input}>
        {[part.input, result].filter(Boolean).join(' · ')}
      </span>
      {part.status === 'running' && (
        <LoaderCircle
          className="size-3.5 shrink-0 animate-spin text-muted-foreground"
          aria-hidden
        />
      )}
      {part.status === 'waiting' && (
        <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      )}
      {part.status === 'ok' && <Check className="size-3.5 shrink-0 text-success" aria-label="ok" />}
      {part.status === 'error' && (
        <X className="size-3.5 shrink-0 text-danger" aria-label="error" />
      )}
    </div>
  )
}

const PREVIEW_LINES = 6

function ApprovalCard({
  part,
  agentName,
  onAnswer
}: {
  part: Extract<Part, { kind: 'approval' }>
  agentName: string
  onAnswer: (approved: boolean) => void
}) {
  const { t } = useTranslation()
  const shown = part.preview.split('\n').slice(0, PREVIEW_LINES)
  const more = part.lines - shown.length

  return (
    <div
      className="flex flex-col gap-2.5 rounded-lg border border-default bg-surface p-3"
      role="group"
      aria-label={t('chat.approvalTitle', { name: agentName })}
    >
      <p className="font-medium">{t('chat.approvalTitle', { name: agentName })}</p>
      <p className="flex items-center gap-1.5 font-mono text-small text-secondary">
        <File className="size-3.5" aria-hidden />
        {part.path}
      </p>
      <pre className="overflow-x-auto rounded-md bg-muted px-2.5 py-2 font-mono text-small leading-5 select-text">
        {shown.join('\n')}
        {more > 0 && (
          <span className="block text-muted-foreground">
            {t('chat.moreLines', { count: more })}
          </span>
        )}
      </pre>
      {!part.answered && (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => onAnswer(false)}>
            {t('chat.reject')}
          </Button>
          <Button size="sm" onClick={() => onAnswer(true)}>
            {t('chat.approve')}
          </Button>
        </div>
      )}
    </div>
  )
}

/** Chat with the agent's current (possibly unsaved) settings. Nothing is stored. */
export function TestChat({ agent, color }: { agent: ChatAgent; color: AgentColor }) {
  const { t, i18n } = useTranslation()
  const { data: status } = useQuery(queries.claudeStatus())
  const [chatId] = useState(() => nanoid(10))
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [streaming, setStreaming] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(
    () =>
      api.chat.onEvent((event) => {
        if (event.chatId !== chatId) return
        if (event.type === 'done' || event.type === 'error' || event.type === 'cancelled') {
          setStreaming(false)
        }
        setTurns((prev) => {
          const last = prev.at(-1)
          if (last?.role !== 'assistant') return prev
          return [...prev.slice(0, -1), applyEvent(last, event)]
        })
      }),
    [chatId]
  )

  useEffect(() => () => void api.chat.cancel(chatId), [chatId])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [turns])

  const send = () => {
    const content = draft.trim()
    if (!content || streaming) return
    // Failed or empty assistant turns are not sent back to Claude.
    const history: ChatMessage[] = turns
      .filter((turn) => turn.content.trim() && !turn.error)
      .map(({ role, content }) => ({ role, content }))
    const messages: ChatMessage[] = [...history, { role: 'user', content }]
    setTurns((prev) => [
      ...prev,
      { role: 'user', content, parts: [] },
      { role: 'assistant', content: '', parts: [] }
    ])
    setDraft('')
    setStreaming(true)
    void api.chat.start({ chatId, agent, messages })
  }

  const answer = (callId: string, approved: boolean) => {
    setTurns((prev) =>
      prev.map((turn) => ({
        ...turn,
        parts: turn.parts.map((part) =>
          part.kind === 'approval' && part.callId === callId ? { ...part, answered: true } : part
        )
      }))
    )
    void api.chat.approve({ chatId, callId, approved })
  }

  // Local models need no key; a missing Ollama shows up as an error instead.
  const connected = agent.provider === 'ollama' || (status?.configured ?? false)
  const agentName = agent.name || t('agents.untitled')

  return (
    <aside className="flex w-[400px] shrink-0 flex-col border-l border-default bg-surface">
      <header className="flex h-12 items-center gap-2 border-b border-default px-4">
        <Sparkles className="size-4 text-accent-foreground" aria-hidden />
        <h2 className="font-semibold">{t('chat.title')}</h2>
        <span className="ml-auto text-small text-muted-foreground">{t('chat.usesUnsaved')}</span>
        <Button
          variant="ghost"
          size="sm"
          disabled={turns.length === 0 || streaming}
          onClick={() => setTurns([])}
        >
          {t('chat.clear')}
        </Button>
      </header>

      <div
        ref={scroller}
        className="flex flex-1 flex-col gap-4 overflow-y-auto p-4"
        aria-live="polite"
      >
        {!connected ? (
          <div className="m-auto flex flex-col items-center gap-3 text-center text-muted-foreground">
            <p>{t('chat.connect')}</p>
            <Link to="/settings" className={buttonVariants({ variant: 'secondary' })}>
              {t('chat.openSettings')}
            </Link>
          </div>
        ) : turns.length === 0 ? (
          <p className="m-auto max-w-64 text-center text-muted-foreground">{t('chat.empty')}</p>
        ) : (
          turns.map((turn, index) =>
            turn.role === 'user' ? (
              <div
                key={index}
                className="ml-10 self-end rounded-xl bg-accent px-3 py-2 whitespace-pre-wrap text-on-accent select-text"
              >
                {turn.content}
              </div>
            ) : (
              <div key={index} className="flex gap-2.5" data-testid="assistant-turn">
                <AgentAvatar color={color} size="sm" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p className="font-medium">{agentName}</p>
                  {turn.parts.map((part, i) =>
                    part.kind === 'text' ? (
                      <div key={i} className="prose-chat select-text">
                        <Markdown>{part.text}</Markdown>
                      </div>
                    ) : part.kind === 'tool' ? (
                      <ToolLine key={part.callId} part={part} />
                    ) : (
                      <ApprovalCard
                        key={`approval-${part.callId}`}
                        part={part}
                        agentName={agentName}
                        onAnswer={(approved) => answer(part.callId, approved)}
                      />
                    )
                  )}
                  {turn.parts.length === 0 && !turn.error && !turn.notice && !turn.stats && (
                    <span className="inline-block size-2 animate-pulse rounded-full bg-muted-foreground" />
                  )}
                  {turn.error && (
                    <p role="alert" className="text-danger">
                      {t(`errors.${turn.error}`)}
                    </p>
                  )}
                  {turn.notice && (
                    <p className="text-small text-muted-foreground">{t(`chat.${turn.notice}`)}</p>
                  )}
                  {turn.stats && turn.stats.sources.length > 0 && (
                    <div className="text-small">
                      <p className="text-muted-foreground">{t('chat.sources')}</p>
                      <ol className="mt-1 list-decimal pl-5">
                        {turn.stats.sources.map((source) => (
                          <li key={source.url} className="truncate">
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-accent-foreground hover:underline"
                              title={source.url}
                            >
                              {source.title || source.url}
                            </a>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {turn.stats && (
                    <p className={cn('text-small text-muted-foreground')}>
                      {[
                        t('chat.tokens', {
                          value: formatNumber(totalTokens(turn.stats.usage), i18n.language)
                        }),
                        turn.stats.costUsd === null
                          ? null
                          : agent.provider === 'ollama'
                            ? t('chat.free')
                            : formatUsd(turn.stats.costUsd),
                        turn.stats.steps > 1 ? t('chat.steps', { count: turn.stats.steps }) : null,
                        turn.stats.webSearches > 0
                          ? t('chat.searches', { count: turn.stats.webSearches })
                          : null,
                        formatDuration(turn.stats.durationMs)
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
            )
          )
        )}
      </div>

      <form
        className="border-t border-default p-4"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <div className="flex items-end gap-2 rounded-xl border border-default bg-surface px-3 py-2 focus-within:border-focus">
          <textarea
            aria-label={t('chat.placeholder')}
            placeholder={t('chat.placeholder')}
            rows={1}
            disabled={!connected}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
            className="max-h-40 min-h-6 flex-1 resize-none bg-transparent py-0.5 text-body outline-none placeholder:text-muted-foreground focus-visible:outline-none"
          />
          {streaming ? (
            <Button
              size="sm"
              variant="secondary"
              aria-label={t('chat.stop')}
              onClick={() => void api.chat.cancel(chatId)}
            >
              <Square />
            </Button>
          ) : (
            <Button
              type="submit"
              size="sm"
              aria-label={t('chat.send')}
              disabled={!connected || !draft.trim()}
            >
              <ArrowUp />
            </Button>
          )}
        </div>
        <p className="mt-2 text-caption text-muted-foreground">{t('chat.hint')}</p>
      </form>
    </aside>
  )
}
