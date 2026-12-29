import { useEffect, useRef } from 'react'

/** Single-key shortcuts for the whole page. Browser combinations (Ctrl+R, Ctrl+1), typing and held keys are left alone. */
export function useShortcuts(handler: (key: string) => void) {
  const latest = useRef(handler); latest.current = handler
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (isShortcut(e)) latest.current(e.key.toLowerCase()) }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [])
}
export function isShortcut(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat' | 'target'>): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false
  const el = e.target as Partial<Element> | null
  return !el?.closest?.('input, select, textarea, dialog')
}
