/**
 * Reviews for agents (user, 2026-12-04: "Reviews"). A review is a comment thread
 * pinned on the frames it covers, with reviewers who approve or ask for changes
 * (`@onnich/scene-graph/comments` `review.ts`); these tools write the thread and its decision
 * replies through `readComments` / `writeComments`, as the comment tools do, so a review travels
 * with the file and its room. The app keeps the rest: what the frames were at approval, reopening
 * when a covered frame changes, and Home's summaries (`src/app/forevector/reviews/watch.ts`).
 *
 * A review acts as the agent that calls: the app fills `caller` from the agent's session, and
 * `known` with the people and agents the room knows (`src/app/forevector/teammates/review-calls.ts`).
 * Neither input is offered to agents, so none can act as another.
 */
import * as v from 'valibot'

import type { CommentReviewer, CommentThread, SceneGraph, SceneNode } from '@onnich/scene-graph'
import {
  agentReviewerId,
  askReviewAgain,
  commentThreadNumbers,
  commentTimestamp,
  createCommentReply,
  createReviewThread,
  decideReview,
  isReviewThread,
  liveReplies,
  personReviewerId,
  readComments,
  reviewerFor,
  reviewState,
  writeComments,
  type CommentAuthor
} from '@onnich/scene-graph/comments'

import { graphOf } from '#core/figma-api/graph'
import { defineTool, noTargets, toolFailure, type ToolExposure } from '#core/tools/schema'

/** Who reviews and asks when the app names no agent. */
const UNNAMED_AGENT = 'Agent'
/** How an agent and the person it works for are written together, "Codex · Nblessing". */
const OWNER_SEPARATOR = ' · '
/** Separators people type between an agent and its owner. */
const TYPED_SEPARATOR = /\s*[·•|]\s*/

/** Inputs the app fills; no agent sees or sends them. */
const HIDDEN: ToolExposure = { mcp: false, ai: false, webmcp: false }

/** The calling agent, as the app knows it from its session. */
const callerSchema = v.optional(
  v.object({
    name: v.pipe(v.string(), v.minLength(1)),
    owner: v.optional(v.string()),
    logo: v.optional(v.string()),
    /** How it signs, "Codex · Nblessing". */
    label: v.optional(v.string())
  })
)

/** The people and agents the room knows, with their logos. */
const knownSchema = v.optional(
  v.array(
    v.object({
      id: v.string(),
      kind: v.picklist(['person', 'agent']),
      name: v.string(),
      owner: v.optional(v.string()),
      userId: v.optional(v.string()),
      logo: v.optional(v.string())
    })
  )
)

type Caller = NonNullable<v.InferOutput<typeof callerSchema>>

const reviewIdSchema = v.pipe(
  v.string(),
  v.minLength(1),
  v.description('Review id from list_reviews, or its number such as #12')
)

const askedReviewerSchema = v.strictObject({
  kind: v.pipe(v.picklist(['person', 'agent']), v.description('A person, or an agent')),
  name: v.pipe(
    v.string(),
    v.minLength(1),
    v.description('A person as the room shows them; an agent by its name, such as Codex')
  ),
  owner: v.optional(
    v.pipe(v.string(), v.description('For an agent, the person it works for, such as Nblessing'))
  )
})

type AskedReviewer = v.InferOutput<typeof askedReviewerSchema>

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
}

/** "Codex · Nblessing" for an agent with an owner, else its name. */
function labelOf(who: Pick<CommentReviewer, 'kind' | 'name' | 'owner'>): string {
  return who.kind === 'agent' && who.owner ? `${who.name}${OWNER_SEPARATOR}${who.owner}` : who.name
}

/** The calling agent as a reviewer, or an unnamed agent when the app named none. */
function callerReviewer(caller: Caller | undefined): CommentReviewer {
  const name = caller?.name.trim() || UNNAMED_AGENT
  const owner = caller?.owner?.trim() || undefined
  const reviewer: CommentReviewer = { id: agentReviewerId({ name, owner }), kind: 'agent', name }
  if (owner) reviewer.owner = owner
  if (caller?.logo) reviewer.logo = caller.logo
  return reviewer
}

