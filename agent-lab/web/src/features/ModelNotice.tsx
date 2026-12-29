/** One permanent line on what answers here: the offline demo or a real model. Nothing while that is not known. */
import { FlaskConical, Info } from 'lucide-react'
import { useT } from '@/i18n'
import { useProvider } from '@/state/store'
import { cn } from '@/lib/utils'

export function ModelNotice() {
  const provider = useProvider()
  const tx = useT().shell.modelNotice
  if (!provider) return null
  const demo = provider === 'mock'
  const Icon = demo ? FlaskConical : Info
  return (
    <div role="note" className={cn('flex shrink-0 items-start gap-2 border-b px-3 py-1.5 text-[12.5px] leading-snug', demo ? 'edu-block bg-primary text-primary-foreground' : 'bg-subtle text-[var(--ink-2)]')} data-testid="model-notice" data-provider={provider}>
      <Icon aria-hidden="true" className="mt-px size-4 shrink-0" />
      <p className="min-w-0">{demo ? <><strong>{tx.demoTitle}</strong> {tx.demo}</> : tx.real}</p>
    </div>
  )
}
