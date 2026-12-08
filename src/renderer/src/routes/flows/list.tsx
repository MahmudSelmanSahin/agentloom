import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Agent } from '@shared/agents'
import type { Flow } from '@shared/flows'
import { AgentAvatar } from '@/components/agent-avatar'
import { FlowDetailsDialog } from '@/components/flow/details-dialog'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Menu } from '@/components/ui/menu'
import { queries, useCreateFlow, useDeleteFlow, useDuplicateFlow } from '@/lib/api'
import { issuesOf, severityOf } from '@/lib/flow-issues'
import { formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

const MAX_AVATARS = 7

interface FlowCardProps {
  flow: Flow
  agents: ReadonlyMap<string, Agent>
  agentIds: ReadonlySet<string>
  onRename: (flow: Flow) => void
  onDelete: (flow: Flow) => void
}

function FlowCard({ flow, agents, agentIds, onRename, onDelete }: FlowCardProps) {
  const { t, i18n } = useTranslation()
  const duplicate = useDuplicateFlow()
  const { nodes } = flow.graph
  const issues = issuesOf(flow.graph, agentIds)
  const hidden = nodes.length - MAX_AVATARS

  return (
    <article className="relative flex flex-col rounded-xl border border-default bg-surface p-4 transition-colors hover:border-strong">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">
            <Link
              to="/flows/$flowId"
              params={{ flowId: flow.id }}
              className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus"
            >
              {flow.name}
            </Link>
          </h2>
          <p
            className={cn(
              'truncate text-small',
              flow.description ? 'text-secondary' : 'text-muted-foreground'
            )}
          >
            {flow.description || t('flows.noDescription')}
          </p>
        </div>
        <div className="relative z-10">
          <Menu
            label={t('flows.menu')}
            items={[
              { label: t('flows.details'), icon: <Pencil />, onSelect: () => onRename(flow) },
              {
                label: t('common.duplicate'),
                icon: <Copy />,
                onSelect: () =>
                  duplicate.mutate(
                    { id: flow.id, suffix: t('common.copySuffix') },
                    { onSuccess: () => toast.success(t('flows.duplicated')) }
                  )
              },
              {
                label: t('common.delete'),
                icon: <Trash2 />,
                danger: true,
                onSelect: () => onDelete(flow)
              }
            ]}
          />
        </div>
      </div>
      <div className="mt-4 flex h-7 items-center gap-1.5">
        {nodes.slice(0, MAX_AVATARS).map((node) => (
          <AgentAvatar key={node.id} color={agents.get(node.agentId)?.color} />
        ))}
        {hidden > 0 && <span className="text-small text-muted-foreground">+{hidden}</span>}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2 text-small text-muted-foreground">
        <span className="truncate">
          {t('flows.agentCount', { count: nodes.length })} ·{' '}
          {t('flows.edited', { when: formatRelative(flow.updatedAt, i18n.language) })}
        </span>
        {issues.length > 0 && (
          <span className="flex shrink-0 items-center gap-1.5 text-primary">
            <span
              aria-hidden
              className={cn(
                'size-1.5 rounded-full',
                severityOf(issues) === 'error' ? 'bg-danger' : 'bg-warning'
              )}
            />
            {t('flows.problemCount', { count: issues.length })}
          </span>
        )}
      </div>
    </article>
  )
}

export function FlowsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: flows = [], isPending } = useQuery(queries.flows())
  const { data: agentList } = useQuery(queries.agents())
  const [search, setSearch] = useState('')
  const [toRename, setToRename] = useState<Flow | null>(null)
  const [toDelete, setToDelete] = useState<Flow | null>(null)
  const create = useCreateFlow()
  const remove = useDeleteFlow()

  const agents = useMemo(() => new Map((agentList ?? []).map((a) => [a.id, a])), [agentList])
  const agentIds = useMemo(() => new Set(agents.keys()), [agents])

  const q = search.trim().toLocaleLowerCase()
  const visible = flows.filter((flow) =>
    [flow.name, flow.description].some((field) => field.toLocaleLowerCase().includes(q))
  )

  const newFlow = (
    <Button
      disabled={create.isPending}
      onClick={() =>
        create.mutate(t('flows.untitled'), {
          onSuccess: (flow) => void navigate({ to: '/flows/$flowId', params: { flowId: flow.id } }),
          onError: () => toast.error(t('errors.unknown'))
        })
      }
    >
      <Plus />
      {t('flows.new')}
    </Button>
  )

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="h-11 shrink-0 [-webkit-app-region:drag]" />
      <header className="flex items-start justify-between gap-4 px-7 pb-5">
        <div>
          <h1 className="text-display font-semibold tracking-tight">{t('pages.flows.title')}</h1>
          <p className="mt-0.5 text-muted-foreground">{t('pages.flows.description')}</p>
        </div>
        {flows.length > 0 && (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                aria-label={t('flows.search')}
                placeholder={t('flows.search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-56 pl-8"
              />
            </div>
            {newFlow}
          </div>
        )}
      </header>

      <div className="flex flex-1 flex-col border-t border-default px-7 py-6">
        {isPending || !agentList ? null : flows.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <h2 className="text-title font-semibold">{t('flows.emptyTitle')}</h2>
            <p className="mt-1 mb-4 max-w-sm text-muted-foreground">{t('flows.emptyBody')}</p>
            {newFlow}
          </div>
        ) : visible.length === 0 ? (
          <p className="text-muted-foreground">{t('flows.noMatch', { query: search })}</p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {visible.map((flow) => (
              <FlowCard
                key={flow.id}
                flow={flow}
                agents={agents}
                agentIds={agentIds}
                onRename={setToRename}
                onDelete={setToDelete}
              />
            ))}
          </div>
        )}
      </div>

      <FlowDetailsDialog flow={toRename} onClose={() => setToRename(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        title={t('flows.deleteTitle', { name: toDelete?.name ?? '' })}
        description={t('flows.deleteBody')}
        confirmLabel={t('common.delete')}
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete)
            remove.mutate(toDelete.id, { onSuccess: () => toast.success(t('flows.deleted')) })
          setToDelete(null)
        }}
      />
    </main>
  )
}
