import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ReactFlowProvider } from '@xyflow/react'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Agent } from '@shared/agents'
import type { Flow, FlowGraph } from '@shared/flows'
import { FlowCanvas } from '@/components/flow/canvas'
import { FlowContext, useFlow } from '@/components/flow/context'
import { FlowDetailsDialog } from '@/components/flow/details-dialog'
import { Inspector } from '@/components/flow/inspector'
import { Problems } from '@/components/flow/problems'
import { buttonVariants } from '@/components/ui/button-variants'
import { api, queries } from '@/lib/api'
import { createAutosave, type SaveStatus } from '@/lib/flow-autosave'
import { createFlowStore, type FlowStore } from '@/lib/flow-store'

/** Route for /flows/$flowId. */
export function FlowPage({ flowId }: { flowId: string }) {
  const { t } = useTranslation()
  const { data: flow, isPending } = useQuery(queries.flow(flowId))
  const { data: agents } = useQuery(queries.agents())
  if (isPending || !agents) return null
  if (!flow)
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="text-muted-foreground">{t('flows.notFound')}</p>
        <Link to="/flows" className={buttonVariants({ variant: 'secondary' })}>
          {t('pages.flows.title')}
        </Link>
      </main>
    )
  // Remount when switching flows: each has its own history and selection.
  return <FlowEditor key={flow.id} flow={flow} agentList={agents} />
}

/** Saves every change of the graph, and at once when the editor closes. */
function useGraphAutosave(flowId: string, store: FlowStore) {
  const client = useQueryClient()
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [autosave] = useState(() =>
    createAutosave<FlowGraph>(async (graph) => {
      const saved = await api.flows.update(flowId, { graph })
      client.setQueryData(queries.flow(flowId).queryKey, saved)
      void client.invalidateQueries({ queryKey: queries.flows().queryKey, exact: true })
    }, setStatus)
  )

  useEffect(() => {
    let last = store.getState().graph
    const unsubscribe = store.subscribe(({ graph, dragStart }) => {
      // A drag is saved once it ends.
      if (graph === last || dragStart) return
      last = graph
      autosave.change(graph)
    })
    window.addEventListener('beforeunload', autosave.flush)
    return () => {
      unsubscribe()
      window.removeEventListener('beforeunload', autosave.flush)
      autosave.flush()
      // Coming back before the save has finished must show the latest graph.
      client.setQueryData(queries.flow(flowId).queryKey, (flow) => flow && { ...flow, graph: last })
    }
  }, [autosave, client, flowId, store])

  return { status, retry: autosave.flush }
}

function FlowEditor({ flow, agentList }: { flow: Flow; agentList: Agent[] }) {
  const [store] = useState(() => createFlowStore(flow.graph))
  const context = useMemo(() => {
    const agents = new Map(agentList.map((agent) => [agent.id, agent]))
    return { store, agents, agentIds: new Set(agents.keys()) }
  }, [store, agentList])
  return (
    <FlowContext value={context}>
      <ReactFlowProvider>
        <main className="flex min-w-0 flex-1 flex-col">
          <EditorHeader flow={flow} store={store} />
          <div className="flex min-h-0 flex-1">
            <FlowCanvas />
            <Inspector />
          </div>
        </main>
      </ReactFlowProvider>
    </FlowContext>
  )
}

function EditorHeader({ flow, store }: { flow: Flow; store: FlowStore }) {
  const { t } = useTranslation()
  const count = useFlow((s) => s.graph.nodes.length)
  const { status, retry } = useGraphAutosave(flow.id, store)
  const [renaming, setRenaming] = useState(false)
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-default bg-surface pr-4 pl-5 [-webkit-app-region:drag]">
      <nav className="flex min-w-0 items-center gap-1.5 [-webkit-app-region:no-drag]">
        <Link to="/flows" className="text-muted-foreground hover:text-primary">
          {t('pages.flows.title')}
        </Link>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <h1 className="min-w-0">
          <button
            type="button"
            title={t('flows.details')}
            onClick={() => setRenaming(true)}
            className="block max-w-full truncate rounded-md px-1 font-medium hover:bg-hover"
          >
            {flow.name}
          </button>
        </h1>
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
        <span role="status" className="text-small text-muted-foreground">
          {status === 'error' ? (
            <>
              <span className="text-danger">{t('flows.notSaved')}</span>{' '}
              <button type="button" onClick={retry} className="underline underline-offset-2">
                {t('flows.retry')}
              </button>
            </>
          ) : (
            t(status === 'saving' ? 'flows.saving' : 'flows.saved')
          )}{' '}
          · {t('flows.agentCount', { count })}
        </span>
        <Problems />
      </div>
      <FlowDetailsDialog flow={renaming ? flow : null} onClose={() => setRenaming(false)} />
    </header>
  )
}
