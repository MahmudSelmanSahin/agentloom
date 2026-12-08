import { useCallback, useRef, useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { START_ID, type FlowIssue, type FlowIssueCode } from '@shared/flows'
import { Button } from '@/components/ui/button'
import { issuesOf, severityOf } from '@/lib/flow-issues'
import { useDismiss } from '@/lib/use-dismiss'
import { cn } from '@/lib/utils'
import { useFlow, useFlowEditor, useNodeName, usePanel } from './context'

/** Problems that are solved in the connection panel rather than the agent panel. */
const connectionIssues: readonly FlowIssueCode[] = [
  'start_unconnected',
  'too_few_targets',
  'too_many_targets',
  'condition_missing',
  'no_workers'
]

function Dot({ severity }: { severity: FlowIssue['severity'] | null }) {
  return (
    <span
      aria-hidden
      className={cn(
        'size-1.5 shrink-0 rounded-full',
        severity === 'error' ? 'bg-danger' : 'bg-warning'
      )}
    />
  )
}

/** The number of problems; opens a list that leads to each of them. */
export function Problems() {
  const { t } = useTranslation()
  const { agentIds } = useFlowEditor()
  const graph = useFlow((s) => s.graph)
  const select = useFlow((s) => s.select)
  const nodeName = useNodeName()
  const { fitView } = useReactFlow()
  const panel = usePanel() !== null
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  useDismiss(
    root,
    open,
    useCallback(() => setOpen(false), [])
  )

  const issues = issuesOf(graph, agentIds)
  if (issues.length === 0) return null

  const show = ({ code, nodeId, edgeId }: FlowIssue) => {
    setOpen(false)
    if (!nodeId) return
    select(
      connectionIssues.includes(code)
        ? { edges: edgeId ? [edgeId] : [], connectionOf: nodeId }
        : { nodes: [nodeId] }
    )
    void fitView({ nodes: [{ id: nodeId }], maxZoom: 1, duration: 200 })
  }

  return (
    <div ref={root} className="relative">
      <Button variant="secondary" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Dot severity={severityOf(issues)} />
        {t('flows.problemCount', { count: issues.length })}
        <ChevronDown />
      </Button>
      {open && (
        <ul
          className={cn(
            // Beside the panel, so it doesn't cover what it leads to.
            'absolute top-12 z-30 max-h-96 w-72 overflow-y-auto rounded-lg border border-default bg-surface-raised p-1.5 shadow-lg',
            panel ? 'right-72' : 'right-0'
          )}
        >
          {issues.map((issue) => {
            const target = graph.edges.find((e) => e.id === issue.edgeId)?.target
            const names = {
              name: nodeName(graph, issue.nodeId ?? START_ID),
              target: target ? nodeName(graph, target) : ''
            }
            return (
              <li key={`${issue.code}-${issue.nodeId}-${issue.edgeId}`}>
                <button
                  type="button"
                  onClick={() => show(issue)}
                  className="flex w-full items-baseline gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-hover"
                >
                  <span className="flex -translate-y-0.5">
                    <Dot severity={issue.severity} />
                  </span>
                  <span>
                    <span className="block font-medium">
                      {t(`canvas.issue.${issue.code}`, names)}
                    </span>
                    <span className="block text-small text-muted-foreground">
                      {t(`canvas.issue.${issue.code}Hint`, names)}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
