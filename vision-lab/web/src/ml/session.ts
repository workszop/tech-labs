// Saving, loading, exporting and importing classifiers.
import * as tf from '@tensorflow/tfjs'
import { classesFor } from '../data/dataset'
import type { Mode, Label } from '../types'
import { runIdOf, type Classifier } from './classifier'
import { backendGeneration, initBackend } from './features'
import { MODEL_PREFIX } from './saved'
import { FEATURES } from './input'
import { copyWeights } from './train'

const PREFIX = `indexeddb://${MODEL_PREFIX}`
const KEY = (slot: string) => PREFIX + slot
interface Meta { mode: Mode; classes: Label[]; runId: string; name: string }

/**
 * The model as a file. The weights come from the copy in memory, not from the graphics card: after a lost
 * context reading them there gives zeros or never ends.
 */
export function artifactsOf(c: Classifier, name: string): tf.io.ModelArtifacts {
  const data = new Float32Array(c.weights.reduce((n, w) => n + w.data.length, 0))
  let at = 0
  for (const w of c.weights) { data.set(w.data, at); at += w.data.length }
  return {
    modelTopology: c.model.toJSON(null, false) as object, format: 'layers-model', generatedBy: `TensorFlow.js tfjs-layers v${tf.version_layers}`, convertedBy: null,
    userDefinedMetadata: { mode: c.mode, classes: c.classes, runId: c.runId, name } satisfies Meta,
    weightSpecs: c.model.weights.map((w, i) => ({ name: w.originalName, shape: c.weights[i].shape, dtype: 'float32' as const })), weightData: data.buffer,
  }
}
const write = async (url: string, c: Classifier, name: string) => { await tf.io.getSaveHandlers(url)[0].save!(artifactsOf(c, name)) }
export const saveClassifier = (c: Classifier, slot: string, name: string) => write(KEY(slot), c, name)

/** Accepts only a classifier head of this lab; anything else is disposed and refused. `unnamed`: run id for a model saved without one. */
export async function fromModel(model: tf.LayersModel, unnamed = `import-${Date.now().toString(36)}`): Promise<Classifier> {
  try {
    const [input] = model.inputs, [output] = model.outputs
    const n = output?.shape.at(-1)
    if (model.inputs.length !== 1 || input.shape.length !== 2 || input.shape[1] !== FEATURES) throw new Error(`expected ${FEATURES} input features`)
    const mode = (['basic', 'advanced'] as const).find((m) => classesFor(m).length === n)
    if (model.outputs.length !== 1 || output.shape.length !== 2 || !mode) throw new Error('expected 2 or 7 output classes')
    const classes = classesFor(mode), meta = (model.getUserDefinedMetadata() ?? {}) as Partial<Meta>
    // the output order is fixed: predictions are read by position
    if (meta.classes !== undefined && JSON.stringify(meta.classes) !== JSON.stringify(classes)) throw new Error('unknown class order')
    const weights = await copyWeights(model)
    if (weights.some((w) => !w.data.every(Number.isFinite))) throw new Error('weights are not numbers')
    return {
      model, mode, classes, weights, generation: backendGeneration(),
      runId: typeof meta.runId === 'string' && meta.runId ? meta.runId : unnamed,
      name: typeof meta.name === 'string' ? meta.name.slice(0, 80) : '',
    }
  } catch (e) { model.dispose(); throw e }
}

/** The model of this run, or null when the slot is empty or holds the model of another run. A damaged model throws. */
export async function loadClassifier(slot: string, runId = runIdOf(slot)): Promise<Classifier | null> {
  await initBackend()
  if (!(KEY(slot) in await tf.io.listModels())) return null
  const c = await fromModel(await tf.loadLayersModel(KEY(slot)), runId)
  if (c.runId === runId) return c
  c.model.dispose()
  return null
}
export async function listSaved(): Promise<{ slot: string; runId: string; date: Date }[]> {
  return Object.entries(await tf.io.listModels()).filter(([k]) => k.startsWith(KEY('run-')))
    .map(([k, v]) => { const slot = k.slice(PREFIX.length); return { slot, runId: runIdOf(slot), date: new Date(v.dateSaved) } })
}
/** Downloads model.json + weights.bin (the classifier head; it expects MobileNet features as input). */
export async function exportClassifier(c: Classifier, name: string) { await write(`downloads://${name}`, c, name) }
export async function importClassifier(files: File[]): Promise<Classifier> {
  const json = files.find((f) => f.name.endsWith('.json')), bin = files.filter((f) => !f.name.endsWith('.json'))
  if (!json) throw new Error('model.json missing')
  await initBackend()
  return fromModel(await tf.loadLayersModel(tf.io.browserFiles([json, ...bin])))
}
