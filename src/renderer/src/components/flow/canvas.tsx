import { useMemo, useRef, useState } from 'react'
import {
  Background,
  ReactFlow,
  useReactFlow,
  useViewport,
  type EdgeChangeset,
  type FinalConnectionState,
  type NodeChangeset
} from '@xyflow/react'
import { Bot, Minus, Plus, Redo2, Sparkles, Undo2 } from 'lucide-react'
import { nanoid } from 'nanoid'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  addNode,
  connect,
  connectError,
  MAX_NODES,
  moveNodes,
  START_ID,
  type EdgeKind,
  type NewEdge,
  type Position
} from '@shared/flows'
import { Button } from '@/components/ui/button'
import { NODE_HEIGHT, NODE_WIDTH, PORT_Y, START_WIDTH, tidyUp } from '@/lib/flow-layout'
import { AgentPicker } from './agent-picker'
import { useFlow, useFlowEditor, useNodeName } from './context'
import { FlowEdge, type CanvasEdge } from './edges'
import { AgentNode, StartNode, type CanvasNode } from './nodes'
import { useFlowShortcuts } from './shortcuts'

const nodeTypes = { start: StartNode, agent: AgentNode }
const edgeTypes = { flow: FlowEdge }
const noData: Record<string, never> = {}
/** Keeps the flow clear of the floating toolbar and zoom controls. */
const fitOptions = {
  padding: { x: '40px', top: '96px', bottom: '72px' },
  maxZoom: 1
} as const
const PICKER = { width: 256, height: 320 }

/** Where a new agent goes, and what it connects to. */
interface PickerState {
  /** Place of the picker inside the canvas, in pixels. */
  left: number
  top: number
  /** Port position of the new node on the canvas. */
  at: Position
  /** The other end of the connection that was dropped here. */
  from: { id: string; handle: 'source' | 'target'; kind: EdgeKind }
}

function sameIds(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((id) => b.includes(id))
}

function applySelection(ids: string[], changes: readonly { id: string; selected: boolean }[]) {
  const next = new Set(ids)
  for (const { id, selected } of changes) {
    if (selected) next.add(id)
    else next.delete(id)
  }
  return [...next]
}

