/**
 * Forevector: Home › Reviews opens a review where it is: its file in a tab (the tab already
 * holding it, when one does), then its thread, on its page, centred on its pin with its card open,
 * once the file's comments have arrived.
 */
import { until } from '@vueuse/core'

import { useComments } from '@/app/comments/use'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { getTabsSnapshot, switchTab } from '@/app/tabs/state'

/** How long a file just opened has for its comments to arrive. */
const THREAD_WAIT_MS = 30_000

/** Opens the thread `threadId` of the file just opened; false when it never arrived. */
export async function openReviewThread(threadId: string): Promise<boolean> {
  const comments = useComments()
  const arrived = await until(() =>
    comments.threads.value.some((thread) => thread.id === threadId)
  ).toBe(true, { timeout: THREAD_WAIT_MS })
  if (arrived) await comments.focusThread(threadId)
  return arrived
}

/** Brings forward the open tab holding the file `fileKey`; false when no tab holds it. */
export function showOpenReviewFile(fileKey: string): boolean {
  const tab = getTabsSnapshot().find(
    (entry) => entry.kind !== 'home' && taskFileKey(entry.store) === fileKey
  )
  return tab ? switchTab(tab.id) : false
}
