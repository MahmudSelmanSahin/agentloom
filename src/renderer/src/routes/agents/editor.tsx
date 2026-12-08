import { useEffect, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Link, useBlocker, useNavigate } from '@tanstack/react-router'
import { Check, ChevronRight, Copy, File, FilePen, Folder, Globe, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm, useWatch, type Control, type UseFormSetValue } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  agentColors,
  agentFormSchema,
  defaultAgentInput,
  needsWorkspace,
  toolIds,
  efforts,
  toAgentInput,
  toolAvailable,
  SYSTEM_PROMPT_MAX,
  type Agent,
  type AgentInput,
  type ProviderId,
  type ToolId
} from '@shared/agents'
import { DEFAULT_MODEL, type ModelInfo } from '@shared/models'
import { AgentAvatar } from '@/components/agent-avatar'
import { agentColorVar } from '@/lib/agent-colors'
import { TestChat } from '@/components/test-chat'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Card, Field } from '@/components/ui/field'
import { Input, Select, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Switch } from '@/components/ui/switch'
import { api, queries, useDeleteAgent, useDuplicateAgent, useSaveAgent } from '@/lib/api'
import { useDeleteAgentWarning } from '@/lib/use-delete-agent-warning'
import { cn } from '@/lib/utils'

/**
 * Route for /agents/new: waits for the default model before showing the form.
 * Without a Claude key, a new agent starts on a local model when one exists.
 */
export function NewAgentPage() {
  const { data: prefs } = useQuery(queries.preferences())
  const { data: status } = useQuery(queries.claudeStatus())
  const { data: localModels } = useQuery(queries.ollamaModels())
  if (!prefs || !status || !localModels) return null
  const local = !status.configured ? localModels[0] : undefined
  return (
    <AgentEditor
      initial={
        local
          ? defaultAgentInput(local.id, 'ollama')
          : defaultAgentInput(prefs.defaultModel || DEFAULT_MODEL)
      }
    />
  )
}

/** Route for /agents/$agentId. */
export function EditAgentPage({ agentId }: { agentId: string }) {
  const { t } = useTranslation()
  const { data: agent, isPending } = useQuery(queries.agent(agentId))
  if (isPending) return null
  if (!agent)
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="text-muted-foreground">{t('agents.notFound')}</p>
        <Link to="/agents" className={buttonVariants({ variant: 'secondary' })}>
          {t('pages.agents.title')}
        </Link>
      </main>
    )
  // Remount when switching agents so the form starts from that agent.
  return <AgentEditor key={agent.id} agent={agent} initial={toAgentInput(agent)} />
}

