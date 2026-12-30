import { useStore } from '@/state/store'
import { FileExplorer } from '../FileExplorer'

/** The Data part (second in the parts bar, which shows names, not numbers). Students: which documents the assistant may use (a tick = membership). Tech: the files and their parameters. */
export function DataPart() {
  const view = useStore((s) => s.settings.view)
  return (
    <div className="h-full p-3">
      <div data-testid="part-data" data-view={view} className="paint-pane mx-auto h-full max-w-[54rem]">
        <FileExplorer view={view} />
      </div>
    </div>
  )
}
