/**
 * An agent session shared with the room. The person running an agent shares it
 * (`shareAgent`); everyone in the room then sees its transcript live and can prompt it, and a
 * prompt travels peer to peer to the host's app, which queues it for the agent. The agent takes
 * prompts one at a time (`takeNextPrompt`, the MCP tool `get_room_messages`) and answers each
 * (`replyToPrompt`, `reply_room_message`); while it works, later prompts wait. The host may pause
 * sharing, and approves prompts as it chooses: each person's first (the default), every one, or
 * none. Who a person is comes from the room, never from the name they go by, which anyone can take
 * (`RoomAgentLink.identityOf`): an approval holds for that person only. A prompt runs with its
 * author's role in the room (`actingFor`, checked in `../role.ts`), and the agent's permission asks
 * still go only to the host, as asks never leave the host's app. The host keeps the transcript;
 * peers keep what it sends them while they are in the room.
 */
import { shallowRef, type ShallowRef } from 'vue'

import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf } from '@/app/presence/registry'

import { agentDisplayName } from '../label'
import type { AgentRole } from '../role'
import {
  MAX_TRANSCRIPT,
  type ApprovalMode,
  type EntryStatus,
  type RoomAgentMessage,
  type RoomAgentOffer,
  type TranscriptEntry
} from './protocol'

/** How this app reaches the room: sending to everyone or one peer, and who a peer is. */
export interface RoomAgentLink {
  send(message: RoomAgentMessage, peerId?: string): void
  /** The role the room gave a peer; `edit` in a room without roles. */
  roleOf(peerId: string): AgentRole
  /**
   * Who a peer is: its account where the room's passes vouch for one, else the peer itself for
   * as long as it stays; never its name.
   */
  identityOf(peerId: string): string
  /** A peer's name in the room, told apart from anyone else's of the same name. */
  nameOf(peerId: string): string
  /** Our own name in the room. */
  ourName(): string
  /**
   * Tells the host a prompt waits for its approval, wherever it is looking; returns what takes
   * the notice away once the prompt is approved or declined, here or elsewhere.
   */
  waiting?(entry: TranscriptEntry): () => void
}

/** The session this app shares: which of its agents, paused or not, and whose prompts wait. */
export interface HostShare {
  readonly agentId: string
  /** Its name in the room when shared, kept while it is away, as between two of its sessions. */
  readonly name: string
  /** What program it is and whose, which its next session shares (`identityOf`). */
  readonly identity: string
  readonly paused: boolean
  readonly approval: ApprovalMode
}

/** A peer's shared session, as its host announced it, with the transcript it sent. */
export interface RemoteSession {
  readonly peerId: string
  readonly offer: RoomAgentOffer
  readonly entries: readonly TranscriptEntry[]
}

interface RoomAgentState {
  share: ShallowRef<HostShare | null>
  /** The transcript of the session this app shares. */
  entries: ShallowRef<readonly TranscriptEntry[]>
  /** Who sent each prompt of the transcript, by identity, which never leaves this app. */
  senders: Map<string, string>
  /** People whose prompts no longer wait for approval, by identity (`RoomAgentLink.identityOf`). */
  approved: Set<string>
  /** What takes away each waiting prompt's notice, by the prompt's ID. */
  notices: Map<string, () => void>
  remote: ShallowRef<ReadonlyMap<string, RemoteSession>>
  /** Whose prompt each agent works on now, which it acts within. */
  acting: Map<string, { name: string; role: AgentRole }>
  /** Our agents gone with their program, which may come back to them (`roomAgentLeft`). */
  away: Set<string>
  link: RoomAgentLink | null
}

const states = new WeakMap<EditorStore, RoomAgentState>()

/** Prompts one person may have waiting at once; more are declined, so nobody floods the queue. */
export const MAX_WAITING_PER_PERSON = 5

export function roomAgentOf(store: EditorStore): RoomAgentState {
  let state = states.get(store)
  if (!state) {
    state = {
      share: shallowRef<HostShare | null>(null),
      entries: shallowRef<readonly TranscriptEntry[]>([]),
      senders: new Map(),
      approved: new Set(),
      notices: new Map(),
      remote: shallowRef<ReadonlyMap<string, RemoteSession>>(new Map()),
      acting: new Map(),
      away: new Set(),
      link: null
    }
    states.set(store, state)
  }
  return state
}

