/**
 * Forevector: starts the synced work store and makes it the app's (`setWorkStore`), before Home
 * first draws. Signed out, or in a build without Cloud, it holds this device's space alone.
 */
import { cloudWorkLink } from '@/app/cloud/integration'

import { workDeviceId } from './device'
import { LOCAL_USER } from './model'
import { createSyncedWorkStore } from './store'
import { joinSpaceRoom } from './sync/transport'
import { setWorkStore } from './use'

/** Installs the app's work store; the returned stop lets go of its spaces. */
export function startWorkStore(): () => void {
  const link = cloudWorkLink()
  const store = createSyncedWorkStore({
    device: workDeviceId(),
    user: () => link?.session.value?.userId ?? LOCAL_USER,
    link,
    joinRoom: joinSpaceRoom
  })
  setWorkStore(store)
  return () => void store.close()
}
