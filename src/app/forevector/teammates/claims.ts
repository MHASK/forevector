/**
 * Frames an agent holds while it works in them, so agents in one room stay out of
 * each other's way. An agent holds a frame (a top-level layer, or a section's child, as
 * `placeOf` finds it) from its first edit there, or from `claim_frames`, until it releases it,
 * goes three minutes without an edit there, or leaves; the claim travels in its presence
 * (`claims`), so every app in the room sees it, each with what the agent holds it for. Another
 * agent's edit in a held frame is refused with who holds it and what for (`agent-calls.ts`);
 * people are never held back. Two agents claiming at once both hold it until the later one's next
 * edit, which the earlier claim wins.
 */
import type { SceneNode } from '@onnich/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'
import { placeOf } from '@/app/forevector/activity/edits'
import { presenceOf, type AgentHandle } from '@/app/presence/registry'
import { MAX_AGENT_CLAIMS } from '@/app/presence/schema'
import type { AgentClaim, AgentPresence } from '@/app/presence/types'

import { agentDisplayName } from './label'

/** A claim with no edit in its frame for this long lapses. */
export const CLAIM_IDLE_MS = 3 * 60_000
/**
 * A peer's claim older than this by our clock is passed by even if its app never dropped it; the
 * margin covers clocks that disagree.
 */
const STALE_MS = 2 * CLAIM_IDLE_MS

/** A frame an agent in the room holds, with whose agent it is. */
export interface ClaimHolder {
  readonly agentId: string
  /** As the room shows the agent: "Codex · Nblessing". */
  readonly name: string
  readonly owner: string | null
  /** One of this app's agents. */
  readonly local: boolean
  /** What it holds this frame for, as it said when it claimed it. */
  readonly task: string | null
  readonly claim: AgentClaim
}

/** Every claim in the room, ours and our peers', but those that lapsed. */
export function claimHolders(store: EditorStore, now = Date.now()): ClaimHolder[] {
  const presence = presenceOf(store)
  const holders: ClaimHolder[] = []
  const add = (agent: AgentPresence, name: string, owner: string | null, local: boolean) => {
    // Our own lapse by our clock, even when a throttled timer has not dropped them yet.
    const lapse = local ? CLAIM_IDLE_MS : STALE_MS
    for (const claim of agent.claims ?? []) {
      if (now - claim.at >= lapse) continue
      holders.push({ agentId: agent.id, name, owner, local, task: claim.task ?? null, claim })
    }
  }
  const owner = presence.ownerName.value
  for (const agent of presence.agents.value) add(agent, agentDisplayName(agent, owner), owner, true)
  for (const peer of presence.peers.value) {
    for (const agent of peer.agents) {
      add(agent, agentDisplayName(agent, peer.name), agent.owner ?? peer.name, false)
    }
  }
  return holders
}

/** The frames `ids` are in, by the frame's ID; a layer on a page itself is in none. */
export function framesOf(store: EditorStore, ids: Iterable<string>): Map<string, SceneNode> {
  const frames = new Map<string, SceneNode>()
  for (const id of ids) {
    const frame = placeOf(store.graph, id)?.frame
    if (frame) frames.set(frame.id, frame)
  }
  return frames
}

/** The earlier claim first; at the same moment, the lower agent ID. */
function byClaimOrder(a: ClaimHolder, b: ClaimHolder): number {
  return a.claim.since - b.claim.since || a.agentId.localeCompare(b.agentId)
}

/** Who holds `frameId` ahead of the agent `agentId`, or null when nobody else does. */
export function heldBy(store: EditorStore, frameId: string, agentId: string): ClaimHolder | null {
  const first = claimHolders(store)
    .filter((holder) => holder.claim.id === frameId)
    .toSorted(byClaimOrder)
    .at(0)
  return first && first.agentId !== agentId ? first : null
}

function claimsOf(store: EditorStore, agentId: string): AgentClaim[] {
  return presenceOf(store).agents.value.find((agent) => agent.id === agentId)?.claims ?? []
}

const pruneTimers = new Map<string, ReturnType<typeof setTimeout>>()

/** Drops the agent's lapsed claims now, and again when the next one lapses. */
function schedulePrune(store: EditorStore, handle: Pick<AgentHandle, 'id' | 'update'>): void {
  clearTimeout(pruneTimers.get(handle.id))
  pruneTimers.delete(handle.id)
  const claims = claimsOf(store, handle.id)
  if (claims.length === 0) return
  const now = Date.now()
  const live = claims.filter((claim) => now - claim.at < CLAIM_IDLE_MS)
  if (live.length !== claims.length) {
    handle.update(live.length === 0 ? { claims: live, task: undefined } : { claims: live })
  }
  if (live.length === 0) return
  let oldest = now
  for (const claim of live) oldest = Math.min(oldest, claim.at)
  const next = oldest + CLAIM_IDLE_MS - now
  pruneTimers.set(
    handle.id,
    setTimeout(() => schedulePrune(store, handle), Math.max(next, 1_000))
  )
}

/**
 * The agent holds `frameIds` from now: a frame it held keeps when it took it, and each counts its
 * last edit as now. Given a `task`, those frames are held for it (an empty one for nothing);
 * without one, each keeps what it was held for. The most it holds at once is presence's limit;
 * the least recently edited go.
 */
export function claimFrames(
  store: EditorStore,
  handle: Pick<AgentHandle, 'id' | 'update'>,
  frameIds: Iterable<string>,
  task?: string
): AgentClaim[] {
  const now = Date.now()
  const claims = new Map(claimsOf(store, handle.id).map((claim) => [claim.id, claim]))
  for (const id of frameIds) {
    const held = claims.get(id)
    const forTask = task === undefined ? held?.task : task || undefined
    claims.set(id, {
      id,
      since: held?.since ?? now,
      at: now,
      ...(forTask ? { task: forTask } : {})
    })
  }
  const next = [...claims.values()].toSorted((a, b) => b.at - a.at).slice(0, MAX_AGENT_CLAIMS)
  if (task === undefined) handle.update({ claims: next })
  else handle.update({ claims: next, task: task || undefined })
  schedulePrune(store, handle)
  return next
}

/** The agent lets go of `frameIds`, or of every frame; returns the frames it let go of. */
export function releaseFrames(
  store: EditorStore,
  handle: Pick<AgentHandle, 'id' | 'update'>,
  frameIds?: readonly string[]
): string[] {
  const claims = claimsOf(store, handle.id)
  const released = claims.filter((claim) => !frameIds || frameIds.includes(claim.id))
  const kept = claims.filter((claim) => !released.includes(claim))
  handle.update(kept.length === 0 ? { claims: kept, task: undefined } : { claims: kept })
  schedulePrune(store, handle)
  return released.map((claim) => claim.id)
}

/** "2 min ago" or "40 s ago", for an agent reading who holds what. */
export function ago(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  return seconds < 90 ? `${seconds} s ago` : `${Math.round(seconds / 60)} min ago`
}
