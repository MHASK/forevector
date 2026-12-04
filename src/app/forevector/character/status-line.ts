import { computed, onBeforeUnmount, onMounted, type ComputedRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { isSyncedWorkStore, type WorkSyncState } from '@/app/forevector/work/store'
import { useWorkStore } from '@/app/forevector/work/use'

/**
 * Forevector: the one quiet status line at a panel's foot joins its parts with middle dots:
 * "offline · Live · 3 here". Each part comes from real state; a part with nothing to say is left out.
 */
export const STATUS_LINE_SEPARATOR = ' · '

/** How Home's Board and tasks sync, in a word or three. */
export type WorkSyncCaption = 'onlyThisDevice' | 'waiting' | 'synced'

/**
 * Where the work Home shows lives now: only on this device (signed out, or no project space has
 * reached the server or a peer), waiting while a change is on its way, or synced.
 */
export function workSyncCaption(state: WorkSyncState): WorkSyncCaption {
  const projects = state.spaces.filter((space) => space.server !== 'off')
  const reached = projects.filter(
    (space) => space.peers > 0 || (space.server !== 'unreachable' && space.server !== 'refused')
  )
  if (!reached.length) return 'onlyThisDevice'
  const moving = reached.some((space) => space.server === 'pending' || space.server === 'pulling')
  return moving ? 'waiting' : 'synced'
}

/**
 * The status line's part for work sync. While it shows, the store pulls each project space from
 * the server every minute, as Home asks.
 */
export function useWorkSyncStatus(): ComputedRef<string> {
  const messages = useMessages('work/sync')
  const store = useWorkStore()
  let stop: (() => void) | null = null
  onMounted(() => {
    if (isSyncedWorkStore(store)) stop = store.watch()
  })
  onBeforeUnmount(() => stop?.())
  return computed(() => {
    const caption = isSyncedWorkStore(store) ? workSyncCaption(store.sync.value) : 'onlyThisDevice'
    return messages.value[caption]
  })
}
