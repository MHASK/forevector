/**
 * Forevector: reading a whole document waits for a moment the browser has nothing else to do, so
 * editing never stutters for "Used in" or Impacts on me.
 */

/** The longest a read waits for the browser to be idle before it runs anyway. */
export const IDLE_READ_DEADLINE_MS = 2000
/** Where the browser cannot say when it is idle, how long a read waits instead. */
const IDLE_FALLBACK_MS = 200

/** Runs `read` when the browser next has a moment; returns what cancels it. */
export function whenIdle(read: () => void, deadline = IDLE_READ_DEADLINE_MS): () => void {
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(read, { timeout: deadline })
    return () => cancelIdleCallback(handle)
  }
  const handle = setTimeout(read, IDLE_FALLBACK_MS)
  return () => clearTimeout(handle)
}
