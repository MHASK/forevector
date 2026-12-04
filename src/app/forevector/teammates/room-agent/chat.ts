/**
 * Forevector: the room's shared agent sessions as conversations of the chat panel
 * (`src/components/chat/ChatPanel.vue`): the one this app shares and each one a peer shares, listed
 * with the panel's conversations and opened in its place, read and prompted there
 * (`src/components/forevector/teammates/RoomAgentChat.vue`). The rules are the session's own:
 * approval, the queue, pause and roles (`./share.ts`). One is open at a time, per document, until
 * the person opens a conversation of the chat or the session ends.
 */
import { computed, shallowRef, type ShallowRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useActiveEditorStoreRef, type EditorStore } from '@/app/editor/active-store'

import { roomAgentOf, sharedAgentName } from './share'

/** How a room session's row is told from the chat's own conversations, whose IDs are UUIDs. */
const ROOM_CHAT_PREFIX = 'room-agent:'

/** The session open in a document's chat: `null` for none, `''` for ours, else its host peer's ID. */
const openSessions = new WeakMap<EditorStore, ShallowRef<string | null>>()

function openSessionOf(store: EditorStore): ShallowRef<string | null> {
  let open = openSessions.get(store)
  if (!open) {
    open = shallowRef<string | null>(null)
    openSessions.set(store, open)
  }
  return open
}

/** A room session as the chat's conversation list shows it. */
export interface RoomChatRow {
  id: string
  title: string
  /** What the list shows beside it with every document's chats: whose session it is. */
  documentName: string
  available: true
}

/** The session a room chat shows: ours (`hostPeerId` null) or the one a peer shares. */
export interface RoomChatSession {
  hostPeerId: string | null
}

export function roomChatId(hostPeerId: string | null): string {
  return `${ROOM_CHAT_PREFIX}${hostPeerId ?? ''}`
}

/** The room sessions of the document in front, for a chat panel that follows it (`enabled`). */
export function useRoomAgentChats(enabled: () => boolean) {
  const storeRef = useActiveEditorStoreRef()
  const t = useMessages('collaboration')
  const state = computed(() => (enabled() && storeRef.value ? roomAgentOf(storeRef.value) : null))

  const rows = computed<RoomChatRow[]>(() => {
    const store = storeRef.value
    const room = state.value
    if (!store || !room) return []
    const found: RoomChatRow[] = []
    const ours = room.share.value ? sharedAgentName(store) : null
    if (ours) {
      found.push({
        id: roomChatId(null),
        title: ours,
        documentName: t.value.sharedAgent,
        available: true
      })
    }
    for (const session of room.remote.value.values()) {
      const agent = session.offer.agent ?? ''
      found.push({
        id: roomChatId(session.peerId),
        title: agent,
        documentName: t.value.sharedBy({ agent, host: session.offer.host }),
        available: true
      })
    }
    return found
  })

  /** The session open now, while it is still shared; null shows the chat's own conversation. */
  const session = computed<RoomChatSession | null>(() => {
    const store = storeRef.value
    const room = state.value
    if (!store || !room) return null
    const open = openSessionOf(store).value
    if (open === null) return null
    if (open === '') return room.share.value ? { hostPeerId: null } : null
    return room.remote.value.has(open) ? { hostPeerId: open } : null
  })
  const openId = computed(() => (session.value ? roomChatId(session.value.hostPeerId) : null))

  /** Opens the room session `id` names and says so, or closes any and says it named none. */
  function select(id: string): boolean {
    const store = storeRef.value
    if (!store) return false
    const room = id.startsWith(ROOM_CHAT_PREFIX)
    openSessionOf(store).value = room ? id.slice(ROOM_CHAT_PREFIX.length) : null
    return room
  }

  function close(): void {
    const store = storeRef.value
    if (store) openSessionOf(store).value = null
  }

  return { rows, session, openId, select, close }
}
