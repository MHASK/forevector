/**
 * Forevector: the role each tab's room pass gives it (`forevector/roles/access.ts`, as the room
 * session's `role`), for its agents (`./role.ts`). The session binds it here while the tab is in
 * the room, so agents read it without importing the rooms, which import the editor's tabs.
 */
import type { Ref } from 'vue'

import type { PeerRole } from '@open-pencil/collab'

import type { EditorStore } from '@/app/editor/active-store'

const roles = new WeakMap<EditorStore, Readonly<Ref<PeerRole | null>>>()

/** The tab is in a room whose pass gives it `role`; returns what unbinds it when it leaves. */
export function bindRoomRole(store: EditorStore, role: Readonly<Ref<PeerRole | null>>): () => void {
  roles.set(store, role)
  return () => {
    if (roles.get(store) === role) roles.delete(store)
  }
}

/** The role the tab's room pass gives it, or null outside a room with passes or before one came. */
export function roomRoleOf(store: EditorStore): PeerRole | null {
  return roles.get(store)?.value ?? null
}
