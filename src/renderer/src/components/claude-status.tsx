import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { queries } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Sidebar card showing whether Claude is connected and the default model. */
export function ClaudeStatusCard() {
  const { t } = useTranslation()
  const { data: status } = useQuery(queries.claudeStatus())
  const { data: prefs } = useQuery(queries.preferences())
  if (!status) return null

  return (
    <Link
      to="/settings"
      className="mt-2 block rounded-lg border border-default bg-surface px-3 py-2 hover:border-strong"
    >
      <span className="flex items-center gap-2 text-small font-medium">
        <span
          aria-hidden
          className={cn(
            'size-1.5 rounded-full',
            status.configured ? 'bg-success' : 'bg-muted-foreground'
          )}
        />
        {status.configured ? t('claude.connected') : t('claude.notConnected')}
      </span>
      {status.configured && prefs && (
        <span className="mt-0.5 block truncate font-mono text-small text-muted-foreground">
          {prefs.defaultModel}
        </span>
      )}
    </Link>
  )
}
