/**
 * Forevector: the open git sessions, by folder, and the checkpoint signal. Kept apart from
 * `session.ts`, which reaches rooms and tabs, so the document's save path (`save.ts`) can find a
 * session without importing either: they import the save path themselves.
 */
import { shallowReactive, type ShallowRef } from 'vue'

import type { EditorStore } from '@/app/editor/session'

import { gitFolderOf, isGitBinding } from './binding'
import type { CheckpointClock } from './checkpoints'
import type { CoAuthorTracker } from './coauthors'
import type { OutsideChanges } from './outside'
import type { GitRepoInfo, GitSignature, GitWriteResult } from './schema'

export interface GitSession {
  readonly store: EditorStore
  readonly dir: string
  /** The repository and branch, once known. */
  readonly repo: ShallowRef<GitRepoInfo | null>
  /** Whether the folder on disk matches its last commit; null until known. */
  readonly committed: ShallowRef<boolean | null>
  /** The person's git identity, the author of every commit made here. */
  readonly identity: ShallowRef<GitSignature | null>
  readonly outside: OutsideChanges
  readonly clock: CheckpointClock
  readonly coAuthors: CoAuthorTracker
  /** Marks a save of this file starting; call the result when it ends. */
  beginSave(): () => void
  /** A save wrote the folder: notes the edit's minute and checks the folder against git. */
  afterSave(result: GitWriteResult): void
  /** A commit was made: starts the clock and co-authors again and checks the folder. */
  afterCommit(): void
  /** Reads the repository and the folder's state again. */
  refresh(): Promise<void>
  stop(): void
}

/** By folder; reactive, so the file header sees a session start. */
export const sessions = shallowReactive(new Map<string, GitSession>())
const checkpointHandlers = new Set<(session: GitSession) => void>()

/** The open session of the file at `dir`, if a tab holds it. */
export function gitSessionForDir(dir: string): GitSession | null {
  return sessions.get(dir) ?? null
}

/** The session of the file `store` shows, when it is in a git folder. */
export function gitSessionOf(store: EditorStore): GitSession | null {
  const binding = store.getStorageBinding()
  return isGitBinding(binding) ? gitSessionForDir(gitFolderOf(binding)) : null
}

/** Hears each checkpoint that falls due; `commits.ts` makes the commit. */
export function onCheckpointDue(handler: (session: GitSession) => void): () => void {
  checkpointHandlers.add(handler)
  return () => checkpointHandlers.delete(handler)
}

/** Says a checkpoint fell due for `session`. */
export function checkpointDue(session: GitSession): void {
  for (const handler of checkpointHandlers) handler(session)
}
