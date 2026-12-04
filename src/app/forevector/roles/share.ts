import { computedAsync } from '@vueuse/core'
import { computed, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'

import type { PeerRole } from '@open-pencil/collab'

import { getShareURL } from '@/constants'

import { roomCapability, roomLinkKind, roomShareURL } from './rooms'

/*
 * Forevector: the link Share shows for a live room, and what it lets people do. Whoever holds the
 * room key chooses the role, edit, comment, or view, and gets that role's link; whoever came in by
 * a comment or view link passes on their own; a project file's link lets in its project's people,
 * as their roles allow; a room from before links carried access lets anyone edit.
 */

const ALL_ROLES: readonly PeerRole[] = ['edit', 'comment', 'view']

export function useRoomShareLink(roomId: MaybeRefOrGetter<string | null>) {
  const id = computed(() => toValue(roomId))
  const kind = computed(() => (id.value ? roomLinkKind(id.value) : null))
  const capability = computedAsync(
    async () => (id.value && kind.value === 'link' ? roomCapability(id.value) : null),
    null
  )
  /** The roles this person can give a link: all three with the room key, else their own. */
  const roles = computed((): readonly PeerRole[] => {
    if (kind.value !== 'link') return []
    const held = capability.value
    if (!held) return []
    return held.kind === 'key' ? ALL_ROLES : [held.role]
  })
  const role = ref<PeerRole>('edit')
  watch(roles, (choices) => {
    if (!choices.includes(role.value)) role.value = choices[0] ?? 'edit'
  })
  /** What the link lets people do: the role chosen; edit for a room that takes anyone's edits. */
  const grants = computed((): PeerRole | 'project' | null => {
    if (kind.value === 'project') return 'project'
    if (kind.value === 'open') return 'edit'
    return roles.value.length ? role.value : null
  })
  const url = computedAsync(async () => {
    const room = id.value
    if (!room) return ''
    if (kind.value !== 'link') return getShareURL(room)
    if (!roles.value.includes(role.value)) return ''
    return roomShareURL(getShareURL(room), room, role.value)
  }, '')
  return { kind, roles, role, grants, url }
}
