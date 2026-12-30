import { Component } from 'react'
import { translations } from '../i18n/translations'

// A page that fails to open (a lazy chunk that will not load after a deploy, or a render error) shows this screen
// inside the shop's own chrome, instead of an empty page. It is keyed by the path in App.jsx, so the next
// navigation starts clean. Class components cannot read the language context, so it follows <html lang> the way
// the rest of the boot code does; the words come from the same translations as every other screen.
export default class SiteErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    // The recovery view is a successful paint too. Keep the boot watchdog
    // from covering it when the app failed before Mounted could commit.
    window.__SPORTA_MOUNTED = true
  }

  render() {
    if (!this.state.failed) return this.props.children
    const lang = document.documentElement.lang === 'en' ? 'en' : 'ar'
    const t = translations[lang].err
    return (
      <section role="alert" className="mx-auto flex max-w-xl flex-col items-center gap-5 px-6 py-28 text-center">
        <p className="font-display text-5xl font-black text-brand-dark" aria-hidden="true">!</p>
        <h1 className="text-2xl font-extrabold text-slate-900">{t.title}</h1>
        <p className="text-slate-500">{t.sub}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => window.location.reload()} className="btn btn-primary">{t.reload}</button>
          <a href="/" className="btn btn-ghost text-brand-dark">{t.home}</a>
          <a href="/shop" className="btn btn-ghost text-brand-dark">{t.shop}</a>
        </div>
      </section>
    )
  }
}
