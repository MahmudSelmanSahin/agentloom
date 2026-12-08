import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { flowsUsing } from '@shared/flows'
import { queries } from './api'

/** What deleting an agent means, naming the flows that use it. */
export function useDeleteAgentWarning(agentId: string | undefined): string {
  const { t, i18n } = useTranslation()
  const { data: flows = [] } = useQuery(queries.flows())
  const using = agentId ? flowsUsing(flows, agentId) : []
  if (using.length === 0) return t('agents.deleteBody')
  const names = using.map((flow) => `“${flow.name}”`)
  return t('flows.usedBy', { flows: new Intl.ListFormat(i18n.language).format(names) })
}
