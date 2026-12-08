import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, Play, Plus, Settings2, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  canSetMode,
  CONDITION_MAX,
  connect,
  connectError,
  edgesFrom,
  edgesTo,
  findNode,
  flowModes,
  flowPassSchema,
  isWorker,
  removeElements,
  setAgent,
  setCondition,
  setMode,
  setPass,
  setWaitForAll,
  START_ID,
  type EdgeKind,
  type FlowEdge,
  type FlowNode
} from '@shared/flows'
import { AgentAvatar } from '@/components/agent-avatar'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Input, Select } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useDismiss } from '@/lib/use-dismiss'
import { cn } from '@/lib/utils'
import { AgentPicker } from './agent-picker'
import { useFlow, useFlowEditor, useNodeName, usePanel } from './context'
import { modeIcon } from './modes'

/** The panel on the right: the open connection, or the one selected agent. */
export function Inspector() {
  const panel = usePanel()
  const node = useFlow((s) => (panel === 'agent' ? findNode(s.graph, s.selectedNodes[0]!) : null))
  const connectionOf = useFlow((s) => s.connectionOf)
  if (panel === 'connection') return <ConnectionPanel key={connectionOf} id={connectionOf!} />
  return node ? <AgentPanel key={node.id} node={node} /> : null
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation()
  const select = useFlow((s) => s.select)
  return (
    <aside
      aria-label={title}
      data-flow-panel
      className="flex w-72 shrink-0 flex-col gap-5 overflow-y-auto border-l border-default bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-title font-semibold">{title}</h2>
        <button
          type="button"
          aria-label={t('canvas.closePanel')}
          onClick={() => select({})}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-primary"
        >
          <X className="size-4" />
        </button>
      </div>
      {children}
    </aside>
  )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h3 className="font-medium">{title}</h3>
        {hint && <p className="text-small text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function NodeIcon({ id }: { id: string }) {
  const { agents } = useFlowEditor()
  const agentId = useFlow((s) => findNode(s.graph, id)?.agentId ?? '')
  return id === START_ID ? (
    <Play className="size-4 shrink-0 text-accent-foreground" aria-hidden />
  ) : (
    <AgentAvatar size="sm" color={agents.get(agentId)?.color} />
  )
}

function DisconnectButton({ edge, name }: { edge: FlowEdge; name: string }) {
  const { t } = useTranslation()
  const graph = useFlow((s) => s.graph)
  const commit = useFlow((s) => s.commit)
  return (
    <button
      type="button"
      aria-label={t('canvas.removeConnection', { name })}
      onClick={() => commit(removeElements(graph, [], [edge.id]))}
      className="ml-auto flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-primary"
    >
      <X className="size-4" />
    </button>
  )
}

function Targets({ edges }: { edges: FlowEdge[] }) {
  const graph = useFlow((s) => s.graph)
  const nodeName = useNodeName()
  if (edges.length === 0) return null
  return (
    <ul className="flex flex-col gap-2">
      {edges.map((edge) => (
        <li
          key={edge.id}
          className="flex h-9 items-center gap-2 rounded-md border border-default pr-1.5 pl-2.5"
        >
          <NodeIcon id={edge.target} />
          <span className="truncate">{nodeName(graph, edge.target)}</span>
          <DisconnectButton edge={edge} name={nodeName(graph, edge.target)} />
        </li>
      ))}
    </ul>
  )
}

/** Connects to another agent without the mouse: a button with the possible targets. */
function AddConnection({ source, kind }: { source: string; kind: EdgeKind }) {
  const { t } = useTranslation()
  const graph = useFlow((s) => s.graph)
  const commit = useFlow((s) => s.commit)
  const nodeName = useNodeName()
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  useDismiss(
    root,
    open,
    useCallback(() => setOpen(false), [])
  )
  const eligible = graph.nodes.filter(
    (node) => connectError(graph, { source, target: node.id, kind }) === null
  )
  return (
    <div ref={root} className="relative">
      <Button
        variant="secondary"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Plus />
        {t(kind === 'worker' ? 'canvas.addWorker' : 'canvas.addConnection')}
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute top-8 left-0 z-20 max-h-64 w-60 overflow-y-auto rounded-lg border border-default bg-surface-raised p-1 shadow-lg"
        >
          {eligible.length === 0 && (
            <p className="p-2 text-small text-muted-foreground">{t('canvas.noEligible')}</p>
          )}
          {eligible.map((node) => (
            <button
              key={node.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                commit(connect(graph, { source, target: node.id, kind }))
              }}
              className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-hover"
            >
              <NodeIcon id={node.id} />
              <span className="truncate">{nodeName(graph, node.id)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function ModeOptions({ node }: { node: FlowNode }) {
  const { t } = useTranslation()
  const graph = useFlow((s) => s.graph)
  const commit = useFlow((s) => s.commit)
  return (
    <div role="radiogroup" aria-label={t('canvas.type')} className="flex flex-col gap-2">
      {flowModes.map((mode) => {
        const Icon = modeIcon[mode]
        const checked = node.mode === mode
        const allowed = canSetMode(graph, node.id, mode)
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={!allowed}
            onClick={() => commit(setMode(graph, node.id, mode))}
            className={cn(
              'flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors disabled:opacity-60',
              checked
                ? 'border-accent bg-accent-subtle ring-1 ring-accent'
                : 'border-default enabled:hover:border-strong'
            )}
          >
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-md [&_svg]:size-4',
                checked ? 'bg-accent text-on-accent' : 'bg-muted text-secondary'
              )}
            >
              <Icon aria-hidden />
            </span>
            <span>
              <span className={cn('block font-medium', checked && 'text-accent-foreground')}>
                {t(`canvas.${mode}`)}
              </span>
              <span className="block text-small text-secondary">
                {t(allowed ? `canvas.${mode}Hint` : `canvas.${mode}Blocked`)}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Conditions({ edges }: { edges: FlowEdge[] }) {
  const { t } = useTranslation()
  const graph = useFlow((s) => s.graph)
  const commit = useFlow((s) => s.commit)
  const nodeName = useNodeName()
  const prefix = useId()
  return (
    <div className="flex flex-col gap-3">
      {edges.map((edge) => {
        const name = nodeName(graph, edge.target)
        const inputId = `${prefix}-${edge.id}`
        return (
          <div key={edge.id} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <NodeIcon id={edge.target} />
              <label htmlFor={inputId} className="truncate">
                {name}
              </label>
              <DisconnectButton edge={edge} name={name} />
            </div>
            <Input
              id={inputId}
              maxLength={CONDITION_MAX}
              placeholder={t('canvas.whenPlaceholder')}
              value={edge.condition}
              aria-invalid={!edge.condition.trim()}
              onChange={(e) =>
                commit(setCondition(graph, edge.id, e.target.value), `condition-${edge.id}`)
              }
            />
          </div>
        )
      })}
    </div>
  )
}

function ConnectionPanel({ id }: { id: string }) {
  const { t } = useTranslation()
  const graph = useFlow((s) => s.graph)
  const commit = useFlow((s) => s.commit)
  const nodeName = useNodeName()
  const passId = useId()
  const node = findNode(graph, id)
  const name = nodeName(graph, id)
  const next = edgesFrom(graph, id, 'next')
  const workers = edgesFrom(graph, id, 'worker')
  const manager = node?.mode === 'manager'
  const shown = manager ? workers : next
  const only = shown.length === 1 ? shown[0] : undefined

  return (
    <Panel title={t('canvas.connection')}>
      <div className="flex min-h-8 items-center gap-1.5 rounded-md bg-muted px-2.5 text-small">
        <NodeIcon id={id} />
        <span className="truncate">{name}</span>
        <ArrowRight className="size-3.5 shrink-0" aria-hidden />
        {shown.slice(0, 3).map((edge) => (
          <NodeIcon key={edge.id} id={edge.target} />
        ))}
        <span className={cn('truncate', !only && 'shrink-0')}>
          {only && !manager
            ? nodeName(graph, only.target)
            : shown.length === 0
              ? t('canvas.noTarget')
              : t(manager ? 'canvas.workerCount' : 'flows.agentCount', { count: shown.length })}
        </span>
      </div>

      {node && (
        <Section title={t('canvas.type')}>
          <ModeOptions node={node} />
        </Section>
      )}

      {manager ? (
        <>
          <Section title={t('canvas.workers')} hint={t('canvas.workersHint', { name })}>
            <Targets edges={workers} />
            <AddConnection source={id} kind="worker" />
          </Section>
          <Section title={t('canvas.whenDone')}>
            <Targets edges={next} />
            {next.length === 0 && <AddConnection source={id} kind="next" />}
          </Section>
        </>
      ) : node?.mode === 'router' ? (
        <Section title={t('canvas.when')} hint={t('canvas.whenHint', { name })}>
          <Conditions edges={next} />
          <AddConnection source={id} kind="next" />
        </Section>
      ) : null}

      {node && (
        <section className="flex flex-col gap-2">
          <label htmlFor={passId} className="font-medium">
            {t('canvas.pass')}
          </label>
          <Select
            id={passId}
            value={node.pass}
            onChange={(e) => commit(setPass(graph, id, flowPassSchema.parse(e.target.value)))}
          >
            <option value="output">{t('canvas.passOutput')}</option>
            <option value="output_and_task">{t('canvas.passOutputAndTask')}</option>
          </Select>
        </section>
      )}

      {!manager && node?.mode !== 'router' && (
        <Section title={t('canvas.connected')} hint={node ? undefined : t('canvas.startTargets')}>
          <Targets edges={next} />
          <AddConnection source={id} kind="next" />
        </Section>
      )}
    </Panel>
  )
}

function AgentPanel({ node }: { node: FlowNode }) {
  const { t } = useTranslation()
  const { agents } = useFlowEditor()
  const graph = useFlow((s) => s.graph)
  const commit = useFlow((s) => s.commit)
  const select = useFlow((s) => s.select)
  const nodeName = useNodeName()
  const [replacing, setReplacing] = useState(false)
  const agent = agents.get(node.agentId)
  const inputs = edgesTo(graph, node.id)
  const targets = edgesFrom(graph, node.id)
  const fromRouter = inputs.some((edge) => findNode(graph, edge.source)?.mode === 'router')
  const manager = isWorker(graph, node.id) ? inputs[0]?.source : undefined

  return (
    <Panel title={t('canvas.agent')}>
      <div className="flex items-center gap-3">
        <AgentAvatar color={agent?.color} />
        <div className="min-w-0">
          <p className="truncate font-medium">{agent?.name ?? t('canvas.missing')}</p>
          <p className="truncate text-small text-muted-foreground">
            {agent ? agent.role : t('canvas.missingHint')}
          </p>
        </div>
      </div>

      <div className="relative flex items-center gap-2">
        {agent && (
          <Link
            to="/agents/$agentId"
            params={{ agentId: agent.id }}
            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
          >
            <Settings2 />
            {t('canvas.editAgent')}
          </Link>
        )}
        <Button
          variant={agent ? 'ghost' : 'secondary'}
          size="sm"
          aria-expanded={replacing}
          onClick={() => setReplacing(true)}
        >
          {t('canvas.replace')}
        </Button>
        {replacing && (
          <AgentPicker
            className="top-9 left-0"
            onClose={() => setReplacing(false)}
            onPick={(agentId) => {
              setReplacing(false)
              if (agentId !== node.agentId) commit(setAgent(graph, node.id, agentId))
            }}
          />
        )}
      </div>

      {inputs.length > 1 && (
        <section className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-medium">{t('canvas.waitForAll')}</h3>
            <p className="text-small text-muted-foreground">
              {!node.waitForAll
                ? t('canvas.waitOff')
                : inputs.length === 2
                  ? t('canvas.waitOnBoth')
                  : t('canvas.waitOnAll', { count: inputs.length })}{' '}
              {node.waitForAll && fromRouter && t('canvas.waitRouter')}
            </p>
          </div>
          <Switch
            label={t('canvas.waitForAll')}
            checked={node.waitForAll}
            onChange={(value) => commit(setWaitForAll(graph, node.id, value))}
          />
        </section>
      )}

      {manager ? (
        <Section
          title={t('canvas.next')}
          hint={t('canvas.reportsTo', { name: nodeName(graph, manager) })}
        >
          {null}
        </Section>
      ) : (
        <Section
          title={t('canvas.next')}
          hint={targets.length === 0 ? t('canvas.noNext') : undefined}
        >
          <Targets edges={targets} />
          <div className="flex flex-wrap items-center gap-2">
            <AddConnection source={node.id} kind={node.mode === 'manager' ? 'worker' : 'next'} />
            <Button variant="ghost" size="sm" onClick={() => select({ connectionOf: node.id })}>
              {t('canvas.connectionSettings')}
            </Button>
          </div>
        </Section>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="mt-auto self-start"
        onClick={() => {
          select({})
          commit(removeElements(graph, [node.id]))
        }}
      >
        <Trash2 />
        {t('canvas.removeNode')}
      </Button>
    </Panel>
  )
}