export function FlowCanvas() {
  const { t } = useTranslation()
  const { store } = useFlowEditor()
  const graph = useFlow((s) => s.graph)
  const selectedNodes = useFlow((s) => s.selectedNodes)
  const selectedEdges = useFlow((s) => s.selectedEdges)
  const nodeName = useNodeName()
  const { screenToFlowPosition, fitView } = useReactFlow()
  const wrapper = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState<Record<string, { width: number; height: number }>>({})
  const [adding, setAdding] = useState(false)
  const [dropped, setDropped] = useState<PickerState | null>(null)
  useFlowShortcuts(store)

  // The graph in the store is the only truth; React Flow gets a view of it.
  const nodes: CanvasNode[] = [
    { id: START_ID, type: 'start' as const, ...graph.start },
    ...graph.nodes.map(({ id, x, y }) => ({ id, type: 'agent' as const, x, y }))
  ].map(({ id, type, x, y }) => ({
    id,
    type,
    position: { x, y },
    data: noData,
    measured: measured[id],
    selected: selectedNodes.includes(id),
    ariaLabel: nodeName(graph, id)
  }))

  const edges: CanvasEdge[] = useMemo(
    () =>
      graph.edges.map((edge) => ({
        id: edge.id,
        type: 'flow',
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.kind === 'worker' ? 'workers' : 'next',
        targetHandle: edge.kind === 'worker' ? 'top' : 'in',
        selected: selectedEdges.includes(edge.id),
        data: noData
      })),
    [graph.edges, selectedEdges]
  )

  const onNodesChange = (changes: NodeChangeset<CanvasNode>) => {
    const state = store.getState()

    const sizes = changes
      .getByType('dimensions')
      .flatMap((c) => (c.dimensions ? [[c.id, c.dimensions] as const] : []))
    if (sizes.length > 0) setMeasured((old) => ({ ...old, ...Object.fromEntries(sizes) }))

    const moves = changes.getByType('position')
    if (moves.length > 0) {
      const positions: Record<string, Position> = {}
      for (const move of moves) {
        const from =
          move.id === START_ID ? state.graph.start : state.graph.nodes.find((n) => n.id === move.id)
        const to = move.position
        if (from && to && (from.x !== to.x || from.y !== to.y)) positions[move.id] = to
      }
      const moved = Object.keys(positions).length > 0
      if (moves.some((c) => c.dragging)) {
        if (moved) state.preview(moveNodes(state.graph, positions))
      } else if (state.dragStart) {
        if (moved) state.preview(moveNodes(state.graph, positions))
        state.settle()
      } else if (moved) {
        // Arrow keys: a run of small steps is one undo step.
        state.commit(moveNodes(state.graph, positions), 'nudge')
      }
    }

    const picked = changes.getByType('select')
    if (picked.length > 0) {
      const next = applySelection(state.selectedNodes, picked)
      if (!sameIds(next, state.selectedNodes)) {
        const added = picked.some((c) => c.selected)
        state.select({
          nodes: next,
          edges: state.selectedEdges,
          connectionOf: added ? null : state.connectionOf
        })
      }
    }
  }

  const onEdgesChange = (changes: EdgeChangeset<CanvasEdge>) => {
    const state = store.getState()
    const picked = changes.getByType('select')
    if (picked.length === 0) return
    const next = applySelection(state.selectedEdges, picked)
    const added = picked.find((c) => c.selected)
    const source = state.graph.edges.find((e) => e.id === added?.id)?.source
    state.select({
      nodes: state.selectedNodes,
      edges: next,
      connectionOf: source ?? (next.length > 0 ? state.connectionOf : null)
    })
  }

  const tryConnect = (edge: NewEdge) => {
    const { graph: current, commit } = store.getState()
    const error = connectError(current, edge)
    if (error) toast.error(t(`canvas.connectError.${error}`))
    else commit(connect(current, edge))
  }

  /** Drops connect to a port or anywhere on a node; on empty canvas they add an agent. */
  const onConnectEnd = (
    event: MouseEvent | TouchEvent,
    { fromNode, fromHandle, toNode, to }: FinalConnectionState
  ) => {
    const bounds = wrapper.current?.getBoundingClientRect()
    if (!fromNode || !fromHandle || !to || !bounds) return
    const point = 'changedTouches' in event ? event.changedTouches[0] : event
    if (!point) return
    const below = document
      .elementFromPoint(point.clientX, point.clientY)
      ?.closest<HTMLElement>('.react-flow__node')
    const otherId = toNode?.id ?? below?.dataset['id']
    const kind: EdgeKind = fromHandle.id === 'workers' ? 'worker' : 'next'
    const from = { id: fromNode.id, handle: fromHandle.type, kind }

    if (otherId) {
      // Back on its own node: the drag was cancelled.
      if (otherId === fromNode.id) return
      tryConnect(
        from.handle === 'source'
          ? { source: from.id, target: otherId, kind }
          : { source: otherId, target: from.id, kind }
      )
      return
    }
    const left = point.clientX - bounds.left
    const top = point.clientY - bounds.top
    if (left < 0 || top < 0 || left > bounds.width || top > bounds.height) return
    setDropped({
      left: Math.max(8, Math.min(left, bounds.width - PICKER.width - 8)),
      top: Math.max(8, Math.min(top, bounds.height - PICKER.height - 8)),
      at: screenToFlowPosition({ x: point.clientX, y: point.clientY }),
      from
    })
  }

  const addAgent = (agentId: string, position: Position, edge?: (id: string) => NewEdge) => {
    const { graph: current, commit, select } = store.getState()
    if (current.nodes.length >= MAX_NODES) {
      toast.error(t('canvas.limit'))
      return
    }
    const id = nanoid(10)
    const added = addNode(
      current,
      agentId,
      { x: Math.round(position.x), y: Math.round(position.y) },
      id
    )
    const error = edge && connectError(added, edge(id))
    if (error) toast.error(t(`canvas.connectError.${error}`))
    commit(edge ? connect(added, edge(id)) : added)
    select({ nodes: [id] })
  }

  const addFromToolbar = (agentId: string) => {
    setAdding(false)
    const { graph: current } = store.getState()
    if (current.nodes.length === 0) {
      const { x, y } = current.start
      addAgent(agentId, { x: x + START_WIDTH + 90, y }, (target) => ({
        source: START_ID,
        target,
        kind: 'next'
      }))
      return
    }
    const bounds = wrapper.current?.getBoundingClientRect()
    if (!bounds) return
    const center = screenToFlowPosition({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2
    })
    const position = { x: center.x - NODE_WIDTH / 2, y: center.y - NODE_HEIGHT / 2 }
    // Move down until the new agent doesn't cover another one.
    const covers = () =>
      current.nodes.some(
        (n) =>
          Math.abs(n.x - position.x) < NODE_WIDTH + 16 &&
          Math.abs(n.y - position.y) < NODE_HEIGHT + 16
      )
    while (covers()) position.y += 20
    addAgent(agentId, position)
  }

  const addDropped = (agentId: string) => {
    if (!dropped) return
    const { at, from } = dropped
    setDropped(null)
    const position =
      from.kind === 'worker'
        ? { x: at.x - NODE_WIDTH / 2, y: at.y }
        : { x: from.handle === 'source' ? at.x : at.x - NODE_WIDTH, y: at.y - PORT_Y }
    addAgent(agentId, position, (id) =>
      from.handle === 'source'
        ? { source: from.id, target: id, kind: from.kind }
        : { source: id, target: from.id, kind: from.kind }
    )
  }

  return (
    <div ref={wrapper} className="relative min-w-0 flex-1" data-testid="flow-canvas">
      <ReactFlow
        aria-label={t('canvas.label')}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnectEnd={onConnectEnd}
        onPaneClick={() => store.getState().select({})}
        isValidConnection={({ source, target, sourceHandle }) =>
          connectError(store.getState().graph, {
            source,
            target,
            kind: sourceHandle === 'workers' ? 'worker' : 'next'
          }) === null
        }
        connectOnClick={false}
        // Raised lines would run over their own labels.
        zIndexMode="manual"
        // Deleting goes through our own shortcuts, so it is one undo step.
        deleteKeyCode={null}
        minZoom={0.1}
        maxZoom={1.5}
        fitView
        fitViewOptions={fitOptions}
      >
        <Background gap={20} size={1.5} />
      </ReactFlow>

      <Toolbar
        adding={adding}
        onAdd={() => setAdding(true)}
        onTidy={() => {
          const { graph: current, commit } = store.getState()
          commit(tidyUp(current))
          // Wait until React Flow has the new positions.
          requestAnimationFrame(() => void fitView({ ...fitOptions, duration: 200 }))
        }}
      >
        {adding && (
          <AgentPicker
            className="top-11 left-0"
            onClose={() => setAdding(false)}
            onPick={addFromToolbar}
          />
        )}
      </Toolbar>
      {dropped && (
        <AgentPicker
          style={{ left: dropped.left, top: dropped.top }}
          onClose={() => setDropped(null)}
          onPick={addDropped}
        />
      )}
      <ZoomControls />
      <p className="pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 rounded-full border border-default bg-surface px-3 py-1 text-small whitespace-nowrap text-muted-foreground lg:block">
        {t(graph.nodes.length === 0 ? 'canvas.hintEmpty' : 'canvas.hint')}
      </p>
    </div>
  )
}

