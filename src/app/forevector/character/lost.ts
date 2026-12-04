import { shallowRef } from 'vue'

import { createHomeTab } from '@/app/tabs'

/**
 * Forevector: a link that leads nowhere, such as a room or share link that is broken or expired.
 * Home shows the lost page in place of its files, saying why, until the person goes on to them.
 */
export const lostLink = shallowRef<string | null>(null)

/** Shows Home with the lost page, saying `reason`. */
export function showLostLink(reason: string): void {
  lostLink.value = reason
  createHomeTab()
}

export function dismissLostLink(): void {
  lostLink.value = null
}
