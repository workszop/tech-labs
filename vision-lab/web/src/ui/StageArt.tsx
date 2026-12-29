import './stage-art.css'
import type { StageId } from '../store'

const ART = import.meta.glob<string>('../assets/stage-*.webp', { eager: true, query: '?url', import: 'default' })

/** The comic character of this lab, doing what the stage is about. Decorative: the heading next to it says the same. */
export function StageArt({ stage }: { stage: StageId }) {
  return <img className="stage-art" src={ART[`../assets/stage-${stage}.webp`]} alt="" width={360} height={360} />
}
