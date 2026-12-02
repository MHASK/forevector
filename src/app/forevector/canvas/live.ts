/**
 * Live collaboration on a canvas project, as Figma's multiplayer: everyone in a room edits the
 * same project at once. The project lives in a Yjs document while the room is open: each
 * artboard's place, each note and each comment as an entry of its own, the manifest's other
 * fields each whole, and each artboard's file as its source. Two people changing different
 * things both keep their change; two changing the same thing, the later one wins.
 *
 * Rooms meet over the app's collaboration transport (the team server the person is signed in
 * to, or their own peer-to-peer settings); nothing is sent anywhere else. Who is in the room,
 * and where their pointers are, is in `presence.ts`.
 */
import * as v from 'valibot'
import { computed, nextTick, shallowRef, triggerRef, watch, type ShallowRef } from 'vue'
import * as Y from 'yjs'

import type { CollabRoomTransport, JoinCollabRoom } from '@open-pencil/collab'
import type { CommentThread } from '@open-pencil/scene-graph'

import { generateRoomId } from '@/app/collab/awareness'
import type { RoomIdentity } from '@/app/collab/session'
import { joinCollabRoom } from '@/app/collab/transport'

import { cloudCanvas, cloudCanvasLiveRoom } from './cloud'
import type { BoardFile, CanvasManifest, CanvasProject } from './project'
import { boardSchema, noteSchema } from './schema'
import {
  bump,
  clearSelection,
  openProject,
  pageId,
  project,
  reloadBoard,
  revision,
  scheduleSave,
  selectedBoard,
  selectedNote,
  zoomToFit
} from './state'

/** The room's channels on the transport. */
export const LIVE_CHANNELS = {
  sync: 'fv-canvas:sync',
  presence: 'fv-canvas:presence'
} as const

/** A change made here, which the room hears; changes from the room carry no such origin. */
const LOCAL = Symbol('local')
/** How long edits gather before they go out: a drag sends about thirty steps a second. */
const SEND_DELAY_MS = 32
/** How often a team canvas checks whether its room's service has answered yet. */
const MEET_POLL_MS = 100

/** The manifest fields kept entry by entry; the rest are kept whole. */
const KEYED = ['boards', 'notes'] as const

export interface LiveRoom {
  id: string
  doc: Y.Doc
  /** The project the room keeps in sync, whether or not its tab is in front. */
  project: CanvasProject
  /** Joined, and waiting for the room to send the project. */
  joining: ShallowRef<boolean>
  transport: CollabRoomTransport
  /** Whether this browser started the room from its own project, or joined someone's. */
  host: boolean
  /** Whether this browser may change the project; a viewer only watches and points. */
  edit: boolean
  /** Who this browser is to the others: a team account's name, or else the device's own. */
  identity?: RoomIdentity
  /** Peers this browser has heard from. */
  peers: Set<string>
  /** Hears each peer arrive or leave; the transport keeps only one listener, so the room shares it. */
  onJoin: (handler: (peerId: string) => void) => void
  onLeave: (handler: (peerId: string) => void) => void
  stop: () => void
}

/** The open room, or null when the canvas is not live. */
export const liveRoom = shallowRef<LiveRoom | null>(null)
/** Joining: waiting for the room to send the project. */
export const liveJoining = computed(() => liveRoom.value?.joining.value ?? false)

/** What another browser sent, read only when it has the shape it should. */
function parseWith<T extends v.GenericSchema>(
  schema: T,
  json: string | undefined
): v.InferOutput<T> | undefined {
  if (json === undefined) return undefined
  const result = v.safeParse(v.pipe(v.string(), v.parseJson(), schema), json)
  return result.success ? result.output : undefined
}

const replySchema = v.looseObject({
  id: v.string(),
  author: v.string(),
  text: v.string(),
  createdAt: v.string()
})
const threadSchema = v.looseObject({
  id: v.string(),
  pageId: v.string(),
  x: v.number(),
  y: v.number(),
  author: v.string(),
  text: v.string(),
  createdAt: v.string(),
  updatedAt: v.string(),
  resolved: v.boolean(),
  replies: v.array(replySchema)
})

function stringEntries(record: Record<string, unknown>): Map<string, string> {
  return new Map(Object.entries(record).map(([key, value]) => [key, JSON.stringify(value)]))
}

/** Sets a map's entries to `next`'s, writing only those that differ and removing the rest. */
function syncMap(map: Y.Map<string>, next: Map<string, string>): void {
  for (const [key, value] of next) if (map.get(key) !== value) map.set(key, value)
  for (const key of map.keys()) if (!next.has(key)) map.delete(key)
}

