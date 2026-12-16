import { useLang } from '../i18n/LanguageContext'
import AssistantPanel from '../components/AssistantPanel'
import { usePageMeta } from '../lib/seo'

// /ai — سبورتا AI as a full page (owner, 2026-12-12: "make full page sporta ai"). The same conversation as the floating
// panel, laid out across the page. The page has its own title for search and the tab; it is a tool, not a landing page.
export default function AssistantPage() {
  const { t } = useLang()
  usePageMeta({ title: t.assistant.title, description: t.assistant.subtitle, path: '/ai' })
  return (
    <section className="flex w-full flex-col px-0 sm:px-4 sm:py-6">
      <h1 className="sr-only">{t.assistant.title}</h1>
      <AssistantPanel page />
    </section>
  )
}