/** The calling agent as `reviewerFor` looks it up. */
function callerWho(caller: Caller | undefined) {
  const { name, owner } = callerReviewer(caller)
  return { kind: 'agent' as const, name, ...(owner ? { owner } : {}) }
}

/** How the calling agent signs what it writes. */
function callerAuthor(caller: Caller | undefined): CommentAuthor {
  const name = caller?.label?.trim() || labelOf(callerReviewer(caller))
  return { name, agent: name }
}

/**
 * The reviewer an agent asked for: one the room knows by that name, with its logo, else a new
 * one. An agent written "Codex · Nblessing" is Codex working for Nblessing; an agent named
 * without its owner is the only one of that name the room knows.
 */
function resolveReviewer(asked: AskedReviewer, known: readonly CommentReviewer[]): CommentReviewer {
  let name = asked.name.trim()
  let owner = asked.owner?.trim() || undefined
  if (!name) throw new Error('Name each reviewer.')
  if (asked.kind === 'agent' && !owner) {
    const parts = name.split(TYPED_SEPARATOR)
    if (parts.length === 2 && parts[0] && parts[1]) [name, owner] = parts
  }
  const matches = known.filter(
    (reviewer) =>
      reviewer.kind === asked.kind &&
      sameName(reviewer.name, name) &&
      (asked.kind === 'person' || owner === undefined || sameName(reviewer.owner ?? '', owner))
  )
  if (matches.length > 1) {
    throw new Error(
      `"${name}" could be ${matches.map(labelOf).join(' or ')}; name the person it works for as owner.`
    )
  }
  if (matches[0]) return matches[0]
  return asked.kind === 'person'
    ? { id: personReviewerId({ name }), kind: 'person', name }
    : { id: agentReviewerId({ name, owner }), kind: 'agent', name, ...(owner ? { owner } : {}) }
}

/** The frame a layer is in: the top layer under its page, past any sections, as reviews cover. */
function frameOf(graph: SceneGraph, id: string): { frame: SceneNode; pageId: string } {
  const chain: SceneNode[] = []
  let node = graph.getNode(id)
  if (!node) throw new Error(`No layer ${id}`)
  for (let depth = 0; node && depth < 512; depth++) {
    if (node.type === 'CANVAS') {
      let index = chain.length - 1
      while (index > 0 && chain[index]?.type === 'SECTION') index--
      const frame = chain.at(index)
      if (!frame) throw new Error(`${node.name} is a page; pass the frames on it to review`)
      return { frame, pageId: node.id }
    }
    chain.push(node)
    node = node.parentId ? graph.getNode(node.parentId) : undefined
  }
  throw new Error(`${graph.getNode(id)?.name ?? id} is not on a page`)
}

/** The frames covering `ids`, in the order asked, all on one page. */
function reviewedFrames(graph: SceneGraph, ids: readonly string[]) {
  const frames = new Map<string, SceneNode>()
  let pageId: string | null = null
  for (const id of ids) {
    const found = frameOf(graph, id)
    if (pageId !== null && found.pageId !== pageId) {
      throw new Error(
        `A review covers frames on one page: ${found.frame.name} is on ${graph.getNode(found.pageId)?.name ?? found.pageId}, the others on ${graph.getNode(pageId)?.name ?? pageId}.`
      )
    }
    pageId = found.pageId
    frames.set(found.frame.id, found.frame)
  }
  if (pageId === null) throw new Error('Name at least one frame to review')
  return { pageId, frames: [...frames.values()] }
}

/** A review thread by id or by its number, "#12". */
function findReview(threads: readonly CommentThread[], id: string) {
  const numbers = commentThreadNumbers(threads)
  const wanted = /^#?(\d+)$/.exec(id.trim())
  const thread = threads.find(
    (entry) =>
      isReviewThread(entry) &&
      (entry.id === id || (wanted !== null && numberOf(entry, numbers) === Number(wanted[1])))
  )
  if (!thread || !isReviewThread(thread)) throw new Error(`No review ${id}`)
  return thread
}

function numberOf(thread: CommentThread, numbers: ReadonlyMap<string, number>): number {
  return numbers.get(thread.id) ?? thread.review?.number ?? 0
}

