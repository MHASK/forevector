/**
 * Forevector: a task as a card of the Board, the task that owns its change set (plans:
 * `versions-build.md`, Decisions). Aura draws every workspace as one `WorkspaceOverview` row and
 * decides each of its fields in one place (aura-shell `components/workspaces/workspacesOverview.ts`);
 * this is that place for a task: its derived stage, its churn, who is on it, and its one next
 * step. A field nothing has said stays empty rather than guessed. Plain data in, plain data out.
 */
import { MINUTE_MS } from '@open-pencil/std/timing'

import { runOpen } from '@/app/forevector/work/model'
import type { FileKey, Stage, Task, TaskStatus, WorkSnapshot } from '@/app/forevector/work/types'

import { branchOfTask, mergeBlocks, taskStage } from '../model'
import type { Branch, Churn, Review } from '../types'

/**
 * The one step a card offers, in Aura's order of precedence (`copyWorkflow`,
 * workspacesOverview.ts:110-170): start the work, ask for a review of what changed, answer the
 * changes asked for, merge what was approved, archive what is over. A task put In review by hand,
 * with no branch to review, opens what it points at.
 */
export type NextAction =
  | 'start'
  | 'request-review'
  | 'address-feedback'
  | 'merge'
  | 'archive'
  | 'open'

/** How long after a person's last edit they still count as working on it. */
export const WORKING_WINDOW_MS = 5 * MINUTE_MS

/** One line under the title (`copySummary`, workspacesOverview.ts:173-184). */
export type CardSummary =
  /** The agent asked a question and waits (`<label> needs you`). */
  | { readonly kind: 'needs-you'; readonly agent: string }
  /** People editing the branch now, by user id, and the agent running on it. */
  | { readonly kind: 'working'; readonly people: readonly string[]; readonly agent: string | null }
  /** The latest verdict on the latest round. */
  | {
      readonly kind: 'verdict'
      readonly verdict: 'approve' | 'changes'
      readonly by: string
      readonly agent: string | null
      readonly note: string | null
    }
  /** The latest note left on the branch: a round's or a comment's. */
  | {
      readonly kind: 'note'
      readonly by: string
      readonly agent: string | null
      readonly text: string
    }

/** A task with what its card shows. */
export interface TaskCard {
  readonly id: string
  readonly task: Task
  readonly branch: Branch | null
  /** Its Board column (`taskStage`). */
  readonly stage: Stage
  /** The file its work is on: its branch's main, else the file it points at. */
  readonly fileKey: FileKey | null
  /** Its branch's lines added and removed, a property counting as a line; null before any. */
  readonly churn: Churn | null
  readonly next: NextAction | null
  /** An agent is running on it now, as Aura's working mark. */
  readonly working: boolean
  readonly summary: CardSummary | null
  /** The task's number, as its review is linked: `4` of `TMD-4`. */
  readonly number: string
  /** When anything about it last happened, in ms. */
  readonly at: number
}

/** The task's number from its handle (`<KEY>-<n>`, settled by the store). */
export function taskNumber(task: Pick<Task, 'handle'>): string {
  return task.handle.slice(task.handle.lastIndexOf('-') + 1)
}

/** The file a task's work is on: its branch's main, else the file it points at. */
export function cardFileKey(task: Pick<Task, 'target'>, branch: Branch | null): FileKey | null {
  return branch?.fileKey ?? task.target?.fileKey ?? null
}

/** An agent is at work on the task, rather than waiting for someone (Aura's `!a.attention`). */
function agentWorking(task: Pick<Task, 'run'>): boolean {
  return task.run !== null && runOpen(task.run) && task.run.state !== 'needs-approval'
}

/** The branch changed after its latest round was asked for, or has changes and no round yet. */
function changedSinceRound(branch: Branch): boolean {
  const round = branch.rounds.at(-1)
  if (!branch.edited) return false
  return !round || branch.edited.at > round.at
}

/** The newest verdict each reviewer gave on the latest round, as `mergeBlocks` counts them. */
export function latestVerdicts(branch: Branch): Review[] {
  const round = branch.rounds.at(-1)?.n ?? 0
  const newest = new Map<string, Review>()
  for (const review of branch.reviews) {
    if (review.round !== round || review.verdict === 'comment') continue
    const who = review.author.kind === 'agent' ? `agent:${review.author.runId}` : review.by
    const seen = newest.get(who)
    if (!seen || seen.at <= review.at) newest.set(who, review)
  }
  return [...newest.values()]
}

/**
 * The card's one next step, most urgent first, as Aura's row decides it: someone working → over
 * (merged, closed, or moved to Done or Canceled) → not started → changes not yet in a round →
 * changes asked for → approved. Waiting on a reviewer offers nothing, as Aura's "review required".
 */
