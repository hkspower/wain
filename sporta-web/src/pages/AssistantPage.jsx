import { useLang } from '../i18n/LanguageContext'
import AssistantPanel from '../components/AssistantPanel'
import { usePageMeta } from '../lib/seo'

// /ai — سبورتا AI as a full page (owner, 2026-12-12: "make full page sporta ai"; 2026-12-22: "make sporta ai full screen"). The
// same conversation as the floating panel, on the whole screen: no shop header, no menu and no footer on this page (Navbar
// leaves it alone, and AI FULL SCREEN 1222 in index.css takes the footer away). The page has its own title for search and the
// tab; it is a tool, not a landing page.
export default function AssistantPage() {
  const { t } = useLang()
  usePageMeta({ title: t.assistant.title, description: t.assistant.subtitle, path: '/ai' })
  return (
    <section className="w-full">
      <h1 className="sr-only">{t.assistant.title}</h1>
      <AssistantPanel page />
    </section>
  )
}
