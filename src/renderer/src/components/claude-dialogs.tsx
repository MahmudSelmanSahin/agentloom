import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Agent } from '@shared/agents'
import { agentSlug, schedulePrompt } from '@shared/claude-export'
import type { ExportTarget } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/input'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

async function copy(text: string, done: string) {
  await navigator.clipboard.writeText(text)
  toast.success(done)
}

/** Saves an agent as a Claude Code subagent, in its folder or for all projects. */
export function ExportDialog({ agent, onClose }: { agent: Agent | null; onClose: () => void }) {
  const { t } = useTranslation()
  const [target, setTarget] = useState<ExportTarget | null>(null)
  const [existing, setExisting] = useState<{ path: string; ours: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!agent) return null

  const file = `${agentSlug(agent)}.md`
  const chosen = target ?? (agent.workspacePath ? 'workspace' : 'user')
  const options: { value: ExportTarget; title: string; path: string | null }[] = [
    {
      value: 'workspace',
      title: t('claudeExport.workspace'),
      path: agent.workspacePath ? `${agent.workspacePath}/.claude/agents/${file}` : null
    },
    { value: 'user', title: t('claudeExport.user'), path: `~/.claude/agents/${file}` }
  ]

  const close = () => {
    setTarget(null)
    setExisting(null)
    onClose()
  }

  const run = async () => {
    setBusy(true)
    try {
      const result = await api.agents.exportToClaudeCode(agent.id, chosen, existing !== null)
      if (result.status === 'exists') setExisting({ path: result.path, ours: result.ours })
      else if (result.status === 'written') {
        toast.success(t('claudeExport.done', { path: result.path }))
        close()
      } else toast.error(t('claudeExport.noWorkspace'))
    } catch {
      toast.error(t('errors.unknown'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open title={t('claudeExport.title', { name: agent.name })} onClose={close}>
      <p className="mt-1.5 text-muted-foreground">{t('claudeExport.body')}</p>
      <div
        className="mt-4 flex flex-col gap-2"
        role="radiogroup"
        aria-label={t('claudeExport.where')}
      >
        {options.map((option) => {
          const disabled = option.path === null
          const checked = chosen === option.value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={disabled}
              onClick={() => {
                setTarget(option.value)
                setExisting(null)
              }}
              className={cn(
                'flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors disabled:opacity-50',
                checked ? 'border-focus bg-accent-subtle' : 'border-default hover:border-strong'
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'mt-0.5 size-3.5 shrink-0 rounded-full border bg-surface',
                  checked ? 'border-4 border-accent' : 'border-strong'
                )}
              />
              <span className="min-w-0">
                <span className="block font-medium">{option.title}</span>
                <span className="block truncate font-mono text-small text-muted-foreground">
                  {option.path ?? t('claudeExport.needsWorkspace')}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <p className="mt-4 rounded-lg bg-muted p-3 text-small text-secondary">
        {t('claudeExport.note')}
      </p>
      {existing && (
        <p role="alert" className="mt-3 text-small text-warning">
          {existing.ours
            ? t('claudeExport.existsOurs', { path: existing.path })
            : t('claudeExport.exists', { path: existing.path })}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>
          {t('common.cancel')}
        </Button>
        <Button
          variant={existing ? 'danger' : 'primary'}
          disabled={busy}
          onClick={() => void run()}
        >
          {existing ? t('claudeExport.replace') : t('claudeExport.export')}
        </Button>
      </div>
    </Dialog>
  )
}

/** A ready-made prompt for a Claude Desktop scheduled task that runs the agent. */
export function ScheduleDialog({ agent, onClose }: { agent: Agent | null; onClose: () => void }) {
  const { t } = useTranslation()
  const [task, setTask] = useState('')
  if (!agent) return null
  const prompt = schedulePrompt(agent, task)
  const close = () => {
    setTask('')
    onClose()
  }

  return (
    <Dialog open title={t('claudeSchedule.title', { name: agent.name })} onClose={close}>
      <p className="mt-1.5 text-muted-foreground">{t('claudeSchedule.body')}</p>
      <Field label={t('claudeSchedule.task')} htmlFor="schedule-task" className="mt-4">
        <Textarea
          id="schedule-task"
          rows={2}
          maxLength={1000}
          placeholder={t('claudeSchedule.taskPlaceholder')}
          value={task}
          onChange={(e) => setTask(e.target.value)}
        />
      </Field>
      <pre
        data-testid="schedule-prompt"
        className="mt-3 rounded-lg bg-muted p-3 font-mono text-small whitespace-pre-wrap select-text"
      >
        {prompt}
      </pre>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-small text-secondary">
        <li>{t('claudeSchedule.step1')}</li>
        <li>{t('claudeSchedule.step2')}</li>
        <li>{t('claudeSchedule.step3')}</li>
      </ol>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>
          {t('common.close')}
        </Button>
        <Button onClick={() => void copy(prompt, t('claudeSchedule.copied'))}>
          {t('claudeSchedule.copy')}
        </Button>
      </div>
    </Dialog>
  )
}
