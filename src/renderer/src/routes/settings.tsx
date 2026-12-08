import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CircleCheck, Clock, Copy, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  isLocalUrl,
  ollamaUrlSchema,
  type AppInfo,
  type KeyTestResult,
  type ThemeSource
} from '@shared/ipc'
import { ClaudeKeyForm } from '@/components/claude-key-form'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field } from '@/components/ui/field'
import { Input, Select } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { languages, type Language } from '@/i18n'
import { api, queries, useClearKey, useSetOllamaUrl, useSetPreferences } from '@/lib/api'
import { cn } from '@/lib/utils'
import { readThemeSource, setThemeSource } from '@/lib/theme'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="font-medium">{label}</span>
      {children}
    </div>
  )
}

function ClaudeSection() {
  const { t } = useTranslation()
  const { data: status } = useQuery(queries.claudeStatus())
  const { data: prefs } = useQuery(queries.preferences())
  const { data: models = [] } = useQuery(queries.models())
  const setPrefs = useSetPreferences()
  const clearKey = useClearKey()
  const [replacing, setReplacing] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  if (!status || !prefs) return null

  const showForm = !status.configured || replacing
  const modelOptions = models.some((m) => m.id === prefs.defaultModel)
    ? models
    : [{ id: prefs.defaultModel, name: prefs.defaultModel }, ...models]

  return (
    <section className="max-w-xl rounded-xl border border-default bg-surface px-5 py-2">
      <h2 className="pt-3 text-title font-semibold">Claude</h2>
      <div className="divide-y divide-default">
        {status.configured && (
          <Row label={t('claude.connected')}>
            <div className="flex items-center gap-2">
              <span className="font-mono text-small text-muted-foreground">
                {t('claude.keyEnding', { hint: status.hint ?? '····' })}
              </span>
              <Button variant="secondary" size="sm" onClick={() => setReplacing((v) => !v)}>
                {t('claude.replaceKey')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(true)}>
                {t('common.remove')}
              </Button>
            </div>
          </Row>
        )}
        {showForm && (
          <div className="py-4">
            <ClaudeKeyForm
              placeholder={status.configured ? t('claude.newKeyPlaceholder') : undefined}
              onSaved={() => {
                setReplacing(false)
                toast.success(t('claude.saved'))
              }}
              renderSubmit={(busy, disabled) => (
                <div className="flex justify-end">
                  <Button type="submit" disabled={busy || disabled}>
                    {t('claude.testAndSave')}
                  </Button>
                </div>
              )}
            />
          </div>
        )}
        <Row label={t('claude.defaultModel')}>
          <Select
            aria-label={t('claude.defaultModel')}
            className="w-52 font-mono"
            value={prefs.defaultModel}
            onChange={(e) => setPrefs.mutate({ defaultModel: e.target.value })}
          >
            {modelOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
              </option>
            ))}
          </Select>
        </Row>
      </div>
      <ConfirmDialog
        open={confirmRemove}
        title={t('claude.removeTitle')}
        description={t('claude.removeBody')}
        confirmLabel={t('common.remove')}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false)
          clearKey.mutate(undefined, { onSuccess: () => toast.success(t('claude.removed')) })
        }}
      />
    </section>
  )
}

function CopyBlock({ text, label, testId }: { text: string; label: string; testId: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex items-start gap-2">
      <pre
        data-testid={testId}
        className="min-w-0 flex-1 rounded-md border border-default bg-muted px-2.5 py-1.5 font-mono text-small break-all whitespace-pre-wrap select-text"
      >
        {text}
      </pre>
      <Button
        variant="secondary"
        aria-label={label}
        onClick={() =>
          void navigator.clipboard.writeText(text).then(() => toast.success(t('common.copied')))
        }
      >
        <Copy />
        {t('common.copy')}
      </Button>
    </div>
  )
}

