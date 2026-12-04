import { createGlobalState, useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'
import { randomIndex } from '@open-pencil/std/random'

import { generateGuestName } from '@/app/collab/guest-name'
import { PEER_COLORS } from '@/constants'

export const COLLAB_NAME_STORAGE_KEY = 'op-collab-name'
/** Forevector: the palette index of this device's colour, drawn once and kept. */
export const COLLAB_COLOR_STORAGE_KEY = 'forevector:collab:color'

/**
 * Who this person is in every room: one name for the whole app, kept across sessions, and one
 * color, kept too (Forevector: teammates learn who is who by it). Until they set a name they join
 * as a generated one, such as "Teal Fox", so a room opens without asking first.
 */
export const useCollabIdentity = createGlobalState(() => {
  const storedName = useLocalStorage(COLLAB_NAME_STORAGE_KEY, '')
  const guestName = generateGuestName()
  const storedColor = useLocalStorage(COLLAB_COLOR_STORAGE_KEY, -1)
  if (
    !Number.isInteger(storedColor.value) ||
    storedColor.value < 0 ||
    storedColor.value >= PEER_COLORS.length
  ) {
    storedColor.value = randomIndex(PEER_COLORS.length)
  }
  const color: Color = PEER_COLORS[storedColor.value] ?? PEER_COLORS[0]
  const name = computed(() => storedName.value.trim() || guestName)
  const hasChosenName = computed(() => storedName.value.trim().length > 0)

  function setName(next: string) {
    storedName.value = next.trim()
  }

  return { name, color, hasChosenName, setName }
})
