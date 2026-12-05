import { shallowRef, type ShallowRef } from 'vue'
import type * as Y from 'yjs'

import { overlayLayerOf, overlayMaps, REMOTE_ORIGIN, ROOM_UPLOAD_ORIGIN } from '@onnich/collab'
import type { SceneGraph, SceneNode } from '@onnich/scene-graph'
import type { Color } from '@onnich/scene-graph/primitives'

import type { EditorStore } from '@/app/editor/active-store'
import { agentLogo } from '@/app/forevector/ai/agent-logo'
import { agentDisplayName } from '@/app/forevector/teammates/label'
import { editingAgent } from '@/app/forevector/teammates/writing'
import { presenceOf } from '@/app/presence/registry'
import { parsePeer } from '@/app/presence/schema'
import type { AgentPresence } from '@/app/presence/types'

/*
 * Who edited which frame of a room's document, as the room's edits arrive. Each edit
 * to the room's layers names the clients whose changes it carries; the room's presence names the
 * people behind those clients, and an agent of theirs writing names itself instead; a deletion,
 * which names no writer, goes to whoever sent it. Only edits made now count: the room's document
 * arriving, a tab putting its own in, and a copy kept on the device come with origins of their
 * own and are passed by. Nothing is stored or sent: each tab keeps what it saw while it was in
 * the room, for the Activity tab and for the "is editing" labels on frames.
 */

/** Who made an edit: a person or an agent, by the name and colour the room shows them in. */
export interface EditAuthor {
  /** Stable while they stay in the room: their presence client, and the agent's ID for an agent. */
  readonly key: string
  readonly name: string
  readonly color: Color
  readonly agent: boolean
  /** An agent's AI system, by its logo (`forevector/ai/agent-logo.ts`); none shows the agent mark. */
  readonly logo?: string
  /** This tab's own person or agent. */
  readonly local: boolean
}

/** An agent as an edit's author: by `name`, its name in the room, and the AI system it is. */
function agentAuthor(agent: AgentPresence, name: string, color: Color, local: boolean): EditAuthor {
  const logo = agentLogo(agent)
  return { key: `agent:${agent.id}`, name, color, agent: true, local, ...(logo ? { logo } : {}) }
}

/** Some of a transaction's layers, and who changed them. */
interface AuthoredEdit {
  readonly author: EditAuthor
  readonly ids: ReadonlySet<string>
}

/** A stretch of edits by one author inside one top-level frame, or on a page itself. */
export interface EditRecord {
  readonly id: string
  readonly author: EditAuthor
  readonly pageId: string
  /** The top-level layer edited inside, or null for the page itself. */
  readonly frameId: string | null
  /** The frame's name, or the page's. */
  readonly label: string
  /** When the stretch began and when its last edit came. */
  readonly since: number
  readonly at: number
}

/** Edits by the same author in the same frame this close together are one record. */
const STRETCH_MS = 10 * 60_000
/** The most records a tab keeps for a document, newest first. */
const MAX_RECORDS = 300
/** A transaction changing more layers than this is a document arriving, not an edit. */
const MAX_LAYERS = 300
/** How many deleted layers' parents a tab remembers, to place a deletion after the layer is gone. */
const MAX_DELETED = 500

const trails = new WeakMap<EditorStore, ShallowRef<readonly EditRecord[]>>()

/** What the tab saw edited in its document while in a room, newest first. */
export function roomEdits(store: EditorStore): Readonly<ShallowRef<readonly EditRecord[]>> {
  let trail = trails.get(store)
  if (!trail) {
    trail = shallowRef([])
    trails.set(store, trail)
  }
  return trail
}

/**
 * The page a layer is on and the frame it is in: the top-level layer around it, or inside a
 * section, the layer of the section around it, as frames in sections carry their own titles.
 * The frame is null for the page itself.
 */
export function placeOf(
  graph: Pick<SceneGraph, 'getNode'>,
  id: string
): { page: SceneNode; frame: SceneNode | null } | null {
  const chain: SceneNode[] = []
  let node = graph.getNode(id)
  for (let depth = 0; node && depth < 512; depth++) {
    if (node.type === 'CANVAS') {
      // Top down from just below the page, past the sections something lies inside.
      let index = chain.length - 1
      while (index > 0 && chain[index]?.type === 'SECTION') index--
      return { page: node, frame: chain[index] ?? null }
    }
    chain.push(node)
    node = node.parentId ? graph.getNode(node.parentId) : undefined
  }
  return null
}

/** Where one edit landed: its page, and its frame, or none for the page itself. */
interface EditPlace {
  pageId: string
  frameId: string | null
  label: string
}

