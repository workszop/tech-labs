// The classifier the rest of the lab passes around. Types and small helpers only, no TensorFlow code.
import type { LayersModel } from '@tensorflow/tfjs'
import type { Label, Mode, Prediction } from '../types'

export interface Classifier {
  model: LayersModel
  mode: Mode
  /** Output order of the network. Index 0 is always "good". */
  classes: Label[]
  runId: string
  name: string
  /** Copy of the weights outside the graphics card, so a lost context does not lose the model. */
  weights: { shape: number[]; data: Float32Array }[]
  /** `backendGeneration()` in which the weights of `model` were last written. */
  generation: number
}

export function toPrediction(id: string, probs: number[]): Prediction {
  let top = 0
  for (let i = 1; i < probs.length; i++) if (probs[i] > probs[top]) top = i
  return { id, probs, score: 1 - probs[0], top, confidence: probs[top] }
}

// Saved copies live under "run-..." slots. Earlier versions saved run "run-x" as "run-run-x"; both are read.
export const slotFor = (runId: string) => (runId.startsWith('run-') ? runId : `run-${runId}`)
const legacySlot = (runId: string) => `run-${runId}`
export const slotsOf = (runId: string) => [...new Set([slotFor(runId), legacySlot(runId)])]
export const runIdOf = (slot: string) => (/^run-(run|import)-/.test(slot) ? slot.slice(4) : slot)
