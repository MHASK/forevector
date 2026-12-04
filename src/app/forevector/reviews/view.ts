/**
 * Forevector: what the editor shows of a review (user, 2026-12-04: "Reviews"), worked out apart
 * from the components that show it: the frames a selection asks about, where the canvas menu puts
 * Request review…, a review thread as its messages and steps in order, where a review stands for
 * one person in the comments list, which reviews the panel's Reviews tab lists, the colour each
 * face is drawn in, and whom the request popover offers as someone types.
 */
import type {
  CommentImage,
  CommentReply,
  CommentReview,
  CommentReviewer,
  CommentReviewEvent,
  CommentThread,
  SceneGraph,
  SceneNode
} from '@open-pencil/scene-graph'
import { isReviewThread, type ReviewState } from '@open-pencil/scene-graph/comments'
import type { Color } from '@open-pencil/scene-graph/primitives'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

/** The layers a review covers as frames: frames, components and their sets, and instances. */
const FRAME_TYPES: ReadonlySet<SceneNode['type']> = new Set([
  'FRAME',
  'COMPONENT',
  'COMPONENT_SET',
  'INSTANCE'
])

/** The top-level layer `id` is in, past the sections around it; null on no page. */
function topLayer(graph: Pick<SceneGraph, 'getNode'>, id: string): SceneNode | null {
  let node = graph.getNode(id)
  let top: SceneNode | null = null
  for (let depth = 0; node && depth < 512; depth++) {
    if (node.type === 'CANVAS') return top
    if (node.type !== 'SECTION') top = node
    node = node.parentId ? graph.getNode(node.parentId) : undefined
  }
  return null
}

/** The frames a section holds, in the sections inside it too. */
function sectionFrames(graph: Pick<SceneGraph, 'getNode'>, section: SceneNode): string[] {
  return section.childIds.flatMap((id) => {
    const node = graph.getNode(id)
    if (!node) return []
    if (node.type === 'SECTION') return sectionFrames(graph, node)
    return FRAME_TYPES.has(node.type) ? [node.id] : []
  })
}

/**
 * The top-level frames a selection asks a review of, each once, in the order chosen: a layer
 * counts as the top-level frame it is in, a section as the frames in it. Empty when none is a
 * frame, as for a lone shape on the page.
 */
export function reviewFrameIds(
  graph: Pick<SceneGraph, 'getNode'>,
  ids: Iterable<string>
): string[] {
  const frames = new Set<string>()
  for (const id of ids) {
    const node = graph.getNode(id)
    if (!node) continue
    if (node.type === 'SECTION') {
      for (const frame of sectionFrames(graph, node)) frames.add(frame)
      continue
    }
    const top = topLayer(graph, id)
    if (top && FRAME_TYPES.has(top.type)) frames.add(top.id)
  }
  return [...frames]
}

/** The canvas menu's Select layer entry, which Request review… follows. */
const SELECT_LAYER_TEST_ID = 'context-select-layer'

/**
 * The canvas or layer menu with Request review… as a group of its own at the start, after Select
 * layer where the menu has it, as the design draws it.
 */
export function withReviewRequest(entries: readonly MenuEntry[], entry: MenuEntry): MenuEntry[] {
  const first = entries.at(0)
  const afterSelect = first && !first.separator && first.testId === SELECT_LAYER_TEST_ID
  const at = afterSelect && entries.at(1)?.separator ? 2 : 0
  return [...entries.slice(0, at), entry, { separator: true }, ...entries.slice(at)]
}

/** A message of a review thread: its note, or a reply someone wrote. */
export interface ReviewMessageEntry {
  readonly kind: 'message'
  readonly id: string
  readonly author: string
  readonly color: Color | undefined
  readonly agent: string | undefined
  readonly at: string
  readonly text: string
  readonly images: readonly CommentImage[] | undefined
  /** Whether it is a reply, which may be deleted, rather than the note that asked. */
  readonly reply: boolean
}

/** A step of a review: a reviewer approved or asked for changes, or a change reopened it. */
export interface ReviewEventEntry {
  readonly kind: 'event'
  readonly id: string
  readonly author: string
  readonly at: string
  readonly event: CommentReviewEvent
}

export type ReviewTimelineEntry = ReviewMessageEntry | ReviewEventEntry

/**
 * A review thread as it reads, oldest first: the note that asked, then each reply and each step.
 * A reply that records a step and says nothing shows as the step alone.
 */
export function reviewTimeline(thread: CommentThread): ReviewTimelineEntry[] {
  const note = messageOf(thread, false)
  const replies = thread.replies
    .filter((reply) => !reply.deleted)
    .map((reply, index) => ({ reply, index }))
    .toSorted((a, b) => a.reply.createdAt.localeCompare(b.reply.createdAt) || a.index - b.index)
  const rest = replies.flatMap(({ reply }): ReviewTimelineEntry[] => {
    if (reply.review) {
      return [
        {
          kind: 'event',
          id: reply.id,
          author: reply.author,
          at: reply.createdAt,
          event: reply.review
        }
      ]
    }
    if (!reply.text && !reply.images?.length) return []
    return [messageOf(reply, true)]
  })
  return [note, ...rest]
}