/** A person or an agent as the tools answer with them. */
function person(who: CommentReviewer) {
  return {
    kind: who.kind,
    name: who.name,
    ...(who.owner ? { owner: who.owner } : {}),
    label: labelOf(who)
  }
}

/** A review as list_reviews answers with it; `caller` marks whether it waits on them. */
function reviewSummary(
  graph: SceneGraph,
  thread: CommentThread,
  numbers: ReadonlyMap<string, number>,
  caller?: Caller
) {
  const review = thread.review
  const state = reviewState(thread)
  if (!review || !state) throw new Error(`${thread.id} is not a review`)
  const me = caller ? reviewerFor(review, callerWho(caller)) : undefined
  const mine = me ? state.reviewers.find((reviewer) => reviewer.id === me.id) : undefined
  return {
    id: thread.id,
    number: numberOf(thread, numbers),
    title: review.title,
    page: { id: review.pageId, name: graph.getNode(review.pageId)?.name ?? thread.pageName ?? '' },
    frames: review.frameIds.map((id) => {
      const node = graph.getNode(id)
      return node ? { id, name: node.name } : { id, name: '', deleted: true }
    }),
    requester: person(review.requester),
    reviewers: state.reviewers.map((reviewer) => ({
      ...person(reviewer),
      status: reviewer.status
    })),
    phase: state.phase,
    approved: `${state.approved}/${state.total}`,
    // The last reopening, while the review has not been approved since.
    reopened: state.reopened,
    // Where the calling agent stands, when it is a reviewer.
    you: mine ? { status: mine.status, waiting: mine.status === 'waiting' } : null,
    updated_at: state.updatedAt
  }
}

/** A review with its note and every step, as get_review answers with it. */
function reviewDetail(
  graph: SceneGraph,
  thread: CommentThread,
  numbers: ReadonlyMap<string, number>,
  caller?: Caller
) {
  const summary = reviewSummary(graph, thread, numbers, caller)
  const reviewers = thread.review?.reviewers ?? []
  const nameOf = (id: string | undefined) => {
    const found = reviewers.find((reviewer) => reviewer.id === id)
    return found ? labelOf(found) : (id ?? '')
  }
  const steps = liveReplies(thread).map((reply) => {
    const event = reply.review
    if (!event)
      return { kind: 'comment', author: reply.author, at: reply.createdAt, text: reply.text }
    if (event.kind === 'asked')
      return { kind: 'asked_again', author: reply.author, at: reply.createdAt }
    if (event.kind === 'reopened') {
      return {
        kind: 'reopened',
        author: reply.author,
        at: reply.createdAt,
        layers: event.layers ?? 0,
        by: event.by ?? ''
      }
    }
    return { kind: event.kind, reviewer: nameOf(event.reviewer), at: reply.createdAt }
  })
  return {
    ...summary,
    note: thread.text,
    requested_at: thread.review?.requestedAt ?? thread.createdAt,
    resolved: thread.resolved,
    steps,
    ...changedSinceApproval(summary)
  }
}

/**
 * How many layers changed since approval: those the reopening counted, or none while the review
 * stands approved, since an edit in its frames reopens it. Nothing for a review never approved.
 */
function changedSinceApproval(summary: ReturnType<typeof reviewSummary>) {
  if (summary.phase === 'reopened') return { changed_layers: summary.reopened?.layers ?? 0 }
  if (summary.phase === 'approved') return { changed_layers: 0 }
  return {}
}

/** Replaces one thread of the document's comments. */
function writeThread(graph: SceneGraph, threads: readonly CommentThread[], next: CommentThread) {
  writeComments(
    graph,
    threads.map((thread) => (thread.id === next.id ? next : thread))
  )
}

