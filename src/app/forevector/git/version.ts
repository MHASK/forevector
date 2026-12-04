/**
 * Forevector: Save version… for a file in a git folder. The person names the version, as Cloud's
 * Add to version history asks, and it becomes one commit: the title is the commit's subject, the
 * description its body (`commits.ts`). For any other file Save version opens what it always did.
 */
import { shallowRef } from 'vue'

import { openVersionDialog } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/session'

import { isGitBinding } from './binding'
import { commitGitVersion, reportCommit } from './commits'

export interface GitVersionDraft {
  readonly store: EditorStore
}

/** The file whose version the Save version dialog names, if it shows. */
export const gitVersionDialog = shallowRef<GitVersionDraft | null>(null)

/** Whether Save version commits for the file `store` shows. */
export function commitsVersions(store: EditorStore): boolean {
  return isGitBinding(store.getStorageBinding())
}

/** Save version…: a commit for a file in a git folder, else the version history it has. */
export function openSaveVersion(store: EditorStore): void {
  if (commitsVersions(store)) gitVersionDialog.value = { store }
  else openVersionDialog(store)
}

/** Commits the version the dialog names; throws when it could not, leaving the dialog open. */
export async function saveGitVersion(title: string, description: string): Promise<void> {
  const draft = gitVersionDialog.value
  if (!draft) return
  const result = await commitGitVersion(draft.store, { title, description })
  gitVersionDialog.value = null
  reportCommit(result, title)
}
