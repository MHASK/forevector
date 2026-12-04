import type { PeerRole } from '@open-pencil/collab'

import type { EditorStore } from '@/app/editor/active-store'

/*
 * Forevector: what a tab may do in its document, as its role in the room says. Someone who may
 * comment sees the document read-only with the Comment tool kept; someone who may only view
 * keeps Move and Hand. The room's peers refuse other writes anyway; this keeps the tab from
 * offering them.
 */

/** Tabs whose read-only state a role set, so only a role takes it back. */
const restricted = new WeakSet<EditorStore>()

/** Restricts the tab to `role`; `edit`, or no role, takes back what a role restricted. */
export function applyRoomRole(store: EditorStore, role: PeerRole | null): void {
  if (role === 'view' || role === 'comment') {
    store.setHostRestrictions({ comments: role === 'comment' })
    store.setReadOnly(true)
    restricted.add(store)
    return
  }
  if (!restricted.has(store)) return
  restricted.delete(store)
  store.setHostRestrictions({ comments: false })
  store.setReadOnly(false)
}

/** Whether the tab's role lets it comment: any role but `view`, and anyone outside roles. */
export function roleComments(role: PeerRole | null | undefined): boolean {
  return role !== 'view'
}
