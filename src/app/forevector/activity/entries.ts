/**
 * Forevector: a file's activity, from what its people already share: who edited which frame in
 * its room (`edits.ts`), its comments, its branches' starts, review requests, reviews, merges and
 * closes, its agents' runs, its frames marked Ready for dev, and its named versions. Nothing is
 * stored for it. Each entry reads "Name · did what · where · time" and says where a click leads.
 */
import type { DocumentVersion } from '@open-pencil/cloud/contract'
import type { CommentThread } from '@open-pencil/scene-graph'

import type { Branch, BranchAuthor, BranchId } from '@/app/forevector/versions/types'
import type { Task, TaskId } from '@/app/forevector/work/types'

import type { EditRecord } from './edits'

/** Who did it: an account to look up, a name as written, or an agent by its label. */
export type ActivityWho =
  | { readonly kind: 'user'; readonly id: string }
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'agent'; readonly name: string }

/** What happened, each worded by the Activity tab. */
export type ActivityAction =
  | 'edited'
  | 'commented'
  | 'replied'
  | 'branched'
  | 'askedReview'
  | 'approved'
  | 'askedChanges'
  | 'reviewed'
  | 'merged'
  | 'closed'
  | 'runStarted'
  | 'runFinished'
  | 'runFailed'
  | 'markedReady'
  | 'savedVersion'

/** Where a click leads: a layer, a page, a comment, a branch's review, or the version history. */
export type ActivityTarget =
  | { readonly kind: 'layer'; readonly nodeId: string }
  | { readonly kind: 'page'; readonly pageId: string }
  | { readonly kind: 'comment'; readonly threadId: string }
  | { readonly kind: 'branch'; readonly branchId: BranchId }
  | { readonly kind: 'history' }

export interface ActivityEntry {
  readonly id: string
  readonly at: number
  readonly who: ActivityWho
  readonly action: ActivityAction
  /** Where it happened, as named: a frame, a page, a branch, a task, or a version. */
  readonly where: string | null
  readonly target: ActivityTarget | null
}

/** A frame or section marked Ready for dev, as its record in the document says. */
export interface ReadyMark {
  readonly nodeId: string
  readonly name: string
  readonly by: { readonly name: string; readonly user: string | null }
  readonly at: number
}

export interface ActivitySources {
  readonly fileKey: string
  readonly branches?: Iterable<Branch>
  readonly tasks?: ReadonlyMap<TaskId, Task>
  /** A team file's versions; only named ones are activity, autosaves are not. */
  readonly versions?: readonly DocumentVersion[]
  readonly comments?: readonly CommentThread[]
  readonly ready?: readonly ReadyMark[]
  readonly edits?: readonly EditRecord[]
}

function branchWho(author: BranchAuthor | undefined, by: string): ActivityWho {
  return author?.kind === 'agent' ? { kind: 'agent', name: author.label } : { kind: 'user', id: by }
}

function branchEntries(branches: Iterable<Branch>, fileKey: string): ActivityEntry[] {
  const entries: ActivityEntry[] = []
  for (const branch of branches) {
    if (branch.fileKey !== fileKey) continue
    const target: ActivityTarget = { kind: 'branch', branchId: branch.id }
    const at = (id: string, when: number, who: ActivityWho, action: ActivityAction) =>
      entries.push({ id: `${id}:${branch.id}`, at: when, who, action, where: branch.name, target })
    at('branch', branch.createdAt, branchWho(branch.author, branch.createdBy), 'branched')
    for (const round of branch.rounds) {
      at(`round${round.n}`, round.at, branchWho(round.author, round.by), 'askedReview')
    }
    for (const review of branch.reviews) {
      let action: ActivityAction = 'reviewed'
      if (review.verdict === 'approve') action = 'approved'
      else if (review.verdict === 'changes') action = 'askedChanges'
      at(`review:${review.id}`, review.at, branchWho(review.author, review.by), action)
    }
    if (branch.merged)
      at('merged', branch.merged.at, { kind: 'user', id: branch.merged.by }, 'merged')
    if (branch.closed)
      at('closed', branch.closed.at, { kind: 'user', id: branch.closed.by }, 'closed')
  }
  return entries
}

