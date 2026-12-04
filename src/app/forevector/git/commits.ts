/**
 * Forevector: the commits a file in a git folder gets (user, 2026-12-04: "all of them").
 *
 * - Save version: the version's title is the subject, its description the body, and the title
 *   again in a `Tomadora-Version` trailer. The person is the author.
 * - Merge: the merge's label ("Merged: <task> (#4)") once a branch lands on main.
 * - Checkpoint: after every N minutes of editing (`checkpoints.ts`).
 * - Agent run: `commitAgentRun`, one commit per finished run with the agent as co-author. The
 *   run lifecycle is being reworked (FM), so nothing calls it yet; the end of a run calls it with
 *   the run's tab and agent once that lands.
 *
 * Each saves the folder first, then commits the folder alone: nothing else the person staged is
 * touched. Everyone who edited since the last commit is a co-author. A commit with nothing new
 * in the folder is skipped.
 */
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/session'
import { toast } from '@/app/shell/ui'

import { gitFolderOf, isGitBinding } from './binding'
import { commitMessage, type CoAuthor } from './message'
import { gitCommit, gitIdentity } from './native'
import { gitSessionOf, onCheckpointDue, type GitSession } from './registry'
import type { GitCommitResult } from './schema'

export interface GitCommitRequest {
  readonly subject: string
  readonly body?: string | null
  readonly version?: string | null
  readonly task?: string | null
  /** Co-authors beyond those the session saw edit, such as the agent whose run this is. */
  readonly coAuthors?: readonly CoAuthor[]
}

/** Saves the file's folder, then commits it; null when the tab's file is not in a git folder. */
export async function commitGitFile(
  store: EditorStore,
  request: GitCommitRequest
): Promise<GitCommitResult | null> {
  const binding = store.getStorageBinding()
  if (!isGitBinding(binding)) return null
  if (store.hasUnsavedChanges() && !(await store.saveFigFile())) {
    throw new Error(messageStores['work/git'].get().saveFirstFailed)
  }
  // A file just saved to git may not have its session yet; it commits all the same.
  const session = gitSessionOf(store)
  if (session) return commitSession(session, request)
  const dir = gitFolderOf(binding)
  const author = await gitIdentity(dir)
  return gitCommit(dir, commitMessage({ ...request, author }), author)
}

async function commitSession(
  session: GitSession,
  request: GitCommitRequest
): Promise<GitCommitResult> {
  const author = session.identity.value ?? (await gitIdentity(session.dir))
  const message = commitMessage({
    subject: request.subject,
    body: request.body,
    version: request.version,
    task: request.task,
    author,
    coAuthors: [...session.coAuthors.collect(), ...(request.coAuthors ?? [])]
  })
  const result = await gitCommit(session.dir, message, author)
  session.afterCommit()
  return result
}

/** Save version on a file in a git folder: one commit named as the version. */
export async function commitGitVersion(
  store: EditorStore,
  version: { title: string; description: string }
): Promise<GitCommitResult | null> {
  return commitGitFile(store, {
    subject: version.title,
    body: version.description,
    version: version.title
  })
}

/** The commit a merge into a git folder's main makes; its commit id, or null when none was made. */
export async function commitGitMerge(store: EditorStore, label: string): Promise<string | null> {
  const result = await commitGitFile(store, { subject: label })
  return result?.oid ?? null
}

/**
 * One commit for a finished agent run in a file in a git folder, with the agent as co-author:
 * "Claude Code · Mo". A run that left the folder as it was makes none.
 */
export async function commitAgentRun(
  store: EditorStore,
  run: { agent: string; summary?: string | null }
): Promise<GitCommitResult | null> {
  const t = messageStores['work/git'].get()
  return commitGitFile(store, {
    subject: run.summary?.trim() || t.agentRunCommit({ agent: run.agent }),
    coAuthors: [{ name: run.agent }]
  })
}

/** Commits checkpoints as they fall due, for as long as the app runs; returns the stop. */
export function startCheckpointCommits(): () => void {
  const committing = new WeakSet<GitSession>()
  async function checkpoint(session: GitSession) {
    if (committing.has(session)) return
    committing.add(session)
    const t = messageStores['work/git'].get()
    try {
      await commitSession(session, {
        subject: t.checkpointCommit({ name: session.store.state.documentName })
      })
    } catch (error) {
      // One that cannot commit, as in a repository mid-merge, waits a whole interval again.
      session.clock.reset()
      console.warn('[Git] Checkpoint not committed', errorMessage(error))
    } finally {
      committing.delete(session)
    }
  }
  return onCheckpointDue((session) => void checkpoint(session))
}

/** Says how a commit the person asked for went, quietly. */
export function reportCommit(result: GitCommitResult | null, title: string): void {
  const t = messageStores['work/git'].get()
  if (!result) return
  if (result.skipped) toast.info(t.nothingToCommit)
  else toast.info(t.committed({ title }))
}
