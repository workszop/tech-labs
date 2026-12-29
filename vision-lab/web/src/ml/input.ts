// Turning pictures into the 224 x 224 input of the network. No TensorFlow here, so the rest of
// the lab can use it without downloading the machine-learning library.
import type { Rng } from '../rng'

export const SIZE = 224
export const FEATURES = 1024

type Drawable = HTMLImageElement | HTMLCanvasElement | ImageBitmap

/** Fits any picture into the 224 x 224 model input without distorting it; the border takes the corner colour. */
export function toInput(src: Drawable): HTMLCanvasElement {
  const w = 'naturalWidth' in src ? src.naturalWidth : src.width, h = 'naturalHeight' in src ? src.naturalHeight : src.height
  if (src instanceof HTMLCanvasElement && w === SIZE && h === SIZE) return src
  const c = document.createElement('canvas'); c.width = c.height = SIZE
  const x = c.getContext('2d', { willReadFrequently: true })!
  const s = SIZE / Math.max(w, h), dw = w * s, dh = h * s
  x.drawImage(src, 0, 0, 2, 2, 0, 0, SIZE, SIZE) // stretch the corner pixels over the frame
  x.drawImage(src, (SIZE - dw) / 2, (SIZE - dh) / 2, dw, dh)
  return c
}

/** Data augmentation: a slightly shifted, scaled, rotated, brighter or darker copy of a training image. */
export function augment(src: HTMLCanvasElement, r: Rng): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = SIZE
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(src, 0, 0, 2, 2, 0, 0, SIZE, SIZE)
  x.translate(SIZE / 2 + r.range(-10, 10), SIZE / 2 + r.range(-10, 10))
  x.rotate(r.range(-0.07, 0.07)); const k = r.range(0.92, 1.1); x.scale(k, k)
  x.drawImage(src, -SIZE / 2, -SIZE / 2)
  x.setTransform(1, 0, 0, 1, 0, 0)
  const d = x.getImageData(0, 0, SIZE, SIZE), gain = r.range(0.72, 1.3), contrast = r.range(0.85, 1.2)
  for (let i = 0; i < d.data.length; i += 4) for (let j = 0; j < 3; j++) d.data[i + j] = Math.max(0, Math.min(255, ((d.data[i + j] - 128) * contrast + 128) * gain))
  x.putImageData(d, 0, 0)
  return c
}
