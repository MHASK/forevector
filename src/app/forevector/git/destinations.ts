/**
 * Forevector: "Git folder…" among Save to's places, on the desktop app. It is never picked on its
 * own and never the reason Save to asks: it shows only when the dialog does, beside the Cloud
 * workspaces and the bucket, so Save to works as before for anyone who does not choose it.
 * Choosing it asks for the folder (`open.ts`).
 */
import { messageStores } from '@open-pencil/vue/i18n'

import type { SaveDestination } from '@/app/storage/save-to/model'
import { IS_TAURI } from '@/constants'

import { GIT_STORAGE_PROVIDER_ID } from './binding'

export function gitSaveDestinations(): SaveDestination[] {
  if (!IS_TAURI) return []
  return [
    {
      key: GIT_STORAGE_PROVIDER_ID,
      location: { providerId: GIT_STORAGE_PROVIDER_ID },
      label: messageStores['work/git'].get().saveToDestination,
      kind: 'git',
      place: null
    }
  ]
}
