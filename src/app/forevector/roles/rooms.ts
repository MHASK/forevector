import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'

import type { PeerRole } from '@open-pencil/collab'
import { messageStores } from '@open-pencil/vue/i18n'

import { toast } from '@/app/shell/ui'
import { IS_BROWSER } from '@/constants'

import { createRoomAccess, RoomPassEndedError, type RoomRoleAccess } from './access'
import {
  capabilityInLink,
  capabilityPassSource,
  carriesMore,
  createRoomKey,
  linkCapabilityText,
  parseRoomCapability,
  withCapability,
  type RoomCapability,
  type RoomKeyCapability
} from './links'
import { isTeamRoom, teamRoomAccess } from './team'
import { testRoomAccess } from './test-source'

/*
 * Forevector: which access a live room has on this device. A project file's room takes passes
 * from its project's team server (`./team.ts`); a room a link opened, or this device made, takes
 * the passes its link carries (`./links.ts`), which this device keeps so a reload stays in; a room
 * from before those links takes anyone's edits.
 */

/** How a room's link lets people in: by their role in a project, by the role it carries, or openly. */
export type RoomLinkKind = 'project' | 'link' | 'open'

const STORAGE_KEY = 'forevector:room-passes'
/** The most rooms whose links this device keeps; the oldest go first. */
const MAX_KEPT = 100

const keptSchema = v.record(v.string(), v.string())
const kept = useLocalStorage<Record<string, string>>(
  STORAGE_KEY,
  {},
  {
    serializer: {
      read(raw) {
        try {
          const parsed = v.safeParse(keptSchema, JSON.parse(raw))
          return parsed.success ? parsed.output : {}
        } catch {
          return {}
        }
      },
      write: JSON.stringify
    }
  }
)

/** The text of the link this device keeps for a room, if any. */
export function keptCapability(roomId: string): string | null {
  return kept.value[roomId] ?? null
}

/** Keeps a link's capability for its room, unless this device already holds more there. */
export function keepCapability(roomId: string, text: string): void {
  const known = kept.value[roomId]
  if (known && known !== text && carriesMore(known, text)) return
  const next = Object.fromEntries(Object.entries(kept.value).filter(([room]) => room !== roomId))
  next[roomId] = text
  const rooms = Object.keys(next)
  for (const room of rooms.slice(0, Math.max(0, rooms.length - MAX_KEPT))) delete next[room]
  kept.value = next
}

/** Keeps the capability a pasted or opened link to `roomId` carries; whether it carried one. */
export function keepLinkCapability(roomId: string, link: string): boolean {
  const text = capabilityInLink(link)
  if (text) keepCapability(roomId, text)
  return text !== null
}

const parsed = new Map<string, Promise<RoomCapability | null>>()

/** What the link this device keeps for a room carries, checked once; null without a good one. */
export function roomCapability(roomId: string): Promise<RoomCapability | null> {
  const text = keptCapability(roomId)
  if (!text) return Promise.resolve(null)
  const key = `${roomId} ${text}`
  let found = parsed.get(key)
  if (!found) {
    found = parseRoomCapability(roomId, text)
    parsed.set(key, found)
  }
  return found
}

const links = new Map<string, Promise<string | null>>()

/**
 * The capability of a link of `role` to a room, made once a role while this device keeps its link,
 * so Share shows the same link each time; null when what it keeps cannot give that role.
 */
export function roomLinkText(roomId: string, role: PeerRole): Promise<string | null> {
  const text = keptCapability(roomId)
  if (!text) return Promise.resolve(null)
  const key = `${roomId} ${text} ${role}`
  let made = links.get(key)
  if (!made) {
    made = roomCapability(roomId).then((capability) =>
      capability ? linkCapabilityText(capability, role) : null
    )
    links.set(key, made)
  }
  return made
}

/**
 * `url` to a room, with the capability of a link of `role` where the room takes one; as it is for
 * a project's room or one from before links carried access.
 */
export async function roomShareURL(url: string, roomId: string, role: PeerRole): Promise<string> {
  const text = await roomLinkText(roomId, role)
  return text ? withCapability(url, text) : url
}

let ready: RoomKeyCapability | null = null
let preparing = false

/** Makes the next shared room's key ahead, so Share has a room to put the file in at once. */
export function prepareRoomKey(): void {
  if (ready || preparing || !globalThis.crypto?.subtle) return
  preparing = true
  createRoomKey()
    .then((room) => {
      ready = room
      return undefined
    })
    .catch((error: unknown) => console.warn('[Live sharing] No room key', error))
    .finally(() => {
      preparing = false
    })
}

/**
 * A new room named by a key this device holds, for sharing a file into; null while none is ready
 * yet, which happens only in the first moment after the app starts.
 */
export function takeRoomKey(): string | null {
  const room = ready
  ready = null
  prepareRoomKey()
  if (!room) return null
  keepCapability(room.roomId, room.text)
  parsed.set(`${room.roomId} ${room.text}`, Promise.resolve(room))
  return room.roomId
}
if (IS_BROWSER) prepareRoomKey()

/** A link opened in the address bar carries its capability in the fragment, which is kept first. */
function keepAddressCapability(roomId: string): void {
  if (!IS_BROWSER || !window.location.pathname.includes(roomId)) return
  keepLinkCapability(roomId, window.location.href)
}

const warned = new Set<string>()

/** The access of a room a link opened, shown for no more than `limit`; none without a link kept. */
function capabilityRoomAccess(roomId: string, limit?: PeerRole): RoomRoleAccess | undefined {
  if (!keptCapability(roomId)) return undefined
  return createRoomAccess({
    room: roomId,
    limit,
    source: async (peerKey) => {
      const capability = await roomCapability(roomId)
      if (!capability) {
        if (!warned.has(roomId)) toast.error(messageStores.collaboration.get().invalidRoomLink)
        warned.add(roomId)
        throw new RoomPassEndedError()
      }
      return capabilityPassSource(capability)(peerKey)
    }
  })
}

/**
 * The access a room has on this device, shown for no more than `limit`: a test pass server's in
 * development, a project's, a link's, or none for a room from before links carried access.
 */
export function roomAccessFor(roomId: string, limit?: PeerRole): RoomRoleAccess | undefined {
  keepAddressCapability(roomId)
  return (
    testRoomAccess(roomId, limit) ??
    teamRoomAccess(roomId, limit) ??
    capabilityRoomAccess(roomId, limit)
  )
}

/** How a room's link lets people in, as Share says it. */
export function roomLinkKind(roomId: string): RoomLinkKind {
  if (isTeamRoom(roomId)) return 'project'
  return keptCapability(roomId) ? 'link' : 'open'
}
