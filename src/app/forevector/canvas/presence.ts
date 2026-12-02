/**
 * Who else is in the canvas's live room, as Figma shows them: each person's pointer with their
 * name, in their color, and what they have selected. Each browser says where its pointer is and
 * what it selected as either changes, and again every few seconds so a newcomer sees it; someone
 * not heard from for a while has left.
 */
import { useIntervalFn } from '@vueuse/core'
import * as v from 'valibot'
import { shallowRef, watch } from 'vue'

import type { Color, Vector } from '@open-pencil/scene-graph/primitives'

import { useCollabIdentity } from '@/app/collab/identity'

import { cloudCanvas, setCloudCanvasSaver } from './cloud'
import { LIVE_CHANNELS, liveRoom, type LiveRoom } from './live'
import { pageId, pathOf, project, selectedBoard, selectedElement, selectedNote } from './state'

/** How often a browser says where it is even when nothing moved. */
const HEARTBEAT_MS = 4000
/** Silent this long, a person has left. */
const GONE_MS = 15000
/** At most this often a moving pointer is sent. */
const POINTER_MS = 40

const colorSchema = v.object({ r: v.number(), g: v.number(), b: v.number(), a: v.number() })
const vectorSchema = v.object({ x: v.number(), y: v.number() })
const presenceSchema = v.object({
  name: v.pipe(v.string(), v.maxLength(80)),
  color: colorSchema,
  page: v.string(),
  pointer: v.nullable(vectorSchema),
  board: v.nullable(v.string()),
  path: v.nullable(v.array(v.number())),
  note: v.nullable(v.string()),
  /** Whether this person may edit, and their room key: the editor with the lowest key saves. */
  edit: v.optional(v.boolean()),
  key: v.optional(v.number())
})
export type LivePresence = v.InferOutput<typeof presenceSchema>

export interface LivePeer extends LivePresence {
  id: string
  seen: number
}

/** The people in the room other than this browser, by peer id. */
export const livePeers = shallowRef<LivePeer[]>([])
/** This browser's pointer on the canvas, in canvas coordinates; null off the canvas. */
export const localPointer = shallowRef<Vector | null>(null)

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function parsePresence(data: Uint8Array): LivePresence | null {
  try {
    const result = v.safeParse(presenceSchema, JSON.parse(decoder.decode(data)))
    return result.success ? result.output : null
  } catch {
    return null
  }
}

function setPeer(id: string, presence: LivePresence | null): void {
  const others = livePeers.value.filter((peer) => peer.id !== id)
  livePeers.value = presence ? [...others, { ...presence, id, seen: Date.now() }] : others
}

/** Starts telling the room where this browser is, and listening to where the others are. */
function attach(room: LiveRoom): () => void {
  const identity = room.identity ?? useCollabIdentity()
  const [send, receive] = room.transport.makeAction(LIVE_CHANNELS.presence)
  receive((data, peerId) => setPeer(peerId, parsePresence(data)))
  room.onLeave((peerId) => setPeer(peerId, null))

  const current = (): LivePresence => {
    const element = selectedElement.value
    const color: Color = identity.color
    return {
      name: identity.name.value,
      color,
      page: pageId.value,
      pointer: localPointer.value,
      board: selectedBoard.value,
      path: element ? pathOf(element) : null,
      note: selectedNote.value,
      edit: room.edit,
      key: room.doc.clientID
    }
  }
  const announce = () => send(encoder.encode(JSON.stringify(current())))
  room.onJoin((peerId) => send(encoder.encode(JSON.stringify(current())), peerId))

  let pending: ReturnType<typeof setTimeout> | undefined
  const stopPointer = watch(localPointer, () => {
    if (pending) return
    pending = setTimeout(() => {
      pending = undefined
      announce()
    }, POINTER_MS)
  })
  const stopSelection = watch([selectedBoard, selectedElement, selectedNote, pageId], announce)
  const heartbeat = useIntervalFn(() => {
    announce()
    const now = Date.now()
    livePeers.value = livePeers.value.filter((peer) => now - peer.seen < GONE_MS)
  }, HEARTBEAT_MS)
  announce()

  return () => {
    clearTimeout(pending)
    stopPointer()
    stopSelection()
    heartbeat.pause()
    livePeers.value = []
  }
}

/**
 * In a team canvas's room only one editor sends the canvas to the server, as design rooms do:
 * the editor with the lowest key. Everyone else's edits reach the server through that one.
 */
watch([livePeers, liveRoom], () => {
  const room = liveRoom.value
  if (!room || !cloudCanvas.value || room.project !== project.value) return
  const mine = room.doc.clientID
  setCloudCanvasSaver(
    room.edit &&
      !livePeers.value.some((peer) => peer.edit && peer.key !== undefined && peer.key < mine)
  )
})

let detach: (() => void) | null = null
watch(liveRoom, (room) => {
  detach?.()
  detach = room ? attach(room) : null
})