export function nextAction(task: Task, branch: Branch | null): NextAction | null {
  if (task.archived) return null
  if (agentWorking(task)) return null
  const stage = taskStage(task, branch)
  if (stage === 'done' || stage === 'canceled') return 'archive'
  // A branch is a copy of a file: a task that names none has nothing to start on. Without a branch,
  // In review is the stage someone set by hand: what there is to look at is the file itself.
  if (branch?.state !== 'open') {
    if (!task.target) return null
    return stage === 'in-review' ? 'open' : 'start'
  }
  if (changedSinceRound(branch)) return 'request-review'
  if (branch.rounds.length === 0) return null
  if (latestVerdicts(branch).some((review) => review.verdict === 'changes'))
    return 'address-feedback'
  if (mergeBlocks(branch, { kind: 'person' }).length === 0) return 'merge'
  return null
}

const authorAgent = (author: Review['author']) => (author.kind === 'agent' ? author.label : null)

/** The person who edited the open branch within the working window, if anyone did. */
function recentEditor(branch: Branch | null, now: number): string | null {
  if (branch?.state !== 'open' || !branch.edited) return null
  return now - branch.edited.at < WORKING_WINDOW_MS ? branch.edited.by : null
}

/** An agent waiting for someone, else the people editing the branch now and the agent on it. */
function whoIsOn(task: Task, branch: Branch | null, now: number): CardSummary | null {
  const agent = task.agent?.label ?? null
  if (task.run && runOpen(task.run) && task.run.state === 'needs-approval' && agent)
    return { kind: 'needs-you', agent }
  const running = agentWorking(task) ? agent : null
  const editor = recentEditor(branch, now)
  // An agent's edits are stamped with its runner, who is not themselves at work then.
  const people = editor && !(running && editor === task.agent?.runnerUser) ? [editor] : []
  return people.length || running ? { kind: 'working', people, agent: running } : null
}

/** The newest of the latest round's verdicts and comments, else its note. */
function latestWord(branch: Branch): CardSummary | null {
  const round = branch.rounds.at(-1)
  const reviews = branch.reviews.filter((review) => review.round === (round?.n ?? 0))
  const latest = reviews.at(-1)
  if (latest && (!round || latest.at >= round.at)) {
    if (latest.verdict === 'comment')
      return latest.note
        ? { kind: 'note', by: latest.by, agent: authorAgent(latest.author), text: latest.note }
        : null
    return {
      kind: 'verdict',
      verdict: latest.verdict,
      by: latest.by,
      agent: authorAgent(latest.author),
      note: latest.note ?? null
    }
  }
  if (round?.note)
    return { kind: 'note', by: round.by, agent: authorAgent(round.author), text: round.note }
  return null
}

/**
 * Who is on it, else the latest note or verdict: an agent waiting for someone first, then the
 * people editing the branch now and the agent running on it, then the newest of the latest
 * round's verdicts, its comments and its note.
 */
export function cardSummary(task: Task, branch: Branch | null, now: number): CardSummary | null {
  return whoIsOn(task, branch, now) ?? (branch ? latestWord(branch) : null)
}

/** When anything about a task or its branch last happened. */
function lastActive(task: Task, branch: Branch | null): number {
  return Math.max(task.updatedAt, branch?.updatedAt ?? 0, branch?.edited?.at ?? 0)
}

/** A task as its card shows it, at `now`. */
export function taskCard(task: Task, branch: Branch | null, now: number): TaskCard {
  const churn = branch?.churn ?? branch?.rounds.at(-1)?.churn ?? null
  return {
    id: task.id,
    task,
    branch,
    stage: taskStage(task, branch),
    fileKey: cardFileKey(task, branch),
    churn: churn && (churn.added > 0 || churn.removed > 0) ? churn : null,
    next: nextAction(task, branch),
    working: agentWorking(task),
    summary: cardSummary(task, branch, now),
    number: taskNumber(task),
    at: lastActive(task, branch)
  }
}

/** Every task not archived, as cards, the most recently active first. */
export function taskCards(snapshot: WorkSnapshot, now: number): TaskCard[] {
  return [...snapshot.tasks.values()]
    .filter((task) => task.archived === null)
    .map((task) => taskCard(task, branchOfTask(snapshot, task), now))
    .toSorted((a, b) => b.at - a.at)
}

/** Each stage's cards, in the order given (workspace-dashboard.tsx:116-119). */
export function stageColumns<C extends Pick<TaskCard, 'stage'>>(
  cards: readonly C[]
): Record<Stage, C[]> {
  const columns: Record<Stage, C[]> = {
    backlog: [],
    'in-progress': [],
    'in-review': [],
    done: [],
    canceled: []
  }
  for (const card of cards) columns[card.stage].push(card)
  return columns
}

/** The status a task is given when its card is moved to a stage's column by hand. */
export const STAGE_STATUS: Readonly<Record<Stage, TaskStatus>> = {
  backlog: 'backlog',
  'in-progress': 'in_progress',
  'in-review': 'in_review',
  done: 'done',
  canceled: 'canceled'
}
