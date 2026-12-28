import { currentLocale, formatFixed } from '@web-core/utils'

export * from '@web-core/utils'

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${formatFixed(bytes / 1024, 1)} KB`
  return `${formatFixed(bytes / 1024 / 1024, 2)} MB`
}

/** Date and time in the current language. */
export function formatDateTime(value: string | number | Date): string {
  return new Date(value).toLocaleString(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' })
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`
}
