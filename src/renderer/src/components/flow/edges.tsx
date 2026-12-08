import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps
} from '@xyflow/react'
import { useTranslation } from 'react-i18next'
import { findNode } from '@shared/flows'
import { useFlow, useFlowEditor } from './context'
import { Chip } from './nodes'

export type CanvasEdge = Edge<Record<string, never>, 'flow'>

export const FlowEdge = memo(function FlowEdge(props: EdgeProps<CanvasEdge>) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, selected } = props
  const { t } = useTranslation()
  const { agentIds } = useFlowEditor()
  const edge = useFlow((s) => s.graph.edges.find((e) => e.id === id))
  const mode = useFlow((s) => findNode(s.graph, source)?.mode)
  const open = useFlow((s) => s.connectionOf === source)
  const broken = useFlow((s) =>
    [source, target].some((end) => {
      const node = findNode(s.graph, end)
      return node && !agentIds.has(node.agentId)
    })
  )
  const [path, middleX, middleY] = getBezierPath(props)
  if (!edge) return null

  const worker = edge.kind === 'worker'
  // The panel is about the work handed out, so a manager's final result stays quiet.
  const active = selected || (open && (worker || mode !== 'manager'))
  const stroke = broken ? 'var(--status-danger)' : active ? 'var(--accent-default)' : undefined

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={20}
        style={{
          stroke: stroke ?? 'var(--canvas-edge)',
          strokeWidth: active ? 2 : 1.5,
          strokeDasharray: worker ? '5 4' : undefined
        }}
      />
      {mode === 'router' && (
        <EdgeLabelRenderer>
          <div
            className="pointer-events-none absolute"
            style={{
              // Next to the target, where the branches are furthest apart.
              transform: `translate(${targetX - 28}px, ${targetY}px) translate(-100%, -50%)`
            }}
          >
            <Chip className={edge.condition.trim() ? undefined : 'border-danger'}>
              <span className="max-w-40 truncate">
                {edge.condition.trim() || t('canvas.noCondition')}
              </span>
            </Chip>
          </div>
        </EdgeLabelRenderer>
      )}
      {mode === 'manager' && !worker && Math.hypot(targetX - sourceX, targetY - sourceY) > 110 && (
        <EdgeLabelRenderer>
          <div
            className="pointer-events-none absolute"
            style={{ transform: `translate(${middleX}px, ${middleY}px) translate(-50%, -50%)` }}
          >
            <Chip>{t('canvas.finalResult')}</Chip>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
})
