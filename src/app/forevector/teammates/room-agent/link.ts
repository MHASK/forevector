/**
 * The shared agent sessions of a room, carried on its agent preview channel. Each tab
 * in a room links here once (`src/app/collab/session.ts`): it says hello, so hosts send it their
 * session and transcript; hears about peers coming and going; and receives the messages the
 * preview channel hands on (`src/app/collab/agent-preview.ts`). A prompt that waits for the
 * host's approval also shows as a notice with Approve, as the Share popover may be closed, until
 * the prompt is approved or declined. Who a peer is, for approvals, comes from its pass or its
 * place in the room, never from its name.
 */
import type { Awareness } from 'y-protocols/awareness'

import type { CollabRoomConnection } from '@onnich/collab'
import { isRecord } from '@onnich/std/records'
import { messageStores } from '@onnich/vue/i18n'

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
  'agentPreview' | 'roleOf' | 'subjectOf' | 'peerForClient' | 'onPeerJoin' | 'onPeerLeave'
>

/** The name a presence state publishes, or null for one without. */
function publishedName(state: unknown): string | null {
  const user = isRecord(state) ? state.user : undefined
  const name = isRecord(user) && typeof user.name === 'string' ? user.name.trim() : ''
  return name || null
}

/**
 * A peer's name in the room, from the presence it publishes. Where others go by the same name,
 * ourselves included, it counts on after them in the order they came, "Bo 2", as a second agent
 * of one program does, so whoever approves prompts sees two people rather than one.
 */
function peerName(awareness: Awareness, connection: RoomConnection, peerId: string): string {
  const states = [...awareness.getStates()]
  const own = states.find(([clientId]) => connection.peerForClient(clientId) === peerId)
  const name = own ? publishedName(own[1]) : null
  if (!own || !name) return 'Someone'
  const before = states.findIndex(([clientId]) => clientId === own[0])
  const same = states.slice(0, before).filter(([, state]) => publishedName(state) === name).length
  return same === 0 ? name : `${name} ${same + 1}`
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
    identityOf: (peerId) => {
      const subject = connection.subjectOf(peerId)
      return subject ? `account:${subject}` : `peer:${peerId}`
    },
    nameOf: (peerId) => peerName(awareness, connection, peerId),
    ourName,
    waiting(entry) {
      const messages = messageStores.collaboration.get()
      const id = toast.info(
        messages.promptWaitingToast({ name: entry.author, agent: entry.to, text: entry.text }),
        { label: messages.approvePrompt, run: () => approvePrompt(store, entry.id) },
        { separate: true }
      )
      return () => toast.remove(id)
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
