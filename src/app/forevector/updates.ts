/**
 * A new version of the web app never opens a toast on its own. Its service worker
 * only leaves word here, which the main menu and Home's status line show as one quiet line;
 * choosing it takes the update the way the person would have from the menu. The desktop app's
 * new versions come through the update toasts instead (`update-flow`).
 */
import { shallowRef } from 'vue'

import { messageStores } from '@onnich/vue/i18n'

/** A version waiting for the person: what the line says, and what choosing it does. */
export interface UpdateReady {
  label: string
  take: () => void
}

/** The version waiting, or null while the app is current. */
export const updateReady = shallowRef<UpdateReady | null>(null)

/** Takes the version waiting, as choosing the line does. */
export function takeUpdate(): void {
  updateReady.value?.take()
}

/**
 * The web app's offer (`offerWebUpdate`), in place of its toast: Reload becomes the line. It is
 * offered again each time the page is shown, so it only replaces what it said.
 */
export function showWebUpdateReady(take: () => void): void {
  updateReady.value = { label: messageStores.updates.get().webUpdateReady, take }
}

/** Lets tests start with no line. */
export function resetUpdateReadyForTests(): void {
  updateReady.value = null
}
