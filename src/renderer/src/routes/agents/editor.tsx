import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Link, useBlocker, useNavigate } from '@tanstack/react-router'
import { Check, ChevronRight, Copy, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  agentColors,
  agentInputSchema,
  defaultAgentInput,
  efforts,
  toAgentInput,
  SYSTEM_PROMPT_MAX,
  type Agent,
  type AgentInput
} from '@shared/agents'
import { DEFAULT_MODEL } from '@shared/models'
import { AgentAvatar } from '@/components/agent-avatar'
import { agentColorVar } from '@/lib/agent-colors'
import { TestChat } from '@/components/test-chat'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Card, Field } from '@/components/ui/field'
import { Input, Select, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { queries, useDeleteAgent, useDuplicateAgent, useSaveAgent } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Route for /agents/new: waits for the default model before showing the form. */
export function NewAgentPage() {
  const { data: prefs } = useQuery(queries.preferences())
  if (!prefs) return null
  return <AgentEditor initial={defaultAgentInput(prefs.defaultModel || DEFAULT_MODEL)} />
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
  const { data: models = [] } = useQuery(queries.models())
  const [confirmDelete, setConfirmDelete] = useState(false)

  const form = useForm<AgentInput>({
    resolver: zodResolver(agentInputSchema),
    defaultValues: initial,
    mode: 'onSubmit'
  })
  const { register, control, handleSubmit, reset, formState } = form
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
        onError: () => toast.error(t('errors.unknown'))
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

  // The saved model may not be in the fetched list (renamed, retired); keep it selectable.
  const modelOptions = models.some((m) => m.id === values.model)
    ? models
    : [{ id: values.model, name: values.model }, ...models]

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
                <Field label={t('agents.model')} htmlFor="agent-model">
                  <Select id="agent-model" className="font-mono" {...register('model')}>
                    {modelOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id}
                      </option>
                    ))}
                  </Select>
                </Field>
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
              </div>
            </Card>
          </div>
        </div>
      </form>

      <TestChat
        agent={{
          name: values.name,
          color: values.color,
          systemPrompt: values.systemPrompt,
          model: values.model,
          effort: values.effort
        }}
      />

      {agent && (
        <ConfirmDialog
          open={confirmDelete}
          title={t('agents.deleteTitle', { name: agent.name })}
          description={t('agents.deleteBody')}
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