function AgentEditor({ agent, initial }: { agent?: Agent; initial: AgentInput }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const save = useSaveAgent()
  const duplicate = useDuplicateAgent()
  const remove = useDeleteAgent()
  const deleteWarning = useDeleteAgentWarning(agent?.id)
  const { data: models = [] } = useQuery(queries.models())
  const { data: localModels = [] } = useQuery(queries.ollamaModels())
  const [confirmDelete, setConfirmDelete] = useState(false)

  const form = useForm<AgentInput>({
    resolver: zodResolver(agentFormSchema),
    defaultValues: initial,
    mode: 'onSubmit'
  })
  const { register, control, handleSubmit, reset, formState, setValue } = form
  const values = useWatch({ control }) as AgentInput
  const { isDirty, errors } = formState

  useBlocker({
    shouldBlockFn: () => isDirty && !save.isPending && !window.confirm(t('agents.leaveConfirm')),
    enableBeforeUnload: () => isDirty
  })

  const submit = handleSubmit((input) =>
    save.mutate(
      { id: agent?.id, input },
      {
        onSuccess: (saved) => {
          reset(toAgentInput(saved))
          toast.success(t('agents.saved'))
          if (!agent)
            void navigate({ to: '/agents/$agentId', params: { agentId: saved.id }, replace: true })
        },
        onError: (error) =>
          toast.error(
            t(
              String(error).includes('workspace_not_allowed')
                ? 'errors.workspace_not_allowed'
                : 'errors.unknown'
            )
          )
      }
    )
  )

  // Cmd/Ctrl+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        void submit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const local = values.provider === 'ollama'

  const promptLength = values.systemPrompt?.length ?? 0

  return (
    <div className="flex min-w-0 flex-1">
      <form
        onSubmit={(e) => void submit(e)}
        className="flex min-w-0 flex-1 flex-col"
        aria-label={t('agents.identity')}
      >
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-default pr-4 pl-5 [-webkit-app-region:drag]">
          <nav className="flex min-w-0 items-center gap-1.5 [-webkit-app-region:no-drag]">
            <Link to="/agents" className="text-muted-foreground hover:text-primary">
              {t('pages.agents.title')}
            </Link>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            <AgentAvatar color={values.color} size="sm" />
            <span className="truncate font-medium">{values.name || t('agents.untitled')}</span>
            <span className="text-small text-muted-foreground">
              · {isDirty || !agent ? t('agents.unsaved') : t('agents.savedState')}
            </span>
          </nav>
          <div className="ml-auto flex items-center gap-2 [-webkit-app-region:no-drag]">
            {agent && (
              <>
                <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
                  <Trash2 />
                  {t('common.delete')}
                </Button>
                <Button
                  variant="ghost"
                  disabled={isDirty}
                  onClick={() =>
                    duplicate.mutate(
                      { id: agent.id, suffix: t('common.copySuffix') },
                      {
                        onSuccess: (copy) => {
                          toast.success(t('agents.duplicated'))
                          void navigate({ to: '/agents/$agentId', params: { agentId: copy.id } })
                        }
                      }
                    )
                  }
                >
                  <Copy />
                  {t('common.duplicate')}
                </Button>
              </>
            )}
            <Button type="submit" disabled={save.isPending || (!!agent && !isDirty)}>
              <Check />
              {save.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col gap-4 p-6">
            <Card title={t('agents.identity')}>
              <div className="flex flex-col gap-4">
                <div className="flex gap-4">
                  <Field
                    label={t('agents.name')}
                    htmlFor="agent-name"
                    error={errors.name && t('agents.nameRequired')}
                    className="flex-1"
                  >
                    <Input
                      id="agent-name"
                      autoFocus={!agent}
                      placeholder={t('agents.namePlaceholder')}
                      maxLength={60}
                      aria-invalid={!!errors.name}
                      {...register('name')}
                    />
                  </Field>
                  <Controller
                    control={control}
                    name="color"
                    render={({ field }) => (
                      <fieldset className="flex flex-col gap-1.5">
                        <legend className="mb-1.5 font-medium">{t('agents.color')}</legend>
                        <div className="flex h-8 items-center gap-1.5" role="radiogroup">
                          {agentColors.map((color) => (
                            <button
                              key={color}
                              type="button"
                              role="radio"
                              aria-checked={field.value === color}
                              aria-label={color}
                              onClick={() => field.onChange(color)}
                              style={{ backgroundColor: agentColorVar[color] }}
                              className={cn(
                                'size-5 rounded-full ring-offset-2 ring-offset-surface transition-shadow',
                                field.value === color && 'ring-2 ring-focus'
                              )}
                            />
                          ))}
                        </div>
                      </fieldset>
                    )}
                  />
                </div>
                <Field label={t('agents.role')} htmlFor="agent-role" hint={t('agents.roleHint')}>
                  <Input
                    id="agent-role"
                    placeholder={t('agents.rolePlaceholder')}
                    maxLength={120}
                    {...register('role')}
                  />
                </Field>
              </div>
            </Card>

            <Card title={t('agents.instructions')}>
              <Field
                label={t('agents.systemPrompt')}
                htmlFor="agent-prompt"
                hint={t('agents.systemPromptHint', { placeholder: '{{task}}' })}
                aside={
                  <span className="font-mono text-small text-muted-foreground">
                    {promptLength} / {SYSTEM_PROMPT_MAX}
                  </span>
                }
              >
                <Textarea
                  id="agent-prompt"
                  rows={10}
                  maxLength={SYSTEM_PROMPT_MAX}
                  placeholder={t('agents.systemPromptPlaceholder')}
                  className="resize-y font-mono text-small leading-5"
                  {...register('systemPrompt')}
                />
              </Field>
            </Card>

            <Card title={t('agents.modelLimits')}>
              <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                <ModelField
                  values={values}
                  setValue={setValue}
                  claudeModels={models}
                  localModels={localModels}
                />
                <Controller
                  control={control}
                  name="effort"
                  render={({ field }) => (
                    <Field label={t('agents.effort')} hint={t('agents.effortHint')}>
                      <Segmented
                        label={t('agents.effort')}
                        value={field.value}
                        onChange={field.onChange}
                        options={efforts.map((e) => ({
                          value: e,
                          label: t(`agents.effort${e[0]!.toUpperCase()}${e.slice(1)}`)
                        }))}
                      />
                    </Field>
                  )}
                />
                <Field
                  label={t('agents.maxSteps')}
                  htmlFor="agent-steps"
                  hint={t('agents.maxStepsHint')}
                  error={errors.maxSteps && '1–100'}
                >
                  <Input
                    id="agent-steps"
                    type="number"
                    min={1}
                    max={100}
                    aria-invalid={!!errors.maxSteps}
                    {...register('maxSteps', { valueAsNumber: true })}
                  />
                </Field>
                {!local && (
                  <Field
                    label={t('agents.maxCost')}
                    htmlFor="agent-cost"
                    hint={t('agents.maxCostHint')}
                    error={errors.maxCostUsd && '$0.01–$100'}
                  >
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1.5 left-2.5 text-muted-foreground">
                        $
                      </span>
                      <Input
                        id="agent-cost"
                        type="number"
                        min={0.01}
                        max={100}
                        step={0.01}
                        className="pl-6"
                        aria-invalid={!!errors.maxCostUsd}
                        {...register('maxCostUsd', { valueAsNumber: true })}
                      />
                    </div>
                  </Field>
                )}
              </div>
            </Card>

            <Card title={t('agents.tools')}>
              <ToolsSection control={control} errorKey={errors.workspacePath?.message} />
            </Card>
          </div>
        </div>
      </form>

      <TestChat
        color={values.color}
        agent={{
          name: values.name,
          systemPrompt: values.systemPrompt,
          provider: values.provider,
          model: values.model,
          effort: values.effort,
          maxSteps: Number.isFinite(values.maxSteps) ? values.maxSteps : initial.maxSteps,
          maxCostUsd: Number.isFinite(values.maxCostUsd) ? values.maxCostUsd : initial.maxCostUsd,
          tools: values.tools ?? [],
          workspacePath: values.workspacePath ?? null,
          confirmWrites: values.confirmWrites ?? true
        }}
      />

      {agent && (
        <ConfirmDialog
          open={confirmDelete}
          title={t('agents.deleteTitle', { name: agent.name })}
          description={deleteWarning}
          confirmLabel={t('common.delete')}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false)
            remove.mutate(agent.id, {
              onSuccess: () => {
                reset(initial)
                toast.success(t('agents.deleted'))
                void navigate({ to: '/agents', ignoreBlocker: true })
              }
            })
          }}
        />
      )}
    </div>
  )
}