/** The places `ids` are in, one per frame, or per page for layers on a page itself. */
function editPlaces(
  graph: Pick<SceneGraph, 'getNode'>,
  ids: Iterable<string>,
  deletedFrom: ReadonlyMap<string, string>
): Map<string, EditPlace> {
  const places = new Map<string, EditPlace>()
  for (const id of ids) {
    const parent = graph.getNode(id) ? undefined : deletedFrom.get(id)
    const place = placeOf(graph, parent ?? id)
    if (!place) continue
    const frameId = place.frame?.id ?? null
    const key = frameId ?? place.page.id
    if (!places.has(key)) {
      places.set(key, {
        pageId: place.page.id,
        frameId,
        label: place.frame?.name ?? place.page.name
      })
    }
  }
  return places
}

/**
 * Records `author`'s edits to `ids`, one per frame, joining the author's stretch there. A layer the
 * graph no longer has is placed by the parent it was deleted from, in `deletedFrom`.
 */
export function recordEdits(
  records: readonly EditRecord[],
  graph: Pick<SceneGraph, 'getNode'>,
  author: EditAuthor,
  ids: Iterable<string>,
  at: number,
  deletedFrom: ReadonlyMap<string, string> = new Map()
): readonly EditRecord[] {
  const places = editPlaces(graph, ids, deletedFrom)
  if (places.size === 0) return records
  let next = [...records]
  for (const place of places.values()) {
    const index = next.findIndex(
      (record) =>
        record.author.key === author.key &&
        record.frameId === place.frameId &&
        record.pageId === place.pageId &&
        at - record.at < STRETCH_MS
    )
    const earlier = index === -1 ? undefined : next[index]
    if (earlier) next.splice(index, 1)
    next.unshift({
      id: earlier?.id ?? `${author.key}:${place.frameId ?? place.pageId}:${at}`,
      author,
      ...place,
      since: earlier?.since ?? at,
      at
    })
  }
  if (next.length > MAX_RECORDS) next = next.slice(0, MAX_RECORDS)
  return next
}

/** The layers a transaction on the room's layer map changed, by ID. */
/** The layers a transaction's changes to a room's layer maps are about. */
export function changedLayers(events: readonly Y.YEvent<Y.AbstractType<unknown>>[]): Set<string> {
  const ids = new Set<string>()
  for (const event of events) {
    const [first] = event.path
    // A protocol 2 room keys its edits by layer and field (`@onnich/collab` overlay).
    if (typeof first === 'string') ids.add(overlayLayerOf(first))
    else for (const key of event.keys.keys()) ids.add(overlayLayerOf(key))
  }
  return ids
}

/** The clients whose changes a transaction carries. */
function writers(transaction: Y.Transaction): number[] {
  const found: number[] = []
  for (const [client, clock] of transaction.afterState) {
    if (clock > (transaction.beforeState.get(client) ?? 0)) found.push(client)
  }
  return found
}

export interface RoomEditSource {
  store: EditorStore
  ydoc: Y.Doc
  /** Everyone's presence in the room, this tab's included. */
  presence: () => ReadonlyMap<number, Record<string, unknown>>
  /** This tab's presence client. */
  clientId: number
  /** Who this tab is in the room. */
  me: () => { name: string; color: Color }
  /** The peer whose update is being applied, while its transaction runs. */
  sender: () => string | undefined
  /** The peer a presence client is in the room through. */
  peerForClient: (clientId: number) => string | undefined
}

/** Whether a transaction is an edit made now: this tab's own, or a peer's as it came. */
export function isLiveEdit(transaction: Pick<Y.Transaction, 'local' | 'origin'>): boolean {
  return transaction.local
    ? transaction.origin !== ROOM_UPLOAD_ORIGIN
    : transaction.origin === REMOTE_ORIGIN
}

