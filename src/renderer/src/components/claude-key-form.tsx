import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CircleCheck, KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ErrorCode } from '@shared/ipc'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { api, queries, useSetKey } from '@/lib/api'

const KEYS_URL = 'https://console.anthropic.com/settings/keys'

type Check =
  | { state: 'idle' | 'checking' }
  | { state: 'ok'; model?: string }
  | { state: 'error'; code: ErrorCode }

/**
 * Tests a pasted key against the API and saves it only if it works.
 * `renderSubmit` draws the submit button so each screen can place it.
 */
export function ClaudeKeyForm({
  onSaved,
  renderSubmit,
  placeholder
}: {
  onSaved: () => void
  renderSubmit: (busy: boolean, disabled: boolean) => React.ReactNode
  placeholder?: string
}) {
  const { t } = useTranslation()
  const { data: status } = useQuery(queries.claudeStatus())
  const setKey = useSetKey()
  const [key, setKeyValue] = useState('')
  const [check, setCheck] = useState<Check>({ state: 'idle' })

  const encryptionAvailable = status?.encryptionAvailable ?? true
  const busy = check.state === 'checking' || setKey.isPending

  const submit = async () => {
    const trimmed = key.trim()
    if (!trimmed || busy) return
    setCheck({ state: 'checking' })
    const result = await api.claude.testKey(trimmed)
    if (!result.ok) {
      setCheck({ state: 'error', code: result.code })
      return
    }
    const preferred =
      result.models.find((m) => m.id.startsWith('claude-sonnet')) ?? result.models[0]
    setCheck({ state: 'ok', model: preferred?.name })
    setKey.mutate(trimmed, {
      onSuccess: () => {
        setKeyValue('')
        onSaved()
      },
      onError: () => setCheck({ state: 'error', code: 'encryption_unavailable' })
    })
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Field
        label={t('claude.keyLabel')}
        htmlFor="api-key"
        aside={
          <a
            href={KEYS_URL}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-small font-medium text-accent-foreground hover:underline"
          >
            {t('claude.getKey')}
            <ArrowRight className="size-3.5" aria-hidden />
          </a>
        }
        error={check.state === 'error' ? t(`errors.${check.code}`) : undefined}
      >
        <Input
          id="api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder ?? 'sk-ant-…'}
          value={key}
          disabled={!encryptionAvailable}
          aria-invalid={check.state === 'error'}
          onChange={(e) => {
            setKeyValue(e.target.value)
            if (check.state !== 'idle') setCheck({ state: 'idle' })
          }}
          className="font-mono"
        />
      </Field>
      {check.state === 'ok' && (
        <p className="-mt-2 flex items-center gap-1.5 text-small text-success">
          <CircleCheck className="size-3.5" aria-hidden />
          {check.model ? t('claude.keyWorks', { model: check.model }) : t('claude.keyWorksPlain')}
        </p>
      )}
      <div className="flex gap-3 rounded-lg bg-muted p-3">
        <KeyRound className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden />
        <div>
          <p className="font-medium">{t('claude.stays')}</p>
          <p className="mt-0.5 text-small text-muted-foreground">
            {encryptionAvailable ? t('claude.staysBody') : t('claude.noEncryption')}
          </p>
        </div>
      </div>
      {renderSubmit(busy, !key.trim() || !encryptionAvailable)}
    </form>
  )
}