/** Lists Claude and local models together; picking one also sets the provider. */
function ModelField({
  values,
  setValue,
  claudeModels,
  localModels
}: {
  values: AgentInput
  setValue: UseFormSetValue<AgentInput>
  claudeModels: ModelInfo[]
  localModels: ModelInfo[]
}) {
  const { t } = useTranslation()
  // The saved model may not be in the fetched lists (renamed, removed); keep it selectable.
  const withCurrent = (list: ModelInfo[], provider: ProviderId) =>
    values.provider === provider && !list.some((m) => m.id === values.model)
      ? [{ id: values.model, name: values.model }, ...list]
      : list
  const groups: { provider: ProviderId; label: string; models: ModelInfo[] }[] = [
    {
      provider: 'anthropic',
      label: t('agents.modelGroupClaude'),
      models: withCurrent(claudeModels, 'anthropic')
    },
    {
      provider: 'ollama',
      label: t('agents.modelGroupOllama'),
      models: withCurrent(localModels, 'ollama')
    }
  ]

  return (
    <Field label={t('agents.model')} htmlFor="agent-model">
      <Select
        id="agent-model"
        className="font-mono"
        value={`${values.provider}:${values.model}`}
        onChange={(e) => {
          const [provider, ...rest] = e.target.value.split(':')
          const next = provider === 'ollama' ? 'ollama' : 'anthropic'
          const dirty = { shouldDirty: true }
          setValue('provider', next, dirty)
          setValue('model', rest.join(':'), dirty)
          // Web tools need Claude; drop them when switching to a local model.
          const tools = values.tools ?? []
          if (tools.some((tool) => !toolAvailable(tool, next))) {
            setValue(
              'tools',
              tools.filter((tool) => toolAvailable(tool, next)),
              dirty
            )
          }
        }}
      >
        {groups.map((group) => (
          <optgroup key={group.provider} label={group.label}>
            {group.models.length === 0 ? (
              <option disabled value="">
                {t('agents.ollamaNone')}
              </option>
            ) : (
              group.models.map((m) => (
                <option key={m.id} value={`${group.provider}:${m.id}`}>
                  {m.id}
                </option>
              ))
            )}
          </optgroup>
        ))}
      </Select>
    </Field>
  )
}