function ConnectionsSection() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { data: status } = useQuery(queries.connections())
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!status) return null
  const { state, configPath } = status.desktop

  const change = async (action: 'add' | 'remove') => {
    setBusy(true)
    try {
      const next =
        action === 'add'
          ? await api.connections.addToDesktop()
          : await api.connections.removeFromDesktop()
      client.setQueryData(queries.connections().queryKey, next)
      toast.success(t(action === 'add' ? 'connections.added' : 'connections.removed'))
    } catch (error) {
      toast.error(
        t(String(error).includes('config_invalid') ? 'errors.config_invalid' : 'errors.unknown')
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="mt-4 max-w-xl rounded-xl border border-default bg-surface px-5 py-4"
      aria-labelledby="connections-title"
    >
      <h2 id="connections-title" className="text-title font-semibold">
        {t('connections.title')}
      </h2>
      <p className="mt-0.5 text-small text-muted-foreground">{t('connections.body')}</p>
      <p className="mt-2 flex gap-1.5 text-small text-secondary">
        <Clock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {t('connections.limits')}
      </p>

      <div className="mt-4 border-t border-default pt-4">
        <h3 className="font-semibold">{t('connections.desktop')}</h3>
        <p className="mt-0.5 mb-2 text-small text-muted-foreground">
          {t('connections.desktopBody')}
        </p>
        <div className="flex items-center gap-2">
          <span
            className="min-w-0 flex-1 truncate font-mono text-small text-muted-foreground"
            title={configPath}
          >
            {configPath}
          </span>
          {state === 'added' ? (
            <Button variant="ghost" disabled={busy} onClick={() => void change('remove')}>
              {t('connections.desktopRemove')}
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => setConfirming(true)}>
              {state === 'outdated' ? t('connections.desktopUpdate') : t('connections.desktopAdd')}
            </Button>
          )}
        </div>
        <p
          data-testid="desktop-state"
          className={cn(
            'mt-2 flex items-center gap-1.5 text-small',
            state === 'added'
              ? 'text-success'
              : state === 'outdated'
                ? 'text-warning'
                : 'text-muted-foreground'
          )}
        >
          {state === 'added' ? (
            <CircleCheck className="size-3.5" aria-hidden />
          ) : (
            <Clock className="size-3.5" aria-hidden />
          )}
          {t(
            state === 'added'
              ? 'connections.desktopAdded'
              : state === 'outdated'
                ? 'connections.desktopOutdated'
                : 'connections.desktopMissing'
          )}
        </p>
      </div>

      <div className="mt-4 border-t border-default pt-4">
        <h3 className="font-semibold">{t('connections.code')}</h3>
        <p className="mt-0.5 mb-2 text-small text-muted-foreground">{t('connections.codeBody')}</p>
        <CopyBlock
          text={status.claudeCodeCommand}
          label={t('connections.code')}
          testId="claude-code-command"
        />
      </div>

      <div className="mt-4 border-t border-default pt-4">
        <h3 className="font-semibold">{t('connections.other')}</h3>
        <p className="mt-0.5 mb-2 text-small text-muted-foreground">{t('connections.otherBody')}</p>
        <CopyBlock
          text={status.clientConfig}
          label={t('connections.other')}
          testId="client-config"
        />
      </div>

      <ConfirmDialog
        open={confirming}
        tone="primary"
        title={t('connections.confirmTitle')}
        description={t('connections.confirmBody')}
        confirmLabel={t('connections.confirm')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          void change('add')
        }}
      />
    </section>
  )
}

const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download'

