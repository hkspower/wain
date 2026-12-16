import { createContext, useContext, useEffect, useState } from 'react'

// The SHOP is DARK ONLY (owner, 2026-12-12: "use dark mode as main mode, remove light mode"). There is no toggle and no
// saved choice; data-theme="dark" is set on <html> (boot.js sets it before the first paint). useTheme() is kept so
// existing readers (BrandPlate, the header) still get the one value.
//
// /BACKENDS IS NOT THE SHOP. boot.js says so in as many words — "/backends keeps its own rule (its dark theme follows
// the device)" — and this effect used to overwrite that a moment later, on every page, so the admin was dark whatever
// the device said and whatever the owner had stored. Measured on 2026-12-16: with prefers-color-scheme light AND
// sporta_theme="light" saved, the admin still rendered data-theme="dark". That also quietly undid the rule that the
// Payments screen shows its light appearance in every dark state (CLAUDE.md, owner 2026-11-03), since there was no
// light state left to show. The admin's own value is left exactly as boot.js worked it out.
const ThemeContext = createContext(null)
const THEME = 'dark'
const isAdmin = () => typeof location !== 'undefined' && /^\/backends(?:\/|$)/.test(location.pathname)

export function ThemeProvider({ children }) {
  useEffect(() => {
    if (isAdmin()) return
    document.documentElement.dataset.theme = THEME
    document.documentElement.style.colorScheme = THEME
  }, [])

  // On /backends the value is whatever boot.js decided, read once here so a component that asks gets the truth rather
  // than a constant. The shop has no reader that can see anything but 'dark'.
  const theme = typeof document !== 'undefined' && isAdmin()
    ? (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
    : THEME

  return <ThemeContext.Provider value={{ theme }}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
