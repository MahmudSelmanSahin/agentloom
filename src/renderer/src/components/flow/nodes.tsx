import { memo, type ReactNode } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { FileText, Globe, Play, Workflow } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { needsWorkspace } from '@shared/agents'
import { edgesTo, findNode, isWorker, START_ID } from '@shared/flows'
import { AgentAvatar } from '@/components/agent-avatar'
import { issuesOf, severityOf } from '@/lib/flow-issues'
import { NODE_HEIGHT, NODE_WIDTH, PORT_Y, START_WIDTH } from '@/lib/flow-layout'
import { toolLabelKey } from '@/lib/tools'
import { cn } from '@/lib/utils'
import { useFlow, useFlowEditor, useNodeName } from './context'
import { modeIcon } from './modes'

export type CanvasNode = Node<Record<string, never>, 'start' | 'agent'>

const portClass =
  '!size-2.5 !rounded-full !border-[1.5px] !border-canvas-edge !bg-surface hover:!border-accent hover:!bg-accent-subtle'

/** Ports are always in the DOM so connections keep their ends; unused ones are hidden. */
const hiddenPort = '!pointer-events-none !opacity-0'

const ringClass = {
  error: 'border-danger ring-1 ring-danger',
  warning: 'border-warning ring-1 ring-warning'
}

/** A small white label attached to a node. */
export function Chip({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'flex h-6 items-center gap-1 rounded-full border border-default bg-surface px-2.5 text-small font-medium whitespace-nowrap text-secondary [&_svg]:size-3.5 [&_svg]:shrink-0',
        className
      )}
    >
      {children}
    </span>
  )
}

export const StartNode = memo(function StartNode({ selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation()
  const { agentIds } = useFlowEditor()
  const severity = useFlow((s) => severityOf(issuesOf(s.graph, agentIds), START_ID))
  return (
    <div
      style={{ width: START_WIDTH, height: PORT_Y * 2 }}
      className={cn(
        'flex items-center gap-2 rounded-full border border-dashed border-strong bg-surface pl-4',
        severity && 'border-warning',
        selected && 'border-solid border-accent ring-1 ring-accent'
      )}
    >
      <Play className="size-4 shrink-0 text-accent-foreground" aria-hidden />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-small font-semibold">{t('canvas.start')}</p>
        <p className="truncate text-caption text-muted-foreground">{t('canvas.startHint')}</p>
      </div>
      <Handle type="source" id="next" position={Position.Right} className={portClass} />
    </div>
  )
})

/** Shows how the agent hands over its work and opens the connection panel. */
function ModePill({ id }: { id: string }) {
  const { t } = useTranslation()
  const mode = useFlow((s) => findNode(s.graph, id)?.mode ?? 'sequential')
  const open = useFlow((s) => s.connectionOf === id)
  const select = useFlow((s) => s.select)
  if (mode === 'sequential') return null
  const Icon = modeIcon[mode]
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        select({ connectionOf: id })
      }}
      onKeyDown={(e) => e.stopPropagation()}
      style={mode === 'manager' ? { top: NODE_HEIGHT + 20 } : { top: PORT_Y - 12 }}
      className={cn(
        'nodrag nopan absolute flex h-6 items-center gap-1 rounded-full border px-2.5 text-small font-medium whitespace-nowrap [&_svg]:size-3.5',
        mode === 'manager' ? 'left-1/2 -translate-x-1/2' : 'left-[calc(100%+14px)]',
        open
          ? 'border-accent bg-accent text-on-accent'
          : 'border-default bg-surface text-secondary hover:border-strong'
      )}
    >
      <Icon aria-hidden />
      {t(`canvas.${mode}`)}
    </button>
  )
}

function WaitChip({ id }: { id: string }) {
  const { t } = useTranslation()
  const inputs = useFlow((s) => edgesTo(s.graph, id).length)
  const waits = useFlow((s) => findNode(s.graph, id)?.waitForAll)
  if (inputs < 2) return null
  return (
    <div className="pointer-events-none absolute bottom-[calc(100%+8px)] left-2">
      <Chip>
        <Workflow aria-hidden />
        {!waits
          ? t('canvas.waitsFirst')
          : inputs === 2
            ? t('canvas.waitsBoth')
            : t('canvas.waitsAll', { count: inputs })}
      </Chip>
    </div>
  )
}

export const AgentNode = memo(function AgentNode({ id, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation()
  const { agents, agentIds } = useFlowEditor()
  const nodeName = useNodeName()
  const agentId = useFlow((s) => findNode(s.graph, id)?.agentId ?? '')
  const name = useFlow((s) => nodeName(s.graph, id))
  const manager = useFlow((s) => findNode(s.graph, id)?.mode === 'manager')
  const worker = useFlow((s) => isWorker(s.graph, id))
  const managed = useFlow((s) =>
    edgesTo(s.graph, id).some((e) => e.kind === 'worker' && e.source === s.connectionOf)
  )
  const severity = useFlow((s) => severityOf(issuesOf(s.graph, agentIds), id))
  const agent = agents.get(agentId)

  return (
    <div
      style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}
      className={cn(
        'relative rounded-lg border border-default bg-surface p-3 shadow-xs',
        severity && ringClass[severity],
        selected && 'border-accent ring-1 ring-accent'
      )}
    >
      <div className="flex items-center gap-2.5">
        <AgentAvatar color={agent?.color} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-small font-semibold">{name}</p>
          <p className="truncate text-caption text-muted-foreground">
            {agent ? agent.role : t('canvas.missingHint')}
          </p>
        </div>
      </div>
      {agent && agent.tools.length > 0 && (
        <ul className="mt-2 flex gap-1 overflow-hidden" aria-label={t('agents.tools')}>
          {agent.tools.map((tool) => (
            <li
              key={tool}
              className="flex h-5 shrink-0 items-center gap-1 rounded-sm bg-muted px-1.5 text-caption text-secondary [&_svg]:size-3"
            >
              {needsWorkspace([tool]) ? <FileText aria-hidden /> : <Globe aria-hidden />}
              {t(toolLabelKey[tool])}
            </li>
          ))}
        </ul>
      )}

      <WaitChip id={id} />
      {!worker && <ModePill id={id} />}

      <Handle
        type="target"
        id="in"
        position={Position.Left}
        style={{ top: PORT_Y - 1 }}
        className={cn(portClass, worker && hiddenPort)}
      />
      <Handle
        type="target"
        id="top"
        position={Position.Top}
        isConnectable={false}
        className={cn(portClass, managed && '!border-accent', !worker && hiddenPort)}
      />
      <Handle
        type="source"
        id="next"
        position={Position.Right}
        isConnectable={!worker}
        style={{ top: PORT_Y - 1 }}
        className={cn(portClass, worker && hiddenPort)}
      />
      <Handle
        type="source"
        id="workers"
        position={Position.Bottom}
        isConnectable={manager}
        className={cn(portClass, '!border-accent', !manager && hiddenPort)}
      />
    </div>
  )
})
