import { useEffect, useState } from 'react'
import { evaluate, heldOut, useStore } from '../store'

/** Runs the model in use on the held-out images it has not seen yet. Returns true when that failed. */
export function useEvaluation(): boolean {
  const pending = useStore((s) => !!s.classifier && !s.training && (s.seeded || s.seedFailed) && heldOut(s).some((x) => !s.predictions.has(x.id)))
  const classifier = useStore((s) => s.classifier)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!pending) return
    setFailed(false)
    evaluate().catch((e) => { console.error(e); setFailed(true) })
  }, [pending, classifier])
  return failed
}
