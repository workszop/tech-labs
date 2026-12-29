import { useState } from 'react'
import { Languages } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { LANGS, useLang, useT, type Lang } from '@/i18n'
import { setLang } from '@/state/actions'
import { getState } from '@/state/store'

/** PL / EN switch. A switch starts a new conversation, so it asks first when there is one to lose. */
export function LangSwitch() {
  const lang = useLang()
  const t = useT().shell.langSwitch
  const [asked, setAsked] = useState<Lang | null>(null)
  const request = (l: Lang) => {
    const s = getState()
    if (l !== lang && (s.conversation.length > 0 || s.currentRun)) setAsked(l)
    else setLang(l)
  }
  return (
    <>
      <div role="group" aria-label={t.label} className="flex shrink-0 items-center gap-0.5 rounded-full bg-subtle p-[3px]" data-testid="lang-switch">
        {LANGS.map((l) => (
          <button
            key={l}
            onClick={() => request(l)}
            aria-pressed={l === lang}
            lang={l}
            className={cn('cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-semibold uppercase tracking-wide transition-colors', l === lang ? 'bg-primary text-primary-foreground' : 'text-[var(--ink-2)] hover:bg-muted hover:text-foreground')}
          >
            {l}
          </button>
        ))}
      </div>
      <Dialog open={asked !== null} onOpenChange={(o) => !o && setAsked(null)}>
        <DialogContent data-testid="lang-confirm">
          <DialogHeader>
            <DialogTitle>{t.confirmTitle}</DialogTitle>
            <DialogDescription>{t.confirmBody}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2 border-t border-dashed px-5 py-3">
            <Button variant="outline" onClick={() => setAsked(null)}>{t.cancel}</Button>
            <Button
              onClick={() => {
                const l = asked
                setAsked(null)
                if (l) setLang(l)
              }}
              data-testid="confirm-lang"
            >
              <Languages /> {t.confirm}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