/** Our agent `agentId`'s name in the room, "Claude Code · Mo", or null when it is not here. */
function localAgentName(store: EditorStore, agentId: string): string | null {
  const presence = presenceOf(store)
  const agent = presence.agents.value.find((entry) => entry.id === agentId)
  return agent ? agentDisplayName(agent, presence.ownerName.value) : null
}

/**
 * Who our agent `agentId` is across its sessions: its kind, the program it is ("claude-code") and
 * its owner, or null when it is not here.
 */
function identityOf(store: EditorStore, agentId: string): string | null {
  const presence = presenceOf(store)
  const agent = presence.agents.value.find((entry) => entry.id === agentId)
  if (!agent) return null
  return JSON.stringify([agent.kind, agent.model ?? agent.name, presence.ownerName.value])
}

/** The shared agent's name in the room, "Claude Code · Mo", or null when nothing is shared. */
export function sharedAgentName(store: EditorStore): string | null {
  const share = roomAgentOf(store).share.value
  if (!share) return null
  return localAgentName(store, share.agentId) ?? share.name
}

/**
 * Whether our agent `agentId` is the shared one. An agent stays itself while its connection
 * drops and comes back (`sessionDisconnected`); one that comes back in a new session gets a new
 * ID, and while the shared one is away, the same program of the same person's takes its place.
 */
function isSharedAgent(store: EditorStore, agentId: string): boolean {
  const state = roomAgentOf(store)
  const share = state.share.value
  if (!share) return false
  if (share.agentId === agentId) return true
  // Gone with its program, it may come back (`roomAgentBack`); until then nobody takes its place.
  if (state.away.has(share.agentId)) return false
  if (localAgentName(store, share.agentId) !== null) return false
  if (identityOf(store, agentId) !== share.identity) return false
  state.share.value = { ...share, agentId }
  const acting = state.acting.get(share.agentId)
  state.acting.delete(share.agentId)
  if (acting) state.acting.set(agentId, acting)
  return true
}

function offerOf(store: EditorStore): RoomAgentOffer {
  const state = roomAgentOf(store)
  const share = state.share.value
  return {
    agent: share ? sharedAgentName(store) : null,
    host: state.link?.ourName() ?? '',
    paused: share?.paused ?? false,
    approval: share?.approval ?? 'first'
  }
}

function announce(store: EditorStore, peerId?: string): void {
  roomAgentOf(store).link?.send({ type: 'offer', ...offerOf(store) }, peerId)
}

/** Keeps the transcript to its bound, dropping the oldest finished entries first. */
function bounded(entries: readonly TranscriptEntry[]): readonly TranscriptEntry[] {
  if (entries.length <= MAX_TRANSCRIPT) return entries
  const extra = entries.length - MAX_TRANSCRIPT
  let dropped = 0
  return entries.filter((entry) => {
    if (dropped >= extra || entry.status === 'queued' || entry.status === 'running') return true
    if (entry.status === 'approval') return true
    dropped++
    return false
  })
}

/** Puts `entry` in the hosted transcript, or replaces the one with its ID, and tells the room. */
function putEntry(store: EditorStore, entry: TranscriptEntry): void {
  const state = roomAgentOf(store)
  if (entry.status !== 'approval') {
    state.notices.get(entry.id)?.()
    state.notices.delete(entry.id)
  }
  const index = state.entries.value.findIndex((existing) => existing.id === entry.id)
  state.entries.value =
    index === -1
      ? bounded([...state.entries.value, entry])
      : state.entries.value.map((existing, at) => (at === index ? entry : existing))
  // Who sent a prompt the transcript let go of is forgotten with it.
  if (state.senders.size > state.entries.value.length) {
    const kept = new Set(state.entries.value.map((existing) => existing.id))
    for (const id of state.senders.keys()) if (!kept.has(id)) state.senders.delete(id)
  }
  state.link?.send({ type: 'entry', entry })
}

