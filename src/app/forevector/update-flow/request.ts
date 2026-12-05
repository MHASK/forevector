/**
 * Check for Updates…, from the macOS application menu, Help, the command palette, and
 * a server that needs a newer editor. The update toasts answer it (`use.ts`); they load only in a
 * desktop build that updates itself, so the web app never loads the updater for this.
 */
import { canSelfUpdate } from '@/app/tauri/capabilities'

let answer: (() => void) | null = null
/** A request made before the toasts loaded, answered as soon as they do. */
let waiting = false

/** Asks for a check the person sees through: checking, then the answer. */
export function requestUpdateCheck(): void {
  if (!canSelfUpdate()) return
  if (answer) answer()
  else waiting = true
}

/** Answers requests with `handler` until the returned function is called. */
export function answerUpdateChecks(handler: () => void): () => void {
  answer = handler
  if (waiting) {
    waiting = false
    handler()
  }
  return () => {
    if (answer === handler) answer = null
  }
}

/** Lets tests start from no request and no answer. */
export function resetUpdateCheckRequestsForTests(): void {
  answer = null
  waiting = false
}
