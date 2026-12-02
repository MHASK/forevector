import { watchDebounced } from '@vueuse/core'
import { ref } from 'vue'

import { peerTransportSource } from './index'
import { peerToPeerPreferences, type PeerTransportSource } from './peer-to-peer'

/** Forevector: how long settings rest before rooms' readiness is worked out again. */
const PREFERENCES_SETTLE_MS = 300

export type LiveSharingSource = PeerTransportSource | 'test' | null

/**
 * Forevector: where live-sharing rooms would meet, for the panels that offer them: `undefined`
 * until first worked out, null when nothing is set up. `refresh` works it out again, as when a
 * panel opens, since signing in to a team server can change it.
 */
export function useLiveSharingSource() {
  const source = ref<LiveSharingSource | undefined>(undefined)
  let latest = 0

  async function refresh(): Promise<LiveSharingSource> {
    const request = ++latest
    const next = await peerTransportSource()
    if (request === latest) source.value = next
    return next
  }

  watchDebounced(peerToPeerPreferences, () => void refresh(), {
    deep: true,
    debounce: PREFERENCES_SETTLE_MS
  })

  return { source, refresh }
}
