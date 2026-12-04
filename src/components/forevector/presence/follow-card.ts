import { shallowRef } from 'vue'

import type { FollowTarget } from '@/app/presence/types'

/**
 * Forevector: the hover cards of a row of faces, one open at a time. Following from a card,
 * by its face or by a Follow in it, closes the card, as the measured references do, so Escape
 * then reaches the follow frame and stops following rather than closing the card. A card that
 * closes late, after the pointer moved on to another face, leaves that face's card open.
 */
export function useFollowCard<Key>(follow: (target: FollowTarget | null) => void) {
  const openKey = shallowRef<Key | null>(null)
  return {
    isOpen: (key: Key) => openKey.value === key,
    setOpen(key: Key, open: boolean) {
      if (open) openKey.value = key
      else if (openKey.value === key) openKey.value = null
    },
    follow(target: FollowTarget | null) {
      openKey.value = null
      follow(target)
    }
  }
}
