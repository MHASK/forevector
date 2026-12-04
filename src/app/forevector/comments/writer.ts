/**
 * Forevector: who writes a new comment or reply here, for the composer's face beside the field:
 * who the active tab is in its room, as a Cloud member under their account, or this device's own
 * identity outside one, the same person `useComments` signs comments with.
 */
import { computed } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'

import { useCollabIdentity } from '@/app/collab/identity'
import { roomForStore } from '@/app/collab/rooms'
import { useActiveEditorStoreRef } from '@/app/editor/active-store'

export function useCommentWriter() {
  const identity = useCollabIdentity()
  const storeRef = useActiveEditorStoreRef()
  return computed<{ name: string; color: Color }>(() => {
    const store = storeRef.value
    const own = store ? roomForStore(store)?.identity : undefined
    return { name: own?.name.value ?? identity.name.value, color: own?.color ?? identity.color }
  })
}
