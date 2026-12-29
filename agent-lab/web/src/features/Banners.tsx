/** Messages above the panels: blocked storage, newer company data, the lab open in a second tab. */
import { useState } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n'
import { refreshCompanyData } from '@/state/actions'
import { useStore } from '@/state/store'
import { Alert } from './common'

export function Banners() {
  const storage = useStore((s) => s.storage)
  const seedOutdated = useStore((s) => s.seedOutdated)
  const otherTab = useStore((s) => s.otherTab)
  const tx = useT().shell
  const [hidden, setHidden] = useState({ seed: false, tab: false })
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const update = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await refreshCompanyData()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const hide = (what: keyof typeof hidden) => (
    <button type="button" onClick={() => setHidden((h) => ({ ...h, [what]: true }))} className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-black/10" aria-label={tx.banners.dismiss} title={tx.banners.dismiss}>
      <X className="size-4" aria-hidden="true" />
    </button>
  )
  const showSeed = seedOutdated && !hidden.seed
  const showTab = otherTab && !hidden.tab
  if (storage !== 'unavailable' && !showSeed && !showTab) return null
  return (
    <div className="shrink-0 space-y-2 border-b bg-card px-3 py-2">
      {storage === 'unavailable' && (
        <div data-testid="storage-unavailable">
          <Alert tone="danger" title={tx.storage.unavailable}>{tx.storage.hint}</Alert>
        </div>
      )}
      {showTab && (
        <div data-testid="other-tab">
          <Alert tone="warn" title={tx.banners.otherTabTitle} action={hide('tab')}>{tx.banners.otherTabBody}</Alert>
        </div>
      )}
      {showSeed && (
        <div data-testid="seed-outdated">
          <Alert tone="doc" title={tx.banners.seedTitle} action={hide('seed')}>
            {tx.banners.seedBody}
            {failed && <p role="alert" className="mt-1 font-semibold">{tx.banners.seedFailed}</p>}
            <div className="mt-2">
              <Button size="xs" onClick={() => void update()} disabled={busy} data-testid="seed-update">
                {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} {tx.banners.seedAction}
              </Button>
            </div>
          </Alert>
        </div>
      )}
    </div>
  )
}