const toolMeta: Record<ToolId, { icon: typeof Globe; key: string }> = {
  web_search: { icon: Globe, key: 'toolWebSearch' },
  web_fetch: { icon: File, key: 'toolWebFetch' },
  read_files: { icon: Folder, key: 'toolReadFiles' },
  write_files: { icon: FilePen, key: 'toolWriteFiles' }
}

function ToolRow({
  icon: Icon,
  title,
  hint,
  disabled,
  children
}: {
  icon: typeof Globe
  title: string
  hint: string
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <div className={cn('flex items-center gap-3', disabled && 'opacity-50')}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
        <Icon className="size-4 text-secondary" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <p className="text-small text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  )
}

function ToolsSection({ control, errorKey }: { control: Control<AgentInput>; errorKey?: string }) {
  const { t } = useTranslation()
  const tools = useWatch({ control, name: 'tools' })
  const provider = useWatch({ control, name: 'provider' })
  const fileTools = needsWorkspace(tools)

  return (
    <div className="flex flex-col gap-4">
      <Controller
        control={control}
        name="tools"
        render={({ field }) => (
          <>
            {toolIds.map((id) => {
              const meta = toolMeta[id]
              const available = toolAvailable(id, provider)
              const on = available && field.value.includes(id)
              return (
                <ToolRow
                  key={id}
                  icon={meta.icon}
                  title={t(`agents.${meta.key}`)}
                  hint={available ? t(`agents.${meta.key}Hint`) : t('agents.toolLocalUnavailable')}
                  disabled={!available}
                >
                  <Switch
                    label={t(`agents.${meta.key}`)}
                    checked={on}
                    disabled={!available}
                    onChange={(next) =>
                      field.onChange(
                        next
                          ? toolIds.filter((tool) => tool === id || field.value.includes(tool))
                          : field.value.filter((tool) => tool !== id)
                      )
                    }
                  />
                </ToolRow>
              )
            })}
          </>
        )}
      />

      <Controller
        control={control}
        name="workspacePath"
        render={({ field }) => (
          <Field
            label={t('agents.workspace')}
            hint={t('agents.workspaceHint')}
            error={errorKey ? t('agents.workspaceRequired') : undefined}
          >
            <div className="flex gap-2">
              <div
                className={cn(
                  'flex h-8 min-w-0 flex-1 items-center rounded-md border border-default px-2.5 font-mono text-small',
                  !field.value && 'text-muted-foreground',
                  errorKey && 'border-danger'
                )}
                title={field.value ?? undefined}
                data-testid="workspace-path"
              >
                <span className="truncate">{field.value ?? t('agents.workspaceNone')}</span>
              </div>
              {field.value && (
                <Button
                  variant="ghost"
                  aria-label={t('agents.workspaceRemove')}
                  onClick={() => field.onChange(null)}
                >
                  <X />
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={async () => {
                  const folder = await api.dialog.pickFolder()
                  if (folder) field.onChange(folder)
                }}
              >
                <Folder />
                {t('agents.workspaceChoose')}
              </Button>
            </div>
          </Field>
        )}
      />

      <Controller
        control={control}
        name="confirmWrites"
        render={({ field }) => (
          <ToolRow
            icon={Check}
            title={t('agents.confirmWrites')}
            hint={t('agents.confirmWritesHint')}
          >
            <Switch
              label={t('agents.confirmWrites')}
              checked={field.value}
              disabled={!fileTools || !tools.includes('write_files')}
              onChange={field.onChange}
            />
          </ToolRow>
        )}
      />
    </div>
  )
}
