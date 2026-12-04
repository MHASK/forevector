/**
 * Forevector: an agent's call of a review tool (`@open-pencil/core/tools` `reviews.ts`) acts as
 * that agent. Its session says which of our agents it is, and the room gives its name, the person
 * it works for and its logo, "Codex · Nblessing", which is who it is as a reviewer
 * (`reviews/people.ts`), so the review it asks for is its own and the decision it makes counts
 * only where it is a reviewer. The call also carries everyone the room knows, so the reviewers it
 * names get their logos. Agents never send either: the tools hide both inputs from them.
 */
import type { EditorStore } from '@/app/editor/active-store'
import {
  meAsReviewer,
  myName,
  reviewCandidates,
  agentReviewer
} from '@/app/forevector/reviews/people'
import { presenceOf, type AgentHandle } from '@/app/presence/registry'

import type { AgentCall } from './agent-calls'
import { agentDisplayName } from './label'

/** The review tools, which act as the agent calling. */
const REVIEW_TOOLS: ReadonlySet<string> = new Set([
  'request_review',
  'list_reviews',
  'get_review',
  'review'
])
/** Those that write the document's comments. */
const REVIEW_WRITERS: ReadonlySet<string> = new Set(['request_review', 'review'])

export function isReviewTool(name: string): boolean {
  return REVIEW_TOOLS.has(name)
}

/** The calling agent as the review tools take it. */
export interface ReviewCaller {
  name: string
  owner?: string
  logo?: string
  /** How it signs, "Codex · Nblessing". */
  label: string
}

/** The calling agent, our agent `handle`, as a reviewer: its program, its owner and its logo. */
export function reviewCaller(store: EditorStore, handle: AgentHandle): ReviewCaller {
  const presence = presenceOf(store)
  const owner = presence.ownerName.value ?? myName(store)
  const self = presence.agents.value.find((agent) => agent.id === handle.id)
  if (!self) return { name: handle.name, label: handle.name }
  const reviewer = agentReviewer(self, owner)
  const caller: ReviewCaller = { name: reviewer.name, label: agentDisplayName(self, owner) }
  if (reviewer.owner) caller.owner = reviewer.owner
  if (reviewer.logo) caller.logo = reviewer.logo
  return caller
}

/**
 * A review tool's call: as our agent `handle` when one makes it, with the people and agents the
 * room knows. One that writes goes into the comments as a person's comment does
 * (`AgentCall.asComment`), for every role: a request or a decision changes no layer, so its agent
 * shows as at work, not as editing the file, and the tab of someone who may only comment takes it.
 */
export function openReviewCall(
  store: EditorStore,
  handle: AgentHandle | null,
  toolName: string,
  args: Record<string, unknown>
): AgentCall {
  const { caller: _sent, known: _listed, ...called } = args
  const sent: Record<string, unknown> = called
  if (handle) sent.caller = reviewCaller(store, handle)
  if (toolName === 'request_review') sent.known = [meAsReviewer(store), ...reviewCandidates(store)]
  return {
    args: sent,
    asComment: REVIEW_WRITERS.has(toolName),
    finish: () => undefined
  }
}
