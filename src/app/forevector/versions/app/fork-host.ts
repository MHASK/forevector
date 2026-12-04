/**
 * Forevector: what the auto-branch (`auto.ts`) reads and does in the app: the room a tab is in,
 * where a shared file edits main live and nothing branches, and for a file edited alone, saving a
 * stored main's branch beside it, reading main where it lives, and keeping a draft main in Drafts.
 */
import { readFile as tauriRead } from '@tauri-apps/plugin-fs'

import { isCloudBinding } from '@/app/cloud/integration'
import { roomForStore } from '@/app/collab/rooms'
import { recoverySessionId } from '@/app/document/recovery/session'
import { getRecoveryStore } from '@/app/document/recovery/store'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { storageLocationOf } from '@/app/integrations/storage/location'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { isTauri } from '@/app/tauri/env'

import type { ForkHost, MainAtEdit } from './auto'

/** How long a draft's copy is checked again after it was put back, while its tab lets go of it. */
const DRAFT_RECHECK_MS = 2000

async function readMain(main: MainAtEdit): Promise<Uint8Array> {
  if (main.path && isTauri()) return tauriRead(main.path)
  if (main.handle) return new Uint8Array(await (await main.handle.getFile()).arrayBuffer())
  if (main.binding) {
    const bytes = await getLocalCanvasStore().readFig(main.binding.documentId)
    if (bytes) return bytes
  }
  if (!main.binding) {
    const copy = await getRecoveryStore().read(main.recoveryId)
    if (copy) return copy.figBytes
  }
  throw new Error('Main cannot be read where it is kept')
}

export const appForkHost: ForkHost = {
  roomOf(store) {
    const session = roomForStore(store)
    return session ? { id: session.roomId, cloud: isCloudBinding(store.getStorageBinding()) } : null
  },

  async storeBranch(store, main) {
    if (!main.binding) throw new Error('Main is not stored')
    const place = storageLocationOf(main.binding)
    if (!(await store.saveFigFileToStorage(place))) {
      throw new Error('The branch’s document could not be saved')
    }
    return { docKey: taskFileKey(store), docPlace: place }
  },

  readMain,

  keepDraft(main) {
    const recovery = getRecoveryStore()
    // Read now, before the tab lets go of the copy, which removes it.
    const cover = recovery.readCover(main.recoveryId).catch(() => null)
    const put = async (bytes: Uint8Array) => {
      await recovery.write({
        id: main.recoveryId,
        sessionId: recoverySessionId,
        documentName: main.name,
        figBytes: bytes,
        cover: await cover
      })
    }
    return async (bytes) => {
      await put(bytes)
      // A copy the tab was still writing as it let go is removed after it lands; put it back.
      await new Promise((resolve) => {
        setTimeout(resolve, DRAFT_RECHECK_MS)
      })
      if (!(await recovery.read(main.recoveryId))) await put(bytes)
    }
  }
}
