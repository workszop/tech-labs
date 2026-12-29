// Pretrained MobileNet as a frozen feature extractor. Every image becomes 1024 numbers
// (average and maximum of the last convolutional feature map); only the small classifier
// trained in train.ts learns from the student's data.
import * as tf from '@tensorflow/tfjs'
import { rng } from '../rng'
import { cacheClock, cachedFeatures, loadCache, storeFeatures } from './cache'
import { augment, FEATURES, SIZE } from './input'

const MODEL_URL = `${import.meta.env.BASE_URL}models/mobilenet_v1_0.50_224/model.json`

// ---------- backend and recovery from a lost graphics context ----------
let ready: Promise<string> | null = null
let toCpu: Promise<void> | null = null
let base: Promise<tf.LayersModel> | null = null
let generation = 0
let onFallback: (() => void) | null = null
interface Gpu { lost(): boolean; signal: Promise<never> }
let gpu: Gpu | null = null

/** Changes when the backend was replaced: tensors made before that are gone. */
export const backendGeneration = () => generation
export const backendName = () => tf.getBackend() ?? ''
/** Called once when the graphics card dropped the page and the calculations moved to the CPU. */
export const onBackendFallback = (f: () => void) => { onFallback = f }

/** WebGL (GPU) when the browser offers it, otherwise the slower pure-JavaScript CPU backend. */
export function initBackend(): Promise<string> {
  return (ready ??= (async () => {
    try { await tf.setBackend('webgl'); await tf.ready() } catch { /* fall through */ }
    if (tf.getBackend() !== 'webgl') { await tf.setBackend('cpu'); await tf.ready() } else watchGpu()
    return tf.getBackend()
  })())
}
function watchGpu() {
  const gl = (tf.backend() as unknown as { gpgpu: { gl: WebGLRenderingContext } }).gpgpu.gl
  let lost = false
  const signal = new Promise<never>((_, reject) => {
    gl.canvas.addEventListener('webglcontextlost', () => { lost = true; reject(new Error('graphics context lost')) })
  })
  signal.catch(() => undefined)
  gpu = { lost: () => lost || gl.isContextLost(), signal }
}
function switchToCpu(): Promise<void> {
  return (toCpu ??= (async () => {
    gpu = null; base = null; generation++
    await tf.setBackend('cpu'); await tf.ready()
    onFallback?.()
  })())
}

/**
 * Runs a calculation. After a lost graphics context WebGL returns zeros or never answers, so the
 * result is thrown away, the CPU takes over and the calculation runs once more.
 */
export async function withRecovery<T>(run: () => Promise<T>): Promise<T> {
  await initBackend()
  const g = gpu
  if (!g) { await toCpu; return run() }
  if (!g.lost()) {
    try {
      const r = await Promise.race([run(), g.signal])
      if (!g.lost()) return r
    } catch (e) { if (!g.lost()) throw e }
  }
  await switchToCpu()
  return run()
}

function loadBase(): Promise<tf.LayersModel> {
  if (!base) {
    const p = (async () => {
      const full = await tf.loadLayersModel(MODEL_URL)
      const m = tf.model({ inputs: full.inputs, outputs: full.getLayer('conv_pw_13_relu').output as tf.SymbolicTensor })
      tf.tidy(() => { (m.predict(tf.zeros([1, SIZE, SIZE, 3])) as tf.Tensor).dataSync() }) // compile shaders once
      return m
    })()
    base = p
    p.catch(() => { if (base === p) base = null })
  }
  return base
}
export const warmUp = () => withRecovery(async () => { await loadBase() })

/** Feature vectors for a batch of 224 x 224 canvases. */
export const embed = (canvases: HTMLCanvasElement[]): Promise<Float32Array[]> => withRecovery(async () => {
  const m = await loadBase()
  const out = tf.tidy(() => {
    const batch = tf.stack(canvases.map((c) => tf.browser.fromPixels(c))).toFloat().div(127.5).sub(1)
    const f = m.predict(batch) as tf.Tensor4D
    return tf.concat([f.mean([1, 2]), f.max([1, 2])], 1)
  })
  try {
    const data = (await out.data()) as Float32Array
    return canvases.map((_, i) => data.slice(i * FEATURES, (i + 1) * FEATURES))
  } finally { out.dispose() }
})

export interface Loadable { id: string; load(): Promise<HTMLCanvasElement> }
type OnProgress = (done: number, total: number) => void
const never = () => false

/**
 * Features of the given images, computed in small batches so the page stays responsive.
 * When `shouldStop` turns true the rest is skipped and the map is incomplete.
 */
export async function featuresFor(items: Loadable[], onProgress?: OnProgress, shouldStop: () => boolean = never): Promise<Map<string, Float32Array>> {
  await loadCache()
  const out = new Map<string, Float32Array>()
  const missing = items.filter((s) => { const f = cachedFeatures(s.id); if (f) out.set(s.id, f); return !f })
  const B = 16
  for (let i = 0; i < missing.length && !shouldStop(); i += B) {
    const part = missing.slice(i, i + B), startedAt = cacheClock()
    const f = await embed(await Promise.all(part.map((s) => s.load())))
    part.forEach((s, j) => out.set(s.id, f[j]))
    storeFeatures(part.map((s, j) => [s.id, f[j]]), startedAt)
    onProgress?.(Math.min(missing.length, i + B), missing.length)
    await tf.nextFrame()
  }
  return out
}

/** Features of augmented copies (never cached: they are different on every training run). */
export async function augmentedFeatures(items: Loadable[], copies: number, seed: number, onProgress?: OnProgress, shouldStop: () => boolean = never): Promise<Float32Array[][]> {
  const r = rng(seed), out: Float32Array[][] = items.map(() => [])
  const B = 16, jobs = items.flatMap((s, i) => Array.from({ length: copies }, () => ({ s, i })))
  for (let k = 0; k < jobs.length && !shouldStop(); k += B) {
    const part = jobs.slice(k, k + B)
    const f = await embed(await Promise.all(part.map(async (j) => augment(await j.s.load(), r))))
    part.forEach((j, q) => out[j.i].push(f[q]))
    onProgress?.(Math.min(jobs.length, k + B), jobs.length)
    await tf.nextFrame()
  }
  return out
}
