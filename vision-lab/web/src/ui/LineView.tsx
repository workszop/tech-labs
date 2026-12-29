import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Decision, LineParams, LineScene, Outcome } from '../render/line'
import { useT } from '../i18n'

export interface LineHandle { decide(id: number, d: Decision): void; giveUp(): void }

/** A graphics context lost again this soon means that rebuilding the scene does not help. */
const STABLE_MS = 15000

/** Mounts the 3D production line. Without `onCapture` the line only runs as an animation. */
export const LineView = forwardRef<LineHandle, { params: LineParams; onCapture?: (image: HTMLCanvasElement, id: number) => void; onOutcome?: (o: Outcome) => void; label: string }>(
  function LineView({ params, onCapture, onOutcome, label }, ref) {
    const t = useT()
    const host = useRef<HTMLDivElement>(null)
    const scene = useRef<LineScene | null>(null)
    const now = useRef({ params, onCapture, onOutcome }); now.current = { params, onCapture, onOutcome }
    const [status, setStatus] = useState<'loading' | 'on' | 'failed' | 'notDownloaded'>('loading')
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
      let alive = true, s: LineScene | null = null
      const startedAt = performance.now()
      setStatus('loading')
      // every scene gets its own canvas: one that has lost its context cannot be used again
      const canvas = document.createElement('canvas')
      canvas.className = 'line-canvas'
      canvas.setAttribute('role', 'img')
      const stop = () => { s?.dispose(); s = null; scene.current = null; canvas.remove() }
      let downloaded = false
      import('../render/line').then(({ LineScene }) => {
        downloaded = true
        if (!alive) return
        host.current!.append(canvas)
        s = new LineScene(canvas, now.current.params)
        s.onOutcome = (o) => now.current.onOutcome?.(o)
        s.onCapture = now.current.onCapture ? (img, id) => now.current.onCapture?.(img, id) : null
        s.onLost = () => { stop(); if (performance.now() - startedAt > STABLE_MS) setAttempt((a) => a + 1); else setStatus('failed') }
        scene.current = s
        setStatus('on')
      }).catch((e) => { console.error('3D line not started', e); stop(); if (alive) setStatus(downloaded ? 'failed' : 'notDownloaded') })
      return () => { alive = false; stop() }
    }, [attempt])

    const inspecting = onCapture !== undefined
    useEffect(() => { if (scene.current) scene.current.onCapture = inspecting ? (img, id) => now.current.onCapture?.(img, id) : null }, [inspecting])
    useEffect(() => { scene.current?.set(params) }, [params])
    useEffect(() => { host.current?.querySelector('canvas')?.setAttribute('aria-label', label) }, [label, status])
    useImperativeHandle(ref, () => ({ decide: (id, d) => scene.current?.decide(id, d), giveUp: () => scene.current?.giveUp() }), [])
    return (
      <div ref={host} className="line-host">
        {status === 'loading' && <p className="line-msg" role="status">{t.line.loading}</p>}
        {(status === 'failed' || status === 'notDownloaded') && <div className="line-msg" role="alert"><p>{status === 'failed' ? t.line.failed : t.line.notDownloaded}</p><button className="btn" onClick={() => setAttempt((a) => a + 1)}>{t.line.restart}</button></div>}
      </div>
    )
  })
