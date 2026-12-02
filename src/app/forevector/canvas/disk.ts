import { useIntervalFn } from '@vueuse/core'

import { canWrite } from './files'
import { changedOnDisk, manifestOnDisk } from './project'
import {
  bump,
  clearSelection,
  dragging,
  localMark,
  project,
  reloadBoard,
  saveState,
  selectedBoard
} from './state'

/** How often the folder is looked at for changes made outside the editor. */
const WATCH_INTERVAL_MS = 1500

/**
 * While a folder is open, files an agent (or anything else) changes on disk show on the canvas
 * within a second or two; artboards with unsaved edits here keep them. Nothing is taken in while
 * something is dragged or saved, and a read that an edit, a drag or a save overtook is dropped:
 * otherwise the disk's older copy would put a moved thing back where it was.
 */
export function useDiskWatch() {
  const busy = () => dragging.value || saveState.value === 'saving'
  return useIntervalFn(() => {
    const current = project.value
    if (!current || !canWrite(current.source) || busy()) return
    const mark = localMark()
    void (async () => {
      const manifest = await manifestOnDisk(current)
      const changed = await changedOnDisk(current)
      const stale =
        project.value !== current || busy() || current.manifestDirty || localMark() !== mark
      if (stale) return
      if (manifest) current.manifest = manifest
      for (const board of changed) {
        current.files.set(board.name, board)
        reloadBoard(board.name)
      }
      if (!manifest && changed.length === 0) return
      if (selectedBoard.value && changed.some((board) => board.name === selectedBoard.value)) {
        clearSelection()
      }
      bump()
    })()
  }, WATCH_INTERVAL_MS)
}