export const requestReview = defineTool({
  name: 'request_review',
  description:
    'Ask people or other agents to review frames, such as what you just changed. A review is a ' +
    'comment pinned on its frames with a number (#12), a title, your note, and reviewers who ' +
    'each approve or ask for changes. Pass the frames by layer id (a layer inside a frame ' +
    'counts as its frame; all on one page), a note saying what changed and what to check, and ' +
    'the reviewers: a person by the name the room shows them, an agent by its name and the ' +
    'person it works for, such as Codex and Nblessing (get_collaborators lists both). You are ' +
    'the requester. Once every reviewer approves, the review closes; an edit in its frames ' +
    'after that reopens it.',
  execution: { kind: 'sync', mutation: 'document' },
  input: v.strictObject({
    frames: v.pipe(
      v.array(v.pipe(v.string(), v.minLength(1))),
      v.minLength(1),
      v.description('Layer ids of the frames to review')
    ),
    title: v.optional(
      v.pipe(v.string(), v.description('The review’s title; the frames’ names if omitted'))
    ),
    note: v.pipe(
      v.string(),
      v.minLength(1),
      v.description('What changed and what the reviewers should check')
    ),
    reviewers: v.pipe(
      v.array(askedReviewerSchema),
      v.minLength(1),
      v.description('Who reviews: people and agents')
    ),
    caller: callerSchema,
    known: knownSchema
  }),
  inputExposure: { caller: HIDDEN, known: HIDDEN },
  // A review is a comment pinned on its frames, which stay as they are.
  targets: noTargets,
  execute: (figma, { frames: ids, title, note, reviewers: asked, caller, known = [] }) => {
    try {
      const graph = graphOf(figma)
      const { pageId, frames } = reviewedFrames(graph, ids)
      if (!note.trim()) return { error: 'Write a note saying what changed and what to check.' }
      const requester = callerReviewer(caller)
      const reviewers = asked
        .map((entry) => resolveReviewer(entry, known))
        .filter((reviewer) => reviewer.id !== requester.id)
      if (reviewers.length === 0) {
        return { error: 'Ask someone other than yourself to review.' }
      }
      const threads = readComments(graph)
      const thread = createReviewThread(graph, threads, {
        pageId,
        frameIds: frames.map((frame) => frame.id),
        title,
        note: note.trim(),
        author: callerAuthor(caller),
        requester,
        reviewers,
        now: commentTimestamp()
      })
      const next = [...threads, thread]
      writeComments(graph, next)
      return reviewDetail(graph, thread, commentThreadNumbers(next), caller)
    } catch (error) {
      return toolFailure(error)
    }
  }
})

export const listReviews = defineTool({
  name: 'list_reviews',
  description:
    'List the file’s reviews: each with its id, number (#12), title, page, frames, who asked, ' +
    'each reviewer’s status (waiting, approved, or changes), and its phase: open, approved, or ' +
    'reopened (a covered frame changed after approval, with how many layers and by whom). ' +
    'Approved ones only with include_approved. waiting_for_me lists only the reviews waiting ' +
    'on your decision; check it when you start and between steps of longer work.',
  execution: { kind: 'sync', mutation: 'none' },
  input: v.strictObject({
    waiting_for_me: v.optional(
      v.pipe(
        v.boolean(),
        v.description('Only reviews where you are a reviewer who has not decided')
      )
    ),
    include_approved: v.optional(
      v.pipe(v.boolean(), v.description('Also list reviews every reviewer approved'))
    ),
    caller: callerSchema
  }),
  inputExposure: { caller: HIDDEN },
  execute: (figma, { waiting_for_me, include_approved, caller }) => {
    try {
      const graph = graphOf(figma)
      const threads = readComments(graph)
      const numbers = commentThreadNumbers(threads)
      const reviews = threads
        .filter(isReviewThread)
        .map((thread) => reviewSummary(graph, thread, numbers, caller))
        .filter(
          (review) =>
            (include_approved || review.phase !== 'approved') &&
            (!waiting_for_me || review.you?.waiting === true)
        )
        .toSorted((a, b) => a.number - b.number)
      return { reviews }
    } catch (error) {
      return toolFailure(error)
    }
  }
})

