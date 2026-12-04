import { startFrameNotes } from './frame-notes'
import { startLiveChurn } from './live-churn'

let users = 0
let stopShared: (() => void) | null = null

/**
 * Forevector: what the Board's tasks do in the editor while it is open: their numbers and stages on
 * the canvas (`startFrameNotes`) and their branches' churn as they are edited (`startLiveChurn`).
 * One layout can mount before the one it replaces unmounts, so they stop only when the last goes.
 */
export function startTaskEditor(): () => void {
  users += 1
  if (users === 1) {
    const stops = [startFrameNotes(), startLiveChurn()]
    stopShared = () => {
      for (const stop of stops) stop()
    }
  }
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    users -= 1
    if (users > 0) return
    stopShared?.()
    stopShared = null
  }
}
