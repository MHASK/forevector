/**
 * Forevector: the line a tab is on, main or a branch, as every automation result names it
 * (`branch-target.ts`). The automation bridge reads it through here: the branches it asks about
 * reach the tabs, which reach the bridge again, so the reader is handed in where the bridge's
 * handlers are made rather than imported.
 */
import type { EditorStore } from '@/app/editor/active-store'

/** The line a tab shows: main, or a branch by name and id. */
export interface AgentBranch {
  readonly name: string
  readonly id: string | null
  readonly main: boolean
  /** On a branch: main's file on disk, which stays as it is until a person merges. */
  readonly main_file?: string
}

let lineOf: ((store: EditorStore) => AgentBranch) | null = null

/** Hands in how a tab's line is read. */
export function readTabLinesWith(read: (store: EditorStore) => AgentBranch): void {
  lineOf = read
}

/** The line `store`'s tab is on, once a reader was handed in. */
export function tabLineOf(store: EditorStore): AgentBranch | undefined {
  return lineOf?.(store)
}
