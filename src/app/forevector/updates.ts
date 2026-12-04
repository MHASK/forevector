/**
 * Forevector: a new version never opens a window or a toast on its own. The launch check and the
 * web app's service worker only leave word here, which the main menu and Home's status line show
 * as one quiet line; choosing it takes the update the way the person would have from the menu.
 */
import { promiseTimeout } from '@vueuse/core'
import { shallowRef } from 'vue'

import { messageStores } from '@open-pencil/vue/i18n'

import { appPreferences } from '@/app/settings/preferences/store'
import { resolveUpdateChannel } from '@/app/shell/updater/channel'
import { STARTUP_UPDATE_CHECK_DELAY_MS } from '@/app/shell/updater/check'
import { checkUpdateChannel } from '@/app/shell/updater/feed'
import { openUpdaterWindow } from '@/app/shell/updater/window'
import { canSelfUpdate } from '@/app/tauri/capabilities'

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

let launchCheckStarted = false

/**
 * The desktop app's launch check, as `scheduleStartupUpdateCheck` runs it, except that a new
 * version leaves the line instead of opening the Software Update window. The window opens when
 * the person chooses the line, or asks with Check for Updates.
 */
export async function checkForUpdateQuietly(): Promise<void> {
  if (launchCheckStarted || !canSelfUpdate()) return
  launchCheckStarted = true
  await promiseTimeout(STARTUP_UPDATE_CHECK_DELAY_MS)
  // Read after the delay so a switch flipped during it still skips the request.
  if (!appPreferences.value.updates.checkOnStartup) return
  try {
    const update = await checkUpdateChannel(
      resolveUpdateChannel(appPreferences.value.updates.channel)
    )
    if (!update) return
    // The Software Update window checks again for its own handle; this one is released.
    await update.close()
    const messages = messageStores.updates.get()
    updateReady.value = {
      label: messages.available({ version: update.version }),
      take: () =>
        void openUpdaterWindow(messages.windowTitle).catch((error: unknown) =>
          console.warn('[Updater] Could not open the Software Update window', error)
        )
    }
  } catch (error) {
    // A launch check that fails puts nothing on screen; Check for Updates reports why.
    console.warn('[Updater] The launch check failed', error)
  }
}

/** Lets tests run the launch check more than once. */
export function resetQuietUpdateCheckForTests(): void {
  launchCheckStarted = false
  updateReady.value = null
}
