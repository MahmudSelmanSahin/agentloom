import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AgentAvatar } from '@/components/agent-avatar'
import { Input } from '@/components/ui/input'
import { useDismiss } from '@/lib/use-dismiss'
import { cn } from '@/lib/utils'
import { useFlowEditor } from './context'

interface AgentPickerProps {
  onPick: (agentId: string) => void
  onClose: () => void
  className?: string
  style?: CSSProperties
}

/** A searchable list of agents. Arrow keys move, Enter picks, Escape closes. */
export function AgentPicker({ onPick, onClose, className, style }: AgentPickerProps) {
  const { t } = useTranslation()
  const { agents } = useFlowEditor()
  const root = useRef<HTMLDivElement>(null)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState(0)
  useDismiss(root, true, onClose)

  const matches = useMemo(() => {
    const q = search.trim().toLocaleLowerCase()
    return [...agents.values()].filter((agent) =>
      [agent.name, agent.role].some((field) => field.toLocaleLowerCase().includes(q))
    )
  }, [agents, search])

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step && matches.length > 0) {
      e.preventDefault()
      const next = (active + step + matches.length) % matches.length
      setActive(next)
      root.current?.querySelectorAll('[role=option]')[next]?.scrollIntoView({ block: 'nearest' })
    }
    const agent = matches[active]
    if (e.key === 'Enter' && agent) {
      e.preventDefault()
      onPick(agent.id)
    }
  }

  return (
    <div
      ref={root}
      style={style}
      className={cn(
        'absolute z-20 w-64 rounded-lg border border-default bg-surface-raised p-1.5 shadow-lg',
        className
      )}
    >
      {agents.size === 0 ? (
        <p className="p-2 text-muted-foreground">
          {t('canvas.noAgents')}{' '}
          <Link to="/agents/new" className="text-accent-foreground underline underline-offset-2">
            {t('agents.new')}
          </Link>
        </p>
      ) : (
        <>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground"
              aria-hidden
            />
            <Input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls="agent-picker-list"
              aria-activedescendant={matches[active] && `agent-option-${matches[active].id}`}
              aria-label={t('canvas.searchAgents')}
              placeholder={t('canvas.searchAgents')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setActive(0)
              }}
              onKeyDown={onKeyDown}
              className="pl-8"
            />
          </div>
          <ul
            id="agent-picker-list"
            role="listbox"
            aria-label={t('pages.agents.title')}
            className="mt-1.5 max-h-64 overflow-y-auto"
          >
            {matches.map((agent, index) => (
              <li
                key={agent.id}
                id={`agent-option-${agent.id}`}
                role="option"
                aria-selected={index === active}
                onPointerMove={() => setActive(index)}
                onClick={() => onPick(agent.id)}
                className={cn(
                  'flex cursor-default items-center gap-2.5 rounded-md px-2 py-1.5',
                  index === active && 'bg-hover'
                )}
              >
                <AgentAvatar color={agent.color} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{agent.name}</span>
                  {agent.role && (
                    <span className="block truncate text-small text-muted-foreground">
                      {agent.role}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {matches.length === 0 && (
            <p className="px-2 py-1.5 text-muted-foreground">{t('canvas.noAgentMatch')}</p>
          )}
        </>
      )}
    </div>
  )
}
