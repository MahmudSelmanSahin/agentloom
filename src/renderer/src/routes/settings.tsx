import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppInfo, ThemeSource } from '@shared/ipc'
import { Page } from '@/components/page'
import { Segmented } from '@/components/ui/segmented'
import { languages, type Language } from '@/i18n'
import { readThemeSource, setThemeSource } from '@/lib/theme'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="font-medium">{label}</span>
      {children}
    </div>
  )
}

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const [theme, setTheme] = useState<ThemeSource>(readThemeSource)
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    void window.agentloom?.getAppInfo().then(setInfo)
  }, [])

  const changeTheme = (value: ThemeSource) => {
    setTheme(value)
    setThemeSource(value)
  }

  return (
    <Page title={t('pages.settings.title')} description={t('pages.settings.description')}>
      <section className="max-w-xl rounded-xl border border-default bg-surface px-5 py-2">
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
