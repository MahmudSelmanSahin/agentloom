import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { CalendarClock, Copy, Pencil, Plus, Search, SquareTerminal, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Agent, ToolId } from '@shared/agents'
import { AgentAvatar } from '@/components/agent-avatar'
import { ExportDialog, ScheduleDialog } from '@/components/claude-dialogs'
import { buttonVariants } from '@/components/ui/button-variants'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Menu } from '@/components/ui/menu'
import { queries, useDeleteAgent, useDuplicateAgent } from '@/lib/api'

const toolLabelKey: Record<ToolId, string> = {
  web_search: 'toolWebSearch',
  web_fetch: 'toolWebFetch',
  read_files: 'toolReadFiles',
  write_files: 'toolWriteFiles'
}

interface CardActions {
  onDelete: (agent: Agent) => void
  onExport: (agent: Agent) => void
  onSchedule: (agent: Agent) => void
}

function AgentCard({ agent, onDelete, onExport, onSchedule }: { agent: Agent } & CardActions) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const duplicate = useDuplicateAgent()

  return (
    <article className="relative flex flex-col rounded-xl border border-default bg-surface p-4 transition-colors hover:border-strong">
      <div className="flex items-start gap-3">
        <AgentAvatar color={agent.color} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">
            <Link
              to="/agents/$agentId"
              params={{ agentId: agent.id }}
              className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
            >
              {agent.name}
            </Link>
          </h2>
          <p className="truncate font-mono text-small text-muted-foreground">{agent.model}</p>
        </div>
        <div className="relative z-10">
          <Menu
            label={t('agents.menu')}
            items={[
              {
                label: t('common.edit'),
                icon: <Pencil />,
                onSelect: () =>
                  void navigate({ to: '/agents/$agentId', params: { agentId: agent.id } })
              },
              {
                label: t('common.duplicate'),
                icon: <Copy />,
                onSelect: () =>
                  duplicate.mutate(
                    { id: agent.id, suffix: t('common.copySuffix') },
                    { onSuccess: () => toast.success(t('agents.duplicated')) }
                  )
              },
              {
                label: t('claudeExport.menu'),
                icon: <SquareTerminal />,
                onSelect: () => onExport(agent)
              },
              {
                label: t('claudeSchedule.menu'),
                icon: <CalendarClock />,
                onSelect: () => onSchedule(agent)
              },
              {
                label: t('common.delete'),
                icon: <Trash2 />,
                danger: true,
                onSelect: () => onDelete(agent)
              }
            ]}
          />
        </div>
      </div>
      <p className="mt-3 line-clamp-1 min-h-5 text-secondary">{agent.role}</p>
      {(agent.tools.length > 0 || agent.provider === 'ollama') && (
        <ul className="mt-2 flex flex-wrap gap-1" aria-label={t('agents.tools')}>
          {agent.provider === 'ollama' && (
            <li className="rounded-md bg-accent-subtle px-1.5 py-0.5 text-caption font-medium text-accent-foreground">
              {t('agents.localChip')}
            </li>
          )}
          {agent.tools.map((tool) => (
            <li
              key={tool}
              className="rounded-md border border-default px-1.5 py-0.5 text-caption text-secondary"
            >
              {t(`agents.${toolLabelKey[tool]}`)}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-2 border-t border-default pt-3 text-small text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-secondary">
          {t('agents.idle')}
        </span>
        {t('agents.neverRun')}
      </div>
    </article>
  )
}

function NewAgentTile() {
  const { t } = useTranslation()
  return (
    <Link
      to="/agents/new"
      className="flex min-h-36 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-strong text-muted-foreground transition-colors hover:border-focus hover:text-primary"
    >
      <Plus className="size-5" aria-hidden />
      <span className="font-medium text-primary">{t('agents.new')}</span>
      <span className="text-small">{t('agents.newHint')}</span>
    </Link>
  )
}

export function AgentsPage() {
  const { t } = useTranslation()
  const { data: agents = [], isPending } = useQuery(queries.agents())
  const [search, setSearch] = useState('')
  const [toDelete, setToDelete] = useState<Agent | null>(null)
  const [toExport, setToExport] = useState<Agent | null>(null)
  const [toSchedule, setToSchedule] = useState<Agent | null>(null)
  const remove = useDeleteAgent()

  const visible = useMemo(() => {
    const q = search.trim().toLocaleLowerCase()
    if (!q) return agents
    return agents.filter((a) =>
      [a.name, a.role, a.model].some((field) => field.toLocaleLowerCase().includes(q))
    )
  }, [agents, search])

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="h-11 shrink-0 [-webkit-app-region:drag]" />
      <header className="flex items-start justify-between gap-4 px-7 pb-5">
        <div>
          <h1 className="text-display font-semibold tracking-tight">{t('pages.agents.title')}</h1>
          <p className="mt-0.5 text-muted-foreground">{t('pages.agents.description')}</p>
        </div>
        <div className="flex items-center gap-2">
          {agents.length > 0 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                aria-label={t('agents.search')}
                placeholder={t('agents.search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-56 pl-8"
              />
            </div>
          )}
          <Link to="/agents/new" className={buttonVariants()}>
            <Plus />
            {t('agents.new')}
          </Link>
        </div>
      </header>

      <div className="flex flex-1 flex-col border-t border-default px-7 py-6">
        {isPending ? null : agents.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <h2 className="text-title font-semibold">{t('agents.emptyTitle')}</h2>
            <p className="mt-1 max-w-sm text-muted-foreground">{t('agents.emptyBody')}</p>
            <Link to="/agents/new" className={buttonVariants({ className: 'mt-4' })}>
              <Plus />
              {t('agents.new')}
            </Link>
          </div>
        ) : visible.length === 0 ? (
          <p className="text-muted-foreground">{t('agents.noMatch', { query: search })}</p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {visible.map((agent) => (
              <AgentCard
                key={agent.id}
                agent={agent}
                onDelete={setToDelete}
                onExport={setToExport}
                onSchedule={setToSchedule}
              />
            ))}
            {!search && <NewAgentTile />}
          </div>
        )}
      </div>

      <ExportDialog key={toExport?.id} agent={toExport} onClose={() => setToExport(null)} />
      <ScheduleDialog key={toSchedule?.id} agent={toSchedule} onClose={() => setToSchedule(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        title={t('agents.deleteTitle', { name: toDelete?.name ?? '' })}
        description={t('agents.deleteBody')}
        confirmLabel={t('common.delete')}
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete)
            remove.mutate(toDelete.id, { onSuccess: () => toast.success(t('agents.deleted')) })
          setToDelete(null)
        }}
      />
    </main>
  )
}
