import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Bot, Clock, History, Search, Settings, Workflow, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { queries } from '@/lib/api'
import { ClaudeStatusCard } from './claude-status'
import { Logo } from './logo'

interface NavItem {
  to: '/agents' | '/flows' | '/runs' | '/triggers' | '/settings'
  labelKey: string
  icon: LucideIcon
}

const mainNav: NavItem[] = [
  { to: '/agents', labelKey: 'nav.agents', icon: Bot },
  { to: '/flows', labelKey: 'nav.flows', icon: Workflow },
  { to: '/runs', labelKey: 'nav.runs', icon: History },
  { to: '/triggers', labelKey: 'nav.triggers', icon: Clock }
]

const itemClass =
  'flex h-8 items-center gap-2.5 rounded-md px-2 text-body text-secondary transition-colors hover:bg-hover hover:text-primary'
const activeClass = 'bg-hover font-medium text-primary'

function NavLink({ item, count }: { item: NavItem; count?: number }) {
  const { t } = useTranslation()
  const Icon = item.icon
  return (
    <Link to={item.to} className={itemClass} activeProps={{ className: activeClass }}>
      <Icon className="size-4" aria-hidden />
      {t(item.labelKey)}
      {count !== undefined && count > 0 && (
        <span className="ml-auto text-small text-muted-foreground">{count}</span>
      )}
    </Link>
  )
}

export function Sidebar() {
  const { t } = useTranslation()
  const { data: agents } = useQuery(queries.agents())
  const { data: flows = [] } = useQuery(queries.flows())
  const counts: Partial<Record<NavItem['to'], number>> = {
    '/agents': agents?.length,
    '/flows': flows.length
  }
  return (
    <aside className="flex w-58 shrink-0 flex-col border-r border-default bg-sidebar">
      {/* Drag region doubles as the space for macOS window controls. */}
      <div className="h-11 [-webkit-app-region:drag]" />
      <div className="flex items-center gap-2 px-4 pb-3">
        <Logo className="size-6" />
        <span className="text-body font-semibold">Agentloom</span>
      </div>
      <div className="px-3 pb-3">
        <div className="flex h-8 items-center gap-2 rounded-md border border-default bg-surface px-2 text-muted-foreground">
          <Search className="size-4" aria-hidden />
          <span className="text-body">{t('nav.search')}</span>
        </div>
      </div>
      <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
        {mainNav.map((item) => (
          <NavLink key={item.to} item={item} count={counts[item.to]} />
        ))}
      </nav>
      {flows.length > 0 && (
        <nav className="mt-5 flex flex-col gap-0.5 px-3" aria-labelledby="recent-flows">
          <h2
            id="recent-flows"
            className="px-2 pb-1 text-caption font-medium tracking-wide text-muted-foreground uppercase"
          >
            {t('flows.recent')}
          </h2>
          {flows.slice(0, 3).map((flow) => (
            <Link
              key={flow.id}
              to="/flows/$flowId"
              params={{ flowId: flow.id }}
              className={itemClass}
              activeProps={{ className: activeClass }}
            >
              <Workflow className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{flow.name}</span>
            </Link>
          ))}
        </nav>
      )}
      <div className="mt-auto px-3 pb-3">
        <NavLink item={{ to: '/settings', labelKey: 'nav.settings', icon: Settings }} />
        <ClaudeStatusCard />
      </div>
    </aside>
  )
}