/** This app shares its agent `agentId` with the room, each person's first prompt approved. */
export function shareAgent(store: EditorStore, agentId: string): void {
  const state = roomAgentOf(store)
  const name = localAgentName(store, agentId)
  const identity = identityOf(store, agentId)
  if (!name || !identity) return
  state.share.value = {
    agentId,
    name,
    identity,
    paused: false,
    approval: state.share.value?.approval ?? 'first'
  }
  announce(store)
}

/**
 * Stops sharing: prompts not yet answered are declined, the one the agent works on too, as no
 * answer can reach the room any more, and the room no longer sees the session.
 */
export function stopSharing(store: EditorStore): void {
  const state = roomAgentOf(store)
  for (const entry of state.entries.value) {
    if (entry.status === 'approval' || entry.status === 'queued' || entry.status === 'running') {
      putEntry(store, { ...entry, status: 'declined' })
    }
  }
  state.share.value = null
  state.acting.clear()
  announce(store)
}

export function setSharePaused(store: EditorStore, paused: boolean): void {
  const state = roomAgentOf(store)
  const share = state.share.value
  if (!share) return
  state.share.value = { ...share, paused }
  announce(store)
}

export function setApproval(store: EditorStore, approval: ApprovalMode): void {
  const state = roomAgentOf(store)
  const share = state.share.value
  if (!share) return
  state.share.value = { ...share, approval }
  announce(store)
}

/** The host lets a waiting prompt through; with "first" approval, its sender's later ones too. */
export function approvePrompt(store: EditorStore, id: string): void {
  const state = roomAgentOf(store)
  const entry = state.entries.value.find((candidate) => candidate.id === id)
  if (entry?.status !== 'approval') return
  const sender = state.senders.get(entry.id)
  if (sender) state.approved.add(sender)
  putEntry(store, { ...entry, status: 'queued' })
}

export function declinePrompt(store: EditorStore, id: string): void {
  const entry = roomAgentOf(store).entries.value.find((candidate) => candidate.id === id)
  if (entry?.status !== 'approval' && entry?.status !== 'queued') return
  putEntry(store, { ...entry, status: 'declined' })
}

/** Who the host is among the senders of its own session's prompts. */
const HOST_SENDER = 'host'

/**
 * A prompt reaches the hosted session: queued, waiting for approval, or declined. `sender` is who
 * sent it, as the room says when it arrives (`RoomAgentLink.identityOf`); `author`, the name it
 * shows with.
 */
function hostPrompt(
  store: EditorStore,
  prompt: { id: string; text: string; author: string; sender: string; role: AgentRole }
): void {
  const state = roomAgentOf(store)
  const share = state.share.value
  if (state.entries.value.some((entry) => entry.id === prompt.id)) return
  const waiting = state.entries.value.filter(
    (entry) =>
      state.senders.get(entry.id) === prompt.sender &&
      (entry.status === 'approval' || entry.status === 'queued')
  ).length
  const waits =
    prompt.sender !== HOST_SENDER &&
    (share?.approval === 'every' ||
      (share?.approval === 'first' && !state.approved.has(prompt.sender)))
  let status: EntryStatus = waits ? 'approval' : 'queued'
  if (!share || share.paused || waiting >= MAX_WAITING_PER_PERSON) status = 'declined'
  const entry: TranscriptEntry = {
    id: prompt.id,
    kind: 'prompt',
    author: prompt.author,
    to: sharedAgentName(store) ?? '',
    text: prompt.text,
    at: Date.now(),
    status,
    role: prompt.role
  }
  state.senders.set(entry.id, prompt.sender)
  putEntry(store, entry)
  const notice = status === 'approval' ? state.link?.waiting?.(entry) : undefined
  if (notice) state.notices.set(entry.id, notice)
}

/**
 * Sends `text` to the session `hostPeerId` shares, or to our own shared session when null. A
 * peer's prompt shows at once as waiting, until the host's transcript says what became of it.
 */