export const getReview = defineTool({
  name: 'get_review',
  description:
    'One review by id or number (#12): its note, frames, who asked, each reviewer’s status, ' +
    'and every step in order (comments, approvals, requests for changes, reopenings); for an ' +
    'approved or reopened review, how many layers changed since approval. Look at its frames ' +
    'with export_image before you decide.',
  execution: { kind: 'sync', mutation: 'none' },
  input: v.strictObject({ id: reviewIdSchema, caller: callerSchema }),
  inputExposure: { caller: HIDDEN },
  execute: (figma, { id, caller }) => {
    try {
      const graph = graphOf(figma)
      const threads = readComments(graph)
      return reviewDetail(graph, findReview(threads, id), commentThreadNumbers(threads), caller)
    } catch (error) {
      return toolFailure(error)
    }
  }
})

/** Why the calling agent may not make `decision` on `thread`, or null when it may. */
function decisionRefusal(
  thread: ReturnType<typeof findReview>,
  numbers: ReadonlyMap<string, number>,
  decision: 'approve' | 'changes' | 'reply' | 'ask_again',
  said: string,
  caller: Caller | undefined
): string | null {
  if (decision === 'changes' && !said) return 'Say what to change in text when you ask for changes.'
  if (decision === 'reply' && !said) return 'A reply needs text.'
  if (decision === 'reply') return null
  const { review } = thread
  const named = `#${numberOf(thread, numbers)} "${review.title}"`
  const who = callerReviewer(caller)
  if (decision === 'ask_again') {
    if (who.id !== review.requester.id) {
      return `${labelOf(who)} did not ask for ${named}, so it cannot ask again; ${labelOf(review.requester)} did.`
    }
    return reviewState(thread)?.phase === 'approved'
      ? `${named} is approved; an edit in its frames reopens it, and then you can ask again.`
      : null
  }
  if (reviewerFor(review, callerWho(caller))) return null
  const names = review.reviewers.map(labelOf).join(', ')
  return `${labelOf(who)} is not a reviewer of ${named}, so it cannot ${decision === 'approve' ? 'approve it' : 'ask for changes'}. Its reviewers are ${names}. Use decision "reply" to comment on it.`
}

export const decideReviewTool = defineTool({
  name: 'review',
  description:
    'Decide a review you are a reviewer of: approve it, or ask for changes with text saying ' +
    'what to change; reply adds a comment to it without deciding. A review you asked for you ' +
    'can ask_again once you made the changes asked for, or after it reopened, so every ' +
    'reviewer looks again. Text may use Markdown. Once every reviewer approves, the review ' +
    'closes.',
  execution: { kind: 'sync', mutation: 'document' },
  input: v.strictObject({
    id: reviewIdSchema,
    decision: v.pipe(
      v.picklist(['approve', 'changes', 'reply', 'ask_again']),
      v.description(
        'approve; changes to ask for changes; reply to comment only; ask_again, as the one who asked, for a new round'
      )
    ),
    text: v.optional(
      v.pipe(
        v.string(),
        v.description('What you say; needed to ask for changes or to reply, optional otherwise')
      )
    ),
    caller: callerSchema
  }),
  inputExposure: { caller: HIDDEN },
  targets: noTargets,
  execute: (figma, { id, decision, text, caller }) => {
    try {
      const graph = graphOf(figma)
      const threads = readComments(graph)
      const numbers = commentThreadNumbers(threads)
      const thread = findReview(threads, id)
      const said = text?.trim() ?? ''
      const refused = decisionRefusal(thread, numbers, decision, said, caller)
      if (refused) return { error: refused }
      const author = callerAuthor(caller)
      const now = commentTimestamp()
      let next: CommentThread = said
        ? {
            ...thread,
            updatedAt: now,
            replies: [...thread.replies, createCommentReply(author, said, now)]
          }
        : thread
      const reviewer = reviewerFor(thread.review, callerWho(caller))
      if (decision === 'ask_again') {
        next = askReviewAgain(next, { author, now: commentTimestamp() })
      } else if (decision !== 'reply' && reviewer) {
        next = decideReview(next, {
          reviewer: reviewer.id,
          kind: decision === 'approve' ? 'approved' : 'changes',
          author,
          now: commentTimestamp()
        })
      }
      writeThread(graph, threads, next)
      return reviewDetail(graph, next, numbers, caller)
    } catch (error) {
      return toolFailure(error)
    }
  }
})
