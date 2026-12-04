import type { PeerRole } from '@open-pencil/collab'

/*
 * Forevector: who may chat at their cursor, by the room roles (`forevector/roles/`). Someone who
 * may comment or edit can send; someone who may only view reads others' messages but sends none,
 * and the others drop any a viewer's changed client sends anyway. A room without passes holds
 * nobody to a role, so everyone there may chat.
 */

/** Whether this tab may send cursor chat with `role` (null: a room without passes). */
export function canSendChat(role: PeerRole | null | undefined): boolean {
  return role !== 'view'
}

/** Whether a peer's cursor chat is shown, by the role their pass proved (undefined: none known). */
export function showsChatFrom(role: PeerRole | null | undefined): boolean {
  return role !== 'view'
}
