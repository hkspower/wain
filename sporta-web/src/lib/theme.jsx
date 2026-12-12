import { createContext, useContext, useEffect, useState } from 'react'

// The shop is DARK ONLY (owner, 2026-12-12: "use dark mode as main mode, remove light mode"). There is no toggle and no
// saved choice; data-theme="dark" is set on <html> (boot.js sets it before the first paint). useTheme() is kept so
// existing readers (BrandPlate, the header) still get the one value.
const ThemeContext = createContext(null)
const THEME = 'dark'

export function ThemeProvider({ children }) {
  useEffect(() => {
    document.documentElement.dataset.theme = THEME
    document.documentElement.style.colorScheme = THEME
  }, [])

  return <ThemeContext.Provider value={{ theme: THEME }}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
