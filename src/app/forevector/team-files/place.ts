/**
 * Forevector: where the file a tab shows lives, said plainly under its name. A file shared live
 * lives on the devices of the people in its room; a file on a team server that stores team files
 * is also kept there; one a server that stopped storing them kept from before stays there, view
 * only, until someone saves a copy.
 */
import { isCloudBinding, isCoordinationOnlyPlace } from '@/app/cloud/integration'
import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/active-store'

export type TeamFilePlace = 'devices' | 'server' | 'kept'

/** Where a tab's file lives, or null for a file of this device alone. */
export function teamFilePlace(store: EditorStore): TeamFilePlace | null {
  const binding = store.getStorageBinding()
  if (binding && isCloudBinding(binding))
    return isCoordinationOnlyPlace(binding) ? 'kept' : 'server'
  return roomForStore(store) ? 'devices' : null
}
