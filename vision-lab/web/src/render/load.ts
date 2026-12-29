/** Set while a batch of images is being rendered: the 3D line then draws fewer frames. */
export const batch = { running: 0 }

/** Between two frames the line leaves the images this many times as long as the last frame took. */
const SHARE = 8
/** When the next frame may be drawn. `cost` is what the last one took, in ms. */
export const nextFrameAt = (now: number, cost: number) => (batch.running ? now + cost * SHARE : 0)