/** Keeps `store`'s trail of who edited what while it is in the room; returns what stops it. */
export function trackRoomEdits(source: RoomEditSource): () => void {
  const { store, ydoc } = source
  const trail = trails.get(store) ?? shallowRef<readonly EditRecord[]>([])
  trails.set(store, trail)
  const ynodes = ydoc.getMap('nodes')
  const overlay = overlayMaps(ydoc)
  // The parent each layer was deleted from, as the graph says when it deletes one: a deletion
  // reaches the room's document after the layer is gone from the graph.
  const deletedFrom = new Map<string, string>()
  let followed: SceneGraph | null = null
  let stopFollowing: (() => void) | null = null
  function followGraph() {
    if (followed === store.graph) return
    stopFollowing?.()
    followed = store.graph
    stopFollowing = followed.onNodeEvents({
      deleted: (id, parentId) => {
        if (!parentId) return
        deletedFrom.delete(id)
        deletedFrom.set(id, parentId)
        if (deletedFrom.size > MAX_DELETED) {
          const oldest = deletedFrom.keys().next()
          if (!oldest.done) deletedFrom.delete(oldest.value)
        }
      }
    })
  }
  followGraph()

  /** The frame a layer is in, as far as the graph knows it yet; null for the page itself. */
  function frameOf(id: string): string | null {
    const parent = store.graph.getNode(id) ? undefined : deletedFrom.get(id)
    return placeOf(store.graph, parent ?? id)?.frame?.id ?? null
  }

  /**
   * Who made which of `ids`: an agent writing now made those in the frames it writes in, or all
   * of them when it did not say where (`forevector/teammates/writing.ts`); the person behind it
   * made the rest, as a layout their own edit set off in another frame at the same moment.
   */
  function split(
    agents: readonly AgentPresence[],
    ids: ReadonlySet<string>,
    agentAuthor: (agent: AgentPresence) => EditAuthor,
    person: EditAuthor
  ): AuthoredEdit[] {
    const frames = new Map([...ids].map((id) => [id, frameOf(id)]))
    const agent = editingAgent(agents, new Set([...frames.values()].flatMap((id) => id ?? [])))
    if (!agent) return [{ author: person, ids }]
    const lane = agent.writingIn
    if (!lane?.length) return [{ author: agentAuthor(agent), ids }]
    const theirs = new Set([...ids].filter((id) => !lane.includes(frames.get(id) ?? '')))
    const mine = new Set([...ids].filter((id) => !theirs.has(id)))
    return [
      { author: agentAuthor(agent), ids: mine },
      ...(theirs.size > 0 ? [{ author: person, ids: theirs }] : [])
    ]
  }

  function remoteAuthor(clientId: number, ids: ReadonlySet<string>): AuthoredEdit[] {
    const peer = parsePeer(clientId, source.presence().get(clientId))
    if (!peer) return []
    // An agent writing there now made it, by its name in the room, "Codex · Nblessing".
    return split(
      peer.agents,
      ids,
      (agent) => agentAuthor(agent, agentDisplayName(agent, peer.name), peer.color, false),
      {
        key: `person:${clientId}`,
        name: peer.name,
        color: peer.color,
        agent: false,
        local: false
      }
    )
  }

  function localAuthor(ids: ReadonlySet<string>): AuthoredEdit[] {
    const me = source.me()
    return split(
      presenceOf(store).agents.value,
      ids,
      (agent) => agentAuthor(agent, agentDisplayName(agent, me.name), me.color, true),
      {
        key: `person:${source.clientId}`,
        name: me.name,
        color: me.color,
        agent: false,
        local: true
      }
    )
  }

  /** The presence clients of the peer that sent the transaction being applied. */
  function senderClients(): number[] {
    const peerId = source.sender()
    if (!peerId) return []
    return [...source.presence().keys()].filter((client) => source.peerForClient(client) === peerId)
  }

  function remoteAuthors(transaction: Y.Transaction, ids: ReadonlySet<string>): AuthoredEdit[] {
    const found = writers(transaction)
    // Deleting writes nothing new, so a deletion alone names no writer: its sender made it.
    const clients = found.length ? found : senderClients()
    return clients.flatMap((client) => remoteAuthor(client, ids))
  }

  function observe(events: Y.YEvent<Y.AbstractType<unknown>>[], transaction: Y.Transaction) {
    followGraph()
    if (!isLiveEdit(transaction)) return
    // A save of a protocol 2 room moves its edits into the file, and edits nothing.
    if ([...transaction.changed.keys()].some((type: unknown) => type === overlay.meta)) return
    const ids = changedLayers(events)
    if (ids.size === 0 || ids.size > MAX_LAYERS) return
    const authors = transaction.local ? localAuthor(ids) : remoteAuthors(transaction, ids)
    const at = Date.now()
    // After the graph has caught up with the transaction, so a deletion's parent is known.
    queueMicrotask(() => {
      let next = trail.value
      for (const edit of authors) {
        next = recordEdits(next, store.graph, edit.author, edit.ids, at, deletedFrom)
      }
      if (next !== trail.value) trail.value = next
    })
  }
  // A protocol 2 room's edits and deletions over its file.
  const layerMaps = [ynodes, overlay.edits, overlay.gone]
  for (const map of layerMaps) map.observeDeep(observe)

  return () => {
    for (const map of layerMaps) map.unobserveDeep(observe)
    stopFollowing?.()
  }
}
