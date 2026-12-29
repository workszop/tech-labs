export type Engine = typeof import('./engine')
let engine: Promise<Engine> | null = null
/** TensorFlow.js and the code around it, downloaded on first use. A failed download can be tried again. */
export function loadEngine(): Promise<Engine> {
  if (!engine) { engine = import('./engine'); engine.catch(() => { engine = null }) }
  return engine
}
