/**
 * The update flow on the desktop's updater: the channel's feed through
 * `check_for_update` (`desktop/src/updates.rs`), the plugin's download and install, Quit's
 * approval of the open documents, and the process plugin's relaunch.
 */
import { relaunch } from '@tauri-apps/plugin-process'
import type { Update } from '@tauri-apps/plugin-updater'
import { useLocalStorage } from '@vueuse/core'

import { confirmAppExit } from '@/app/document/close/exit'
import { appPreferences } from '@/app/settings/preferences/store'
import { resolveUpdateChannel } from '@/app/shell/updater/channel'
import { checkUpdateChannel } from '@/app/shell/updater/feed'
import type { DownloadProgress } from '@/app/shell/updater/progress'

import type { FoundRelease, UpdateFlowBackend } from './flow'
import { UPDATE_LAST_CHECK_KEY, UPDATE_SNOOZE_KEY, type FlowStorage } from './storage'

function foundRelease(update: Update): FoundRelease {
  return {
    version: update.version,
    notes: update.body?.trim() ?? '',
    async download(onProgress) {
      const progress: DownloadProgress = { downloaded: 0 }
      await update.download((event) => {
        if (event.event === 'Started') progress.total = event.data.contentLength
        else if (event.event === 'Progress') progress.downloaded += event.data.chunkLength
        else return
        onProgress({ ...progress })
      })
    },
    install: () => update.install(),
    close: () => update.close()
  }
}

/** The flow's two remembered values, kept for good: the flow outlives the window that made it. */
const remembered = new Map(
  [UPDATE_LAST_CHECK_KEY, UPDATE_SNOOZE_KEY].map((key) => [
    key,
    useLocalStorage(key, '', { writeDefaults: false })
  ])
)

const rememberedStorage: FlowStorage = {
  getItem: (key) => remembered.get(key)?.value || null,
  setItem: (key, value) => {
    const item = remembered.get(key)
    if (item) item.value = value
  }
}

export function createTauriUpdateFlowBackend(): UpdateFlowBackend {
  return {
    async check() {
      const update = await checkUpdateChannel(
        resolveUpdateChannel(appPreferences.value.updates.channel)
      )
      return update ? foundRelease(update) : null
    },
    confirmRestart: confirmAppExit,
    relaunch: () => relaunch(),
    storage: rememberedStorage,
    now: () => Date.now()
  }
}
