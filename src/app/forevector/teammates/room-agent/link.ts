/**
 * Forevector: the shared agent sessions of a room, carried on its agent preview channel. Each tab
 * in a room links here once (`src/app/collab/session.ts`): it says hello, so hosts send it their
 * session and transcript; hears about peers coming and going; and receives the messages the
 * preview channel hands on (`src/app/collab/agent-preview.ts`). A prompt that waits for the
 * host's approval also shows as a notice with Approve, as the Share popover may be closed.
 */
import type { Awareness } from 'y-protocols/awareness'

import type { CollabRoomConnection } from '@open-pencil/collab'
import { isRecord } from '@open-pencil/std/records'
import { messageStores } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'

import { roomRoleOf } from '../room-role'
import { decodeRoomAgent, encodeRoomAgent, isRoomAgentData } from './protocol'
import {
  approvePrompt,
  linkRoomAgent,
  receiveRoomAgent,
  roomAgentPeerJoined,
  roomAgentPeerLeft,
  type RoomAgentLink
} from './share'

type RoomConnection = Pick<
  CollabRoomConnection,
  'agentPreview' | 'roleOf' | 'peerForClient' | 'onPeerJoin' | 'onPeerLeave'
>

/** A peer's name in the room, from the presence it publishes. */
function peerName(awareness: Awareness, connection: RoomConnection, peerId: string): string {
  for (const [clientId, state] of awareness.getStates()) {
    if (connection.peerForClient(clientId) !== peerId || !isRecord(state)) continue
    const user = state.user
    if (isRecord(user) && typeof user.name === 'string' && user.name.trim()) return user.name
  }
  return 'Someone'
}

/** Links `store`'s shared agent sessions to its room; returns what unlinks them. */
export function connectRoomAgent(
  store: EditorStore,
  connection: RoomConnection,
  awareness: Awareness,
  ourName: () => string
): () => void {
  const [send] = connection.agentPreview
  const link: RoomAgentLink = {
    send: (message, peerId) => send(encodeRoomAgent(message), peerId),
    // Where passes give roles, a peer whose pass has not checked out yet only views; a room
    // without them lets everyone edit.
    roleOf: (peerId) => connection.roleOf(peerId) ?? (roomRoleOf(store) ? 'view' : 'edit'),
    nameOf: (peerId) => peerName(awareness, connection, peerId),
    ourName,
    waiting(entry) {
      const messages = messageStores.collaboration.get()
      toast.info(
        messages.promptWaitingToast({ name: entry.author, agent: entry.to, text: entry.text }),
        { label: messages.approvePrompt, run: () => approvePrompt(store, entry.id) }
      )
    }
  }
  const unlink = linkRoomAgent(store, link)
  const stopJoin = connection.onPeerJoin((peerId) => roomAgentPeerJoined(store, peerId))
  const stopLeave = connection.onPeerLeave((peerId) => roomAgentPeerLeft(store, peerId))
  return () => {
    stopJoin()
    stopLeave()
    unlink()
  }
}

/** Takes a message off the preview channel if it is a shared-session one. */
export function receiveRoomAgentData(
  store: EditorStore,
  data: Uint8Array,
  peerId: string
): boolean {
  if (!isRoomAgentData(data)) return false
  const message = decodeRoomAgent(data)
  if (message) receiveRoomAgent(store, message, peerId)
  return true
}