const floating =
  'absolute left-4 flex items-center gap-0.5 rounded-lg border border-default bg-surface-raised p-1 shadow-md'

interface ToolbarProps {
  adding: boolean
  onAdd: () => void
  onTidy: () => void
  children: React.ReactNode
}

function Toolbar({ adding, onAdd, onTidy, children }: ToolbarProps) {
  const { t } = useTranslation()
  const canUndo = useFlow((s) => s.past.length > 0)
  const canRedo = useFlow((s) => s.future.length > 0)
  const empty = useFlow((s) => s.graph.nodes.length === 0)
  const undo = useFlow((s) => s.undo)
  const redo = useFlow((s) => s.redo)
  return (
    <div role="toolbar" aria-label={t('canvas.label')} className={`${floating} top-4 z-10`}>
      <Button variant="ghost" size="sm" aria-expanded={adding} onClick={onAdd}>
        <Bot />
        {t('canvas.addAgent')}
      </Button>
      <span className="mx-0.5 h-5 w-px bg-default" aria-hidden />
      <Button variant="ghost" size="sm" disabled={empty} onClick={onTidy}>
        <Sparkles />
        {t('canvas.tidy')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="px-1.5"
        aria-label={t('canvas.undo')}
        title={t('canvas.undo')}
        disabled={!canUndo}
        onClick={undo}
      >
        <Undo2 />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="px-1.5"
        aria-label={t('canvas.redo')}
        title={t('canvas.redo')}
        disabled={!canRedo}
        onClick={redo}
      >
        <Redo2 />
      </Button>
      {children}
    </div>
  )
}

function ZoomControls() {
  const { t } = useTranslation()
  const { zoom } = useViewport()
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  return (
    <div className={`${floating} bottom-4`}>
      <Button
        variant="ghost"
        size="sm"
        className="px-1.5"
        aria-label={t('canvas.zoomOut')}
        onClick={() => void zoomOut()}
      >
        <Minus />
      </Button>
      <span className="w-10 text-center text-small text-secondary tabular-nums">
        {Math.round(zoom * 100)}%
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="px-1.5"
        aria-label={t('canvas.zoomIn')}
        onClick={() => void zoomIn()}
      >
        <Plus />
      </Button>
      <Button variant="ghost" size="sm" onClick={() => void fitView(fitOptions)}>
        {t('canvas.fit')}
      </Button>
    </div>
  )
}