/** Writes the project into the document: only what changed since the last time. */
function write(doc: Y.Doc, current: CanvasProject): void {
  const { boards, notes, comments = [], ...rest } = current.manifest
  doc.transact(() => {
    syncMap(doc.getMap('manifest'), stringEntries(rest))
    syncMap(doc.getMap('boards'), stringEntries(boards))
    syncMap(doc.getMap('notes'), stringEntries(notes))
    syncMap(doc.getMap('comments'), new Map(comments.map((c) => [c.id, JSON.stringify(c)])))
    const files = doc.getMap<string>('files')
    for (const [name, file] of current.files) {
      if (files.get(name) !== file.source) files.set(name, file.source)
    }
    for (const name of files.keys()) if (!current.files.has(name)) files.delete(name)
  }, LOCAL)
}

/** Sets an entry map in place, so a drag holding one of its objects keeps moving the real one. */
function readKeyed<T extends object>(
  target: Record<string, T>,
  map: Y.Map<string>,
  schema: v.GenericSchema<unknown, T>
): void {
  for (const [key, json] of map) {
    const value = parseWith(schema, json)
    if (!value) continue
    const existing = target[key]
    if (!existing) {
      target[key] = value
      continue
    }
    if (JSON.stringify(existing) === json) continue
    for (const field of Object.keys(existing)) {
      if (!(field in value)) Reflect.deleteProperty(existing, field)
    }
    Object.assign(existing, value)
  }
  for (const key of Object.keys(target)) {
    if (!map.has(key)) Reflect.deleteProperty(target, key)
  }
}

/** The manifest as the document holds it, over the one here. */
function readManifest(doc: Y.Doc, manifest: CanvasManifest): void {
  for (const [key, json] of doc.getMap<string>('manifest')) {
    if (KEYED.includes(key as (typeof KEYED)[number]) || key === 'comments') continue
    Reflect.set(manifest, key, parseWith(v.unknown(), json))
  }
  for (const key of Object.keys(manifest)) {
    if (KEYED.includes(key as (typeof KEYED)[number]) || key === 'comments') continue
    if (!doc.getMap('manifest').has(key)) Reflect.deleteProperty(manifest, key)
  }
  readKeyed(manifest.boards, doc.getMap('boards'), boardSchema)
  readKeyed(manifest.notes, doc.getMap('notes'), noteSchema)
  const comments = Array.from(doc.getMap<string>('comments').values()).flatMap((json) => {
    const thread = parseWith(threadSchema, json)
    // Checked above for what the canvas reads; the rest is OpenPencil's thread as sent.
    return thread ? [thread as CommentThread] : []
  })
  manifest.comments = comments.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/** Takes in what the room changed: the manifest, then each artboard whose file differs here. */
function read(doc: Y.Doc, current: CanvasProject): void {
  // A room behind another tab only keeps its project current; the canvas shows it on return.
  const shown = project.value === current
  readManifest(doc, current.manifest)
  const files = doc.getMap<string>('files')
  for (const [name, source] of files) {
    const file = current.files.get(name)
    if (file?.source === source) continue
    const next: BoardFile = { name, source, dirty: true }
    current.files.set(name, next)
    if (!shown) continue
    reloadBoard(name)
    if (selectedBoard.value === name) clearSelection()
  }
  for (const name of current.files.keys()) {
    if (files.has(name)) continue
    current.files.delete(name)
    if (shown && selectedBoard.value === name) clearSelection()
  }
  current.manifestDirty = true
  if (!shown) return
  if (selectedNote.value && !current.manifest.notes[selectedNote.value]) clearSelection()
  // What reads the project itself (its title, its pages) hears the change too.
  triggerRef(project)
  bump()
  // The room's edits save as this browser's do, where it saves at all (a team canvas: its saver).
  scheduleSave()
}

/** A project for someone who joined: empty, filled once the room sends the project. */
function joinedProject(): CanvasProject {
  return {
    manifest: { boards: {}, notes: {} },
    files: new Map(),
    source: { kind: 'memory' },
    manifestDirty: false
  }
}

/**
 * Where the host's artboards load their pictures and fonts from, when they have such a place (a
 * project opened from a link): someone who joined loads them from there too.
 */
function shareBase(doc: Y.Doc, current: CanvasProject): void {
  if (current.source.kind === 'url') doc.getMap<string>('meta').set('base', current.source.base)
}

function takeBase(doc: Y.Doc, current: CanvasProject): void {
  const base = doc.getMap<string>('meta').get('base')
  if (base && current.source.kind === 'memory') current.source = { kind: 'url', base }
}

/**
 * How a browser comes into a room: `host` puts its project in, `join` takes the room's, and
 * `meet` (a team canvas, which everyone opens from its last save) takes the room's when someone
 * is there, and puts its own in when nobody is.
 */
type Arrival = 'host' | 'join' | 'meet'

function connect(
  id: string,
  arrival: Arrival,
  bound: CanvasProject,
  options: { join?: JoinCollabRoom; edit?: boolean; identity?: RoomIdentity } = {}
): LiveRoom {
  const doc = new Y.Doc()
  const host = arrival === 'host'
  const edit = options.edit ?? true
  const joining = shallowRef(!host)
  const transport = (options.join ?? joinCollabRoom)(id)
  const [send, receive] = transport.makeAction(LIVE_CHANNELS.sync)
  const peers = new Set<string>()
  const joins = new Set<(peerId: string) => void>()
  const leaves = new Set<(peerId: string) => void>()
  transport.onPeerJoin((peerId) => {
    for (const handler of joins) handler(peerId)
  })
  transport.onPeerLeave((peerId) => {
    for (const handler of leaves) handler(peerId)
  })

  receive((data, peerId) => {
    peers.add(peerId)
    Y.applyUpdate(doc, data, peerId)
  })
  // Whoever arrives gets everything this browser has; Yjs drops what they already had.
  joins.add((peerId) => {
    peers.add(peerId)
    send(Y.encodeStateAsUpdate(doc), peerId)
  })
  leaves.add((peerId) => peers.delete(peerId))
  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === LOCAL) send(update)
  })
  doc.on('afterTransaction', (transaction: Y.Transaction) => {
    if (transaction.origin === LOCAL) return
    if (joining.value && doc.getMap('files').size > 0) {
      joining.value = false
      takeBase(doc, bound)
      read(doc, bound)
      if (project.value !== bound) return
      pageId.value = bound.manifest.pages?.[0]?.id ?? 'page-1'
      void nextTick(zoomToFit)
      return
    }
    read(doc, bound)
  })

  const stopMeeting =
    arrival === 'meet'
      ? meet(transport, joining, () => {
          if (edit) write(doc, bound)
        })
      : null

  let timer: ReturnType<typeof setTimeout> | undefined
  const stopWatch = watch(revision, () => {
    // Edits are made to the project in front: this room's, or another tab's it ignores.
    if (!edit || timer || joining.value || project.value !== bound) return
    timer = setTimeout(() => {
      timer = undefined
      if (project.value === bound) write(doc, bound)
    }, SEND_DELAY_MS)
  })

  return {
    id,
    doc,
    project: bound,
    joining,
    transport,
    host,
    edit,
    identity: options.identity,
    peers,
    onJoin: (handler) => joins.add(handler),
    onLeave: (handler) => leaves.add(handler),
    stop: () => {
      stopMeeting?.()
      stopWatch()
      clearTimeout(timer)
      void transport.leave()
      doc.destroy()
    }
  }
}