export function sendPrompt(store: EditorStore, hostPeerId: string | null, text: string): string {
  const state = roomAgentOf(store)
  const id = crypto.randomUUID()
  const trimmed = text.trim()
  if (!trimmed) return id
  const author = state.link?.ourName() ?? ''
  if (hostPeerId === null) {
    hostPrompt(store, { id, text: trimmed, author, sender: HOST_SENDER, role: 'edit' })
    return id
  }
  const session = state.remote.value.get(hostPeerId)
  if (!session) return id
  const pending: TranscriptEntry = {
    id,
    kind: 'prompt',
    author,
    to: session.offer.agent ?? '',
    text: trimmed,
    at: Date.now(),
    status: 'queued'
  }
  setRemote(store, hostPeerId, { ...session, entries: [...session.entries, pending] })
  state.link?.send({ type: 'prompt', id, text: trimmed }, hostPeerId)
  return id
}

function setRemote(store: EditorStore, peerId: string, session: RemoteSession | null): void {
  const state = roomAgentOf(store)
  const next = new Map(state.remote.value)
  if (session) next.set(peerId, session)
  else next.delete(peerId)
  state.remote.value = next
}

function putRemoteEntry(store: EditorStore, peerId: string, entry: TranscriptEntry): void {
  const session = roomAgentOf(store).remote.value.get(peerId)
  if (!session) return
  const index = session.entries.findIndex((existing) => existing.id === entry.id)
  const entries =
    index === -1
      ? bounded([...session.entries, entry])
      : session.entries.map((existing, at) => (at === index ? entry : existing))
  setRemote(store, peerId, { ...session, entries })
}

/** Handles a peer's message; the transport passes every shared-session message here. */
export function receiveRoomAgent(
  store: EditorStore,
  message: RoomAgentMessage,
  peerId: string
): void {
  const state = roomAgentOf(store)
  switch (message.type) {
    case 'hello':
      if (state.share.value) {
        announce(store, peerId)
        state.link?.send({ type: 'history', entries: [...state.entries.value] }, peerId)
      }
      return
    case 'offer': {
      const { type: _type, ...offer } = message
      if (offer.agent === null) {
        setRemote(store, peerId, null)
        return
      }
      const session = state.remote.value.get(peerId)
      setRemote(store, peerId, { peerId, offer, entries: session?.entries ?? [] })
      return
    }
    case 'history': {
      const session = state.remote.value.get(peerId)
      if (session) setRemote(store, peerId, { ...session, entries: message.entries })
      return
    }
    case 'entry':
      putRemoteEntry(store, peerId, message.entry)
      return
    case 'prompt':
      if (!state.link) return
      // Who sent it is asked of the room as it arrives, so a peer who renamed itself to someone
      // approved is still itself.
      hostPrompt(store, {
        id: message.id,
        text: message.text,
        author: state.link.nameOf(peerId),
        sender: state.link.identityOf(peerId),
        role: state.link.roleOf(peerId)
      })
  }
}

/** A peer left: its shared session goes with it. */
export function roomAgentPeerLeft(store: EditorStore, peerId: string): void {
  setRemote(store, peerId, null)
}

/** A peer came: it hears about the session this app shares, and its transcript. */
export function roomAgentPeerJoined(store: EditorStore, peerId: string): void {
  receiveRoomAgent(store, { type: 'hello' }, peerId)
}

/** Connects the shared sessions to the room; returns what disconnects them. */
export function linkRoomAgent(store: EditorStore, link: RoomAgentLink): () => void {
  const state = roomAgentOf(store)
  state.link = link
  link.send({ type: 'hello' })
  if (state.share.value) announce(store)
  return () => {
    if (state.link === link) state.link = null
    state.remote.value = new Map()
  }
}

/**
 * Our agent `agentId` left, as its program closed or crashed: if it is the agent this app shares,
 * the prompt it was working on waits again, ahead of later ones, for the session's next agent, so
 * no prompt stays running for an agent that is gone. One `returning`, gone with a program that may
 * come back to it (`roomAgentBack`), keeps its place meanwhile, which another session of the same
 * program would otherwise take (`isSharedAgent`).
 */
