/**
 * Forevector: one git commit for each finished agent run, with the agent as its co-author
 * (`forevector/git/commits.ts`; nothing happens unless the file is in a git folder). Two places
 * end a run: an in-app reply, built-in or ACP, when it finishes, stops or fails
 * (`src/app/ai/reply/run.ts`), and an outside agent's stretch of edits, when the agent rests or
 * its session ends (`src/app/automation/agents.ts`). Both load this module only when a run that
 * changed the document ends, so the git code stays off the editor's start-up path.
 */
import { errorMessage } from '@open-pencil/std/errors'

import type { EditorStore } from '@/app/editor/active-store'
import { commitAgentRun } from '@/app/forevector/git/commits'

/** Commits the run `agent` finished in `store`; a commit that fails is logged, not raised. */
export async function commitRun(
  store: EditorStore,
  agent: string,
  summary?: string | null
): Promise<void> {
  try {
    await commitAgentRun(store, { agent, summary })
  } catch (error) {
    console.warn('[Git] Agent run not committed', errorMessage(error))
  }
}
