import { useEffect, useState } from 'react'

const KEY = 'paisaa:theme'
const mql = () => window.matchMedia('(prefers-color-scheme: dark)')

/** Stored choice wins; absent, we follow the OS. */
function resolve() {
  const saved = localStorage.getItem(KEY)
  if (saved === 'light' || saved === 'dark') return saved
  return mql().matches ? 'dark' : 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState(resolve)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // Track the OS only while the user hasn't pinned a preference.
  useEffect(() => {
    const m = mql()
    const onChange = e => {
      if (!localStorage.getItem(KEY)) setTheme(e.matches ? 'dark' : 'light')
    }
    m.addEventListener('change', onChange)
    return () => m.removeEventListener('change', onChange)
  }, [])

  const choose = next => {
    localStorage.setItem(KEY, next)
    setTheme(next)
  }

  return { theme, choose, toggle: () => choose(theme === 'dark' ? 'light' : 'dark') }
}
