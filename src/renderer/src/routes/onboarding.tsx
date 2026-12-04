import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AppInfo } from '@shared/ipc'
import { ClaudeKeyForm } from '@/components/claude-key-form'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import { languages } from '@/i18n'
import { api, useSetPreferences } from '@/lib/api'
import { cn } from '@/lib/utils'

/** First launch: connect Claude (or skip). */
export function OnboardingPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const setPrefs = useSetPreferences()
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    void api.getAppInfo().then(setInfo)
  }, [])

  const finish = () =>
    setPrefs.mutate(
      { onboardingDone: true },
      { onSuccess: () => void navigate({ to: '/agents', replace: true }) }
    )

  return (
    <main className="flex flex-1 flex-col items-center overflow-y-auto">
      <div className="h-11 w-full shrink-0 [-webkit-app-region:drag]" />
      <div className="my-auto flex w-full max-w-[356px] flex-col items-center py-8">
        <div className="mb-8 flex items-center gap-2.5">
          <Logo className="size-8" />
          <span className="text-title font-semibold">Agentloom</span>
        </div>
        <section className="w-full rounded-xl border border-default bg-surface p-6 shadow-sm">
          <h1 className="text-display font-semibold tracking-tight">{t('onboarding.welcome')}</h1>
          <p className="mt-1.5 mb-5 text-muted-foreground">{t('onboarding.intro')}</p>
          <ClaudeKeyForm
            onSaved={finish}
            renderSubmit={(busy, disabled) => (
              <div className="mt-1 flex items-center justify-between">
                <Button variant="ghost" onClick={finish} disabled={busy}>
                  {t('onboarding.skip')}
                </Button>
                <Button type="submit" disabled={busy || disabled}>
                  <ArrowRight />
                  {t('common.continue')}
                </Button>
              </div>
            )}
          />
          <p className="mt-4 text-center text-small text-muted-foreground">
            {t('onboarding.ollamaHint')}
          </p>
        </section>
        <footer className="mt-5 flex items-center gap-3 text-small text-muted-foreground">
          {languages.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => void i18n.changeLanguage(l.code)}
              className={cn('hover:text-primary', i18n.language === l.code && 'text-primary')}
            >
              {l.label}
            </button>
          ))}
          {info && <span>· v{info.version} · MIT</span>}
        </footer>
      </div>
    </main>
  )
}