/** A thread's note or a reply as a message of the review. */
function messageOf(entry: CommentThread | CommentReply, reply: boolean): ReviewMessageEntry {
  return {
    kind: 'message',
    id: entry.id,
    author: entry.author,
    color: entry.authorColor,
    agent: entry.agent,
    at: entry.createdAt,
    text: entry.text,
    images: entry.images,
    reply
  }
}

/** How many replies people wrote, the steps the review recorded left out. */
export function writtenReplyCount(thread: CommentThread): number {
  return thread.replies.filter((reply) => !reply.deleted && !reply.review).length
}

/** Where a review stands, as the comments list says it to one person. */
export type ReviewListStatus =
  | { readonly kind: 'reopened' }
  | { readonly kind: 'waitingForYou' }
  | { readonly kind: 'changes' }
  | { readonly kind: 'approved'; readonly approved: number; readonly total: number }

/**
 * What the comments list says of a review to `me`: changed after approval, waiting for them, that
 * someone asked for changes, or how many approved.
 */
export function reviewListStatus(state: ReviewState, me: string | null): ReviewListStatus {
  if (state.phase === 'reopened') return { kind: 'reopened' }
  const mine = me === null ? undefined : state.reviewers.find((reviewer) => reviewer.id === me)
  if (mine?.status === 'waiting') return { kind: 'waitingForYou' }
  if (state.reviewers.some((reviewer) => reviewer.status === 'changes')) return { kind: 'changes' }
  return { kind: 'approved', approved: state.approved, total: state.total }
}

/** A comment thread that is a review. */
export type ReviewThread = CommentThread & { review: CommentReview }

/**
 * The reviews the right panel's Reviews tab lists for a page, by number: every review on it,
 * open, approved or closed (an approval closes its thread too), never a deleted one. The tab's
 * count is the same list's length (`header.ts`, `listed`), so the two agree.
 */
export function pageReviews(threads: readonly CommentThread[], pageId: string): ReviewThread[] {
  return threads
    .filter(
      (thread): thread is ReviewThread => isReviewThread(thread) && thread.review.pageId === pageId
    )
    .toSorted((a, b) => a.review.number - b.review.number)
}

/** A name with the colour it was last seen in, as threads and the room keep them. */
export interface NamedColor {
  readonly name: string
  readonly color?: Color
}

/** Each name's colour, from what the thread recorded and then what the room says now. */
export function knownColors(
  thread: CommentThread | null,
  room: readonly NamedColor[]
): Map<string, Color> {
  const colors = new Map<string, Color>()
  const entries: NamedColor[] = thread
    ? [
        { name: thread.author, color: thread.authorColor },
        ...thread.replies.map((reply) => ({ name: reply.author, color: reply.authorColor }))
      ]
    : []
  for (const entry of [...entries, ...room]) {
    if (entry.color) colors.set(entry.name, entry.color)
  }
  return colors
}

/** A name's colour: the one it is known by, else one of `palette` the name always picks. */
export function colorOfName(
  name: string,
  known: ReadonlyMap<string, Color>,
  palette: readonly Color[]
): Color | undefined {
  const found = known.get(name)
  if (found || palette.length === 0) return found
  let sum = 0
  for (const char of name) sum = (sum * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003
  return palette[sum % palette.length]
}

/** An agent's message author, "Claude Code · Mo", as the agent and the person it works for. */
export function agentAuthorParts(author: string): { name: string; owner: string | null } {
  const at = author.lastIndexOf(' · ')
  if (at <= 0) return { name: author, owner: null }
  return { name: author.slice(0, at), owner: author.slice(at + 3) || null }
}

/** What a reviewer is called: "Codex · Nblessing" for an agent, the name for a person. */
function labelOf(reviewer: Pick<CommentReviewer, 'kind' | 'name' | 'owner'>): string {
  return reviewer.kind === 'agent' && reviewer.owner
    ? `${reviewer.name} · ${reviewer.owner}`
    : reviewer.name
}

/** The candidates not chosen yet whose name holds `query`; all of them for none. */
export function candidateMatches(
  candidates: readonly CommentReviewer[],
  chosen: readonly CommentReviewer[],
  query: string
): CommentReviewer[] {
  const taken = new Set(chosen.map((reviewer) => reviewer.id))
  const said = query.trim().toLocaleLowerCase()
  return candidates.filter(
    (candidate) =>
      !taken.has(candidate.id) && (!said || labelOf(candidate).toLocaleLowerCase().includes(said))
  )
}

/**
 * Whom Add adds for what was typed: the candidate of that name, else the first whose name holds
 * it, else a person by the typed name, who need not be here now. Nobody for nothing typed, or
 * for someone chosen already.
 */
export function reviewerToAdd(
  candidates: readonly CommentReviewer[],
  chosen: readonly CommentReviewer[],
  query: string,
  person: (name: string) => CommentReviewer
): CommentReviewer | null {
  const said = query.trim()
  if (!said) return null
  const matches = candidateMatches(candidates, chosen, said)
  const exact = matches.find(
    (candidate) => labelOf(candidate).toLocaleLowerCase() === said.toLocaleLowerCase()
  )
  const found = exact ?? matches.at(0)
  if (found) return found
  const typed = person(said)
  return chosen.some((reviewer) => reviewer.id === typed.id) ? null : typed
}
