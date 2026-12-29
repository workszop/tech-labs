import { useRef, useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tooltip } from '@/components/ui/tooltip'
import { resetApp } from '@/state/actions'
import { useT } from '@/i18n'
import { Alert } from './common'

/**
 * The header's "Reset": asks first, then erases this browser's work and settings so the exercise starts
 * again (see resetApp). Available with or without an access code. A failed clear stays in the dialog.
 */
export function ResetAppButton() {
  const tx = useT().shell.resetApp
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const onOpenChange = (o: boolean) => {
    if (busy) return
    setOpen(o)
    setError(null)
  }
  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      await resetApp()
      setOpen(false)
    } catch (e) {
      setError(tx.failed((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Tooltip content={tx.aria}>
        <Button variant="ghost" size="sm" className="hover:bg-muted max-md:size-8 max-md:px-0 sm:max-md:size-9 md:h-9" onClick={() => onOpenChange(true)} aria-label={tx.aria} data-testid="reset-app">
          <RotateCcw /> <span className="hidden md:inline">{tx.button}</span>
        </Button>
      </Tooltip>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          data-testid="reset-dialog"
          // Cancel takes the focus: the safe choice is the default one.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            cancelRef.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>{tx.title}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <DialogDescription className="text-sm leading-relaxed text-[var(--ink-2)]">{tx.body}</DialogDescription>
            {error && <div data-testid="reset-error"><Alert tone="danger">{error}</Alert></div>}
          </DialogBody>
          <div className="flex flex-wrap justify-end gap-2 border-t border-dashed px-5 py-3">
            <Button ref={cancelRef} variant="outline" onClick={() => onOpenChange(false)} disabled={busy} data-testid="reset-cancel">{tx.cancel}</Button>
            <Button variant="danger" onClick={() => void confirm()} disabled={busy} data-testid="reset-confirm">
              <Trash2 /> {busy ? tx.working : tx.confirm}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
