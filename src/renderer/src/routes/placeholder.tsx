import { useTranslation } from 'react-i18next'
import { EmptyState, Page } from '@/components/page'

export type SectionKey = 'agents' | 'flows' | 'runs' | 'triggers'

/** Empty page for sections whose features land in later branches. */
export function PlaceholderPage({ section }: { section: SectionKey }) {
  const { t } = useTranslation()
  return (
    <Page title={t(`pages.${section}.title`)} description={t(`pages.${section}.description`)}>
      <EmptyState>{t(`pages.${section}.empty`)}</EmptyState>
    </Page>
  )
}