/**
 * Waits, after the room's service has introduced everyone already there, for the room to send
 * the project; when nobody did, this browser is first and `alone` puts its project in.
 */
function meet(
  transport: CollabRoomTransport,
  joining: ShallowRef<boolean>,
  alone: () => void
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const check = () => {
    if (!joining.value) return
    if (!transport.signalingConnected()) {
      timer = setTimeout(check, MEET_POLL_MS)
      return
    }
    timer = setTimeout(() => {
      if (!joining.value) return
      joining.value = false
      alone()
    }, transport.discoveryMs)
  }
  check()
  return () => clearTimeout(timer)
}

/** Puts the open project into a new room (or the one named), and returns the room. */
export function startLive(id = generateRoomId()): LiveRoom | null {
  const current = project.value
  if (!current) return null
  if (liveRoom.value) return liveRoom.value
  const room = connect(id, 'host', current)
  shareBase(room.doc, current)
  write(room.doc, current)
  liveRoom.value = room
  return room
}

/** Joins someone's room: the canvas shows their project once it arrives. */
export function joinLive(id: string): LiveRoom {
  stopLive()
  const joined = joinedProject()
  openProject(joined)
  const room = connect(id, 'join', joined)
  liveRoom.value = room
  return room
}

export function stopLive(): void {
  liveRoom.value?.stop()
  liveRoom.value = null
}

/** The link that brings someone into the room: this app's canvas, with the room's name. */
export function liveLink(id: string): string {
  const url = new URL('/canvas', window.location.origin)
  url.searchParams.set('room', id)
  return url.toString()
}

/**
 * A team canvas is live whenever it is open, as a Figma file is: everyone who opens it meets in
 * its room, which the server names and keeps to each person's access. A canvas that is not live
 * yet (just opened, or just saved to a team) joins it.
 */
async function meetCloudRoom(current: CanvasProject): Promise<void> {
  const room = await cloudCanvasLiveRoom().catch(() => null)
  // Another project came in front, or this one went live meanwhile.
  if (!room || project.value !== current || liveRoom.value?.project === current) return
  if (liveRoom.value) stopLive()
  liveRoom.value = connect(room.roomId, 'meet', current, {
    join: room.join,
    edit: room.permission === 'edit',
    identity: room.identity
  })
}

watch(cloudCanvas, (session) => {
  const current = project.value
  if (session && current && liveRoom.value?.project !== current) void meetCloudRoom(current)
})
