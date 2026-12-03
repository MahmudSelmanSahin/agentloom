import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowUp, Sparkles, Square } from 'lucide-react'
import { nanoid } from 'nanoid'
import Markdown from 'react-markdown'
import { useTranslation } from 'react-i18next'
import type { AgentColor, Effort } from '@shared/agents'
import type { ChatMessage, ErrorCode } from '@shared/ipc'
import { costUsd, totalTokens, type Usage } from '@shared/models'
import { AgentAvatar } from '@/components/agent-avatar'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { api, queries } from '@/lib/api'
import { formatDuration, formatNumber, formatUsd } from '@/lib/format'

interface Turn {
  role: 'user' | 'assistant'
  content: string
  stats?: { model: string; usage: Usage; durationMs: number }
  notice?: 'refusal' | 'truncated' | 'stopped'
  error?: ErrorCode
}

export interface TestChatAgent {
  name: string
  color: AgentColor
  systemPrompt: string
  model: string
  effort: Effort
}

/** Chat with the agent's current (possibly unsaved) settings. Nothing is stored. */
export function TestChat({ agent }: { agent: TestChatAgent }) {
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
        if (event.type === 'text') {
          setTurns((prev) => {
            const last = prev.at(-1)
            if (last?.role !== 'assistant') return prev
            return [...prev.slice(0, -1), { ...last, content: last.content + event.text }]
          })
          return
        }
        setStreaming(false)
        setTurns((prev) => {
          const last = prev.at(-1)
          if (last?.role !== 'assistant') return prev
          const next: Turn = { ...last }
          if (event.type === 'done') {
            next.stats = { model: event.model, usage: event.usage, durationMs: event.durationMs }
            if (event.stopReason === 'refusal') next.notice = 'refusal'
            if (event.stopReason === 'max_tokens') next.notice = 'truncated'
          } else if (event.type === 'error') {
            next.error = event.code
          } else {
            next.notice = 'stopped'
          }
          return [...prev.slice(0, -1), next]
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
    setTurns((prev) => [...prev, { role: 'user', content }, { role: 'assistant', content: '' }])
    setDraft('')
    setStreaming(true)
    void api.chat.start({
      chatId,
      agent: { systemPrompt: agent.systemPrompt, model: agent.model, effort: agent.effort },
      messages
    })
  }

  const connected = status?.configured ?? false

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
                <AgentAvatar color={agent.color} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{agent.name || t('agents.untitled')}</p>
                  {turn.content ? (
                    <div className="prose-chat mt-1 select-text">
                      <Markdown>{turn.content}</Markdown>
                    </div>
                  ) : (
                    !turn.error &&
                    !turn.notice && (
                      <span className="mt-1 inline-block size-2 animate-pulse rounded-full bg-muted-foreground" />
                    )
                  )}
                  {turn.error && (
                    <p role="alert" className="mt-1 text-danger">
                      {t(`errors.${turn.error}`)}
                    </p>
                  )}
                  {turn.notice && (
                    <p className="mt-1 text-small text-muted-foreground">
                      {t(`chat.${turn.notice}`)}
                    </p>
                  )}
                  {turn.stats && (
                    <p className="mt-1.5 text-small text-muted-foreground">
                      {[
                        t('chat.tokens', {
                          value: formatNumber(totalTokens(turn.stats.usage), i18n.language)
                        }),
                        (() => {
                          const cost = costUsd(turn.stats.model, turn.stats.usage)
                          return cost === null ? null : formatUsd(cost)
                        })(),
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