function runEntries(tasks: ReadonlyMap<TaskId, Task>, fileKey: string): ActivityEntry[] {
  return [...tasks.values()].flatMap((task) => {
    const run = task.run
    if (task.target?.fileKey !== fileKey || !run) return []
    const who: ActivityWho = { kind: 'agent', name: task.agent?.label ?? '' }
    const nodeId = task.target.nodeId
    let target: ActivityTarget | null = null
    if (nodeId) target = { kind: 'layer', nodeId }
    else if (task.target.pageId) target = { kind: 'page', pageId: task.target.pageId }
    const entries: ActivityEntry[] = [
      {
        id: `run:${run.id}`,
        at: run.startedAt,
        who,
        action: 'runStarted',
        where: task.title,
        target
      }
    ]
    if (run.endedAt !== null && run.state !== 'queued' && run.state !== 'running') {
      entries.push({
        id: `run-end:${run.id}`,
        at: run.endedAt,
        who,
        action: run.state === 'finished' ? 'runFinished' : 'runFailed',
        where: task.title,
        target
      })
    }
    return entries
  })
}

function commentEntries(threads: readonly CommentThread[]): ActivityEntry[] {
  return threads.flatMap((thread) => {
    if (thread.deleted) return []
    const target: ActivityTarget = { kind: 'comment', threadId: thread.id }
    const where = thread.nodeName ?? thread.pageName ?? null
    const who = (author: string, agent?: string): ActivityWho =>
      agent ? { kind: 'agent', name: agent } : { kind: 'name', name: author }
    const entries: ActivityEntry[] = [
      {
        id: `comment:${thread.id}`,
        at: Date.parse(thread.createdAt),
        who: who(thread.author, thread.agent),
        action: 'commented',
        where,
        target
      }
    ]
    for (const reply of thread.replies) {
      if (reply.deleted) continue
      entries.push({
        id: `reply:${reply.id}`,
        at: Date.parse(reply.createdAt),
        who: who(reply.author, reply.agent),
        action: 'replied',
        where,
        target
      })
    }
    return entries
  })
}

function readyEntries(marks: readonly ReadyMark[]): ActivityEntry[] {
  return marks.map((mark) => ({
    id: `ready:${mark.nodeId}:${mark.at}`,
    at: mark.at,
    who: mark.by.user ? { kind: 'user', id: mark.by.user } : { kind: 'name', name: mark.by.name },
    action: 'markedReady',
    where: mark.name,
    target: { kind: 'layer', nodeId: mark.nodeId }
  }))
}

function versionEntries(versions: readonly DocumentVersion[]): ActivityEntry[] {
  return versions.flatMap((version) => {
    const at = Date.parse(version.createdAt)
    if (!version.name || !Number.isFinite(at)) return []
    return [
      {
        id: `version:${version.id}`,
        at,
        who: version.createdBy.name
          ? { kind: 'name', name: version.createdBy.name }
          : { kind: 'user', id: version.createdBy.id },
        action: 'savedVersion',
        where: version.name,
        target: { kind: 'history' }
      }
    ]
  })
}

function editEntries(edits: readonly EditRecord[]): ActivityEntry[] {
  return edits.map((record) => ({
    id: `edit:${record.id}`,
    at: record.at,
    who: record.author.agent
      ? { kind: 'agent', name: record.author.name }
      : { kind: 'name', name: record.author.name },
    action: 'edited',
    where: record.label,
    target: record.frameId
      ? { kind: 'layer', nodeId: record.frameId }
      : { kind: 'page', pageId: record.pageId }
  }))
}

/** Every entry of the file's activity, newest first. */
export function fileActivity(sources: ActivitySources): ActivityEntry[] {
  return [
    ...editEntries(sources.edits ?? []),
    ...commentEntries(sources.comments ?? []),
    ...branchEntries(sources.branches ?? [], sources.fileKey),
    ...runEntries(sources.tasks ?? new Map(), sources.fileKey),
    ...readyEntries(sources.ready ?? []),
    ...versionEntries(sources.versions ?? [])
  ]
    .filter((entry) => Number.isFinite(entry.at))
    .toSorted((a, b) => b.at - a.at)
}

/** A day of entries: its local date as `YYYY-MM-DD`, and its entries newest first. */
export interface ActivityDay<T extends ActivityEntry = ActivityEntry> {
  readonly day: string
  readonly at: number
  readonly entries: readonly T[]
}

function localDay(at: number): string {
  const date = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Entries by local day, newest day first; each day keeps the entries' order. */
export function activityByDay<T extends ActivityEntry>(entries: readonly T[]): ActivityDay<T>[] {
  const days = new Map<string, T[]>()
  for (const entry of entries) {
    const day = localDay(entry.at)
    const list = days.get(day) ?? []
    list.push(entry)
    days.set(day, list)
  }
  return [...days].map(([day, list]) => ({ day, at: list[0]?.at ?? 0, entries: list }))
}
