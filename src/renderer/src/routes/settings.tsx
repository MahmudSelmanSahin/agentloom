import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AppInfo, ThemeSource } from '@shared/ipc'
import { ClaudeKeyForm } from '@/components/claude-key-form'
import { Page } from '@/components/page'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Select } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { languages, type Language } from '@/i18n'
import { api, queries, useClearKey, useSetPreferences } from '@/lib/api'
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