export function roomAgentLeft(store: EditorStore, agentId: string, returning = false): void {
  const state = roomAgentOf(store)
  if (returning) state.away.add(agentId)
  else state.away.delete(agentId)
  const acting = state.acting.delete(agentId)
  if (!acting && state.share.value?.agentId !== agentId) return
  for (const entry of state.entries.value) {
    if (entry.status === 'running') putEntry(store, { ...entry, status: 'queued' })
  }
}

/** Our agent that went away with its program (`roomAgentLeft`) is back, as `agentId` now. */
export function roomAgentBack(store: EditorStore, previousId: string, agentId: string): void {
  const state = roomAgentOf(store)
  if (!state.away.delete(previousId)) return
  const share = state.share.value
  if (share?.agentId === previousId) state.share.value = { ...share, agentId }
}

/** Whose prompt our agent `agentId` works on now, and the role it acts within. */
export function actingFor(
  store: EditorStore,
  agentId: string
): { name: string; role: AgentRole } | null {
  return roomAgentOf(store).acting.get(agentId) ?? null
}

const ROLE_WORDS: Record<AgentRole, string> = {
  edit: 'edit',
  comment: 'only comment',
  view: 'only view'
}

/** What `get_room_messages` answers for our agent `agentId`. */
export function takeNextPrompt(store: EditorStore, agentId: string) {
  const state = roomAgentOf(store)
  const share = state.share.value
  if (!share || !isSharedAgent(store, agentId)) {
    return { shared: false, note: 'The person running you has not shared you with the room.' }
  }
  const running = state.entries.value.find((entry) => entry.status === 'running')
  const queued = state.entries.value.filter((entry) => entry.status === 'queued')
  if (running) {
    return {
      shared: true,
      paused: share.paused,
      prompt: running,
      waiting: queued.length,
      note: 'Finish this prompt and answer it with reply_room_message before taking the next.'
    }
  }
  const next = queued.at(0)
  if (!next) return { shared: true, paused: share.paused, prompt: null, waiting: 0 }
  const taken: TranscriptEntry = { ...next, status: 'running' }
  putEntry(store, taken)
  state.acting.set(agentId, { name: next.author, role: next.role ?? 'edit' })
  return {
    shared: true,
    paused: share.paused,
    prompt: taken,
    waiting: queued.length - 1,
    note: `This prompt is from ${next.author}, who may ${ROLE_WORDS[next.role ?? 'edit']}; you act within that until you answer it. Answer with reply_room_message.`
  }
}

/** The agent `agentId` answers the prompt `id`; `done` ends its work on it. */
export function replyToPrompt(
  store: EditorStore,
  agentId: string,
  reply: { id: string; text: string; done: boolean }
) {
  const state = roomAgentOf(store)
  if (!isSharedAgent(store, agentId)) {
    throw new Error('The person running you has not shared you with the room')
  }
  const prompt = state.entries.value.find(
    (entry) => entry.id === reply.id && entry.kind === 'prompt'
  )
  if (!prompt) throw new Error(`No prompt ${reply.id} in this room's shared session`)
  const name = sharedAgentName(store) ?? ''
  putEntry(store, {
    id: crypto.randomUUID(),
    kind: 'reply',
    author: name,
    to: prompt.author,
    text: reply.text,
    at: Date.now(),
    status: 'done',
    replyTo: prompt.id
  })
  if (reply.done) {
    putEntry(store, { ...prompt, status: 'done' })
    state.acting.delete(agentId)
  }
  return { answered: prompt.id, done: reply.done }
}

/**
 * The prompts waiting for our agent `agentId`, without taking any: for a client that has them
 * pushed to it (`packages/mcp/src/tool/teammates/channel.ts`); the agent still takes each with
 * `get_room_messages`.
 */
export function waitingPrompts(store: EditorStore, agentId: string) {
  if (!isSharedAgent(store, agentId)) return []
  return roomAgentOf(store)
    .entries.value.filter((entry) => entry.kind === 'prompt' && entry.status === 'queued')
    .map(({ id, author, role, text }) => ({ id, author, role: role ?? 'edit', text }))
}
