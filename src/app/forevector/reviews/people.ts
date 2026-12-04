/**
 * Forevector: who takes part in a review (user, 2026-12-04: "Reviews"): this tab's person, and
 * whom they can ask, the people in the file's room and the agents there, ours and theirs, each as
 * a `CommentReviewer`. People are known by the name the room shows them by, as rooms carry no
 * account; an agent by its name and the person it works for, "Codex · Nblessing", with its logo.
 */
import type { CommentReviewer } from '@open-pencil/scene-graph'
import { agentReviewerId, personReviewerId } from '@open-pencil/scene-graph/comments'

import { useCollabIdentity } from '@/app/collab/identity'
import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/session'
import { agentLogo } from '@/app/forevector/ai/agent-logo'
import { agentRole } from '@/app/forevector/teammates/role'
import { presenceOf } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'

/** This tab's person's name: who they are in the file's room, else on this device. */
export function myName(store: EditorStore): string {
  return roomForStore(store)?.identity.name.value ?? useCollabIdentity().name.value
}

/** This tab's person as a reviewer. */
export function meAsReviewer(store: EditorStore): CommentReviewer {
  const name = myName(store)
  return { id: personReviewerId({ name }), kind: 'person', name }
}

/** A person as a reviewer, by their name in the room. */
export function personReviewer(name: string): CommentReviewer {
  return { id: personReviewerId({ name }), kind: 'person', name }
}

/** An agent as a reviewer: its program's name, the person it works for, and its logo. */
export function agentReviewer(agent: AgentPresence, owner: string | null): CommentReviewer {
  const name = agent.agent ?? agent.name
  const worksFor = agent.owner ?? owner ?? undefined
  const logo = agentLogo(agent)
  const reviewer: CommentReviewer = {
    id: agentReviewerId({ name, owner: worksFor }),
    kind: 'agent',
    name
  }
  if (worksFor) reviewer.owner = worksFor
  if (logo) reviewer.logo = logo
  return reviewer
}

/**
 * Whom this tab's person can ask: the people in the room and their agents, then this person's
 * own agents; nobody twice, and not the person themselves.
 */
export function reviewCandidates(store: EditorStore): CommentReviewer[] {
  const me = myName(store)
  const found = new Map<string, CommentReviewer>()
  const add = (reviewer: CommentReviewer) => {
    if (reviewer.kind === 'person' && reviewer.name === me) return
    if (!found.has(reviewer.id)) found.set(reviewer.id, reviewer)
  }
  const { peers, agents } = presenceOf(store)
  for (const peer of peers.value) add(personReviewer(peer.name))
  for (const peer of peers.value) {
    for (const agent of peer.agents) add(agentReviewer(agent, peer.name))
  }
  for (const agent of agents.value) add(agentReviewer(agent, me))
  return [...found.values()]
}

/** The name a reviewer shows as: "Codex · Nblessing" for an agent, the name for a person. */
export function reviewerLabel(reviewer: Pick<CommentReviewer, 'kind' | 'name' | 'owner'>): string {
  return reviewer.kind === 'agent' && reviewer.owner
    ? `${reviewer.name} · ${reviewer.owner}`
    : reviewer.name
}

/**
 * Whether this tab's person may review: anyone who may comment, so someone whose room role is to
 * view reads reviews and decides none.
 */
export function canReview(store: EditorStore): boolean {
  return agentRole(store) !== 'view'
}