function OllamaSection() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { data: savedUrl } = useQuery(queries.ollamaUrl())
  const setUrl = useSetOllamaUrl()
  const [draft, setDraft] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<KeyTestResult | 'invalid' | null>(null)
  const url = draft ?? savedUrl ?? ''

  const test = async (value: string) => {
    const parsed = ollamaUrlSchema.safeParse(value)
    if (!parsed.success) {
      setResult('invalid')
      return
    }
    setTesting(true)
    const outcome = await api.ollama.test(parsed.data)
    setTesting(false)
    setResult(outcome)
    // Keep any address the user typed; it may simply not be running yet.
    if (parsed.data !== savedUrl) {
      setUrl.mutate(parsed.data, {
        onSuccess: () => {
          setDraft(null)
          toast.success(t('ollama.saved'))
        }
      })
    } else if (outcome.ok) {
      void client.invalidateQueries({ queryKey: queries.ollamaModels().queryKey })
    }
  }

  // The saved server is checked on open so the card shows whether it is running.
  const { data: savedCheck } = useQuery({
    queryKey: ['ollama', 'test', savedUrl],
    queryFn: () => api.ollama.test(),
    enabled: savedUrl !== undefined,
    staleTime: 0
  })

  const shown = result ?? (draft === null ? (savedCheck ?? null) : null)
  if (savedUrl === undefined) return null

  return (
    <section
      className="mt-4 max-w-xl rounded-xl border border-default bg-surface px-5 py-4"
      aria-labelledby="ollama-title"
    >
      <h2 id="ollama-title" className="text-title font-semibold">
        {t('ollama.title')}
      </h2>
      <p className="mt-0.5 mb-4 text-small text-muted-foreground">{t('ollama.body')}</p>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void test(url.trim())
        }}
      >
        <Field
          label={t('ollama.url')}
          htmlFor="ollama-url"
          error={
            shown === 'invalid'
              ? t('ollama.invalidUrl')
              : shown && !shown.ok
                ? t(`errors.${shown.code}`)
                : undefined
          }
        >
          <div className="flex gap-2">
            <Input
              id="ollama-url"
              spellCheck={false}
              className="font-mono"
              value={url}
              aria-invalid={shown === 'invalid' || (shown !== null && !shown.ok)}
              onChange={(e) => {
                setDraft(e.target.value)
                setResult(null)
              }}
            />
            <Button type="submit" variant="secondary" disabled={testing || !url.trim()}>
              {testing ? t('ollama.testing') : t('ollama.test')}
            </Button>
          </div>
        </Field>
        {shown && shown !== 'invalid' && shown.ok && (
          <p className="flex items-center gap-1.5 text-small text-success">
            <CircleCheck className="size-3.5" aria-hidden />
            {shown.models.length > 0
              ? t('ollama.connected', { count: shown.models.length })
              : t('ollama.noModels')}
          </p>
        )}
        {shown && shown !== 'invalid' && !shown.ok && shown.code === 'ollama_unreachable' && (
          <a
            href={OLLAMA_DOWNLOAD_URL}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-small font-medium text-accent-foreground hover:underline"
          >
            {t('ollama.download')}
            <ArrowRight className="size-3.5" aria-hidden />
          </a>
        )}
        {url.trim() && !isLocalUrl(url.trim()) && shown !== 'invalid' && (
          <p className="flex items-center gap-1.5 text-small text-warning">
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
            {t('ollama.remote')}
          </p>
        )}
      </form>
    </section>
  )
}

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const [theme, setTheme] = useState<ThemeSource>(readThemeSource)
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    void api.getAppInfo().then(setInfo)
  }, [])

  const changeTheme = (value: ThemeSource) => {
    setTheme(value)
    setThemeSource(value)
  }

  return (
    <Page title={t('pages.settings.title')} description={t('pages.settings.description')}>
      <ClaudeSection />
      <OllamaSection />
      <ConnectionsSection />
      <section className="mt-4 max-w-xl rounded-xl border border-default bg-surface px-5 py-2">
        <h2 className="pt-3 text-title font-semibold">{t('pages.settings.appearance')}</h2>
        <div className="divide-y divide-default">
          <Row label={t('pages.settings.theme')}>
            <Segmented
              label={t('pages.settings.theme')}
              value={theme}
              onChange={changeTheme}
              options={[
                { value: 'system', label: t('pages.settings.themeSystem') },
                { value: 'light', label: t('pages.settings.themeLight') },
                { value: 'dark', label: t('pages.settings.themeDark') }
              ]}
            />
          </Row>
          <Row label={t('pages.settings.language')}>
            <Segmented
              label={t('pages.settings.language')}
              value={i18n.language as Language}
              onChange={(lng) => void i18n.changeLanguage(lng)}
              options={languages.map((l) => ({ value: l.code, label: l.label }))}
            />
          </Row>
        </div>
      </section>
      <section className="mt-4 max-w-xl rounded-xl border border-default bg-surface px-5 py-4">
        <h2 className="text-title font-semibold">{t('pages.settings.about')}</h2>
        <p className="mt-1 text-muted-foreground">
          Agentloom · {info ? t('pages.settings.version', { version: info.version }) : '…'} · MIT
        </p>
      </section>
    </Page>
  )
}
